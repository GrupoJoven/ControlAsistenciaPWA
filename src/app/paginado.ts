/**
 * Pedir una tabla entera a Supabase, que corta en 1000 filas por consulta.
 *
 * Vivía en `loaders.ts`, de donde lo usaba solo la carga de asistencia. Está
 * aparte porque ahora lo usa `libroDeAsistencia.ts`, y si se quedara allí el
 * libro tendría que importar `loaders.ts` -- justo el módulo que queda por
 * desmontar. Es infraestructura: recibe el nombre de la tabla como texto y no
 * sabe de ninguna en particular.
 */

import { supabase } from "../lib/supabaseClient";


// ---------------------------------------------------------------------------
// Paginación de tablas grandes
//
// Supabase corta en 1000 filas por consulta, así que el histórico completo hay
// que pedirlo a trozos. Los trozos van EN PARALELO, no en cadena: cada `OFFSET`
// es más caro que el anterior porque Postgres recorre y descarta las filas que
// salta, de modo que en serie el coste crecía con la tabla (medido: 296, 499,
// 714, 1015 y 1744 ms para cinco páginas de los mismos 7 KB).
//
// Las páginas se piden a lotes, sin preguntar antes cuántas hay. Pedir el total
// con `count: "exact"` obligaba a Postgres a un COUNT(*) sobre todo el conjunto
// y, al ir en la misma petición que la primera página, convertía esa página en
// una barrera: las demás no salían hasta que terminaba (medido: 296 ms sin el
// total, 1346-1668 ms con él). Sale más barato pedir alguna página de más, que
// vuelve vacía, que preguntar cuántas son.
//
// La primera página va sola y hace de sonda: si vuelve a medias, la tabla cabía
// en una petición y no se pide nada más. Es lo que mantiene en un solo viaje a
// las tablas pequeñas, que son la mayoría.
//
// Si viene llena se abre el abanico, pero POCO A POCO: 2 páginas, luego 4,
// luego 8. Un lote fijo y ancho se medía fatal con una tabla acotada a un
// curso, que son una o dos páginas: pedía cinco y cuatro volvían vacías, y no
// salían gratis porque un OFFSET alto obliga a Postgres a recorrer y descartar
// filas igualmente (medido: ~1,2 s cada página vacía). Creciendo, el caso
// normal son 3 peticiones en 2 viajes, y el histórico completo sigue
// resolviéndose en 3 viajes.
// ---------------------------------------------------------------------------
const PAGINAS_POR_LOTE_INICIAL = 2;
const PAGINAS_POR_LOTE_MAXIMO = 8;

export const cargarTodasLasFilas = async (
  table: string,
  columns: string,
  orderBy: string[],
  /** Filtros a aplicar a cada página, p. ej. acotar por fechas de un curso. */
  acotar?: (query: any) => any,
  pageSize = 1000
): Promise<any[]> => {
  const pagina = async (from: number) => {
    let query = supabase.from(table).select(columns);

    if (acotar) query = acotar(query);

    for (const col of orderBy) query = query.order(col, { ascending: true });

    const { data, error } = await query.range(from, from + pageSize - 1);

    if (error) throw error;

    return data ?? [];
  };

  const primera = await pagina(0);

  if (primera.length < pageSize) return primera;

  const todas: any[] = [...primera];
  let desde = pageSize;
  let paginasPorLote = PAGINAS_POR_LOTE_INICIAL;

  while (true) {
    const inicios: number[] = [];

    for (let i = 0; i < paginasPorLote; i++) inicios.push(desde + i * pageSize);

    const lote = await Promise.all(inicios.map(pagina));

    // Se recorre el lote en orden de página para no romper el orden global por
    // el que se ha pedido, del que depende el histórico.
    for (const paginaDelLote of lote) todas.push(...paginaDelLote);

    // Las páginas son rangos contiguos: si la última del lote no viene llena,
    // no hay nada más allá.
    if (lote[lote.length - 1].length < pageSize) return todas;

    desde += paginasPorLote * pageSize;
    paginasPorLote = Math.min(paginasPorLote * 2, PAGINAS_POR_LOTE_MAXIMO);
  }
};
