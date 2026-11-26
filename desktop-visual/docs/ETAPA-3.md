# Etapa 3 — Usuarios y seguridad (registro de cierre)

Autorizada el 25 nov 2026 (13 decisiones técnicas y condiciones 3.1–3.7). Auditoría de solo lectura el 25 nov;
correcciones C1, I1, I2, I3 e I4 aplicadas y verificadas el 26 nov. Numeración oficial: `HOJA-DE-RUTA.md`.
**No se habilitan datos personales reales**: requisito SEC-1 en la etapa 4.

## Arquitectura implementada

- **Autoridad en el proceso principal.** La interfaz solo recibe la descripción pública de la sesión (nombre, rol,
  permisos); ningún secreto ni token llega a React. `can()` en la interfaz es solo comodidad.
- **Autenticación** (`auth/authService.ts`): configuración inicial atómica (`BEGIN IMMEDIATE` + marca única), inicio de
  sesión con mensaje genérico y scrypt de relleno, 5 fallos → bloqueo creciente guardado en la base (reloj monótono),
  freno global de 1 intento/s, recuperación con código de un solo uso (consumo atómico), desbloqueo y cambio de
  contraseña (obligatorio en cuentas nuevas o restablecidas). Duración máxima de sesión: 12 h.
- **Contraseñas** (`auth/passwords.ts`, `passwordPolicy.ts`, `cryptoPool.ts`): scrypt N=2¹⁷, r=8, p=1,
  `maxmem` 192 MiB, sal de 16 bytes, comparación en tiempo constante; 1 scrypt a la vez, cola de 4. Política 15–128
  caracteres NFC, lista local de contraseñas comunes, contexto, repeticiones y secuencias. Lista: SecLists
  `Pwdb_top-1000000.txt` (MIT; origen Pwdb-Public, MIT), commit y SHA-256 fijos, 5 329 entradas de 15–128 caracteres;
  avisos en `auth/data/THIRD_PARTY_NOTICES.md`.
- **Sesiones e inactividad**: en cada petición se comprueban cuenta activa, `credential_version` (cambio → la sesión
  termina) y `authz_version` (cambio → nuevos permisos). Inactividad medida en el proceso principal
  (`powerMonitor.getSystemIdleTime()` + foco de la ventana; 15 min por defecto, 5–60) y bloqueo inmediato con
  `lock-screen` y `suspend`. Al bloquear, lo pendiente va al diario (`auth:park`, una vez y solo lo autorizado) y la
  ventana se recarga. Cerrar sesión limpia cachés y almacenamiento (salvo el `localStorage` anterior) y recarga.
- **Autorización** (`security/authorization.ts`): permiso por comando (exhaustivo), propiedad de grabaciones, ficha
  vinculada obligatoria, campos sensibles solo para el Administrador, vínculos cuenta↔ficha protegidos. Se aplica antes
  del diario y dentro de la transacción; lotes de diferencias, diario y `auth:park` aplican las mismas reglas.
- **Proyección** (`security/projection.ts`): todo dato hacia la interfaz se filtra por permisos (arranque, resultados,
  órdenes, exportaciones). **C1**: el estudiante no recibe notificaciones que nombren a otros estudiantes (nombre,
  nombre + apellido o código, sin importar tildes ni mayúsculas, incluidas fichas borradas) ni actividad que no sea la
  suya; se aplica en cada petición, también en instalaciones existentes, sin cambiar datos ni permisos.
- **Canales**: lista pública explícita (`PUBLIC_CHANNELS`); el resto exige sesión activa y permiso.
- **Diario con identidad**: cada entrada guarda su autor y solo se reproduce bajo esa identidad con sus permisos
  actuales; el diario anterior (sin autor) se vacía una sola vez antes de la migración 0002.
- **Exportaciones** (`exports/exportService.ts`): 9 tipos generados por el proceso principal con datos proyectados;
  nombre calculado en main, diálogo nativo, revalidación tras el diálogo, auditoría `ok/cancelled/denied/error`; toda
  otra descarga se cancela. **I1**: «Exportar historial IA» usa `aiHistory` (permiso `ai.materials`): solo borradores
  autorizados, **sin conversaciones**; éxito solo si el archivo se guardó; en navegador, descarga como antes.
