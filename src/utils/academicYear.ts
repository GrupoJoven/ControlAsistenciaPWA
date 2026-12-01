/**
 * Curso académico: del 1 de septiembre al 31 de agosto del año siguiente.
 *
 * El módulo vive en `supabase/functions/_shared/curso.ts` porque lo necesitan
 * también las edge functions, y el CLI de Supabase no sube ficheros de fuera de
 * `supabase/functions/`. Está explicado en docs/adr/0001.
 *
 * Aquí solo se reexporta, para que la app importe la ruta de siempre y solo
 * este fichero conozca la ubicación de verdad. **No añadas nada más a este
 * fichero**: lo que sea del curso va al módulo compartido.
 */

export * from "../../supabase/functions/_shared/curso.ts";
