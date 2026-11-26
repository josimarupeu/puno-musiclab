# Etapa 2 — Comandos de dominio en el proceso principal (registro)

## Objetivo y relación con etapas anteriores

La etapa 1 ya persiste las 16 colecciones en SQLite mediante un adaptador que envía **diferencias de registros**.
El proceso principal recibe «este registro cambió», pero no **qué operación** hizo la persona, y las reglas de
negocio (códigos, contadores, actividad) siguen en el renderer. La etapa 2 convierte cada operación del store en un
**comando de dominio** tipado, validado (Zod) y ejecutado en una transacción del proceso principal.
Es la base para la etapa 3 (permisos por operación y auditoría) y la 5 (núcleo académico).

## Decisiones aprobadas (D1–D9) y condiciones

- D1 comandos de dominio · D2 cambio inmediato en pantalla + conciliación · D3 la persistencia por diferencias
  se mantiene como red de seguridad · D4 se conserva `PML-2026-…` · D5 se conservan `'24 Nov 2026'` y `'Ahora'`
  · D6 renombres por nombre → etapa 5 · D7 datos solo de vista → aplazados · D8 sin validación de negocio nueva
  · D9 sin migraciones.
- Condiciones: interfaz idéntica; **sin comandos duplicados incluso tras reiniciar**; operaciones **idempotentes**
  (los *toggle* pasan a «establecer el estado»); inventario completo de las 27 operaciones; sin cambios de esquema
  sin consulta; sin pérdida de cambios (reintentos y conciliación); pruebas de equivalencia navegador ↔ Electron;
  `crud-persona-spring` y `bun.lock` intactos; sin commits; sin etapa 3.

## Idempotencia sin cambiar el esquema

| Tipo de operación | Regla en el proceso principal | Repetir el comando (también tras reiniciar) |
|---|---|---|
| Alta con id del cliente | Insertar si no existe; si existe y es **idéntico** → sin cambios (confirmación); si existe y es **distinto** → conflicto (no se sobrescribe) | No duplica |
| Modificación | Establece el estado completo enviado; los campos inmutables (código) los conserva la base | Mismo resultado |
| *Toggle* (archivar, favorito, paquete) | Se envía el **valor final** explícito (`setArchived(true)`) | Mismo resultado |
| Contadores derivados (calificación) | Solo cambian en la **transición** Pendiente → Calificada dentro de la transacción | No vuelve a descontar |
| Borrados por lista (limpiar materiales) | El comando lleva la **lista explícita de ids** | Mismo resultado |
| Actividad asociada | Lleva su id del cliente; misma regla de alta | No duplica |

Además, el proceso principal recuerda en memoria los `commandId` ya aplicados en la sesión y devuelve el mismo
resultado si llegan repetidos. Un registro persistente de comandos (`command_log`) exigiría una migración: queda
como opción a consultar, no se implementa.

## Inventario de las 27 operaciones del store

Extraído de `MusicLabContextValue` (se excluyen navegación y avisos). Columna «Etapa»: subetapa que lo migra.

