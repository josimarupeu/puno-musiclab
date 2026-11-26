# Líneas base actualizadas en la etapa 3

Solo se sustituyeron dos pantallas de Electron, por cambios autorizados y revisados visualmente:

| Pantalla | Motivo | Versión anterior |
|---|---|---|
| `24-administracion.png` | Cifras de cuentas reales, pestaña «Auditoría», actividad administrativa desde la auditoría (decisiones D y F) | `24-administracion.etapa2.png` |
| `25-configuracion.png` | Panel «Seguridad de la sesión» (decisión G) | `25-configuracion.etapa2.png` |

Las otras 23 pantallas (y las 25 del navegador) conservan la línea base de la etapa 2. Los únicos elementos nuevos
de esas pantallas (la cuenta de la sesión en la cabecera y la franja «Modo desarrollo» del navegador) se excluyen por
su rectángulo exacto medido en el DOM (`data-visual-change`); la prueba exige que estén presentes y que la zona
excluida no supere el 2,5 %. El umbral del resto de la pantalla sigue en 0,1 %.