- **Auditoría** (`audit/auditService.ts`): misma transacción que la operación; rechazos y fallos aparte; cadena SHA-256
  y `(device_id, device_seq)`; triggers de solo inserción; respaldo con importación idempotente. La cadena detecta
  alteraciones parciales; **no** hace la auditoría inviolable frente a quien controla el archivo SQLite.
- **Restauraciones** (`security/securityLedger.ts`): una copia anterior no reactiva contraseñas, cuentas desactivadas,
  permisos revocados ni códigos usados; continuidad con `backup.restored`, archivo de auditoría y `audit.gap`.
- **Instalación** (`system/installation.ts`): UUIDv7 nativo, fuera de la base y ligado al equipo; adopción auditada.
- **Producción sin mecanismos de prueba**: modo de prueba, cuentas y sesión automática solo sin empaquetar; sin
  herramientas de desarrollo en el ejecutable. **Modo navegador**: solo desarrollo, con la franja «Modo desarrollo».

## Base de datos — migración 0002 (`usuarios_roles_auditoria`)

Nuevas: `roles`, `role_permissions`, `users`, `recovery_codes`, `auth_throttle`, `audit_log` (+2 triggers) y la
columna `recordings.owner_user_id`. Ninguna tabla existente se modifica. Una transacción, copia previa y checksum;
copias v1 siguen siendo válidas. Probado sobre base v1 con datos, interrumpida (v1 intacta, la app no continúa) y en el
arranque real de una instalación de la etapa 2 con diario pendiente.

## Matriz de permisos

44 permisos (13 solo Administrador). Por defecto: Administrador 44 (inmutable), Docente 30, Estudiante 14.
`settings.setRole` se rechaza (decisión B). Docente con alcance `all` solo con datos ficticios (decisión 4).

## Pruebas — resultados finales (26 nov 2026, salidas reales conservadas)

| Prueba | Comando | Resultado |
|---|---|---|
| Lint (2 tsconfig) y compilaciones | `npm run lint`, `build:electron`, `vite build` | sin errores |
| Unitarias, IPC e integración | `npm run test:db` | **146/146** (0 fallidas, 0 omitidas) |
| E2E persistencia | `--project=persistence` | 13/13 |
| E2E módulos | `--project=modules` | 2/2 |
| E2E diario | `--project=journal` | 6/6 |
| E2E 27 operaciones | `--project=operations` | 4/4 |
| E2E seguridad (incl. C1 e I1) | `--project=security` | 8/8 |
| Micrófono y seguridad del renderer | `--project=microphone` | 6/6 |
| Compatibilidad better-sqlite3 (Electron + empaquetado) | `--project=compat-sqlite` | 2/2 |
| Visual navegador · Electron dev · Electron producción · **empaquetado (flujo real)** | 4 proyectos | 4/4 — 100/100 pantallas; máx. 0,0181 % (navegador) y 0,0882 % (Electron); 5/5 imágenes; 0 peticiones externas |

Total: **191 pruebas aprobadas, 0 fallidas, 0 bloqueadas** (146 unitarias + 41 E2E + 4 visuales con 100 pantallas).

Incidencias registradas: una ejecución visual nocturna coincidió con una espera del equipo (Kernel-Power 506/507) y
falló en 3 proyectos; repetida, pasó por completo (causa no demostrada). Smart App Control bloqueó compilaciones sin
firmar el 25 nov y permitió la del 26 nov: el ejecutable empaquetado se validó con el flujo real, pero sigue sin firma.

Pruebas específicas de las correcciones: **C1** (unitaria + E2E), **I1** (unitaria + E2E), **I2** (control negativo:
UTF-8, UTF-16, base64 y dentro de SQLite; búsqueda de 27 secretos ficticios en base, WAL, diario, rechazadas, respaldo
de auditoría, registro de seguridad y su `.prev`, instalación, copia y manifiesto, las 9 exportaciones y los mensajes
del proceso — **fuera**: perfil de Chromium, memoria del proceso y paginación del sistema), **I3** (`data.restore` y
`resetDemo` rechazan eliminar fichas vinculadas sin alterar datos, cuentas, diario, auditoría ni copias; controles
positivos).

