/**
 * Los servicios de misa: la tabla `mass_services`.
 *
 * Este módulo es el **único** del cliente que la toca. Antes eran seis
 * consultas en **dos pantallas que no sabían la una de la otra**:
 * `ServicesManagement` (la rejilla del grupo) y `StudentList` (la ficha del
 * alumno) tenían cada una su lectura, su alta y su baja, y eran el mismo
 * código escrito dos veces, con el mismo texto de aviso y la tabla de los
 * tres tipos copiada con sus colores.
 *
 * Es el mismo caso que abrió el ADR-0002 con `students`: dos escritores de
 * una tabla, sin nadie que garantice que siguen de acuerdo.
 *
 * El mapeo está en `serviciosDeMisaMapeo.ts`, que no importa nada y por eso
 * se prueba; ahí se cuenta qué significa una fila y por qué los nombres que
 * había ("hoy") no decían la verdad.
 *
 * ## La regla que NO está aquí
 *
 * Quién puede marcar el servicio de quién vive en SQL
 * (`mass_services_modify_own_or_coordinator`, que pregunta por
 * `can_access_student()`): el coordinador a cualquiera, y un catequista a los
 * alumnos de sus grupos. Es el ADR-0001. Aquí no se filtra nada; la RLS
 * devuelve y acepta lo que toca.
 *
 * Ojo: la versión viva de esa política es la de `supabase/sql/stages.sql`, no
 * la de `supabase/dump/db_dump.json`, que se exportó antes de ejecutarlo.
 *
 * ## Lo que este módulo NO arregla
 *
 * **Poner o quitar se decide con el estado local, no con la tabla.** Las dos
 * pantallas miran su propio conjunto para saber si insertan o borran, así que
 * dos pestañas abiertas pueden pelearse: la que va detrás intenta insertar lo
 * que ya está (y la clave lo rechaza) o borrar lo que ya no está (y borra
 * cero filas sin enterarse). Era así y sigue igual; arreglarlo es un `upsert`
 * o un `delete` que mire cuántas filas se fueron, y es otra decisión. Es lo
 * mismo que le pasa a `marcarCasilla` en el libro de asistencia.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario: devuelve `Resultado`.
 * - mirar si hay conexión: la puerta está en cada pantalla, que además vacía
 *   lo que tenga pintado.
 * - pintar la casilla antes de guardar ni devolverla si falla: ese estado es
 *   de cada pantalla, y las dos lo guardan con una forma distinta (un mapa la
 *   rejilla, un conjunto la ficha). Lo que sí es común es **qué conjunto
 *   queda**, y eso es `conjuntoTrasAlternar`, en el mapeo.
 */

import { supabase } from "../lib/supabaseClient";
import { bien, mal, type Resultado } from "./resultado";
import {
  COLUMNAS,
  filaDeServicio,
  serviciosPorAlumno,
} from "./serviciosDeMisaMapeo";
import type {
  FilaDeServicio,
  ServiciosPorAlumno,
  TipoDeServicio,
} from "./serviciosDeMisaMapeo";

export {
  NOMBRES,
  TIPOS,
  conjuntoTrasAlternar,
  serviciosDe,
} from "./serviciosDeMisaMapeo";
export type {
  ServiciosPorAlumno,
  TipoDeServicio,
} from "./serviciosDeMisaMapeo";


// ---------------------------------------------------------------------------
// Leer
// ---------------------------------------------------------------------------

/**
 * Los servicios de unos alumnos. La ficha pregunta por uno y la rejilla por
 * los de un grupo; es la misma consulta.
 *
 * Con la lista vacía no se pregunta nada: devuelve el mapa vacío sin ir a
 * Supabase, que es lo que hacían las dos pantallas con sus guardas.
 */
export const leerServicios = async (
  idsDeAlumnos: readonly string[]
): Promise<Resultado<ServiciosPorAlumno>> => {
  if (idsDeAlumnos.length === 0) return bien(new Map());

  const { data, error } = await supabase
    .from("mass_services")
    .select(COLUMNAS)
    .in("student_id", [...idsDeAlumnos]);

  if (error) return mal(error.message || "Error cargando servicios");

  return bien(
    serviciosPorAlumno((data ?? []) as FilaDeServicio[], idsDeAlumnos)
  );
};


// ---------------------------------------------------------------------------
// Escribir
// ---------------------------------------------------------------------------

/**
 * Dar un servicio por hecho (`puesto`) o quitarlo.
 *
 * Una fila es "lo ha hecho" y no tiene fecha, así que quitarlo es borrarla.
 * Ver en la cabecera por qué `puesto` lo decide quien llama y lo que eso
 * implica con dos pestañas abiertas.
 */
export const fijarServicio = async (
  alumnoId: string,
  tipo: TipoDeServicio,
  puesto: boolean
): Promise<Resultado<TipoDeServicio>> => {
  if (puesto) {
    const { error } = await supabase
      .from("mass_services")
      .insert(filaDeServicio(alumnoId, tipo));

    if (error) return mal(error.message || "Error guardando servicio");

    return bien(tipo);
  }

  const { error } = await supabase
    .from("mass_services")
    .delete()
    .eq("student_id", alumnoId)
    .eq("service_type", tipo);

  if (error) return mal(error.message || "Error guardando servicio");

  return bien(tipo);
};
