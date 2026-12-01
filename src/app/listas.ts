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
