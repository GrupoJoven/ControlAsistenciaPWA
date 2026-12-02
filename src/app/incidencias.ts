/**
 * Las incidencias: la tabla `incidents`.
 *
 * Este módulo es el **único** del cliente que la toca. Antes eran tres
 * consultas sueltas dentro de `IncidentsManager`, que es también la única
 * pantalla que la usaba: aquí no había dos escritores, como en `students` o
 * en `mass_services`. Lo que había era una pantalla de 866 líneas con la
 * consulta, la caché, el reparto de destinatarios y cuatro llamadas a una
 * edge function metidos entre el formulario y el modal.
 *
 * El mapeo está en `incidenciasMapeo.ts`, que no importa nada y por eso se
 * prueba; ahí se cuenta qué es una incidencia, qué decide el trigger y por
 * qué la regla de quién puede borrar no la garantiza nadie.
 *
 * Mandar el aviso no es de este módulo: es una edge function y no la tabla.
 * De eso es dueño `avisos.ts`. Lo que sí sale de aquí es **a quién** y **con
 * qué palabras**, que es `avisosDeAlta` y `avisosDeBaja` en el mapeo.
 *
 * ## La regla que NO está aquí
 *
 * Quién ve, escribe y borra la incidencia de quién vive en SQL, en las cuatro
 * políticas de `incidents`, colgadas de `can_access_student()`. Es el
 * ADR-0001. Aquí no se filtra por permiso: la RLS devuelve y acepta lo que
 * toca. Los filtros de esta lectura son los del formulario -- grupo, alumno,
 * catequista --, que es otra cosa.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario: devuelve `Resultado`.
 * - mirar si hay conexión: la puerta está en la pantalla, que además es la
 *   que decide los textos.
 * - saber qué alumnos hay. El censo es de `censo.ts` y lo tiene App en
 *   memoria, así que los ids de los alumnos del grupo llegan de fuera.
 */

import { supabase } from "../lib/supabaseClient";
import { getOfflineData, saveOfflineData } from "../utils/offlineStorage";
import { bien, mal, type Resultado } from "./resultado";
import { COLUMNAS, claveEnCache, filaDeAlta } from "./incidenciasMapeo";
import type {
  DatosDeIncidencia,
  FilaDeIncidencia,
  FiltroDeIncidencias,
} from "./incidenciasMapeo";

export {
  avisosDeAlta,
  avisosDeBaja,
  fechaParaAviso,
  grupoDeLaFila,
  nombreDelAlumno,
  puedeBorrar,
  quienBorra,
  soloElDia,
} from "./incidenciasMapeo";
export type {
  Aviso,
  DatosDeIncidencia,
  FilaDeIncidencia,
  FiltroDeIncidencias,
  Reparto,
} from "./incidenciasMapeo";


/** Como mucho se traen estas. Era el `limit(500)` de la pantalla. */
const TOPE = 500;


// ---------------------------------------------------------------------------
// Leer
// ---------------------------------------------------------------------------

/**
 * Lo que ha quedado para pintar, y de dónde ha salido.
 *
 * `deLaCache` existe porque la pantalla tiene tres textos y no dos: ha ido
 * bien, ha fallado pero había copia guardada, o ha fallado y no hay nada. El
 * módulo no escribe esos textos; solo dice cuál de los tres casos es.
 */
export interface LecturaDeIncidencias {
  filas: FilaDeIncidencia[];
  deLaCache: boolean;
}

/**
 * Las incidencias que piden los filtros, de la más reciente a la más antigua.
 *
 * `idsDelGrupo` son los alumnos del grupo filtrado, que los sabe App. Solo se
 * usan cuando hay grupo y no hay alumno concreto: con un alumno elegido el
 * filtro ya es más fino, y sin grupo no hay nada que acotar. Si el grupo no
 * tiene alumnos no se pregunta nada y se guarda la lista vacía, que es lo que
 * hacía la pantalla.
 *
 * Cada combinación de filtros guarda su propia copia; ver `claveEnCache`.
 */
export const leerIncidencias = async (
  filtro: FiltroDeIncidencias,
  idsDelGrupo: readonly string[]
): Promise<Resultado<LecturaDeIncidencias>> => {
  const clave = claveEnCache(filtro);

  // Todo va dentro del `try` a propósito, como estaba: si lo que falla es
  // guardar la copia y no la consulta, también se mira lo que hubiera
  // guardado antes. Es lo único que puede dar algo que pintar.
  try {
    if (filtro.grupoId && !filtro.alumnoId && idsDelGrupo.length === 0) {
      await saveOfflineData(clave, []);
      return bien({ filas: [], deLaCache: false });
    }

    let consulta = supabase.from("incidents").select(COLUMNAS);

    if (filtro.alumnoId) consulta = consulta.eq("student_id", filtro.alumnoId);
    if (filtro.perfilId) consulta = consulta.eq("profile_id", filtro.perfilId);

    if (filtro.grupoId && !filtro.alumnoId) {
      consulta = consulta.in("student_id", [...idsDelGrupo]);
    }

    const { data, error } = await consulta
      .order("incident_date", { ascending: false })
      .order("registration_date", { ascending: false })
      .limit(TOPE);

    if (error) throw error;

    const filas = (data ?? []) as unknown as FilaDeIncidencia[];

    await saveOfflineData(clave, filas);

    return bien({ filas, deLaCache: false });
  } catch (e: any) {
    console.warn("No se pudieron cargar las incidencias desde Supabase", e);

    const guardado = await getOfflineData<FilaDeIncidencia[]>(clave);
    const deLaCache = guardado?.data ?? [];

    if (deLaCache.length > 0) return bien({ filas: deLaCache, deLaCache: true });

    return mal(e?.message ?? "No se pudieron cargar las incidencias.");
  }
};


// ---------------------------------------------------------------------------
// Escribir
// ---------------------------------------------------------------------------

/**
 * Apuntar una incidencia.
 *
 * `profile_id` y `registration_date` los decide el servidor (ver el mapeo),
 * así que lo que se devuelve no es la fila guardada: es lo que se pidió. Si
 * algún día hace falta la fila de verdad, esto lleva un `.select().single()`.
 */
export const crearIncidencia = async (
  datos: DatosDeIncidencia
): Promise<Resultado<DatosDeIncidencia>> => {
  const { error } = await supabase
    .from("incidents")
    .insert(filaDeAlta(datos));

  if (error) return mal(error.message || "Error creando incidencia.");

  return bien(datos);
};

/** Borrar una incidencia. Quién puede, en el mapeo y en la cabecera. */
export const borrarIncidencia = async (
  incidentId: string
): Promise<Resultado<string>> => {
  const { error } = await supabase
    .from("incidents")
    .delete()
    .eq("incident_id", incidentId);

  if (error) return mal(error.message || "Error eliminando incidencia.");

  return bien(incidentId);
};
