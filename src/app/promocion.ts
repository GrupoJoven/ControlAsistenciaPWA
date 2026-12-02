/**
 * La promoción de curso: la tabla `academic_year_promotions`.
 *
 * Este módulo es el **único** del cliente que la toca, y el único que invoca
 * `promote-academic-year`. Antes eran dos trozos de `App.tsx` que no se
 * miraban entre sí: una consulta suelta dentro de `loadBaseData`, a 1.100
 * líneas de distancia del `invoke` que escribe lo que esa consulta lee.
 *
 * Como `monthly_reports`, **el cliente solo lee la tabla**: no hay política de
 * escritura, y la RPC que la escribe tiene revocado el permiso a
 * `authenticated`. Lo que sale de aquí es una lectura y una petición.
 *
 * El mapeo está en `promocionMapeo.ts`, que no importa nada y por eso se
 * prueba; ahí se cuenta qué es una promoción, cuáles son las tres claves que
 * devuelve la función y por qué hay dos juegos de nombres para lo mismo.
 *
 * ## El dueño de una función que escribe seis tablas ajenas
 *
 * `promote-academic-year` llama a `promote_academic_year()`, y esa función
 * borra `mass_services`, `incidents`, `student_attendance`, `students`,
 * `group_catechist` y `groups`, renombra `groups` y borra fotos del bucket.
 * Son seis tablas con dueño: ninguna otra edge function del proyecto escribe
 * tantas, y hasta esta tanda era la única que la regla de `duenosDeTablas`
 * excusaba por escrito, diciendo que no escribía ninguna.
 *
 * Es de este módulo porque **su tabla es el registro de la operación**: la
 * fila que la propia función inserta para dejar constancia, y la que el botón
 * lee para no repetirla. El dueño de una función es el módulo que es dueño de
 * lo que la función *es*, no uno por cada tabla que toca. Ver docs/adr/0002.
 *
 * ## Las reglas que NO están aquí
 *
 * Cuándo se puede promocionar (agosto, septiembre u octubre), quién puede
 * (solo el coordinador global) y que no se puede repetir: las tres las
 * comprueba quien las aplica --la función de Postgres y la edge function--, y
 * `GroupManager` las repite solo para apagar el botón. Es el ADR-0001.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario: devuelve `Resultado`.
 * - mirar si hay conexión: la puerta está en `App.tsx`, con las demás.
 * - recargar los datos. La promoción cambia grupos, alumnos y asistencia a la
 *   vez, y quien sabe recargar todo eso es `loadBaseData`.
 * - el ensayo. La función acepta `dryRun`, que calcula la promoción entera y
 *   la descarta; no lo llama nadie desde la app y sigue sin llamarlo.
 */

import { supabase } from "../lib/supabaseClient";
import { bien, mal, type Resultado } from "./resultado";
import { detalleDelError } from "./erroresDeFuncion";
import {
  anioDelCursoDestino,
  fechaDeLaPromocion,
  motivoDeLaPromocion,
  resumenDeLaPromocion,
} from "./promocionMapeo";
import type { ResumenDePromocion } from "./promocionMapeo";

export {
  CLAVES,
  anioDelCursoDestino,
  resumenDeLaPromocion,
} from "./promocionMapeo";
export type { ResumenDePromocion } from "./promocionMapeo";

/** La función que hace el trabajo. Es la única que escribe la tabla. */
const FUNCION = "promote-academic-year";


// ---------------------------------------------------------------------------
// Leer
// ---------------------------------------------------------------------------

/**
 * Cuándo se promocionó el curso que empezaría ahora, o `null` si no se ha
 * hecho.
 *
 * El año lo calcula el módulo, con la misma regla que la función de Postgres
 * (ver el mapeo): quien pregunta no tiene que saberla.
 *
 * **No lanza nunca.** La llamada va dentro de un `try` porque en `App.tsx`
 * salía en paralelo con otras veinte y había que envolverla para que un
 * rechazo suelto no reventara la carga; devolviendo `Resultado` eso ya no
 * hace falta.
 */
export const leerUltimaPromocion = async (): Promise<Resultado<string | null>> => {
  try {
    const { data, error } = await supabase
      .from("academic_year_promotions")
      .select("promoted_at")
      .eq("academic_year_start", anioDelCursoDestino())
      .maybeSingle();

    if (error) throw error;

    return bien(fechaDeLaPromocion(data));
  } catch (e: any) {
    return mal(e?.message ?? "No se pudo comprobar si el curso ya se promocionó.");
  }
};


// ---------------------------------------------------------------------------
// Pedir
// ---------------------------------------------------------------------------

/**
 * Promocionar el curso.
 *
 * Todo el trabajo lo hace la función, que a su vez delega en una función de
 * Postgres transaccional: desde aquí no se borra nada por cuenta propia. Lo
 * que vuelve son los tres recuentos que se le cuentan al usuario.
 *
 * Si viene mal, el motivo es el que da la función --"Solo el coordinador
 * global puede promocionar el curso", "Fuera de plazo", "El curso 26-27 ya se
 * promocionó el..."-- y no el "non-2xx status code" que era lo único que se
 * veía antes.
 */
export const promocionarCurso = async (): Promise<Resultado<ResumenDePromocion>> => {
  const { data, error } = await supabase.functions.invoke(FUNCION, { body: {} });

  if (error) return mal(motivoDeLaPromocion(await detalleDelError(error)));

  // Esto estaba y se queda, pero hoy no se alcanza: la función contesta sus
  // negativas con 403 y 400, y un código que no es 2xx llega por `error` con
  // `data` a nulo. Solo valdría si algún día contestara 200 con un error
  // dentro.
  const suyo = (data as { error?: unknown } | null)?.error;

  if (typeof suyo === "string" && suyo) return mal(suyo);

  return bien(resumenDeLaPromocion(data));
};
