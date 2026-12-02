/**
 * Lo que solo pasa en el navegador cuando se sube una foto: si el fichero
 * vale, y qué se le dice al usuario si no.
 *
 * Este fichero no importa nada que hable con Supabase, y por eso se prueba.
 * `fotos.ts`, que es el dueño del bucket, sí.
 *
 * Las rutas NO están aquí: están en `supabase/functions/_shared/fotos.ts`,
 * porque la edge function de la promoción calcula la misma carpeta para
 * borrarla. Aquí solo queda lo que es del navegador y no tiene sentido en el
 * servidor: un `File` elegido en un `<input>` y la frase que se le enseña a
 * quien lo ha elegido.
 *
 * ## Las dos comprobaciones, que estaban tres veces
 *
 * «Es una imagen» y «no pasa de 2MB» estaban escritas en `App.tsx`, en
 * `CatechistManager` y en `StudentList`, con los mismos dos textos. Son del
 * cliente y solo del cliente: **no las aplica nadie más**. El bucket acepta
 * cualquier cosa que le mande un usuario identificado, así que esto no es una
 * regla de seguridad, es una cortesía para que no se suba un vídeo por error.
 * Quien quiera saltársela puede. Es el ADR-0001 al revés: una regla que vive
 * donde se aplica, y aquí se aplica en la pantalla porque no se aplica en
 * ningún otro sitio.
 *
 * ## Las dos redacciones que había
 *
 * `App.tsx` decía «Error subiendo la imagen: » y los dos componentes «Error
 * subiendo imagen: ». Se queda la primera, que es la que está bien escrita.
 * Es el único texto que cambia de esta tanda.
 */

/** El límite de tamaño, tal cual estaba: `2 * 1024 * 1024`. */
export const MAXIMO_BYTES = 2 * 1024 * 1024;

/** Los dos avisos, literales. */
export const NO_ES_IMAGEN = "El archivo debe ser una imagen.";
export const DEMASIADO_GRANDE = "La imagen no puede superar 2MB.";

/** Lo que encabeza el fallo de una subida. */
export const MOTIVO_SUBIDA = "Error subiendo la imagen: ";

/** Lo que se decía cuando el borrado lanzaba sin mensaje. */
export const MOTIVO_BORRADO = "Error eliminando foto";

/**
 * Lo que se mira de un fichero elegido.
 *
 * Es un trozo de `File`, no `File`: así esto se prueba con un objeto normal,
 * sin montar un fichero de verdad.
 */
export interface FicheroElegido {
  name: string;
  type: string;
  size: number;
}

/**
 * Por qué no se puede subir este fichero, o `null` si se puede.
 *
 * El orden importa y es el que había: primero si es una imagen y después el
 * tamaño. Un vídeo de 10MB se queja de no ser una imagen, no de ser grande.
 */
export const problemaDelFichero = (fichero: FicheroElegido): string | null => {
  if (!fichero.type.startsWith("image/")) return NO_ES_IMAGEN;

  if (fichero.size > MAXIMO_BYTES) return DEMASIADO_GRANDE;

  return null;
};

/**
 * Por qué no se ha subido la foto.
 *
 * Lo que había era `alert("Error subiendo la imagen: " + upErr.message)`, que
 * con un error sin mensaje enseñaba «...: undefined». Ahora dice algo.
 */
export const motivoDeLaSubida = (mensaje?: string | null): string =>
  MOTIVO_SUBIDA + (mensaje || "no se ha podido subir.");

/**
 * Por qué no se ha borrado la foto.
 *
 * Copia de lo que hacía el `catch` de los dos componentes:
 * `e?.message ?? "Error eliminando foto"`. Un mensaje vacío también cae en la
 * frase de reserva, que es lo único que cambia: antes enseñaba un aviso en
 * blanco.
 */
export const motivoDelBorrado = (fallo: unknown): string => {
  const mensaje = (fallo as { message?: unknown } | null)?.message;

  return typeof mensaje === "string" && mensaje ? mensaje : MOTIVO_BORRADO;
};
