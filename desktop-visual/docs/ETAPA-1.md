# Etapa 1 — SQLite (registro)

## Decisiones aprobadas

H1 (adaptador de persistencia), H2 (`electron/main.mjs` como entrada + backend TS), H3 (columnas comunes),
H4 (referencias por nombre sin FK), H5 (columnas JSON), H6 (`code` UNIQUE; DNI solo indexado), H8 (base de
desarrollo separada), H9 (importar solo el origen en ejecución), H10 (datos de demostración en base vacía),
H11 (avisos de error), H13 (`node:test` + `tsx`), H15 (datos solo de vista siguen sin persistir),
H16 (`synchronous=FULL`), H17 (cambios de configuración).

Condiciones obligatorias:

1. **H7 — Cifrado aplazado.** Prohibido usar datos personales reales de estudiantes mientras la base de datos y sus copias no tengan protección adecuada.
2. **H12 — `resetDemoData`.** Copia de seguridad primero; después sustitución **transaccional** por los datos de demostración; si falla, se revierte todo.
3. **H14 — better-sqlite3.** Verificar Node 24, Electron 45, ejecutable empaquetado y extracción del binario (fase 1.0).
4. **Persistencia.** Un fallo de escritura no descarta cambios posteriores: se conservan los pendientes, se informa y se permite reintentar; ninguna operación antigua sobrescribe cambios recientes.
5. **Multimedia.** Se conservan registros y metadatos; las URL `blob:` de grabaciones y las rutas `C:\PunoMusicLab\…` de la biblioteca **no son archivos persistentes**. El almacenamiento real de audio y multimedia no se resuelve en esta etapa (etapa 4).
6. **Recuperación.** Verificar integridad y compatibilidad de una copia antes de restaurarla; nunca eliminar ni sobrescribir la base corrupta; sin copia válida, detenerse y pedir intervención.
7. **Importación.** El snapshot de `localStorage` se obtiene del renderer antes del bootstrap; la copia JSON se escribe antes de importar; `localStorage` no se borra ni se modifica.

## Fase 1.0 — Compatibilidad de dependencias (2026-11-24)

Dependencias instaladas (versión exacta): `better-sqlite3@13.2.0`, `zod@4.6.7`.
`better-sqlite3` 13 trae binarios N-API precompilados (`prebuilds/win32-x64.node`), no tiene script de
instalación ni requiere compilar; en tiempo de ejecución solo usa `fs`, `path` y `util` de Node.

Comprobaciones idénticas en los tres entornos (base temporal en `%TEMP%`, eliminada al terminar):
`sqlite_version`, `journal_mode=WAL`, `foreign_keys=ON` aplicado, `synchronous=FULL`, JSON1, sentencia
preparada con texto malicioso, reversión de transacción, `db.backup()` + `integrity_check` de la copia y
persistencia al reabrir.

| Entorno | Runtime | ABI | SQLite | Binario cargado (visto por Windows) | Resultado |
|---|---|---|---|---|---|
| Node.js | 24.20.0 | 137 | 3.54.1 | `node_modules\better-sqlite3\prebuilds\win32-x64.node` | ✅ |
| Electron 45 (proceso principal, desarrollo) | 45.5.0 / Node 24.22.3 | 150 | 3.54.1 | `node_modules\better-sqlite3\prebuilds\win32-x64.node` | ✅ |
| Ejecutable empaquetado (proceso principal) | 45.5.0 / Node 24.22.3 | 150 | 3.54.1 | `resources\app.asar.unpacked\node_modules\better-sqlite3\prebuilds\win32-x64.node` | ✅ |

Empaquetado: `app.asar` con 122 archivos; de `node_modules` solo 29 archivos de `better-sqlite3`
(`package.json`, `lib/**`, `prebuilds/win32-x64.node`), sin fuentes C/C++ ni binarios de otras plataformas.
El binario extraído en `app.asar.unpacked` tiene el mismo SHA-256 que el de `node_modules` (`2442992c…`).

Regresión de la etapa 0: 10/10 pruebas (25/25 pantallas en navegador, Electron dev, producción sin red y
empaquetado; diferencia máxima 0,0181 %; 5/5 imágenes; 0 peticiones externas; 6/6 micrófono y seguridad).
`npm run lint` y `npm run build` sin errores.

Sin cambios: `bun.lock`, `crud-persona-spring/` (estado, historial, diff y árbol), `persona.db`,
`identifier.sqlite` y el `localStorage` real de `%APPDATA%\Puno MusicLab`. No se creó ninguna base de la app.

