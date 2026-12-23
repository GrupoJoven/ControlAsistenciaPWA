/**
 * Los grupos y sus catequistas: las tablas `groups` y `group_catechist`.
 *
 * Este módulo es el **único** del cliente que las toca. Antes `groups` lo
 * escribían tres manejadores de App.tsx y `group_catechist` cinco, y la
 * lectura de las dos estaba en `loaders.ts`.
 *
 * Dos de aquellos manejadores estaban muertos: `addGroup` y `removeGroup` no
 * se le pasaban a nadie. El botón "Nuevo grupo" de GroupManager abre el
 * diálogo de importación, que va por la RPC, y no hay botón de borrar. Se han
 * quitado en vez de traerlos.
 *
 * ## Una tabla que también escribe SQL, y a propósito
 *
 * `create_group_with_students` crea el grupo, las asignaciones y los alumnos
 * **en una transacción**, así que un fichero a medio importar no deja un grupo
 * vacío. Esa transacción solo la puede hacer la base de datos, así que la RPC
 * se queda donde está y lo que es de este módulo es **la llamada**: en el
 * cliente, `groups` sigue teniendo un solo módulo.
 *
 * Eso quiere decir que la RPC inserta en `students`, que es del censo. No es
 * una grieta en esa invariante, es su alcance: el censo es el único del
 * cliente. Está dicho en la cabecera de `censo.ts`.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario: devuelve `Resultado` y de eso se encarga App.
 * - mirar si hay conexión: la puerta está en App, una sola.
 * - decidir quién puede tocar qué. Eso es RLS, y `can_access_stage` ya lo
 *   comprueba en las dos tablas.
 */

import { supabase } from "../lib/supabaseClient";
import { getOfflineData, saveOfflineData } from "../utils/offlineStorage";
import type { Group } from "../../types";
import type { GroupCatechistLink } from "../types/app";
import { bien, mal, type Resultado } from "./resultado";
import {
  COLUMNAS_DE_GRUPO,
  COLUMNAS_DE_VINCULO,
  cambioDeVinculos,
  filaAGrupo,
  grupoAFila,
} from "./gruposMapeo";
import type { CambioDeVinculos, FilaDeGrupo } from "./gruposMapeo";

export {
  cambioDeVinculos,
  conGrupoMarcado,
  filaAGrupo,
  vinculo,
  vinculosTrasElCambio,
} from "./gruposMapeo";
export type { CambioDeVinculos, FilaDeGrupo } from "./gruposMapeo";


// ---------------------------------------------------------------------------
// Leer
// ---------------------------------------------------------------------------

/**
 * Los grupos y los vínculos, que se piden juntos porque se usan juntos: los
 * catequistas de cada grupo salen de cruzarlos (`selectors`).
 *
 * Si Supabase no contesta se devuelve la última copia guardada, que es lo que
 * permite abrir la app sin conexión. Era `loaders.loadGroupsAndLinks`.
 */
export const leerGruposYVinculos = async (): Promise<{
  groups: Group[];
  links: GroupCatechistLink[];
}> => {
  try {
    const { data: filas, error: errorDeGrupos } = await supabase
      .from("groups")
      .select(COLUMNAS_DE_GRUPO)
      .order("name", { ascending: true });

    if (errorDeGrupos) throw errorDeGrupos;

    const { data: filasDeVinculos, error: errorDeVinculos } = await supabase
      .from("group_catechist")
      .select(COLUMNAS_DE_VINCULO);

    if (errorDeVinculos) throw errorDeVinculos;

    const groups = (filas ?? []).map((fila) => filaAGrupo(fila as FilaDeGrupo));
    const links = (filasDeVinculos ?? []) as GroupCatechistLink[];

    await saveOfflineData("groups", groups);
    await saveOfflineData("groupCatechistLinks", links);

    return { groups, links };
  } catch (error) {
    console.warn(
      "No se pudieron cargar groups/group_catechist desde Supabase, intentando offline",
      error
    );

    const guardados = await getOfflineData<Group[]>("groups");
    const vinculosGuardados =
      await getOfflineData<GroupCatechistLink[]>("groupCatechistLinks");

    // Sin copia no se devuelve «ningún grupo», que no es lo que ha pasado.
    if (!guardados || !vinculosGuardados) throw error;

    return {
      // Por la caché antigua pasa el mismo mapeo, que es lo que aplica la
      // reserva de la etapa a partir del nombre.
      groups: guardados.data.map((g) => filaAGrupo(g as FilaDeGrupo)),
      links: vinculosGuardados.data,
    };
  }
};


