/**
 * El texto del correo que avisa a una familia de que su hijo/a ha faltado hoy.
 *
 * Lo comparten las dos edge functions que lo mandan (`send-absence-email`, a
 * una familia, y `send-absence-emails-bulk`, a todas) y la app, que enseña en
 * la confirmación a qué ha faltado cada niño. Estaba escrito tres veces.
 *
 * No importa nada: se prueba con vitest (src/domain/avisoDeAusencia.test.ts).
 */

/**
 * A qué ha faltado, con su preposición para que encaje detrás de "no ha
 * asistido". `null` si no ha faltado a nada. Un día sin marcar llega aquí
 * como "absent": sin registrar es ausente.
 */
export const aQueHaFaltado = (catequesis: string, misa: string): string | null => {
  const faltaACatequesis = catequesis === "absent";
  const faltaAMisa = misa === "absent";

  if (faltaACatequesis && faltaAMisa) return "ni a catequesis ni a misa";
  if (faltaACatequesis) return "a catequesis";
  if (faltaAMisa) return "a misa";
  return null;
};

/**
 * Como lo manda la app: sin la "a" delante. Es lo que esperaba la versión
 * anterior de la función, y la app y la función no se publican a la vez.
 */
export const etiquetaParaEnviar = (faltas: string): string => faltas.replace(/^a /, "");

/** Lo contrario: vuelve a poner la preposición si no la trae. */
export const etiquetaRecibida = (etiqueta: string): string =>
  /^(ni )?a /.test(etiqueta) ? etiqueta : `a ${etiqueta}`;

export const textoDelAviso = (
  nombre: string,
  faltas: string,
  contacto: string
): string => `Estimados padres de ${nombre},
Queríamos informarles de que hoy su hijo/a no ha asistido ${faltas}.

Muchas gracias de antemano por su atención,

Un saludo.

Sus catequistas.

NOTA: NO RESPONDA ESTE CORREO ELECTRÓNICO. HA SIDO ENVIADO DE MANERA AUTOMÁTICA. PARA DUDAS O CONSULTAS, CONTACTE AL SIGUIENTE CORREO ELECTRÓNICO: ${contacto}`;
