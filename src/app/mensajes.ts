/**
 * Los errores que llegan de fuera, dichos para quien usa la app.
 *
 * Supabase y el navegador contestan en inglés y hablando de sí mismos
 * ("Invalid login credentials", "TypeError: Failed to fetch"). Aquí se
 * traduce lo que se sabe explicar: qué ha pasado y qué se puede hacer.
 *
 * No importa nada, así que se prueba.
 */

const SIN_CONEXION =
  "No se ha podido conectar. Comprueba la conexión a internet y vuelve a intentarlo.";

export const esFalloDeRed = (texto: string): boolean =>
  /failed to fetch|networkerror|network request failed|load failed|fetch failed|failed to send a request/i.test(
    texto
  );

/** Un error de escritura o de envío. Si no es de red, se deja como está. */
export const mensajeLegible = (error: unknown): string => {
  const texto = String((error as any)?.message ?? error ?? "");

  return esFalloDeRed(texto) ? SIN_CONEXION : texto;
};

/**
 * Un fallo de un servicio de fuera (Google Drive, el correo): qué no se ha
 * podido hacer y qué hacer ahora. El motivo técnico va a la consola.
 */
export const mensajeDeFallo = (que: string, error: unknown): string =>
  esFalloDeRed(String((error as any)?.message ?? error ?? ""))
    ? SIN_CONEXION
    : `${que} Vuelve a intentarlo y, si sigue fallando, avisa a quien mantiene la app.`;

/** Por qué no se ha podido entrar. */
export const mensajeDeAcceso = (error: {
  message?: string;
  code?: string;
  status?: number;
}): string => {
  const texto = error.message ?? "";

  if (error.code === "invalid_credentials" || /invalid login credentials/i.test(texto)) {
    return "El email o la contraseña no son correctos. Revísalos y vuelve a intentarlo.";
  }

  if (error.code === "email_not_confirmed" || /email not confirmed/i.test(texto)) {
    return "Esta cuenta todavía no está confirmada. Avisa a tu coordinador.";
  }

  if (error.status === 429 || /rate limit|too many requests/i.test(texto)) {
    return "Has hecho demasiados intentos seguidos. Espera unos minutos y vuelve a probar.";
  }

  if (error.status === 0 || esFalloDeRed(texto)) return SIN_CONEXION;

  return "No se ha podido entrar. Vuelve a intentarlo y, si sigue fallando, avisa a tu coordinador.";
};
