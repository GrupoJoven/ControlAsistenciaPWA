/**
 * A qué familias se ha avisado hoy desde este dispositivo, y a qué hora.
 *
 * Sirve para no mandar dos veces el mismo correo sin querer. No es un
 * registro: si otra persona avisa desde su móvil, aquí no se sabe, y por eso
 * la pantalla dice "desde este dispositivo". Solo se guardan los
 * identificadores y la hora, y se olvidan al cambiar de día.
 */

const CLAVE = "avisos_de_ausencia_enviados";

export type AvisosDelDia = Record<string, string>;

type Guardado = { dia: string; horas: AvisosDelDia };

export const leerAvisos = (dia: string): AvisosDelDia => {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as Guardado | null;
    return guardado?.dia === dia ? guardado.horas : {};
  } catch {
    return {};
  }
};

/** Apunta los que acaban de salir y devuelve cómo queda el día. */
export const apuntarAvisos = (
  dia: string,
  ids: readonly string[],
  ahora: Date = new Date()
): AvisosDelDia => {
  const horas = { ...leerAvisos(dia) };

  for (const id of ids) horas[id] = ahora.toISOString();

  try {
    localStorage.setItem(CLAVE, JSON.stringify({ dia, horas } satisfies Guardado));
  } catch {
    // Sin localStorage el aviso vale para esta pantalla y ya está.
  }

  return horas;
};

export const horaDelAviso = (iso: string): string =>
  new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
