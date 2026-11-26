# Presentación de Puno MusicLab — versión de escritorio (26 nov 2026, 7:00)

Versión de demostración sobre lo terminado en las etapas 0–3. **Solo datos ficticios.**

## Antes de empezar (5 min antes)

1. Abrir una terminal en `D:\PUNO-MUSICLAB\desktop-visual` y ejecutar `npm run electron:preview`
   (compila y abre la app de escritorio en modo producción; no necesita Internet).
   - **No usar** `release\win-unpacked\Puno MusicLab.exe` en este equipo: Smart App Control de Windows lo bloquea
     porque aún no está firmado (firma de código = etapa 9).
2. La primera vez aparece **Configuración inicial**: crear la cuenta de Administrador (contraseña de 15+ caracteres).
   - **Guardar los códigos de recuperación** que muestra la app.
3. Opcional: desde **Administración**, crear una cuenta de Docente y otra de Estudiante para mostrar los roles.
4. Desconectar el Wi-Fi para demostrar que funciona sin Internet.

## Guion sugerido (10–15 min)

| # | Pantalla | Qué mostrar | Mensaje clave |
|---|---|---|---|
| 1 | Inicio de sesión | Entrar como Administrador | Seguridad local: contraseñas protegidas, bloqueo tras 5 intentos |
| 2 | Panel principal | Resumen general | Todo funciona sin Internet |
| 3 | Instrumentos | Charango, zampoña/siku | Instrumentos tradicionales de Puno |
| 4 | Cursos y Lecciones | Abrir un curso, ver lecciones | Contenido académico organizado |
| 5 | Aula de Música | Herramientas de práctica | Aprendizaje práctico |
| 6 | Cultura Musical | Sikuris y cultura de Puno | Identidad cultural |
| 7 | Estudiantes / Evaluaciones | Fichas y calificaciones (ficticias) | Gestión del docente |
| 8 | Biblioteca Multimedia | Materiales | Recursos del aula |
| 9 | Funcionamiento Offline | Estado sin conexión | Un equipo por aula, sin Internet |
| 10 | Administración | Usuarios y roles | Cada rol ve solo lo que le corresponde |
| 11 | Cerrar sesión → entrar como Estudiante | Menú reducido | Permisos por rol |

## Limitaciones conocidas (decirlas si preguntan)

- **Asistente IA:** en el escritorio muestra «no disponible»; se habilita en la etapa 7.
- **Grabaciones de audio:** se pueden hacer, pero no se guardan al cerrar la app (etapa 4).
- **Sincronización entre equipos y firma del instalador:** etapa 9.
- **Datos reales de estudiantes:** prohibidos hasta completar el cifrado SEC-1 (etapa 4).

## Próximos pasos (hoja de ruta)

4 Multimedia + cifrado (SEC-1) · 5 Núcleo académico · 6 Aprendizaje interactivo · 7 Asistente IA ·
8 Offline avanzado · 9 Sincronización y distribución.
