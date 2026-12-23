/**
 * La cola de las marcas de asistencia que se están guardando.
 *
 * Al pasar lista se toca deprisa, y dos cosas dependían de que la red
 * contestara en orden:
 *
 * - **lo que se ve.** La marca no cambiaba hasta que volvía la respuesta, así
 *   que con mala cobertura parecía que el toque no había entrado y se repetía.
 *   Ahora se pinta al momento.
 * - **lo que se guarda.** Dos toques seguidos sobre la misma casilla (no ->
 *   sí -> tarde) salían a la vez y podía quedar guardado el primero.
 *
 * Esto pone en fila las escrituras que comparten `clave` (una persona y un
 * día) y dice cuándo ha terminado la última, con lo último que la base de
 * datos ha **confirmado**. Quien llama pinta el toque antes de escribir y, al
 * vaciarse la fila, pinta lo confirmado: si todo ha ido bien es lo mismo que
 * ya se veía, y si ha fallado es la vuelta atrás. No hay dos caminos.
 *
 * No importa nada, así que se prueba sin navegador ni Supabase.
 */

export interface Confirmado<T> {
  /** Lo último guardado de verdad. Si no se ha guardado nada, lo que había. */
  valor: T;
}

export interface ColaDeMarcas<T> {
  /**
   * Pone una escritura en la fila de `clave`.
   *
   * `antes` es lo que había guardado, y solo se mira si la fila está vacía: a
   * mitad de una ráfaga lo que se ve en pantalla aún no está confirmado.
   *
   * `escribir` devuelve lo que ha quedado guardado, o `null` si ha fallado.
   *
   * Contesta `null` mientras queden escrituras detrás, y lo confirmado cuando
   * esta era la última.
   */
  (
    clave: string,
    antes: T,
    escribir: () => Promise<T | null>
  ): Promise<Confirmado<T> | null>;
}

export const crearColaDeMarcas = <T>(): ColaDeMarcas<T> => {
  const filas = new Map<
    string,
    { pendientes: number; confirmado: T; cola: Promise<unknown> }
  >();

  return async (clave, antes, escribir) => {
    const fila = filas.get(clave) ?? {
      pendientes: 0,
      confirmado: antes,
      cola: Promise.resolve(),
    };

    fila.pendientes += 1;
    filas.set(clave, fila);

    const turno = fila.cola.then(async () => {
      try {
        const guardado = await escribir();
        if (guardado !== null) fila.confirmado = guardado;
      } finally {
        fila.pendientes -= 1;
      }
    });

    // La fila sigue aunque esta escritura lance: el error es de quien la pidió.
    fila.cola = turno.catch(() => {});

    try {
      await turno;
    } finally {
      if (fila.pendientes === 0) filas.delete(clave);
    }

    return fila.pendientes === 0 ? { valor: fila.confirmado } : null;
  };
};
