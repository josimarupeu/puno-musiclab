# Puno MusicLab

Aplicación de escritorio para la enseñanza de los instrumentos tradicionales y la cultura musical de Puno.
Funciona sin Internet y guarda los datos en una base SQLite local.

## Ejecutar desde el código

Requisitos: Windows 10/11 de 64 bits, Node.js 24 y Git.

```powershell
git clone https://github.com/josimarupeu/puno-musiclab.git
cd puno-musiclab\desktop-visual
npm run instalar
npm run electron:preview
```

`npm run instalar` instala las dependencias y descarga Electron. No hace falta Visual Studio: la librería de SQLite
ya incluye su binario para Windows (`.npmrc` evita que npm intente compilarla).

## Generar el instalador

```powershell
npm run build:electron
npx vite build
npx electron-builder
```

El instalador queda en `release\Puno-MusicLab-Setup-0.1.0.exe`.

## Estructura

- `frontend/`: interfaz (React + TypeScript).
- `backend/`: proceso principal de Electron, organizado en `config/`, `controller/`, `exception/`, `model/`,
  `repository/`, `seeder/`, `seguridad/` y `service/`.

Autor: JYHH · 2026
