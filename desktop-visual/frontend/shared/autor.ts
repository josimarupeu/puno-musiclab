// Puno MusicLab · Autor: JYHH · 2026
// Datos de autoría del proyecto. Los usan la interfaz (barra de título e inicio de sesión) y el backend (registro de arranque).

export const AUTOR_JYHH = 'JYHH';
export const PROYECTO_JYHH = 'Puno MusicLab';
export const ANIO_JYHH = 2026;

/** Texto de autoría que se muestra en la aplicación. */
export function creditoJYHH(): string {
  return `Desarrollado por ${AUTOR_JYHH} · ${ANIO_JYHH}`;
}
