/**
 * La agenda, la mitad que no habla con la base de datos.
 *
 * Aparte de `agenda.ts` por lo de siempre: `src/lib/supabaseClient.ts` lanza al
 * importarse si faltan las variables de entorno.
 *
 * ## Qué concentra
 *
 * El mapeo de la fila del evento estaba **tres veces** -- `loaders.mapEventRow`,
 * `addEvent` y `updateEvent` -- y la lista de columnas también. Y las reservas
 * de las tres no coincidían:
 *
 * | columna nula      | el lector        | las dos escrituras            |
 * |-------------------|------------------|-------------------------------|
 * | `stage`           | `?? "all"`       | `?? lo que pidió el usuario`  |
 * | `grade`           | `toEventGrade(e.grade)` | coerce también la reserva |
 * | `invite_only`     | `=== true`       | `(data ?? entrada) === true`  |
 *
 * Ninguna puede dispararse: las cuatro columnas son `NOT NULL DEFAULT`
 * (stages.sql, event_grades.sql, event_invitees.sql). Pero "para todo el
 * mundo" y "para lo que pidió el usuario" no son lo mismo, y de una fila sin
 * etapa solo puede haber una respuesta. Gana la del lector, que es por donde
 * entran todos los eventos al abrir la app.
 *
 * ## Lo que NO está aquí
 *
 * A quién **le aplica** un evento, que es la regla de la audiencia: vive en
 * SQL (`profile_sees_event_row()`), que es la que aplica la RLS, y está
 * contado en el ADR-0001. Aquí solo está a quién se **avisa** al crear o
 * borrar uno, que es otra cosa y la decide quien manda el aviso.
 */

import type { ParishEvent } from "../../types";
import type { EventGrade, EventStage, EventTarget } from "../utils/stages";
import { ALL_STAGES, toCountsForAttendance, toEventGrade } from "../utils/stages";


/** Las columnas de `parish_events` que pide la app. */
export const COLUMNAS =
  "id, title, date, stage, grade, invite_only, counts_for_attendance";

/**
 * Las columnas de antes de `event_invitees.sql`, para el reintento del lector:
 * entre los dos despliegues no existen ni las columnas nuevas ni la tabla de
 * invitados, y la agenda no debe quedarse vacía mientras tanto.
 */
export const COLUMNAS_ANTIGUAS = "id, title, date, stage, grade";

/** Con los invitados anidados, que es como se leen de una vez. */
export const COLUMNAS_CON_INVITADOS = `${COLUMNAS}, parish_event_invitees(profile_id)`;

/**
 * Con las dos listas de invitados: los perfiles y los monitores. Mientras no
 * se haya ejecutado `event_monitor_invitees.sql` la segunda tabla no existe y
 * esta lectura falla; el lector cae entonces a `COLUMNAS_CON_INVITADOS`.
 */
export const COLUMNAS_CON_TODOS_LOS_INVITADOS =
  `${COLUMNAS_CON_INVITADOS}, parish_event_monitor_invitees(monitor_id)`;

/** Los destinatarios de un evento de varias etapas (`event_targets.sql`). */
export const COLUMNAS_DE_DESTINOS = "parish_event_targets(stage, grade)";

/**
 * Todo: las dos listas de invitados y los destinatarios. Mientras no se haya
 * ejecutado `event_targets.sql` esta lectura falla y el lector cae a
 * `COLUMNAS_CON_TODOS_LOS_INVITADOS`, y de ahí a las de antes.
 */
export const COLUMNAS_COMPLETAS =
  `${COLUMNAS_CON_TODOS_LOS_INVITADOS}, ${COLUMNAS_DE_DESTINOS}`;

/** Las lecturas de la agenda, de la más completa a la más antigua. */
export const LECTURAS_DE_LA_AGENDA = [
  COLUMNAS_COMPLETAS,
  COLUMNAS_CON_TODOS_LOS_INVITADOS,
  COLUMNAS_CON_INVITADOS,
  COLUMNAS_ANTIGUAS,
] as const;

export const COLUMNAS_DE_INVITADO = "profile_id";


export interface FilaDeEvento {
  id?: unknown;
  title?: unknown;
  date?: unknown;
  stage?: unknown;
  grade?: unknown;
  invite_only?: unknown;
  counts_for_attendance?: unknown;
  parish_event_invitees?: unknown;
  parish_event_monitor_invitees?: unknown;
  parish_event_targets?: unknown;
}

