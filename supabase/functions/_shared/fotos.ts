/**
 * El bucket `media`: dónde va la foto de cada uno y cómo se borran.
 *
 * Vive aquí, en la carpeta del servidor, por lo mismo que `asistencia.ts`,
 * `curso.ts` e `informe.ts`: el CLI de Supabase no sube ficheros de fuera de
 * `supabase/`, así que la app importa de aquí y no al revés. El por qué está
 * en docs/adr/0001.
 *
 * Lo que había eran **cuatro copias** del mismo borrado y **tres** de la misma
 * subida:
 *
 * - `deleteStorageFolder` estaba en `components/CatechistManager.tsx` y en
 *   `components/StudentList.tsx` palabra por palabra, los mismos 891
 *   caracteres y los mismos comentarios.
 * - `deleteStudentFolder` es la cuarta, en `promote-academic-year`. Ya recibía
 *   su cliente como argumento, que es lo que hace que la misma función sirva a
 *   los dos runtimes.
 * - la subida estaba en `App.tsx`, `CatechistManager` y `StudentList`,
 *   distinguiéndose en la ruta, en la redacción del error y en la vista
 *   previa.
 *
 * Y un quinto sitio que no era copia de ninguno: `delete-user` borraba la
 * foto de un catequista por la ruta que tuviera apuntada la ficha y no por
 * su carpeta, así que un cambio de extensión le dejaba la vieja. Ahora llama
 * aquí también, y con eso los tres retratados tienen quien les vacíe la
 * carpeta.
 *
 * ## Las rutas se quedan EXACTAMENTE como estaban
 *
 * Son tres carpetas y **dos** nombres de fichero distintos: el alumno guarda
 * `photo.<ext>` y los otros dos `avatar.<ext>`. Unificarlos sería un renglón,
 * y dejaría huérfana toda foto ya subida: la ruta que guarda la tabla en
 * `photo_path` dejaría de corresponder con el objeto del bucket, y la pantalla
 * enseñaría un hueco. Así que no se tocan, y hay una prueba que los fija
 * carácter por carácter para que no los toque nadie por limpieza.
 *
 * ## `rutaDeSubida` no es `rutaDeFoto`
 *
 * Cuidado con el nombre: `censoMapeo`, `equipoMapeo` y `monitoresMapeo`
 * exportan cada uno un `rutaDeFoto(fila)`, que es otra cosa --la ruta que YA
 * está guardada en la fila--. Esto de aquí calcula la ruta de una foto nueva a
 * partir del nombre del fichero que se sube.
 *
 * ## El fallo que tenían las cuatro copias
 *
 * El bucle avanzaba el `offset` mientras iba **borrando** lo que listaba. Con
 * más de 100 objetos bajo un prefijo, al borrar los 100 primeros los demás
 * suben a la posición 0 y la petición siguiente pide desde la 100: se dejaba
 * sin borrar uno de cada dos lotes. Borrando no hay que avanzar nada, porque
 * lo que queda vuelve al principio.
 *
 * Nunca mordió: hoy hay uno o dos objetos por carpeta --una foto, y como
 * mucho la de otra extensión que dejó un cambio de formato--, así que una sola
 * página los cubre de sobra.
 */

/** El único bucket del proyecto. */
export const BUCKET = "media";

/** De quién es la foto. */
export type Retratado = "alumno" | "catequista" | "monitor";

/** Los tres, para recorrerlos. */
export const RETRATADOS: readonly Retratado[] = ["alumno", "catequista", "monitor"];

/**
 * La carpeta de cada uno. Son los nombres de las tablas, no los del dominio,
 * porque así se crearon y así están los ficheros en el bucket.
 */
export const CARPETAS: Record<Retratado, string> = {
  alumno: "students",
  catequista: "profiles",
  monitor: "monitors",
};

