/**
 * Las dos reglas del informe mensual que comparten la app y la edge function.
 *
 * Vive aquí, en la carpeta del servidor, por lo mismo que `asistencia.ts` y
 * `curso.ts`: el CLI de Supabase no sube ficheros de fuera de `supabase/`, así
 * que la app importa de aquí y no al revés. El por qué está en docs/adr/0001.
 *
 * Aquí hay dos reglas, y las dos estaban duplicadas a mano:
 *
 * 1. **Qué guardado no es un informe.** `isFailedReportPayload` estaba escrita
 *    palabra por palabra en `components/Reports.tsx` y en
 *    `generate-monthly-report/index.ts`, con un comentario en cada copia que
 *    decía «tiene que coincidir con la otra». Coincidían.
 *
 * 2. **Con qué etapa se guarda y se busca el informe.** Esta NO coincidía. La
 *    función acota la etapa de quien pide a coordinador de preconfirmación o
 *    confirmación antes de usarla; la pantalla usaba `currentUser.stage` tal
 *    cual. Para un coordinador de comunión la pantalla buscaba filas con
 *    `stage = 'communion'`, que la función nunca escribe. No se veía porque la
 *    RLS (`coordinator_stage()`) tampoco se las deja leer, así que el
 *    resultado visible era el mismo por otro camino. La pantalla adopta ahora
 *    la fórmula de la función, que es la que decide lo que se guarda.
 *
 * `stage` es parte de la clave única de `monthly_reports`
 * (`scope, scope_id, month, stage, report_type`): equivocarla no da error, da
 * «no hay informe este mes».
 *
 * ## Lo que NO está aquí
 *
 * **Quién puede pedir un informe.** Eso lo decide la función con la clave de
 * servicio, y la RLS para leerlo. Es el ADR-0001: la regla vive donde se
 * aplica. En particular, el 403 de «comunión y postcomunión no generan
 * informes» se queda en la función.
 */

/** Las dos etapas que tienen catequesis, y por tanto informe. */
export type EtapaDeCatequesis = "preconfirmation" | "confirmation";

/** La etapa con la que se guarda un informe. `all` es «no es de una etapa». */
export type EtapaDelInforme = EtapaDeCatequesis | "all";

/** Los tres alcances de un informe. */
export type AlcanceDelInforme = "group" | "all_students" | "all_catechists";

/**
 * Un informe guardado que en realidad es un fallo de la IA.
 *
 * Las versiones antiguas de `generate-monthly-report` guardaban el error de
 * Gemini en el `payload` como si fuera el informe del mes. Eso bloqueaba la
 * generación hasta el mes siguiente sin que hubiera informe, que es lo que
 * limpia `supabase/sql/limpiar_informes_fallidos.sql`.
 *
 * Un `payload` que no es un objeto, o que trae `error: true`, o cuyo `summary`
 * está vacío o empieza por las marcas que dejaban esas versiones, no cuenta
 * como informe: no se enseña y no bloquea el mes.
 */
export const esFalloDeLaIA = (payload: unknown): boolean => {
  if (!payload || typeof payload !== "object") return true;

  const suyo = payload as { error?: unknown; summary?: unknown };

  if (suyo.error === true) return true;

  const resumen = typeof suyo.summary === "string" ? suyo.summary.trim() : "";

  if (!resumen) return true;

  // Marcas que dejaban las versiones anteriores de la función.
  return (
    /^error gemini\b/i.test(resumen) ||
    /^no se pudo (contactar|parsear)/i.test(resumen)
  );
};

/**
 * La etapa de quien pide el informe, a efectos de informe.
 *
 * Solo un coordinador de una de las dos etapas de catequesis tiene etapa aquí.
 * Un catequista no, aunque su perfil tenga una: sus informes son de grupo, y
 * los de grupo no llevan etapa. Uno de camino, igual que un catequista. Un coordinador global tampoco, porque sus
 * informes son de las dos etapas.
 */
export const etapaDelCoordinador = (
  quien: { role?: string | null; stage?: string | null } | null | undefined
): EtapaDeCatequesis | null => {
  if (quien?.role !== "coordinator") return null;

  const etapa = quien?.stage;

  return etapa === "preconfirmation" || etapa === "confirmation" ? etapa : null;
};

/**
 * Con qué etapa se guarda --y se busca-- el informe de un alcance.
 *
 * Los de grupo llevan `all` porque el grupo ya es de una etapa concreta. Los
 * de «todos los niños» y «equipo» de un coordinador de etapa son solo de su
 * etapa y la llevan; los del coordinador global, `all`.
 */
export const etapaDelInforme = (
  alcance: AlcanceDelInforme,
  etapa: EtapaDeCatequesis | null
): EtapaDelInforme => (alcance === "group" ? "all" : (etapa ?? "all"));