/**
 * Las filas de `parish_event_targets`, en el orden de siempre de las etapas.
 * Una etapa que no se reconoce se descarta: no hay a quién dirigirla.
 */
export const destinosDeFila = (filas: unknown): EventTarget[] => {
  if (!Array.isArray(filas)) return [];

  return ALL_STAGES.flatMap((stage) => {
    const fila = filas.find((row: any) => row?.stage === stage);
    return fila ? [{ stage, grade: toEventGrade((fila as any).grade) }] : [];
  });
};

/**
 * Una fila sin etapa es un evento para todo el mundo, que es el valor por
 * omisión de la columna. De un evento específico, la RLS devuelve solo las
 * invitaciones que el usuario puede leer: la suya, o todas si gestiona el
 * evento.
 */
export const filaAEvento = (fila: FilaDeEvento): ParishEvent => ({
  id: String(fila.id ?? ""),
  title: (fila.title as string) ?? "",
  date: String(fila.date ?? ""),
  stage: ((fila.stage as EventStage | null) ?? "all") as EventStage,
  grade: toEventGrade(fila.grade),
  inviteOnly: fila.invite_only === true,
  countsForAttendance: toCountsForAttendance(fila.counts_for_attendance),
  inviteeIds: Array.isArray(fila.parish_event_invitees)
    ? fila.parish_event_invitees.map((row: any) => String(row.profile_id))
    : [],
  monitorInviteeIds: Array.isArray(fila.parish_event_monitor_invitees)
    ? fila.parish_event_monitor_invitees.map((row: any) => String(row.monitor_id))
    : [],
  targets: destinosDeFila(fila.parish_event_targets),
});

/**
 * Una copia offline de antes de `event_invitees.sql` no trae etapa, curso ni
 * invitados: eran eventos de etapa, para todos los cursos, y todos contaban
 * para la asistencia.
 */
export const deCacheAntigua = (evento: ParishEvent): ParishEvent => ({
  ...evento,
  stage: evento.stage ?? "all",
  grade: toEventGrade(evento.grade),
  inviteOnly: evento.inviteOnly === true,
  countsForAttendance: toCountsForAttendance(evento.countsForAttendance),
  inviteeIds: evento.inviteeIds ?? [],
  monitorInviteeIds: evento.monitorInviteeIds ?? [],
  targets: evento.targets ?? [],
});


// ---------------------------------------------------------------------------
// Lo que se escribe
// ---------------------------------------------------------------------------

export interface DatosDeEvento {
  title: string;
  date: string;
  stage: EventStage;
  grade: EventGrade;
  countsForAttendance: boolean;
  /**
   * Las filas de `parish_event_targets`: vacío salvo en un evento de varias
   * etapas. `stage`, `grade` y esto salen juntos de `eventStorageOf`
   * (src/utils/stages.ts), que es quien decide cómo se guarda cada caso.
   */
  targets?: readonly EventTarget[];
}

export const filaDeDestino = (
  eventId: string,
  destino: EventTarget
): { event_id: string; stage: string; grade: number } => ({
  event_id: eventId,
  stage: destino.stage,
  grade: destino.grade,
});

export const filaDeEvento = (
  datos: DatosDeEvento
): Record<string, unknown> => ({
  title: datos.title,
  date: datos.date,
  stage: datos.stage,
  grade: datos.grade,
  counts_for_attendance: datos.countsForAttendance,
});

/**
 * El alta añade `invite_only`, que **no se puede cambiar después**: cambiar la
 * clase de un evento cambiaría a quién le cuenta la asistencia ya pasada.
 */
export const filaDeAlta = (
  datos: DatosDeEvento & { inviteOnly: boolean }
): Record<string, unknown> => ({
  ...filaDeEvento(datos),
  invite_only: datos.inviteOnly,
});

export const filaDeInvitado = (
  eventId: string,
  profileId: string
): { event_id: string; profile_id: string } => ({
  event_id: eventId,
  profile_id: profileId,
});


export const filaDeMonitorInvitado = (
  eventId: string,
  monitorId: string
): { event_id: string; monitor_id: string } => ({
  event_id: eventId,
  monitor_id: monitorId,
});


