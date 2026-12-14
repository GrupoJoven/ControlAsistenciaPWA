/**
 * La agenda: las tablas `parish_events`, `parish_event_invitees` y
 * `parish_event_monitor_invitees` (los monitores invitados, que no tienen
 * perfil: ver `supabase/sql/event_monitor_invitees.sql`).
 *
 * Este módulo es el **único** del cliente que las toca. Antes eran tres
 * escrituras en `App.tsx` -- alta, edición y baja -- que entre las dos tablas
 * hacían nueve consultas, y una lectura en `loaders.ts`.
 *
 * El mapeo está en `agendaMapeo.ts`, que no importa nada y por eso se prueba;
 * ahí se cuenta por qué estaba tres veces y en qué no coincidían.
 *
 * ## La regla que NO está aquí
 *
 * A quién le **aplica** un evento -- la audiencia -- vive en SQL
 * (`profile_sees_event_row()`, y `event_audience()` para preguntarla de varios
 * a la vez), que es la que aplica la RLS. Es el ADR-0001: la regla va donde se
 * hace cumplir. Por eso la lectura de aquí no filtra nada: la RLS ya devuelve
 * solo los eventos dirigidos a quien pregunta.
 *
 * Lo que sí decide este módulo es a quién se **avisa** al crear o borrar un
 * evento, que es otra cosa.
 *
 * ## Dos tablas sin transacción
 *
 * Un evento específico sin invitados no le sale a nadie en la agenda: queda
 * invisible para siempre, incluso para quien lo creó. Como el alta son dos
 * consultas y no hay transacción, `crearEvento` **deshace a mano** -- borra el
 * evento si los invitados no entran -- y `cambiarInvitados` añade antes de
 * quitar, para que ningún estado intermedio deje la lista vacía.
 *
 * Lo correcto sería una RPC, como `create_group_with_students`. Está anotado
 * en el ADR-0002; no se hace aquí porque sería SQL que habría que ejecutar, y
 * esta tanda tiene que poder comprobarse sin tocar la base de datos.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario: devuelve `Resultado`.
 * - mirar si hay conexión: la puerta está en App.
 * - mandar el push. Eso es una edge function y no es de la tabla; este módulo
 *   solo dice a quién habría que avisar (`destinatariosDelAviso`).
 */

import { supabase } from "../lib/supabaseClient";
import { getOfflineData, saveOfflineData } from "../utils/offlineStorage";
import type { ParishEvent } from "../../types";
import { bien, mal, type Resultado } from "./resultado";
import {
  COLUMNAS,
  COLUMNAS_ANTIGUAS,
  COLUMNAS_CON_INVITADOS,
  COLUMNAS_CON_TODOS_LOS_INVITADOS,
  COLUMNAS_DE_INVITADO,
  cambioDeInvitados,
  deCacheAntigua,
  faltanInvitados,
  filaAEvento,
  filaDeAlta,
  filaDeEvento,
  filaDeInvitado,
  filaDeMonitorInvitado,
  invitadosDe,
} from "./agendaMapeo";
import type { DatosDeEvento, FilaDeEvento } from "./agendaMapeo";

export {
  destinatariosDelAviso,
  filaAEvento,
  invitadosDe,
  ordenadaPorFecha,
} from "./agendaMapeo";
export type { DatosDeEvento, DestinatariosDelAviso } from "./agendaMapeo";


// ---------------------------------------------------------------------------
// Leer
// ---------------------------------------------------------------------------

/**
 * La agenda que le toca al usuario, ordenada por fecha. La RLS ya devuelve
 * solo los eventos dirigidos a él: su etapa y su curso, los de 'all', los
 * específicos a los que está invitado y los que gestiona como coordinador.
 *
 * Era `loaders.loadEvents`.
 */