| # | Operación del store | Vistas | Colecciones | Lógica actual (renderer) | Comando | Idempotencia | Etapa |
|---|---|---|---|---|---|---|---|
| 1 | `setActiveRole` | DesktopShell, AdminSettings | ajustes | establece el rol | `settings.setRole` | valor explícito | **2.9** |
| 2 | `addInstrument` | Instruments | instruments, activities | id `inst-<ms>`, código `INST-{n+1}`, al principio, actividad | `instruments.add` | alta con id | **2.2** |
| 3 | `updateInstrument` | Instruments | instruments | reemplaza el registro | `instruments.update` | estado completo; código inmutable | **2.2** |
| 4 | `toggleArchiveInstrument` | Instruments, InstrumentDetail | instruments | invierte `archived` | `instruments.setArchived` | valor explícito | **2.2** |
| 5 | `saveCourse` | CourseEditor, OfflineCenter | courses, activities | alta: id, `CUR-{101+n}`, al principio, actividad; o modificación | `courses.save` | alta con id / estado completo | **2.4** |
| 6 | `saveLesson` | LessonEditor, AiAssistant | lessons | alta al final o reemplazo | `lessons.save` | alta con id / estado completo | **2.4** |
| 7 | `addStudent` | Students | students, activities | id, `PML-2026-{14+7n}`, al principio, actividad | `students.add` | alta con id | **2.3** |
| 8 | `updateStudent` | StudentDetail | students | reemplaza el registro | `students.update` | estado completo | **2.3** |
| 9 | `addAssessment` | Assessments, AiAssistant | assessments, activities | id `eva-<ms>`, al principio, actividad | `assessments.add` | alta con id | **2.5** |
| 10 | `gradeSubmission` | Assessments | submissions, assessments, activities | rúbrica + estado; descuenta pendientes de la evaluación si estaba pendiente; actividad | `submissions.grade` | transición única | **2.5** |
| 11 | `addRecording` | Classroom | recordings, activities | id `rec-<ms>`, al principio; actividad si se envía | `recordings.add` | alta con id | **2.8** |
| 12 | `sendRecordingToTeacher` | Classroom | recordings, activities | estado «Enviada al docente», actividad | `recordings.send` | valor explícito | **2.8** |
| 13 | `updateExerciseStatus` | Classroom | exercises | establece el estado | `exercises.setStatus` | valor explícito | **2.8** |
| 14 | `addExercise` | AiAssistant | exercises, activities | id `ej-<ms>`, al principio, actividad | `exercises.add` | alta con id | **2.8** |
| 15 | `saveCultureEntry` | Culture, AiAssistant | culture, activities | alta: id, `CUL-PUN-{n+1}`, al principio, actividad; o modificación | `culture.save` | alta con id / estado completo | **2.6** |
| 16 | `addMediaResources` | MediaLibrary | media, activities | varios ids `med-<ms>-i`, al principio, actividad | `media.addMany` | alta con ids | **2.7** |
| 17 | `updateMediaResource` | MediaLibrary | media | reemplaza el registro | `media.update` | estado completo | **2.7** |
| 18 | `deleteMediaResource` | MediaLibrary | media | quita de la lista | `media.delete` | borrado lógico (repetir no cambia) | **2.7** |
| 19 | `toggleFavoriteMedia` | MediaLibrary | media | invierte `favorite` | `media.setFavorite` | valor explícito | **2.7** |
| 20 | `addCollection` | MediaLibrary | collections | id `col-<ms>`, al principio | `collections.add` | alta con id | **2.7** |
| 21 | `saveAiMaterial` | AiAssistant | aiMaterials | id `aim-<ms>`, fecha fija `'24 Nov 2026'` (D5), al principio | `aiMaterials.save` | alta con id | **2.9** |
| 22 | `deleteAiMaterial` | AiAssistant | aiMaterials | quita de la lista | `aiMaterials.delete` | borrado lógico | **2.9** |
| 23 | `clearOldAiMaterials` | AiAssistant | aiMaterials | conserva los 3 primeros | `aiMaterials.deleteMany` | lista explícita de ids | **2.9** |
| 24 | `toggleOfflinePack` | OfflineCenter | offlinePacks | invierte `downloaded` y cambia `lastSynced` | `offlinePacks.setDownloaded` | valor explícito | **2.9** |
| 25 | `restoreBackupData` | OfflineCenter | 6 colecciones, activities | validación (Electron) y reemplazo de colecciones, actividad | `data.restore` | estado final explícito | **2.9** |
| 26 | `markAllNotificationsRead` | DesktopShell | notifications | todas `unread=false` | `notifications.markAllRead` | valor explícito | **2.9** |
| 27 | `resetDemoData` | AdminSettings | todas | copia + sustitución (ya en main desde la etapa 1) | `data.resetDemo` (existente) | estado final explícito | **2.9** |

Actividad asociada (`pushActivity`, interna): nueva actividad al principio y la lista se limita a 8; en Electron se
ejecuta dentro de la misma transacción del comando que la produce.

## Subetapa 2.0 — Preparación

- Inventario anterior verificado contra el código: 27 operaciones de datos (36 funciones del contexto menos 9 de
  navegación y `showToast`).