// ---------------------------------------------------------------------------
// Los invitados
//
// Son dos listas: perfiles (`parish_event_invitees`) y monitores
// (`parish_event_monitor_invitees`), porque los monitores no tienen perfil.
// `invitadosDe` y `cambioDeInvitados` valen para las dos, cada una por su
// lado; `faltanInvitados` mira las dos juntas.
// ---------------------------------------------------------------------------

/**
 * Los invitados que valen para un evento: ninguno si no es específico, y sin
 * repetidos si lo es.
 */
export const invitadosDe = (
  inviteOnly: boolean,
  inviteeIds: readonly string[]
): string[] => (inviteOnly ? Array.from(new Set(inviteeIds)) : []);

/**
 * Un evento específico sin invitados no le sale a nadie en la agenda, así que
 * no se guarda. Es la única validación que hace la app y no la base de datos.
 *
 * Cuentan las dos listas: un evento con solo monitores invitados vale, aunque
 * no le salga a ningún perfil en su agenda, porque es para pasarles lista.
 */
export const faltanInvitados = (
  inviteOnly: boolean,
  invitados: readonly string[],
  monitoresInvitados: readonly string[] = []
): boolean =>
  inviteOnly && invitados.length === 0 && monitoresInvitados.length === 0;

export interface CambioDeInvitados {
  anadir: string[];
  quitar: string[];
}

/**
 * Qué invitaciones hay que añadir y cuáles quitar.
 *
 * **El orden importa y no es una preferencia:** quien escriba esto tiene que
 * añadir primero y quitar después. Al revés, un fallo entre las dos consultas
 * dejaría el evento sin invitados, y un evento específico sin invitados no lo
 * ve nadie -- queda invisible para siempre, incluso para quien lo creó.
 *
 * Al quitar a alguien no se le borra su registro de asistencia: el evento deja
 * de contarle porque ya no está invitado, y si vuelve a entrar en la lista no
 * hay que volver a apuntarlo.
 */
export const cambioDeInvitados = (
  actuales: readonly string[],
  deseados: readonly string[]
): CambioDeInvitados => ({
  anadir: deseados.filter((id) => !actuales.includes(id)),
  quitar: actuales.filter((id) => !deseados.includes(id)),
});


// ---------------------------------------------------------------------------
// A quién se avisa
//
// No confundir con la AUDIENCIA, que es a quién le aplica un evento y vive en
// SQL. Esto es a quién se le manda el push al crear o borrar uno, y estaba
// escrito dos veces, igual en las dos.
// ---------------------------------------------------------------------------

export type DestinatariosDelAviso =
  | { userIds: string[] }
  | { stage: EventStage; grade: EventGrade }
  | { stage: EventStage; grade: EventGrade; targets: EventTarget[] };

/**
 * De un evento de etapa, los destinatarios los resuelve la edge function en el
 * servidor (etapa, curso y coordinadores globales). De uno específico son los
 * invitados y nadie más, ni siquiera quien lo ha creado.
 *
 * De uno de varias etapas van todas en `targets`, y la función avisa una sola
 * vez a cada persona. `stage` y `grade` llevan además la primera: una versión
 * de la función anterior a `targets` avisa al menos a esa y no a todo el
 * mundo, que es lo que haría sin etapa.
 */
export const destinatariosDelAviso = (evento: {
  inviteOnly: boolean;
  stage: EventStage;
  grade: EventGrade;
  inviteeIds: readonly string[];
  targets?: readonly EventTarget[];
}): DestinatariosDelAviso => {
  if (evento.inviteOnly) return { userIds: [...evento.inviteeIds] };

  if (evento.targets && evento.targets.length > 0) {
    return {
      stage: evento.targets[0].stage,
      grade: evento.targets[0].grade,
      targets: [...evento.targets],
    };
  }

  return { stage: evento.stage, grade: evento.grade };
};


/**
 * La agenda ordenada por fecha. El lector la pide ya ordenada a la base de
 * datos; esto es para después de escribir, que estaba a mano en el alta y en
 * la edición.
 */
export const ordenadaPorFecha = (
  eventos: readonly ParishEvent[]
): ParishEvent[] =>
  [...eventos].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );
