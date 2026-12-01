/**
 * Lo que devuelve una escritura: salió, con lo que ha quedado guardado, o no
 * salió, con el motivo.
 *
 * Los módulos de datos **no avisan al usuario**. Devuelven esto, y es App
 * quien lo enseña por un solo sitio (`escribir`). Dos razones:
 *
 * - un `alert` dentro del módulo lo vuelve imposible de probar fuera del
 *   navegador;
 * - hasta diciembre de 2026 los 32 manejadores de escritura de App.tsx no se
 *   ponían de acuerdo: unos devolvían `void` y otros `Promise<boolean>`, así
 *   que quien llamaba no siempre podía saber si había funcionado.
 *
 * ## Los `?: undefined` no sobran
 *
 * Lo natural sería escribir la unión sin ellos:
 *
 *     | { ok: true; valor: T }
 *     | { ok: false; error: string }
 *
 * y no compila en este proyecto. `tsconfig.json` no tiene `strict`, y sin
 * `strictNullChecks` TypeScript **no estrecha** una unión discriminada cuando
 * el miembro es genérico: dentro de `if (!r.ok)`, `r.error` da
 * «Property 'error' does not exist on type 'Resultado<T>'».
 *
 * Declarando las dos propiedades en las dos ramas, cada una está siempre
 * accesible y no hace falta que estreche nada. Comprobado que compila con
 * `strict` y sin él, así que esto no estorba el día que se active.
 */
export type Resultado<T> =
  | { readonly ok: true; readonly valor: T; readonly error?: undefined }
  | { readonly ok: false; readonly valor?: undefined; readonly error: string };

export const bien = <T,>(valor: T): Resultado<T> => ({ ok: true, valor });

export const mal = (error: string): Resultado<never> => ({ ok: false, error });
