/**
 * El texto del aviso de ausencia a las familias. Vive en
 * `supabase/functions/_shared/aviso-de-ausencia.ts` porque lo comparten la app
 * y las edge functions que mandan el correo (ver docs/adr/0001).
 *
 * Aquí solo se reexporta: no añadas nada más a este fichero.
 */

export * from "../../supabase/functions/_shared/aviso-de-ausencia.ts";
