// Puno MusicLab · Autor: JYHH · 2026
// Envoltorio de prueba: aísla los datos del usuario en una carpeta temporal y
// carga electron/main.mjs tal como esté en ese momento (se usa para la línea base).
import { app } from 'electron';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

if (process.env.PML_USER_DATA_DIR) {
  app.setPath('userData', process.env.PML_USER_DATA_DIR);
}

const here = path.dirname(fileURLToPath(import.meta.url));
await import(pathToFileURL(path.resolve(here, '../../backend/main.mjs')).href);