Incidencia de la prueba (resuelta): `app.process().pid` de Playwright no es el PID del proceso principal de
Electron en Windows; la comprobación usa el `process.pid` devuelto por el propio proceso principal.

Pendiente para la fase 1.1: verificar que `@types/better-sqlite3@9.6.0` describe correctamente la API 13.

Prueba manual de Node: `node tests/compat/sqlite-probe-node.mjs`.
Prueba en Electron (requiere `npm run electron:pack` para el empaquetado): `npx playwright test -c playwright.config.mjs --project=compat-sqlite`.

## Fases 1.1–1.6 — Implementación y auditoría (2026-11-25)

### Arquitectura
React (store sin cambios de API) → `src/core/database/persistence.ts` (elige localStorage en navegador / SQLite en
Electron) → `sqliteRepository.ts` (diferencias por registro, un envío a la vez, reintentos) → preload
`window.punoDesktop.db` (6 métodos fijos) → IPC `db:*` con validación Zod y comprobación de origen →
servicios (bootstrap, snapshot, importación, demostración, reinicio, copias, recuperación) → repositorios con SQL fijo
y parámetros → better-sqlite3 (WAL, foreign_keys, synchronous=FULL, busy_timeout=5000).

Ubicación: producción `%APPDATA%\Puno MusicLab\data\puno-musiclab.sqlite`; desarrollo
`%APPDATA%\Puno MusicLab Dev\…`; pruebas: carpeta temporal. Copias en `backups\db` (manifiesto .json con SHA-256),
`backups\legacy` (valor original del localStorage), `backups\corrupt` y `backups\replaced` (nunca se borran).

### Auditoría
| Punto | Resultado |
|---|---|
| 1. Doble montaje de React | No existía: un único `createRoot().render` tras `initPersistence()`. Verificado en ejecución (1 raíz, 1 `<aside>`). |
| 2. `saveSnapshot` en Electron | No existía: solo en la rama de navegador. Verificado en ejecución: 0 escrituras en Storage. |
| 3. Otras escrituras en localStorage | Solo `saveSnapshot` y `clearSnapshot` del store, ambas exclusivas del navegador. |
| 4. Cierre | Correcto: la ventana espera el guardado; SQLite se cierra en `will-quit` tras cerrar las ventanas. **Corregido:** en modo prueba el diálogo de cierre podía bloquear un proceso automatizado. |
| 5. Importación | Lee el valor sin modificarlo; copia exacta antes de importar; verificado con datos reales copiados (83 registros, 0 rechazados). |
| 6. Copias y restauración | **Corregido:** tras una base dañada sin copia válida, el siguiente arranque creaba una base nueva en silencio (ahora `data\RECUPERACION_PENDIENTE.json` lo impide). **Corregido:** fallo a mitad al apartar la base actual (ahora se revierte). |
| 7. E2E colgada | Causa: selector erróneo (pestaña con `role="tab"`, vista de estudiante) + diálogo de cierre en modo prueba. Corregido; limpieza obligatoria de procesos tras cada prueba. |

### Resultados
- `npm run lint` (frontend + backend) y `npm run build`: sin errores.
- `npm run test:db`: 60/60 (migraciones 8, repositorios 7, servicios 13, adaptador 7, IPC 4, importación 7, normalización 1, backend/copias/recuperación 13).
- E2E persistencia (Electron producción, sin red): 13/13.
- Regresión etapa 0: navegador, Electron dev y producción 25/25 pantallas (dif. máx. 0,0181 %); micrófono y seguridad 6/6; empaquetado 25/25.
- Compatibilidad 1.0: Node, Electron dev y empaquetado OK.
- Huellas: `bun.lock`, `crud-persona-spring` y el localStorage real sin cambios.

### Pendiente
- Smart App Control (activado) bloqueó una compilación del ejecutable sin firmar (eventos 3033/3077) y permitió otra: comportamiento no determinista. Requiere firma de código (etapa 9). No se desactivó ni evadió.
- `electron-prod` falló 1 de 3 veces (clic en la pestaña «Metrónomo» superó 30 s con la máquina cargada); no reproducido en 2 repeticiones aisladas.
- Grabaciones (`blob:`) y rutas de multimedia simuladas: siguen sin ser archivos persistentes (etapa 4).
- Sin cifrado: prohibido usar datos reales de estudiantes. Requisito obligatorio **SEC-1**, programado en la etapa 4 (ver `HOJA-DE-RUTA.md`); la etapa 3 NO habilita datos reales.
- Datos que solo viven en las vistas (usuarios, permisos, institución, conversaciones de IA, registros) siguen sin persistir.
