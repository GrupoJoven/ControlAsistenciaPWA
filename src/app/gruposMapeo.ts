/**
 * Los grupos, la mitad que no habla con la base de datos.
 *
 * Aparte de `grupos.ts` por lo mismo que `censoMapeo.ts` y
 * `libroDeAsistenciaMapeo.ts`: `src/lib/supabaseClient.ts` lanza al
 * importarse si faltan las variables de entorno, y entonces nada de esto se
 * podría cargar en una prueba.
 *
 * ## La etapa de un grupo
 *
 * `groups.stage` es una columna **generada** en la base de datos a partir del
 * nombre, con la misma regla que `getGroupStage`. Había tres mapeos de la
 * misma fila y no coincidían: el lector ponía
 * `stage ?? getGroupStage(name)` y las dos escrituras ponían `stage ?? null`.
 * No era un fallo vivo, porque la columna generada implementa esa misma regla
 * y nunca devuelve null donde `getGroupStage` devolvería algo; era la misma
 * forma exacta que tenía el censo antes de 381d983, con tres copias que
 * todavía coincidían. Aquí hay una.
 *
 * ## `catechistIds` sale vacío, y es correcto
 *
 * El tipo `Group` lleva los catequistas del grupo, pero esta fila no los
 * trae: la relación vive en `group_catechist` y la rellena después
 * `selectors.getGroupsWithCatechists` a partir de los vínculos. O sea que
 * `catechistIds: []` aquí no es un olvido, es que esto mapea una fila de
 * `groups` y los catequistas no están en ella. Partir el tipo en dos -- fila y
 * grupo con catequistas -- sería lo honesto, pero toca `GroupManager` y varios
 * componentes más; está anotado en el ADR-0002 como candidato.
 */

import type { Group } from "../../types";
import type { GroupCatechistLink } from "../types/app";
import { getGroupStage } from "../utils/stages";
import type { Stage } from "../utils/stages";


/** Las columnas de `groups` que pide la app. Al lado del mapeo, a propósito. */
export const COLUMNAS_DE_GRUPO = "id, name, stage";

/** Las de `group_catechist`, que es solo la pareja. */
export const COLUMNAS_DE_VINCULO = "group_id, profile_id";

export interface FilaDeGrupo {
  id?: unknown;
  name?: unknown;
  stage?: unknown;
}

export const filaAGrupo = (fila: FilaDeGrupo): Group => {
  const name = String(fila.name ?? "");

  return {
    id: String(fila.id ?? ""),
    name,
    // La reserva cubre las cachés antiguas, de antes de que existiera la
    // columna generada.
    stage: ((fila.stage as Stage | null) ?? getGroupStage(name)) as Stage | null,
    catechistIds: [],
  };
};

/** Lo único que se escribe de un grupo: el nombre. La etapa la genera la BD. */
export const grupoAFila = (grupo: Pick<Group, "name">): { name: string } => ({
  name: grupo.name,
});

export const vinculo = (
  profileId: string,
  groupId: string
): GroupCatechistLink => ({ profile_id: profileId, group_id: groupId });


// ---------------------------------------------------------------------------
// El cambio de los grupos de un catequista
//
// La parte que se puede probar de `setUserGroups`: dado lo que tiene y lo que
// se quiere, qué vínculos hay que quitar y cuáles añadir. Antes esto estaba
// mezclado con las dos consultas y con el parcheo del estado.
// ---------------------------------------------------------------------------

export interface CambioDeVinculos {
  /** Los ids de grupo que se quedan, ya sin repetidos. */
  destino: string[];
  quitar: string[];
  anadir: string[];
}

export const cambioDeVinculos = (
  actuales: readonly string[],
  deseados: readonly string[]
): CambioDeVinculos => {
  const destino = Array.from(new Set(deseados));

  return {
    destino,
    quitar: actuales.filter((id) => !destino.includes(id)),
    anadir: destino.filter((id) => !actuales.includes(id)),
  };
};

/**
 * El conjunto que resulta de marcar o desmarcar UN grupo. Es como se expresa
 * ahora la asignación de uno en uno: el mismo camino que cambiar la lista
 * entera, con otra forma de llamarlo.
 */
export const conGrupoMarcado = (
  actuales: readonly string[],
  groupId: string,
  marcado: boolean
): string[] =>
  marcado
    ? Array.from(new Set([...actuales, groupId]))
    : actuales.filter((id) => id !== groupId);

/** Los vínculos de App tras el cambio, sin volver a leer. */
export const vinculosTrasElCambio = (
  vinculos: readonly GroupCatechistLink[],
  profileId: string,
  cambio: CambioDeVinculos
): GroupCatechistLink[] => [
  ...vinculos.filter(
    (v) => !(v.profile_id === profileId && cambio.quitar.includes(v.group_id))
  ),
  ...cambio.anadir.map((groupId) => vinculo(profileId, groupId)),
];

// Para saber en qué grupos está un catequista ya existe
// `selectors.getUserGroupIdsFromLinks`, y se usa en tres sitios más. No se
// repite aquí: quien llame a esto le pasa el resultado.
