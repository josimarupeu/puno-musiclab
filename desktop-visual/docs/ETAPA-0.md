# Etapa 0 — Fundación (registro)

Fecha: 2026-11-24 · Alcance: Electron + recursos locales, sin cambios de diseño.
No incluye SQLite, cifrado, UUID, HLC, outbox ni sincronización.

## Entorno

| Herramienta | Versión |
|---|---|
| Node.js | 24.20.0 |
| npm | 11.19.0 |
| Electron | 45.5.0 (fijada exacta; publicada el 2026-11-24 — riesgo aceptado) |
| electron-builder | 26.18.1 |
| @playwright/test | 1.65.1 (solo modo Electron; no se descargan navegadores) |
| Vite / React / TypeScript | 8.3.8 / 19.3.1 / 7.0.2 |
| Fuentes | @fontsource/instrument-sans 5.3.0, mulish 5.3.0, source-code-pro 5.3.1 |

## Problemas encontrados

| # | Problema | Estado |
|---|---|---|
| P0 | `npm install` fallaba (ERESOLVE): devDependency `esbuild ^0.25.0` frente al peer opcional `esbuild ^0.27 \|\| ^0.28` de Vite 8. Bun lo toleraba. | **Resuelto** (autorizado): `esbuild` → `^0.28.0`. Ningún archivo del proyecto usa esbuild directamente. |
| P1 | Ventana sin marco imposible de mover. | **Resuelto**: `[-webkit-app-region:drag]` en la barra de título de `DesktopShell` y `no-drag` en sus 3 botones (4 clases; sin efecto visual en navegador). |
| P2 | Electron 45.5.0 publicado el mismo día. | **Aceptado** por decisión del proyecto. |
| P3 | `electron` y `electron-builder` no estaban en `package.json`; faltaba `"main"`. | **Resuelto**. |
| P4 | `isDev = NODE_ENV !== 'production'`: la app empaquetada habría cargado `localhost:3000`. | **Resuelto**: `app.isPackaged` / `--prod`. |
| P5 | `ipcMain.handle` registrado dentro de `createMainWindow`. | **Resuelto**: registro único y validación del origen del emisor. |
| P6 | Rutas absolutas `/src/assets/...` y `fetch('/api/ai/chat')` se rompen con `file://`. | **Resuelto sin tocar `src/`**: protocolo `app://puno-musiclab/` que sirve `dist/`. Las 5 imágenes se verificaron en `dist/` (SHA-256 idéntico) antes de implementarlo. |
| P7 | Google Fonts requería Internet. | **Resuelto**: `@fontsource` local (mismos pesos). Diferencia de rasterizado: máx. 0,018 % (Google sirve fuentes variables; fontsource, instancias estáticas). |
| P8 | La IA no tiene servidor en la app de escritorio. | **Esperado**: `app://…/api/*` responde 503 con mensaje en español que la vista ya muestra. En modo navegador la IA funciona igual. Se habilita en la etapa 8. |
| P9 | Electron concedía el micrófono sin preguntar. | **Resuelto**: diálogo nativo Permitir/Rechazar (Rechazar por defecto), solo para audio, solo origen `app://puno-musiclab` y ventanas de la app; decisión recordada durante la sesión. Cámara y demás permisos: denegados. |
| P10 | `name: "react-example"` habría definido la carpeta de datos. | **Resuelto**: `"productName": "Puno MusicLab"` → `%APPDATA%\Puno MusicLab`. |
| P11 | `dependencies` incluye herramientas de compilación. | **Mitigado**: `electron-builder.yml` excluye `node_modules` (asar verificado: 92 archivos, 0 de `node_modules`). Reorganizar en la etapa 1. |
| P12 | `localStorage` depende del origen. | **Documentado**: el origen de producción `app://puno-musiclab` es definitivo; en desarrollo es `http://localhost:3000` (datos separados). |
| P13 | Scripts `start` (`NODE_ENV=…`) y `clean` (`rm -rf`) no funcionan en cmd de Windows. | Pendiente (fuera de alcance). Los nuevos scripts usan `scripts/electron.mjs`, multiplataforma. |
| P14 | El servidor de desarrollo escucha en `0.0.0.0` (visible en la red local). | Pendiente (fuera de alcance). |
| P15 | TypeScript 7.0.2 con el `tsconfig` actual. | **Verificado**: `npm run lint` sin errores. |
| P16 | Modelo `gemini-4-hydrogen` no verificado. | Pendiente (etapa 7, Asistente de inteligencia artificial; numeración oficial en `HOJA-DE-RUTA.md`). |
| P17 | `public/assets/aistudio/*` (HTML de AI Studio con CDN) se copian a `dist`. | Sin cambios; la app no los carga (0 peticiones externas). |
| P18 | Electron y npm guardan descargas en cachés del perfil (`%LOCALAPPDATA%\electron\Cache`, caché de npm). | Inevitable; documentado. |
| P19 | Coexisten `package-lock.json` (npm) y `bun.lock` (conservado sin cambios). | Documentado. Hoy resuelven las mismas versiones. |
| P20 | Si el usuario rechaza el micrófono, `ClassroomView` muestra su aviso existente «Micrófono no detectado en el navegador; usando captura de estudio simulada», poco preciso para un rechazo. | Pendiente: requiere cambiar una vista. |
| P21 | npm 11 no ejecuta scripts de instalación no aprobados (`allowScripts`): esbuild, protobufjs, electron-winstaller. | Sin impacto verificado (esbuild funciona con su binario opcional). Electron 45 descarga su binario en el primer uso: se descargó y verificó con su `install.js` (checksums). |
| P22 | Avisos de Vite: `__dirname` en `vite.config.ts` (no compatible con el futuro `configLoader: 'native'`) y bundle JS de 775 kB. | Pendiente (no bloquean). |
| P23 | electron-builder: falta `author` en `package.json`, icono por defecto de Electron, sin firma de código. | Pendiente (etapa 9). |