export const leerAgenda = async (): Promise<ParishEvent[]> => {
  try {
    // Primero con las dos listas de invitados. Mientras no se haya ejecutado
    // event_monitor_invitees.sql la de monitores no existe: se reintenta sin
    // ella, que es lo de antes, para no perder también la de perfiles.
    let conInvitados: { data: any[] | null; error: unknown } = await supabase
      .from("parish_events")
      .select(COLUMNAS_CON_TODOS_LOS_INVITADOS)
      .order("date", { ascending: true });

    if (conInvitados.error) {
      console.warn(
        "parish_events sin monitores invitados, reintentando sin ellos",
        conInvitados.error
      );

      conInvitados = await supabase
        .from("parish_events")
        .select(COLUMNAS_CON_INVITADOS)
        .order("date", { ascending: true });
    }

    let filas: any[];

    if (conInvitados.error) {
      // Mientras no se haya ejecutado event_invitees.sql no existen ni las
      // columnas nuevas ni la tabla de invitados. Se reintenta con lo de
      // siempre para no dejar la agenda vacía entre los dos despliegues.
      console.warn(
        "parish_events sin columnas de invitados, reintentando sin ellas",
        conInvitados.error
      );

      const antiguo = await supabase
        .from("parish_events")
        .select(COLUMNAS_ANTIGUAS)
        .order("date", { ascending: true });

      if (antiguo.error) throw antiguo.error;

      filas = antiguo.data ?? [];
    } else {
      filas = conInvitados.data ?? [];
    }

    const eventos = filas.map((fila) => filaAEvento(fila as FilaDeEvento));

    await saveOfflineData("parishEvents", eventos);

    return eventos;
  } catch (error) {
    console.warn(
      "No se pudieron cargar eventos desde Supabase, intentando offline",
      error
    );

    const guardado = await getOfflineData<ParishEvent[]>("parishEvents");

    return (guardado?.data ?? []).map(deCacheAntigua);
  }
};

/**
 * Los invitados de un evento. Se piden aparte en un solo caso: antes de
 * borrarlo, porque `parish_event_invitees` va en cascada y después ya no
 * habría a quién avisar.
 */
const leerInvitados = async (eventId: string): Promise<string[]> => {
  const { data, error } = await supabase
    .from("parish_event_invitees")
    .select(COLUMNAS_DE_INVITADO)
    .eq("event_id", eventId);

  if (error) {
    console.error("Error leyendo los invitados del evento:", error);
    return [];
  }

  return (data ?? []).map((fila: any) => String(fila.profile_id));
};


// ---------------------------------------------------------------------------
// Escribir
// ---------------------------------------------------------------------------

/**
 * Alta de un evento, con su lista de invitados si es específico.
 *
 * **Deshace a mano**: si los invitados no entran, borra el evento que acaba de
 * crear. Un evento específico sin invitados queda invisible para todos, así
 * que es mejor no dejarlo a medias. Ver la cabecera. Vale para las dos
 * listas: perfiles y monitores.
 */
export const crearEvento = async (
  datos: DatosDeEvento & {
    inviteOnly: boolean;
    inviteeIds: readonly string[];
    monitorInviteeIds?: readonly string[];
  }
): Promise<Resultado<ParishEvent>> => {
  const invitados = invitadosDe(datos.inviteOnly, datos.inviteeIds);
  const monitoresInvitados = invitadosDe(datos.inviteOnly, datos.monitorInviteeIds ?? []);

  if (faltanInvitados(datos.inviteOnly, invitados, monitoresInvitados)) {
    return mal("Un evento específico necesita al menos un invitado.");
  }

  const { data, error } = await supabase
    .from("parish_events")
    .insert(filaDeAlta(datos))
    .select(COLUMNAS)
    .single();

  if (error) return mal("Error al añadir evento: " + error.message);

  const creado = {
    ...filaAEvento(data as FilaDeEvento),
    inviteeIds: invitados,
    monitorInviteeIds: monitoresInvitados,
  };

  if (invitados.length > 0) {
    const { error: errorDeInvitados } = await supabase
      .from("parish_event_invitees")
      .insert(invitados.map((profileId) => filaDeInvitado(creado.id, profileId)));

    if (errorDeInvitados) {
      await supabase.from("parish_events").delete().eq("id", creado.id);

      return mal("Error al guardar los invitados: " + errorDeInvitados.message);
    }
  }

  if (monitoresInvitados.length > 0) {
    const { error: errorDeMonitores } = await supabase
      .from("parish_event_monitor_invitees")
      .insert(
        monitoresInvitados.map((monitorId) => filaDeMonitorInvitado(creado.id, monitorId))
      );

    if (errorDeMonitores) {
      // Los perfiles invitados se van con el evento: la tabla va en cascada.
      await supabase.from("parish_events").delete().eq("id", creado.id);

      return mal(
        "Error al guardar los monitores invitados: " +
          errorDeMonitores.message +
          "\n\n¿Está ejecutado supabase/sql/event_monitor_invitees.sql?"
      );
    }
  }

  return bien(creado);
};

