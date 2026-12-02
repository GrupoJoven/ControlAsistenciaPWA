/**
 * El motivo de verdad por el que ha fallado una edge function.
 *
 * Esto no es de ninguna tabla, y por eso tiene su propio fichero. Vivía
 * dentro de `equipoMapeo.ts`, porque nació para las tres funciones del
 * equipo (`create-catechist`, `delete-user`, `reset-password`); al llegar
 * `avisos.ts` con `send-push-notifications` dejó de ser del equipo. Es lo
 * mismo que le pasó a `paginado.ts`: una cosa pequeña que usan varios y que
 * no es de nadie en concreto.
 *
 * No importa nada, así que se prueba. Y `equipoMapeo.ts` sigue sin importar
 * nada porque esto tampoco lo hace.
 */

/**
 * Lo que se le puede sacar al error de un `functions.invoke`.
 *
 * `functions.invoke` no da el motivo: deja un `FunctionsHttpError` cuyo
 * `message` es siempre "non-2xx status code", y el motivo de verdad está en el
 * cuerpo de la respuesta, que hay que leer aparte. Los tres sitios que llaman
 * a `create-catechist` lo leían cada uno a su manera -- uno con `.text()`, los
 * otros dos con `.clone().json()` -- y los dos primeros se quedaban sin cuerpo
 * si el otro lo había leído ya.
 *
 * Esto lo lee **una vez** y devuelve las tres cosas, para que cada aviso siga
 * diciendo lo que decía:
 *
 * - `texto`: el cuerpo tal cual, o `null` si no había nada que leer;
 * - `razon`: el campo `error` del JSON, que es lo que estas funciones
 *   devuelven cuando fallan;
 * - `detalle`: el campo `detail` del JSON, el técnico. Solo lo manda
 *   `generate-monthly-report`, y solo el informe lo enseña;
 * - `fallo`: por qué no se pudo leer, si no se pudo.
 */
export interface DetalleDelError {
  texto: string | null;
  razon: string | null;
  detalle: string | null;
  fallo: string | null;
}

export const detalleDelError = async (
  error: unknown
): Promise<DetalleDelError> => {
  const contexto = (error as { context?: unknown } | null)?.context;

  if (!(contexto instanceof Response)) {
    return { texto: null, razon: null, detalle: null, fallo: null };
  }

  let texto: string | null = null;

  try {
    // `clone()` porque quien reciba el error después puede querer leerlo:
    // un cuerpo solo se lee una vez.
    texto = await contexto.clone().text();
  } catch (e) {
    return { texto: null, razon: null, detalle: null, fallo: String(e) };
  }

  let razon: string | null = null;
  let detalle: string | null = null;

  try {
    const cuerpo = JSON.parse(texto ?? "") as {
      error?: unknown;
      detail?: unknown;
    } | null;

    const suyo = cuerpo?.error;
    const suDetalle = cuerpo?.detail;

    if (typeof suyo === "string" && suyo) razon = suyo;
    if (typeof suDetalle === "string" && suDetalle) detalle = suDetalle;
  } catch {
    // No era JSON. `texto` sigue valiendo.
  }

  return { texto: texto || null, razon, detalle, fallo: null };
};


/**
 * El aviso de que una edge function ha fallado: el prefijo de quien llama y lo
 * que se le haya podido sacar a la respuesta.
 *
 * Los tres sitios lo armaban distinto. Dos decían `: <razón>` y el tercero
 * `| body: <json crudo>` precedido de `res.error.name - res.error.message`,
 * que siempre es "FunctionsHttpError - non-2xx status code" y no dice nada.
 * Esta regla se queda con todo lo que informaba de los tres, por orden: la
 * razón que da la función, el cuerpo entero si no era JSON, y por qué no se
 * pudo leer si no se pudo.
 *
 * No mira `detalle` a propósito: ninguna de las cinco llamadas del equipo y de
 * los avisos lo enseñaba. El informe sí lo enseña, y por eso arma su frase en
 * `informes.ts` en vez de pedirla aquí.
 */
export const mensajeDeError = (
  prefijo: string,
  detalle: DetalleDelError
): string => {
  if (detalle.razon) return `${prefijo}: ${detalle.razon}`;
  if (detalle.texto) return `${prefijo} | body: ${detalle.texto}`;
  if (detalle.fallo) return `${prefijo} | (no pude leer body: ${detalle.fallo})`;

  return prefijo;
};


/**
 * El motivo, ya en una frase, para enseñar o para registrar.
 *
 * Era un helper privado de `equipo.ts`. Lo usa también `avisos.ts`, que es
 * el dueño de `send-push-notifications`, así que ha subido aquí con los dos
 * trozos de los que se compone.
 *
 * `functions.invoke` no da el motivo: su `message` es siempre "non-2xx status
 * code", y el motivo de verdad está en el cuerpo de la respuesta. Los tres
 * sitios que llamaban a `create-catechist` lo leían cada uno a su manera, y
 * los de `delete-user` y `reset-password` no lo leían: enseñaban "non-2xx
 * status code", que no dice nada. Ahora las cinco llamadas enseñan la razón
 * que da la función -- "Prohibido: solo coordinator", "No puedes eliminar tu
 * propio usuario" -- y solo caen en el mensaje genérico si no hay cuerpo que
 * leer.
 */
export const motivoDelFallo = async (prefijo: string, error: unknown): Promise<string> => {
  const detalle = await detalleDelError(error);

  if (detalle.razon || detalle.texto || detalle.fallo) {
    return mensajeDeError(prefijo, detalle);
  }

  const generico = (error as { message?: unknown } | null)?.message;

  return `${prefijo}: ${typeof generico === "string" ? generico : "unknown"}`;
};