## Verificación

Línea base capturada con el código **sin modificar** (25 pantallas: 17 rutas, 6 pestañas del aula y 4 de evaluaciones) en modo navegador y Electron. Arnés calibrado: 0,0000 % de diferencia contra sí mismo en dos pasadas.

| Modo | Pantallas | Dif. máx. | Imágenes | Peticiones externas | Bloqueadas (offline) | Errores JS |
|---|---|---|---|---|---|---|
| Navegador (sin preload) | 25/25 | 0,0181 % | 5/5 | 0 | — | 0 |
| Electron desarrollo | 25/25 | 0,0181 % | 5/5 | 0 | — | 0 |
| Electron producción `app://`, red bloqueada | 25/25 | 0,0181 % | 5/5 | 0 | 0 | 0 |
| Ejecutable empaquetado (`--dir`), red bloqueada | 25/25 | 0,0181 %* | 5/5 | 0 | 0 | 0 |

Umbral: 0,1 % por pantalla. Fuentes cargadas en todos los modos: Instrument Sans 400/600/700, Mulish 700, Source Code Pro 500/600.
\* En la primera ejecución del empaquetado, `24-administracion` dio 0,0498 % por un estado `:hover` capturado en una tarjeta; en dos repeticiones bajó a 0,0034 %.

Micrófono y seguridad (6/6 pruebas):
- Rechazar → `NotAllowedError`; no vuelve a preguntar en la sesión; la vista muestra su aviso existente.
- Permitir → concedido (con micrófono físico); no vuelve a preguntar.
- Cámara → siempre denegada, sin diálogo.
- Origen externo (`http://localhost:3000` en una ventana no creada por la app) → denegado, sin diálogo.
- Renderer sin `require`, `process`, `module` ni `Buffer`; puente limitado a `isElectron`, `platform`, `sqlite`, `windowControls`; `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`, `webviewTag: false`.
- CSP presente; `/api/*` → 503; recorrido de rutas → 403; archivo inexistente → 404; navegación externa y `window.open` bloqueados.

Otras comprobaciones: `npm run lint` y `npm run build` sin errores; lanzadores `electron:dev` y `electron:check-offline` probados; huellas SHA-256 de `bun.lock`, `persona.db`, `identifier.sqlite` y del repositorio de `crud-persona-spring` idénticas antes y después.

## Pendiente de verificación manual

En la app (`npm run electron:dev` o `npm run electron:preview`):
1. Arrastrar la ventana desde la barra de título; los botones minimizar, maximizar y cerrar deben funcionar.
2. Aula de Música → Grabación → «Comenzar grabación»: debe aparecer el diálogo; probar **Permitir** y, tras reiniciar la app, **Rechazar**.

## Comandos

| Comando | Uso |
|---|---|
| `npm run dev` | Modo navegador (sin cambios) |
| `npm run electron:dev` | Servidor de desarrollo + Electron |
| `npm run electron:preview` | Compila y abre Electron por `app://` |
| `npm run electron:check-offline` | Igual, bloqueando y registrando toda petición http(s) |
| `npm run electron:pack` | Carpeta ejecutable en `release/win-unpacked` |
| `npm run test:visual:baseline` | Vuelve a capturar la línea base (solo con el diseño aprobado) |
| `npm run test:visual` | Navegador, Electron dev/prod, micrófono y empaquetado |
