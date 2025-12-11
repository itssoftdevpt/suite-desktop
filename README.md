# Suite Desktop

Electron wrapper that bundles your existing Django backend and Vite + React + TypeScript frontend into a single cross-platform desktop application.

## Project layout

- `backend/` – place your Django project here (expects `manage.py`).
- `frontend/` – place your Vite React TypeScript project here (expects its own `package.json`).
- `electron/` – Electron main process code that orchestrates the servers and application window.

## Development

1. Install dependencies for the Electron shell:
   ```bash
   npm install
   ```
2. Install and prepare your existing projects under `backend/` and `frontend/` as you normally would (e.g., `python -m venv`, `pip install -r requirements.txt`, `npm install`).
3. Start the desktop shell (automatically starts Django and Vite dev servers):
   ```bash
   npm run dev
   ```

Environment variables:
- `BACKEND_PORT` (default `8000`)
- `FRONTEND_PORT` (default `5173` in development)
- `PYTHON` (override the Python executable used to run Django)
- `DJANGO_SETTINGS_MODULE` (optional if not using Django's default behavior)

## Production / packaging

1. Build your frontend:
   ```bash
   npm run --prefix frontend build
   ```
   Ensure the output lives in `frontend/dist`.
2. Package the desktop app for your OS (includes backend + frontend assets):
   ```bash
   npm run build
   ```
   Electron Builder will produce installers under `dist/` for Windows (NSIS), macOS (DMG), and Linux (AppImage).

On launch the packaged app will:
- Start the Django server from `backend/`.
- Serve the built frontend from `frontend/dist`.
- Shut both down cleanly when the Electron window closes.

Packaging details:
- Backend and frontend folders are unpacked to `app.asar.unpacked`, allowing Python and Node helpers to read and execute files.
- Ensure the target machine has a Python interpreter available on `PATH` (or set `PYTHON`) so `manage.py` can run after installation.

## Notes on process lifecycle

- The main process waits for both the Django server and the frontend server to become available before creating the window.
- `tree-kill` is used to end the Django and Vite processes when the app closes, ensuring clean shutdowns on Windows, macOS, and Linux.
- If a required project folder is missing (no `manage.py` or frontend `package.json`), the app will show an error dialog and exit.
