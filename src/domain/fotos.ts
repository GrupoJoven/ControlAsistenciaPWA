/**
 * El bucket `media`: la carpeta y el nombre de fichero de cada foto, y el
 * borrado de una carpeta entera.
 *
 * El módulo vive en `supabase/functions/_shared/fotos.ts` porque lo comparten
 * la app y la edge function promote-academic-year, que borra las fotos de los
 * alumnos que se dan de baja. El por qué de esa ubicación está en
 * docs/adr/0001.
 *
 * Aquí solo se reexporta. **No añadas nada más a este fichero**: una regla de
 * las rutas que no esté en el módulo compartido es una ruta que el servidor
 * calcularía distinta, y entonces borraría la carpeta equivocada o ninguna.
 */

export * from "../../supabase/functions/_shared/fotos.ts";