// ---------------------------------------------------------------------------
// Escribir
// ---------------------------------------------------------------------------

/**
 * Renombrar un grupo. Se relee la fila porque `stage` es una columna generada
 * a partir del nombre: cambiar el nombre puede moverlo de etapa.
 */
export const renombrarGrupo = async (
  grupo: Group
): Promise<Resultado<Group>> => {
  const { data, error } = await supabase
    .from("groups")
    .update(grupoAFila(grupo))
    .eq("id", grupo.id)
    .select(COLUMNAS_DE_GRUPO)
    .single();

  if (error) return mal("Error actualizando grupo: " + error.message);

  return bien(filaAGrupo(data as FilaDeGrupo));
};

/**
 * Los grupos de un catequista, en bloque: se le pasa lo que tiene y lo que se
 * quiere, y escribe la diferencia.
 *
 * Es el **único** camino de escritura de `group_catechist`. Antes había dos:
 * esto y un alta/baja de uno en uno que, además, terminaba recargando la
 * aplicación entera para enterarse del cambio. Marcar un grupo suelto se
 * expresa ahora con `conGrupoMarcado` y pasa por aquí.
 *
 * Devuelve el cambio que ha hecho, que es lo que necesita quien llama para
 * poner al día sus vínculos sin volver a leer.
 */
export const fijarGruposDeCatequista = async (
  profileId: string,
  actuales: readonly string[],
  deseados: readonly string[]
): Promise<Resultado<CambioDeVinculos>> => {
  const cambio = cambioDeVinculos(actuales, deseados);

  if (cambio.quitar.length > 0) {
    const { error } = await supabase
      .from("group_catechist")
      .delete()
      .eq("profile_id", profileId)
      .in("group_id", cambio.quitar);

    if (error) {
      return mal("Error actualizando grupos (delete): " + error.message);
    }
  }

  if (cambio.anadir.length > 0) {
    const { error } = await supabase
      .from("group_catechist")
      .insert(cambio.anadir.map((groupId) => ({
        profile_id: profileId,
        group_id: groupId,
      })));

    if (error) {
      return mal("Error actualizando grupos (insert): " + error.message);
    }
  }

  return bien(cambio);
};

export interface AltaDeGrupoImportado {
  group_name?: string;
  alumnos_creados?: number;
  catequistas_asignados?: number;
}

/**
 * Alta de un grupo completo desde un fichero.
 *
 * La RPC valida nombre, columnas y DNIs, y crea grupo, asignaciones y alumnos
 * en una sola transacción. Lo que vuelve es el resumen que se le enseña a
 * quien ha importado.
 *
 * Quien llama tiene que recargar: esto crea alumnos, vínculos y grupo a la
 * vez, y reconstruir todo eso en el estado local a mano sería otra copia de lo
 * que hace la carga inicial.
 */
export const crearGrupoConAlumnos = async (
  name: string,
  catechistIds: readonly string[],
  alumnos: readonly unknown[]
): Promise<Resultado<AltaDeGrupoImportado>> => {
  const { data, error } = await supabase.rpc("create_group_with_students", {
    p_name: name,
    p_catechist_ids: catechistIds,
    p_students: alumnos,
  });

  if (error) return mal(error.message ?? "No se pudo crear el grupo.");

  return bien((data ?? {}) as AltaDeGrupoImportado);
};