/**
 * Editar un evento: título, fecha, a qué etapa y curso va y si cuenta para la
 * asistencia. **No se puede cambiar la clase de evento** (de etapa a
 * específico o al revés): eso cambiaría a quién le cuenta la asistencia ya
 * pasada, así que `invite_only` no se escribe nunca.
 */
export const actualizarEvento = async (
  id: string,
  cambios: DatosDeEvento
): Promise<Resultado<ParishEvent>> => {
  const { data, error } = await supabase
    .from("parish_events")
    .update(filaDeEvento(cambios))
    .eq("id", id)
    .select(COLUMNAS)
    .single();

  if (error) return mal("Error al editar el evento: " + error.message);

  return bien(filaAEvento(data as FilaDeEvento));
};

/**
 * La lista de invitados de un evento específico.
 *
 * **Añade antes de quitar**, y no es una preferencia: al revés, un fallo entre
 * las dos consultas dejaría el evento sin invitados y entonces no lo vería
 * nadie. Está explicado en `cambioDeInvitados`.
 *
 * Al quitar a alguien no se le borra su registro de asistencia: el evento deja
 * de contarle porque ya no está invitado, y si vuelve a entrar en la lista no
 * hay que volver a apuntarlo.
 *
 * Son las dos listas, perfiles y monitores, y la regla de añadir antes de
 * quitar vale para las dos juntas: primero se añade en las dos y después se
 * quita en las dos, porque el evento puede pasar de tener solo perfiles a
 * tener solo monitores.
 */
export const cambiarInvitados = async (
  id: string,
  actuales: Invitados,
  deseados: Invitados
): Promise<Resultado<Invitados>> => {
  const perfiles = invitadosDe(true, deseados.perfiles);
  const monitores = invitadosDe(true, deseados.monitores);

  if (faltanInvitados(true, perfiles, monitores)) {
    return mal("Un evento específico necesita al menos un invitado.");
  }

  const deP = cambioDeInvitados(actuales.perfiles, perfiles);
  const deM = cambioDeInvitados(actuales.monitores, monitores);

  if (deP.anadir.length > 0) {
    const { error } = await supabase
      .from("parish_event_invitees")
      .insert(deP.anadir.map((profileId) => filaDeInvitado(id, profileId)));

    if (error) return mal("Error al añadir invitados: " + error.message);
  }

  if (deM.anadir.length > 0) {
    const { error } = await supabase
      .from("parish_event_monitor_invitees")
      .insert(deM.anadir.map((monitorId) => filaDeMonitorInvitado(id, monitorId)));

    if (error) return mal("Error al añadir monitores invitados: " + error.message);
  }

  if (deP.quitar.length > 0) {
    const { error } = await supabase
      .from("parish_event_invitees")
      .delete()
      .eq("event_id", id)
      .in("profile_id", deP.quitar);

    if (error) return mal("Error al quitar invitados: " + error.message);
  }

  if (deM.quitar.length > 0) {
    const { error } = await supabase
      .from("parish_event_monitor_invitees")
      .delete()
      .eq("event_id", id)
      .in("monitor_id", deM.quitar);

    if (error) return mal("Error al quitar monitores invitados: " + error.message);
  }

  return bien({ perfiles, monitores });
};

/** Las dos listas de invitados de un evento específico. */
export interface Invitados {
  perfiles: readonly string[];
  monitores: readonly string[];
}

/**
 * Baja de un evento. Devuelve el evento que se ha borrado **y sus invitados**,
 * que es lo que necesita quien avise: los dos hay que leerlos antes, porque
 * después no están.
 */
export const borrarEvento = async (
  id: string
): Promise<Resultado<ParishEvent>> => {
  const { data, error } = await supabase
    .from("parish_events")
    .select(COLUMNAS)
    .eq("id", id)
    .single();

  if (error) return mal("Error al obtener el evento: " + error.message);
  if (!data) return mal("No se ha encontrado el evento.");

  const evento = filaAEvento(data as FilaDeEvento);

  const inviteeIds = evento.inviteOnly ? await leerInvitados(id) : [];

  const { error: errorAlBorrar } = await supabase
    .from("parish_events")
    .delete()
    .eq("id", id);

  if (errorAlBorrar) {
    return mal("Error al eliminar evento: " + errorAlBorrar.message);
  }

  return bien({ ...evento, inviteeIds });
};