- Prueba intermitente de «Metrónomo» (etapa 1): 5/5 repeticiones aisladas correctas; no reproducible. Se añadió
  diagnóstico automático al fallar (paso, sección visible, captura y errores) en `test-results/diagnostico/`.
  Sin reintentos automáticos que la oculten.

## Subetapa 2.1 — Infraestructura de comandos

- Contrato `src/shared/commands.ts` (CommandMap, sobre, resultado, inventario de cobertura de las 27 operaciones).
- Proceso principal: canal `db:command` (mismo control de sesión y orden que los lotes), validación Zod
  (`validators/commands.ts`, comprobada en compilación contra `CommandMap`), bus `domain/commandBus.ts`
  (una transacción por comando, resultado autoritativo, memoria de comandos aplicados; un comando repetido con
  número antiguo devuelve su resultado sin error).
- Renderer: cola de comandos en `sqliteRepository.ts` (comandos antes que diferencias; sin diferencias mientras el
  estado no incluya el comando; número de envío nuevo por intento; comandos rechazados apartados; reintentos y
  vaciado al cerrar como en la etapa 1) y conciliación `reconcile.ts` aplicada por el store.
- Fallos de diseño detectados por las pruebas y corregidos: (1) la red de seguridad podía reenviar el valor previo
  a la conciliación; (2) conciliar contra un estado aún no actualizado podía reañadir registros quitados o dejar sin
  corregir un código: la conciliación se aplaza hasta el siguiente estado.

## Subetapa 2.2 — Piloto: Instrumentos

- `domain/instruments.ts`: `instruments.add` (código `INST-{n+1}` **único**, primero en la lista, actividad en la
  misma transacción, límite de 8 actividades), `instruments.update` (código inmutable; la interfaz no lo edita),
  `instruments.setArchived` (valor explícito en lugar de invertir).
- Store: `addInstrument`, `updateInstrument`, `toggleArchiveInstrument` encolan su comando en Electron; firmas,
  textos y modo navegador sin cambios. `pushActivity` acepta un id opcional.
- Idempotencia comprobada también tras reiniciar (contexto nuevo sobre la misma base): no se duplica nada.

### Resultados
- `lint`, `build`, `build:electron`: sin errores.
- Pruebas unitarias e IPC: 81/81 (infraestructura 12, instrumentos 9).
- E2E: persistencia 13/13; módulos 2/2 (Electron: 5 comandos y 0 lotes de diferencias; equivalencia
  navegador ↔ Electron en instrumentos y actividades); micrófono y seguridad 6/6; compatibilidad Electron dev OK.
- Regresión visual: navegador, Electron dev y producción 25/25 (máx. 0,0675 % en `04-cursos`, píxeles dispersos
  sobre imágenes, bajo el umbral de 0,1 %).
- Empaquetado: **Smart App Control bloqueó el ejecutable** recién compilado (eventos 3033/3077; no se evadió).
  Verificación parcial: el contenido empaquetado (`app.asar` + binario extraído) ejecutado con el runtime del
  proyecto arranca, crea la base y procesa el comando (1 comando, 0 lotes, 0 peticiones externas).
- `bun.lock`, `crud-persona-spring` y el localStorage real: sin cambios.

## Diario local de operaciones pendientes (autorizado tras la auditoría de la etapa 2)

Objetivo: que un cambio no se pierda si una escritura falla y la aplicación se cierra de forma inesperada.

- Archivo independiente de SQLite (sin cambios de esquema): `<datos>/journal/pending-operations.json`
  (producción: `%APPDATA%\Puno MusicLab\journal`; desarrollo: junto a la base de desarrollo; pruebas: carpeta temporal).
- Escritura atómica: temporal + fsync + renombrado, con versión anterior `.prev` y suma SHA-256 del contenido.
  Lectura con protección: actual → temporal completo → anterior; todo archivo dañado se copia a `journal/corrupt/`.
- Cola ordenada en el proceso principal: cada comando o lote se registra (duradero) ANTES de tocar SQLite, se aplica
  empezando por lo pendiente más antiguo y se borra del diario solo tras confirmarse.
- Mientras las escrituras fallan, el renderer registra igualmente en el diario cada operación nueva (`db:journal`),
  sin los registros que ya tienen un comando en cola; nada queda solo en memoria.
