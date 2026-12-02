/**
 * Las dos reglas del informe mensual: qué guardado no es un informe, y con qué
 * etapa se guarda.
 *
 * El módulo vive en `supabase/functions/_shared/informe.ts` porque lo
 * comparten la app y la edge function generate-monthly-report, que es
 * precisamente el punto: las dos las tenía escritas cada una por su lado, y la
 * de la etapa ya no coincidía. El por qué de esa ubicación está en
 * docs/adr/0001.
 *
 * Aquí solo se reexporta. **No añadas nada más a este fichero**: si una regla
 * del informe no está en el módulo compartido, la función no la va a aplicar.
 */

export * from "../../supabase/functions/_shared/informe.ts";