/**
 * El nombre del fichero, que **no** es el mismo para los tres. No hay ninguna
 * razón para que el alumno sea `photo` y los otros dos `avatar`: salió de que
 * cada pantalla se escribió por su lado. Se queda porque cambiarlo deja
 * huérfanas las fotos que ya están subidas.
 */
export const NOMBRES_DE_FICHERO: Record<Retratado, string> = {
  alumno: "photo",
  catequista: "avatar",
  monitor: "avatar",
};

/**
 * La extensión con la que se guarda, en minúsculas.
 *
 * Un fichero sin punto cuenta como `jpg`, que es lo que hacían las tres
 * copias: `(file.name.split(".").pop() || "jpg").toLowerCase()`. Ojo con que
 * `split(".").pop()` de "foto" devuelve "foto", no vacío, así que un nombre
 * sin extensión acaba siendo la extensión. Estaba así y se queda: el nombre lo
 * elige el fichero que suba el usuario y nadie lee esa extensión después.
 */
export const extensionDeFoto = (nombreDelFichero: string): string =>
  (nombreDelFichero.split(".").pop() || "jpg").toLowerCase();

/** La carpeta donde están todas las fotos de alguien. */
export const carpetaDeFotos = (de: Retratado, id: string): string =>
  `${CARPETAS[de]}/${id}`;

/** La ruta donde se guarda una foto nueva. */
export const rutaDeSubida = (
  de: Retratado,
  id: string,
  nombreDelFichero: string
): string =>
  `${carpetaDeFotos(de, id)}/${NOMBRES_DE_FICHERO[de]}.${extensionDeFoto(nombreDelFichero)}`;

/** Cuántos objetos se piden de una vez. */
export const POR_PAGINA = 100;

/**
 * Lo único que hace falta de un bucket para borrar una carpeta.
 *
 * Es lo que permite que esta función corra en los dos sitios: el navegador le
 * pasa `supabase.storage.from(BUCKET)` y la edge function
 * `admin.storage.from(BUCKET)`, y aquí no se importa ningún cliente.
 */
export interface AlmacenDeFotos {
  list: (
    prefijo: string,
    opciones: {
      limit: number;
      offset: number;
      sortBy: { column: string; order: string };
    }
  ) => Promise<{ data: { name?: string }[] | null; error: unknown }>;
  remove: (rutas: string[]) => Promise<{ error: unknown }>;
}

/**
 * Borra todos los objetos que haya bajo un prefijo y devuelve cuántos.
 *
 * En el Storage de Supabase no hay carpetas: hay que listar lo que empieza por
 * el prefijo e irlo borrando. Siempre se lista desde el principio, porque lo
 * de antes va desapareciendo (ver la cabecera).
 *
 * **Lanza**, como las cuatro copias que sustituye. Quien quiera un `Resultado`
 * lo envuelve: `src/app/fotos.ts` lo hace, y la edge function ya tenía su
 * `try` por cada alumno para que una foto rebelde no abortase una promoción ya
 * confirmada.
 */
export const borrarCarpetaDeFotos = async (
  almacen: AlmacenDeFotos,
  prefijo: string
): Promise<number> => {
  let borrados = 0;

  while (true) {
    const { data, error } = await almacen.list(prefijo, {
      limit: POR_PAGINA,
      offset: 0,
      sortBy: { column: "name", order: "asc" },
    });

    if (error) throw error;

    const items = data ?? [];

    if (items.length === 0) break;

    const rutas = items
      .filter((it) => !!it?.name)
      .map((it) => `${prefijo}/${it.name}`);

    // Sin esto, una página entera de objetos sin nombre daría una vuelta
    // infinita: no habría nada que borrar y la lista volvería igual. Antes no
    // podía pasar porque el `offset` avanzaba de todas formas, que era justo
    // el fallo. No se ha visto nunca; el Storage siempre da nombre.
    if (rutas.length === 0) break;

    const { error: fallo } = await almacen.remove(rutas);

    if (fallo) throw fallo;

    borrados += rutas.length;

    if (items.length < POR_PAGINA) break;
  }

  return borrados;
};
