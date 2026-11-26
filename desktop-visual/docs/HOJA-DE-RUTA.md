# Hoja de ruta oficial de Puno MusicLab

Numeración fijada por la dirección del proyecto (25 nov 2026). No se crean etapas ni se cambia la numeración sin
autorización; cada etapa solo se ejecuta con autorización expresa.

| Etapa | Contenido |
|---|---|
| 0 | Preparación de escritorio |
| 1 | Base de datos |
| 2 | Lógica de negocio |
| 3 | Usuarios y seguridad |
| 4 | Multimedia y requisito transversal **SEC-1** |
| 5 | Núcleo académico |
| 6 | Aprendizaje interactivo |
| 7 | Asistente de inteligencia artificial |
| 8 | Sistema offline avanzado |
| 9 | Sincronización y distribución |

## SEC-1 — Protección criptográfica (obligatorio, etapa 4)

Condición indispensable para usar **datos personales reales** y para cualquier **distribución institucional**.
Mientras no esté implementado y validado, solo se usan datos ficticios.

Alcance a diseñar en la etapa 4: cifrado de la base, el WAL, las copias, el diario, las operaciones rechazadas, los
archivos de auditoría, los archivos multimedia y las exportaciones sensibles; protección y custodia de claves;
restauración de copias en equipos autorizados; recuperación ante pérdida de claves; consentimientos y tratamiento de
datos personales (Ley N.° 29733). Debe documentar los límites de DPAPI/`safeStorage` frente a procesos que se ejecutan
con la misma cuenta de Windows: el cifrado tampoco es una garantía absoluta frente a quien controla el sistema operativo.

## Dependencias registradas desde la etapa 3

- **Etapa 5:** alcance `assigned` del docente (hoy `all`, solo con datos ficticios), matrícula, progreso individual
  (estado de ejercicios, notificaciones y paquetes por usuario), actividad propia del estudiante.
- **Etapa 7:** permisos `ai.*` y uso de la proyección para decidir qué datos puede recibir la IA.
- **Etapa 8:** interfaz de restauración de copias completas (la continuidad de la auditoría ya existe).
- **Etapa 9:** firma de código (Smart App Control), registro de equipos, y tratamiento ESPECÍFICO de conflictos de
  usuarios, credenciales y permisos (no «la última escritura gana»: no se pueden recuperar privilegios revocados).