- Al iniciar (antes de cargar la interfaz) se reintenta lo pendiente; además, cada 30 s y antes de cada escritura.
- Idempotencia: reaplicar un comando o lote ya guardado no crea registros duplicados.
- Nada se descarta en silencio: las operaciones de una sesión anterior que ya no pueden aplicarse se conservan en
  `rejected-operations.json`; las de la sesión en curso siguen en pantalla y se avisan.
- Avisos (mismo toast): «quedaron registrados en el diario local … pendientes, aún no guardados», «NO están
  guardados» (si ni el diario pudo escribirse), y al iniciar «se recuperaron y guardaron N cambios» / «AÚN NO se
  guardaron» / diario dañado. El diálogo de cierre indica cuántas operaciones quedan en el diario.

### Resultados
- Unitarias e IPC: 95/95 (diario: 14 — archivo, 4 tipos de corrupción, orden, registro previo a SQLite, fallo del
  diario, caída antes y después de confirmar, reinicio con fallo persistente, rechazados, lotes absorbidos, adaptador).
- E2E del diario en Electron: 6/6 (caída con escritura fallando; caída con operación por diferencias + comando;
  reinicio con fallo persistente y recuperación automática; diario dañado; fallo del diario y Ctrl+S; cierre brusco
  sin duplicados).
- Regresión: persistencia 13/13, módulos 2/2, micrófono y seguridad 6/6, pantallas 25/25 en navegador, Electron dev y
  producción (máx. 0,0181 %), compatibilidad Electron dev OK, `lint` y compilaciones sin errores.
- Empaquetado: Smart App Control volvió a bloquear el `.exe` (eventos 3033/3077). Verificación parcial con el contenido
  empaquetado: caída con escritura fallando → al reiniciar «Se recuperaron y guardaron 1 cambio(s)», 1 registro, diario vacío.

### Limitaciones
- Una operación hecha en la interfaz en los milisegundos previos a su llegada al proceso principal no está aún en el
  diario (el renderer no tiene acceso al disco por seguridad).
- Lo recuperado de una sesión anterior que siguió pendiente al iniciar se guarda en cuanto la escritura vuelve, pero
  la pantalla lo muestra al reiniciar la aplicación (el aviso lo indica).
- `rejected-operations.json` no tiene todavía una pantalla de revisión (requeriría cambios de interfaz).

## Subetapas 2.3–2.9 — Migración de las 24 operaciones restantes

> Nota (etapa 3): desde la etapa 3 el rol lo determina la sesión iniciada; el comando `settings.setRole` se
> conserva por compatibilidad pero el proceso principal lo rechaza (decisión B). Ver `ETAPA-3.md`.

Las 27 operaciones del store figuran como migradas en `OPERATION_COVERAGE` (`src/shared/commands.ts`): 26 con comando
de dominio y `resetDemoData` por su canal propio del proceso principal (copia previa + transacción, etapa 1).

**Manejadores** (`electron/backend/domain/`), una transacción por comando, con la misma lógica que el store:

| Archivo | Comandos | Notas |
|---|---|---|
| `students.ts` | `students.add`, `students.update` | `PML-2026-{14+7n}`; si está ocupado avanza de 7 en 7; código inmutable |
| `courses.ts` | `courses.save`, `lessons.save` | `CUR-{101+n}` único; modificación combinada; lección nueva al final |
| `assessments.ts` | `assessments.add`, `submissions.grade` | la calificación descuenta un pendiente solo en la transición Pendiente → Calificada |
| `culture.ts` | `culture.save` | código indicado o `CUL-PUN-{n+1}`; si está ocupado se asigna uno libre (antes chocaba con la restricción única) |
| `media.ts` | `media.addMany`, `media.update`, `media.delete`, `media.setFavorite`, `collections.add` | altas en el orden recibido; borrado lógico; favorito explícito |
| `classroom.ts` | `recordings.add`, `recordings.send`, `exercises.add`, `exercises.setStatus` | actividad solo si la grabación se envía (igual que el store) |
| `system.ts` | `aiMaterials.*`, `offlinePacks.setDownloaded`, `notifications.markAllRead`, `settings.setRole`, `data.restore` | ids y valores explícitos; restauración atómica (borrado lógico + altas + orden) |
| `helpers.ts` | — | alta idempotente (igual → nada, distinto → conflicto), reemplazo con campos inmutables, cambios de campos, borrado lógico, actividad |

