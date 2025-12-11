# Frontend (Vite + React + TypeScript)

Place your Vite project here. The Electron launcher expects this folder to contain the Vite `package.json` with `dev` and `build` scripts.

Development uses the Vite dev server on `--host 0.0.0.0 --port 5173` by default. The server receives `VITE_BACKEND_URL` pointing at the Django backend for API calls.

For production, generate a static build in `frontend/dist` via:

```
npm install
npm run build
```

The packaged Electron app serves the built assets from `frontend/dist` without requiring Node or npm on the end user's machine.