Ajustes de pruebas existentes (sin debilitarlas): autor obligatorio, esquema v2, `settings.setRole` rechazado,
ajuste persistido de inactividad en lugar del rol, error de escritura determinista, lista exacta de API del preload,
comprobación funcional de DevTools en el empaquetado (con control positivo), «abrir normalmente» = configuración
inicial en el empaquetado. Visual: se excluye solo el rectángulo exacto de la cuenta de la sesión y de la franja de
desarrollo (deben existir; máx. 2,5 %); renovadas 2 líneas base (`__baseline__/electron/CAMBIOS-ETAPA-3.md`).

## Criterios de aceptación

| # | Criterio | Estado | Evidencia |
|---|---|---|---|
| 1 | Sin sesión activa, todos los canales de datos y administración se rechazan | CUMPLIDO | `authorization.test.ts` (canales IPC); `security.spec` (estudiante) |
| 2 | Matriz de comandos (78), exportaciones y canales × roles × alcance | CUMPLIDO | `authorization.test.ts` |
| 3 | Sin escalada de privilegios | CUMPLIDO | `authorization.test.ts` (escalada) |
| 4 | El estudiante no recibe registros ajenos (datos, notificaciones, búsquedas, exportaciones) | CUMPLIDO | proyección + C1 + exportaciones (unitarias y E2E) |
| 5 | Ningún secreto en texto plano en los archivos examinados (lista exacta arriba) | CUMPLIDO | `secrets.test.ts` (I2) con control negativo |
| 6 | Recuperación atómica, invalidación de sesiones, cambio obligatorio | CUMPLIDO | `auth.test.ts`; `security.spec` (cuenta nueva) |
| 7 | Colas sin cruce, sin pérdidas ni duplicados; diario antiguo vaciado una vez | CUMPLIDO | `securityData.test.ts`; `security.spec` (cambio de usuario) |
| 8 | Auditoría `ok/denied/error/cancelled`, cadena y continuidad tras restaurar | CUMPLIDO | `securityData.test.ts` (auditoría, restauración, `audit.gap`) |
| 9 | Restauración sin reactivar credenciales, cuentas, permisos ni códigos | CUMPLIDO | `securityData.test.ts` |
| 10 | Vínculos cuenta↔ficha preservados en restauración y reinicio | CUMPLIDO | `links.test.ts` (I3) |
| 11 | Migración atómica e interrumpible; datos de las etapas 0–2 intactos | CUMPLIDO | `securityData.test.ts`, `migrations.test.ts` |
| 12 | Inactividad, bloqueo de Windows, suspensión, foco y duración máxima | CUMPLIDO (eventos del proceso principal) / **PENDIENTE DE VALIDACIÓN MANUAL** con Win+L y suspensión reales | `security.spec`, `auth.test.ts` |
| 13 | Exportaciones generadas en main, revalidadas y auditadas (incl. historial IA) | CUMPLIDO | `authorization.test.ts`, `security.spec` (I1) |
| 14 | Funcionamiento sin Internet | CUMPLIDO | `--offline-check`: 0 peticiones externas |
| 15 | Ejecutable empaquetado sin mecanismos de prueba y con flujo real | CUMPLIDO (26 nov) | visual `packaged` y `compat-sqlite` |
| 16 | Diseño visual conservado (100 pantallas) | CUMPLIDO | visual 4/4 |
| 17 | Archivos protegidos intactos; sin commits | CUMPLIDO | huellas de `bun.lock`, `crud-persona-spring` y `localStorage` real |

## Archivos de la etapa 3 (respecto del inicio de la etapa; ninguno eliminado)

