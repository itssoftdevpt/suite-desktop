const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, dialog } = require('electron');
const { spawn } = require('child_process');
const waitOn = require('wait-on');
const treeKill = require('tree-kill');
const getPort = require('get-port');
const http = require('http');
const handler = require('serve-handler');

let backendProcess = null;
let frontendProcess = null;
let staticServer = null;
let shuttingDown = false;
let cachedFrontendUrl = null;

const BACKEND_DEFAULT_PORT = 8000;
const FRONTEND_DEV_PORT = 5173;
const FRONTEND_PREVIEW_PORT = 4173;

function pythonCommand() {
  if (process.platform === 'win32') {
    return process.env.PYTHON || 'python';
  }
  return process.env.PYTHON || 'python3';
}

function npmCommand() {
  return process.platform === 'win32' ? 'npm.cmd' : 'npm';
}

function rootPath(...segments) {
  // In production, unpacked assets live under app.asar.unpacked so Python/Node can access them.
  const base = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked')
    : path.join(__dirname, '..');
  return path.join(base, ...segments);
}

function showErrorAndQuit(message, error) {
  console.error(message, error || '');
  dialog.showErrorBox('Suite Desktop', message);
  app.quit();
}

function createWindow(frontendUrl) {
  if (frontendUrl) {
    cachedFrontendUrl = frontendUrl;
  }

  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadURL(cachedFrontendUrl || 'about:blank');

  mainWindow.on('closed', () => {
    if (!shuttingDown) {
      app.quit();
    }
  });
}

async function startBackend() {
  const backendDir = rootPath('backend');
  const managePy = path.join(backendDir, 'manage.py');

  if (!fs.existsSync(managePy)) {
    throw new Error('Django manage.py not found in backend/. Place your backend project there.');
  }

  const backendPort = Number(process.env.BACKEND_PORT) || BACKEND_DEFAULT_PORT;
  const command = pythonCommand();
  const args = ['manage.py', 'runserver', `127.0.0.1:${backendPort}`, '--noreload'];

  backendProcess = spawn(command, args, {
    cwd: backendDir,
    env: {
      ...process.env,
      DJANGO_SETTINGS_MODULE: process.env.DJANGO_SETTINGS_MODULE || undefined,
    },
    stdio: 'inherit',
  });

  backendProcess.on('error', (err) => {
    showErrorAndQuit('Failed to start Django backend', err);
  });

  backendProcess.on('exit', (code) => {
    if (!shuttingDown && code !== 0) {
      showErrorAndQuit(`Django backend exited with code ${code}`);
    }
  });

  await waitOn({
    resources: [`http://127.0.0.1:${backendPort}/`],
    timeout: 30000,
    validateStatus: (status) => status < 500,
  });

  return { port: backendPort };
}

async function startViteDev(backendPort) {
  const frontendDir = rootPath('frontend');
  const pkgJson = path.join(frontendDir, 'package.json');

  if (!fs.existsSync(pkgJson)) {
    throw new Error('Vite frontend not found in frontend/. Add your existing project there.');
  }

  const preferredPort = Number(process.env.FRONTEND_PORT) || FRONTEND_DEV_PORT;
  const availablePort = await getPort({ port: preferredPort });
  const command = npmCommand();
  const args = ['run', 'dev', '--', '--host', '0.0.0.0', '--port', String(availablePort)];

  frontendProcess = spawn(command, args, {
    cwd: frontendDir,
    env: {
      ...process.env,
      VITE_BACKEND_URL: `http://127.0.0.1:${backendPort}`,
    },
    stdio: 'inherit',
  });

  frontendProcess.on('error', (err) => {
    showErrorAndQuit('Failed to start Vite dev server', err);
  });

  frontendProcess.on('exit', (code) => {
    if (!shuttingDown && code !== 0) {
      showErrorAndQuit(`Vite dev server exited with code ${code}`);
    }
  });

  const frontendUrl = `http://localhost:${availablePort}`;

  await waitOn({
    resources: [frontendUrl],
    timeout: 30000,
    validateStatus: (status) => status < 500,
  });

  return { url: frontendUrl };
}

async function startStaticFrontend() {
  const distDir = rootPath('frontend', 'dist');
  if (!fs.existsSync(distDir)) {
    throw new Error('Production build not found in frontend/dist. Run the Vite build before packaging.');
  }

  const port = await getPort({ port: FRONTEND_PREVIEW_PORT });

  staticServer = http.createServer((request, response) => {
    return handler(request, response, {
      public: distDir,
    });
  });

  await new Promise((resolve, reject) => {
    staticServer.once('error', reject);
    staticServer.listen(port, '127.0.0.1', resolve);
  });

  return { url: `http://127.0.0.1:${port}` };
}

async function startFrontend(backendPort) {
  if (app.isPackaged) {
    return startStaticFrontend();
  }
  return startViteDev(backendPort);
}

function stopServers() {
  shuttingDown = true;

  if (frontendProcess?.pid) {
    treeKill(frontendProcess.pid);
    frontendProcess = null;
  }

  if (backendProcess?.pid) {
    treeKill(backendProcess.pid);
    backendProcess = null;
  }

  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
}

app.on('ready', async () => {
  try {
    const { port: backendPort } = await startBackend();
    const { url: frontendUrl } = await startFrontend(backendPort);
    createWindow(frontendUrl);
  } catch (err) {
    showErrorAndQuit(err.message, err);
  }
});

app.on('before-quit', () => {
  stopServers();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && cachedFrontendUrl) {
    createWindow(cachedFrontendUrl);
  }
});

process.on('SIGINT', () => {
  stopServers();
  app.quit();
});

process.on('SIGTERM', () => {
  stopServers();
  app.quit();
});
