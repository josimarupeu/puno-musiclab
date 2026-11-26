import { app } from 'electron';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

if (process.env.PML_USER_DATA_DIR) {
  app.setPath('userData', process.env.PML_USER_DATA_DIR);
}

const here = path.dirname(fileURLToPath(import.meta.url));
await import(pathToFileURL(path.resolve(here, '../../backend/JyhhMain.mjs')).href);