El bus comprueba las claves foráneas **antes** de confirmar: una referencia rota (p. ej. una lección de un curso
inexistente) devuelve `CONSTRAINT` con el registro concreto y no se aplica nada, en lugar de reintentarse sin fin.

**Store** (`src/store/useMusicLabStore.tsx`): las 24 acciones restantes usan `sendCommand`. Los conmutadores
(favorito, paquete offline, archivar) envían el valor final; «limpiar borradores» y «marcar todas leídas» envían la
lista de ids afectados; la restauración se valida en el proceso principal y luego se aplica con `data.restore`.

**Condición 3 — «guardado» solo cuando está protegido.** En Electron el aviso de éxito de cada operación se muestra
cuando el proceso principal **confirma** el comando (`onApplied` del adaptador), con los datos reales (p. ej. el código
de estudiante asignado). Mientras SQLite falla, la operación se ve en pantalla, queda en el diario y el aviso dice que
está pendiente; nunca «guardado». Al recuperarse, el último aviso es «Los cambios pendientes se guardaron
correctamente.». En el navegador los avisos siguen siendo inmediatos (localStorage es síncrono), como antes.

**Gancho de prueba `window.__pmlTest`**: expone las 27 acciones reales del store solo con datos aislados de prueba
en Electron (`testMode` del arranque) o con `?pmlTest=1` en `localhost` (navegador). No existe en producción ni cambia
nada visible; hay una prueba que comprueba que no aparece sin el parámetro.

## Auditoría final de la etapa 2

| Prueba | Resultado |
|---|---|
| `lint` (ambos tsconfig) y compilaciones | sin errores |
| Unitarias e IPC (`npm run test:db`) | **108/108** (11 nuevas de módulos; 2 nuevas del adaptador) |
| E2E — 27 operaciones (`test:e2e:operations`) | 4/4: inventario completo; navegador ↔ Electron equivalentes en las 15 colecciones y el rol; **0 lotes de diferencias** (29 comandos); persistencia al reabrir; diario vacío; aviso solo tras la confirmación; gancho ausente sin parámetro |
| E2E persistencia / módulos / diario | 13/13 · 2/2 · 6/6 |
| Micrófono y seguridad | 6/6 |
| Compatibilidad SQLite (Electron) | OK |
| Regresión visual | 75/75 pantallas (25 × navegador, Electron dev, Electron producción), máx. 0,0181 % (umbral 0,1 %), 5/5 imágenes, 0 peticiones externas |
| Empaquetado | `electron:pack` correcto; el `.exe` real se ejecutó esta vez: **25/25 pantallas**. Smart App Control sigue activo (estado 1); no se desactivó ni evadió y puede volver a bloquear una compilación sin firmar |
| Contenido empaquetado (`app.asar`) | caída con escritura fallando → al reiniciar «Se recuperaron y guardaron 1 cambio(s)», 1 registro, diario vacío |
| Huellas | `bun.lock`, `crud-persona-spring` (bases, estado Git, 3 archivos sin confirmar, árbol) y el `localStorage` real: **sin cambios** |
| Diseño | 0 archivos de vistas, componentes o estilos modificados |

### Limitaciones restantes
- Los milisegundos entre la acción y la llegada del mensaje IPC al proceso principal no están en el diario (el
  renderer no tiene acceso al disco). Durante ese intervalo nunca se muestra «guardado».
- Tras un fallo, si una operación se confirma junto con la recuperación, se ve el aviso general de recuperación en
  lugar del aviso particular de la operación (ambos son verdaderos; el general es el último).
- Multimedia y grabaciones siguen guardando rutas/URL de la sesión, no los archivos (etapa 4).
- `rejected-operations.json` sigue sin pantalla de revisión (requeriría cambios de interfaz).
- Cambio de comportamiento menor y deliberado: los conmutadores envían el valor final (también en el navegador);
  si el código de estudiante, curso o ficha cultural ya existe, el proceso principal asigna uno libre y lo avisa.
