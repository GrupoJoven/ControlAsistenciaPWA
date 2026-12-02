/**
 * Parchear las listas que App lleva en estado.
 *
 * Los 32 manejadores de escritura de App.tsx escribían a mano el mismo
 * `prev.map(x => x.id === id ? nuevo : x)` y el mismo `prev.filter(...)`. Es
 * poca cosa cada vez, pero repetida 32 veces es otra copia, y una copia en la
 * que es fácil equivocarse de dirección.
 */

/** Sustituye el elemento con el mismo id. Si no está, la lista no cambia. */
export const reemplazar = <T extends { id: string }>(
  lista: readonly T[],
  nuevo: T
): T[] => lista.map((x) => (x.id === nuevo.id ? nuevo : x));

/** Quita el elemento con ese id. */
export const quitar = <T extends { id: string }>(
  lista: readonly T[],
  id: string
): T[] => lista.filter((x) => x.id !== id);

/**
 * Sustituye el elemento que cumpla el predicado, y si no hay ninguno lo añade
 * al final. Para listas cuya clave no es un `id`: el histórico de asistencia
 * se indexa por fecha, o por tipo y evento.
 *
 * Los tres manejadores de asistencia hacían esto a mano, cada uno con su
 * filtro, y dos de ellos con un `filter` seguido de un `push` que además
 * cambiaba el orden de la lista. Aquí el elemento sustituido **se queda en su
 * sitio**, que es menos sorprendente; el orden del histórico no lo mira nadie
 * (las pantallas lo ordenan al pintar), así que no cambia nada visible.
 */
export const reemplazarDonde = <T>(
  lista: readonly T[],
  esElMismo: (elemento: T) => boolean,
  nuevo: T
): T[] => {
  const indice = lista.findIndex(esElMismo);

  if (indice < 0) return [...lista, nuevo];

  const copia = [...lista];
  copia[indice] = nuevo;

  return copia;
};