**Nuevos (38):** `docs/ETAPA-3.md`, `docs/HOJA-DE-RUTA.md`;
`electron/backend/audit/{auditArchive,auditService}.ts`;
`electron/backend/auth/{accounts,authService,cryptoPool,passwordPolicy,passwords}.ts`,
`electron/backend/auth/data/{commonPasswordsData.ts,THIRD_PARTY_NOTICES.md}`;
`electron/backend/database/migrations/0002_users_roles_audit.ts`; `electron/backend/exports/exportService.ts`;
`electron/backend/ipc/registerAuthIpc.ts`; `electron/backend/repositories/securityRepository.ts`;
`electron/backend/security/{actor,authorization,projection,securityLedger,setupSecurity}.ts`;
`electron/backend/system/installation.ts`; `src/components/admin/AdminSecurityPanels.tsx`;
`src/components/auth/{AuthGate,AuthScreens}.tsx`; `src/core/auth/{routes.ts,session.tsx}`;
`src/core/platform/exportFile.ts`; `src/shared/{auth,permissions}.ts`;
`tests/db/{auth,authorization,links,secrets,securityData}.test.ts`; `tests/e2e/security.spec.mjs`;
`tests/visual/__baseline__/electron/{24-administracion.etapa2.png,25-configuracion.etapa2.png,CAMBIOS-ETAPA-3.md}`.

**Modificados (52):** `docs/ETAPA-0.md`, `docs/ETAPA-1.md`, `docs/ETAPA-2.md` (nota sobre `settings.setRole`); `electron/main.mjs`, `electron/preload.cjs`;
`electron/backend/{index.ts, database/paths.ts, database/migrations/index.ts, domain/classroom.ts,
domain/commandBus.ts, domain/students.ts, domain/system.ts, ipc/registerDatabaseIpc.ts, journal/journalService.ts,
journal/pendingJournal.ts, services/backupService.ts, services/context.ts, services/recoveryService.ts,
services/resetService.ts, validators/commands.ts}`; `package.json`, `playwright.config.mjs`;
`src/{App.tsx, main.tsx, components/DesktopShell.tsx, core/database/sqliteRepository.ts,
core/platform/desktopBridge.ts, shared/ipc.ts, store/useMusicLabStore.tsx}`;
`src/views/{AdminSettings,AiAssistant,Assessments,CourseDetail,Courses,InstrumentDetail,Instruments,LessonEditor,
MediaLibrary,OfflineCenter,StudentDetail,Students}View.tsx`; `tests/compat/sqlite-compat.spec.mjs`;
`tests/db/{adapter,backend,commands.infra,commands.instruments,commands.modules,ipc,journal,migrations}.test.ts`,
`tests/db/helpers.ts`; `tests/e2e/{operations,persistence}.spec.mjs`;
`tests/visual/{microphone,routes}.spec.mjs`; `tests/visual/__baseline__/electron/{24-administracion,25-configuracion}.png`.

## Pendientes que no bloquean el paso a la etapa 4

- **Validación manual (E2)**: bloquear Windows con Win+L y suspender/reanudar el equipo con la sesión abierta →
  debe aparecer «Sesión bloqueada», conservarse lo pendiente y registrarse `auth.lock` en la auditoría.
- **Firma de código** del ejecutable (etapa 9): sin ella, Smart App Control puede volver a bloquear compilaciones.
- **Mejoras menores** M1–M10 de la auditoría (M3, notas del docente visibles para el estudiante, requiere decisión).

## Limitaciones

- Quien controla la cuenta de Windows puede leer o reescribir la base, copias y registro de seguridad (SEC-1, etapa 4;
  tampoco el cifrado es absoluto frente al sistema operativo).
- Una interfaz comprometida con sesión activa puede actuar como esa cuenta (acotado por bloqueo y duración máxima).
- La contraseña viaja una vez por IPC como cadena y no se puede borrar de la memoria.
- El filtro de notificaciones del estudiante se basa en el texto (conservador); notificaciones por usuario: etapa 5.
- Clones idénticos de disco pueden compartir identificador de instalación (etapa 9).
- Docente con alcance `all`; estados globales; sin progreso individual (etapa 5). Multimedia sin archivos (etapa 4).
