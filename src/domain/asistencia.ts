/**
 * El cálculo de la asistencia: pesos, denominador y tasas.
 *
 * El módulo vive en `supabase/functions/_shared/asistencia.ts` porque lo
 * comparten la app y la edge function generate-monthly-report, que es
 * precisamente el punto: antes cada una tenía su copia y se desincronizaron.
 * El por qué de esa ubicación está en docs/adr/0001.
 *
 * Aquí solo se reexporta. **No añadas nada más a este fichero**: si una regla
 * de asistencia no está en el módulo compartido, el informe no la va a aplicar.
 */

export * from "../../supabase/functions/_shared/asistencia.ts";
