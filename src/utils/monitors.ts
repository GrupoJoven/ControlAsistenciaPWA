import type { AttendanceStatus, ParishEvent } from "../../types";
import { CASILLAS_COMUNION, CASILLAS_POSTCOMUNION } from "../domain/asistencia";
import type { ConfiguracionDeCasillas } from "../domain/asistencia";
import type { MonitorStage } from "./stages";
import { eventTargets } from "./stages";

/**
 * Monitores de comunión y de postcomunión.
 *
 * No tienen usuario de la app: no pasan asistencia a los niños, así que
 * cargarles la aplicación sería recargarla sin motivo. Viven en la tabla
 * `monitors` (ver supabase/sql/monitors.sql), que repite las columnas de
 * `profiles` para que el día que alguno necesite entrar baste con crearle el
 * usuario y apuntar `profile_id` a su perfil.
 *
 * Quien sí entra en la app es su coordinador: un perfil con role
 * 'coordinator' y stage 'communion' o 'postcommunion'. Tiene además su propia
 * ficha de monitor (role 'coordinator', con profile_id), para que se le pase
 * lista como a los demás.
 */

/** Papel dentro de la etapa. El 'coordinator' es el que entra en la app. */
export type MonitorRole = "monitor" | "coordinator";

export interface Monitor {
  id: string;
  stage: MonitorStage;
  name: string;
  email: string;
  phone: string;
  birthDate: string;
  /** URL firmada de la foto, como en User.photo. */
  photo?: string;
  /** Ruta en el bucket "media", para poder reemplazarla o borrarla. */
  photoPath?: string | null;
  role: MonitorRole;
  active: boolean;
  /** Perfil de la app, si tiene acceso (su coordinador siempre lo tiene). */
  profileId: string | null;
  notes: string;
  attendanceHistory: MonitorAttendanceRecord[];
}

/**
 * Un registro de asistencia de un monitor. Mismo planteamiento que
 * CatechistAttendanceRecord: los días de actividad llevan sus casillas y las
 * reuniones, un estado único.
 */
export interface MonitorAttendanceRecord {
  date: string;
  type: "activity" | "event";
  /** La casilla principal: catequesis en comunión, actividad en postcomunión. */
  activity?: AttendanceStatus;
  /** Solo en postcomunión: comunión no tiene misa. */
  mass?: AttendanceStatus;
  /** Reuniones (type 'event'). */
  status?: AttendanceStatus;
  /** Id del evento, si type es 'event'. */
  refId?: string;
}

/** Las casillas de un día de actividad, en el orden en que se pasan. */
export type MonitorSlot = "mass" | "activity";

export interface MonitorStageConfig {
  /** Cómo se llama la etapa. */
  label: string;
  /** "Monitores de comunión". */
  teamLabel: string;
  /** Las casillas del día, por horario: en postcomunión la misa va primero. */
  slots: MonitorSlot[];
  /** Etiquetas de cada casilla, larga y corta (para la tabla). */
  slotLabels: Record<MonitorSlot, { long: string; short: string }>;
  /** Cómo se llama un día del calendario. */
  dayLabel: string;
  dayLabelPlural: string;
  /** Cómo se llaman los eventos de la agenda de esta etapa. */
  meetingLabel: string;
  meetingLabelPlural: string;
}

/**
 * Cómo se pasa lista en cada etapa:
 *
 *   - comunión: una sola casilla, la catequesis. No tienen misa, así que el
 *     día entero vale por ella.
 *   - postcomunión: misa y actividad, en ese orden porque la misa va antes.
 *     Los pesos son los de siempre (0,6 la principal y 0,4 la misa), igual
 *     que en catequesis y confirmación.
 *
 * En las dos, un "tarde" vale la mitad y una reunión vale 1.
 */
export const MONITOR_STAGE_CONFIG: Record<MonitorStage, MonitorStageConfig> = {
  communion: {
    label: "Comunión",
    teamLabel: "Monitores de comunión",
    slots: ["activity"],
    slotLabels: {
      activity: { long: "Catequesis", short: "Cat." },
      mass: { long: "Misa", short: "Misa" },
    },
    dayLabel: "día de actividad",
    dayLabelPlural: "días de actividad",
    meetingLabel: "reunión",
    meetingLabelPlural: "reuniones",
  },
  postcommunion: {
    label: "Postcomunión",
    teamLabel: "Monitores de postcomunión",
    slots: ["mass", "activity"],
    slotLabels: {
      mass: { long: "Misa", short: "Misa" },
      activity: { long: "Actividad", short: "Act." },
    },
    dayLabel: "día de actividad",
    dayLabelPlural: "días de actividad",
    meetingLabel: "reunión",
    meetingLabelPlural: "reuniones",
  },
};

export const getMonitorStageConfig = (stage: MonitorStage): MonitorStageConfig =>
  MONITOR_STAGE_CONFIG[stage];

/**
 * Las casillas y los pesos de cada etapa, que viven en el módulo compartido
 * porque el informe mensual los necesita igual que la app.
 *
 * Los pesos estaban aquí, en MONITOR_STAGE_CONFIG, y de ahí salieron: la
 * configuración de esta etapa se queda con lo que es solo de la interfaz
 * (etiquetas y nombres) y el reparto del día lo dice `asistencia.ts`.
 */
export const CASILLAS_POR_ETAPA: Record<MonitorStage, ConfiguracionDeCasillas> = {
  communion: CASILLAS_COMUNION,
  postcommunion: CASILLAS_POSTCOMUNION,
};

/** El estado de una casilla concreta de un registro. */
export const getMonitorSlotStatus = (
  record: Pick<MonitorAttendanceRecord, "activity" | "mass"> | null | undefined,
  slot: MonitorSlot
): AttendanceStatus =>
  ((slot === "mass" ? record?.mass : record?.activity) ?? "absent") as AttendanceStatus;

/**
 * ¿Va este evento dirigido a este monitor? Hay dos clases de reunión:
 *
 * - **de etapa**: un evento de parish_events que tiene la etapa del monitor
 *   entre las suyas (`eventTargets`: puede tener varias). Les toca a todos
 *   los de la etapa.
 * - **específica**: un evento con lista de invitados. Solo le toca si está en
 *   la lista de monitores invitados (`parish_event_monitor_invitees`); la de
 *   perfiles no le dice nada, porque un monitor no tiene perfil.
 *
 * Misma regla que supabase/sql/event_monitor_invitees.sql.
 */
export const meetingAppliesToMonitor = (
  event: Pick<ParishEvent, "stage" | "grade" | "inviteOnly" | "monitorInviteeIds" | "targets">,
  monitor: Pick<Monitor, "id" | "stage">
): boolean =>
  event.inviteOnly
    ? (event.monitorInviteeIds ?? []).includes(monitor.id)
    : eventTargets(event).some((target) => target.stage === monitor.stage);

/**
 * ¿Hay que sacar este evento al pasar lista a los monitores de esta etapa? Si
 * es de la etapa, sí; si es específico, cuando invita al menos a uno de ellos.
 * `monitorIds` son los monitores de la etapa: un evento específico del global
 * tiene la etapa 'all', así que la etapa no la dice el evento sino sus
 * invitados.
 */
export const meetingAppliesToStage = (
  event: Pick<ParishEvent, "stage" | "grade" | "inviteOnly" | "monitorInviteeIds" | "targets">,
  stage: MonitorStage,
  monitorIds: readonly string[]
): boolean =>
  event.inviteOnly
    ? (event.monitorInviteeIds ?? []).some((id) => monitorIds.includes(id))
    : eventTargets(event).some((target) => target.stage === stage);

/** Las reuniones de una etapa, de la agenda que se tenga cargada. */
export const getMeetingsForStage = (
  events: ParishEvent[],
  stage: MonitorStage,
  monitors: readonly Pick<Monitor, "id">[]
): ParishEvent[] => {
  const ids = monitors.map((monitor) => monitor.id);
  return events.filter((event) => meetingAppliesToStage(event, stage, ids));
};

/** Las reuniones de un monitor: las de su etapa y las específicas a las que está invitado. */
export const getMeetingsForMonitor = (
  events: ParishEvent[],
  monitor: Pick<Monitor, "id" | "stage">
): ParishEvent[] => events.filter((event) => meetingAppliesToMonitor(event, monitor));

/** Las que además cuentan para su porcentaje de asistencia. */
export const getMeetingsCountingForMonitor = (
  events: ParishEvent[],
  monitor: Pick<Monitor, "id" | "stage">
): ParishEvent[] =>
  getMeetingsForMonitor(events, monitor).filter((event) => event.countsForAttendance !== false);

/**
 * Cómo se guarda el nombre de un monitor: en mayúsculas y sin espacios en los
 * extremos. La regla la impone además un trigger de la base de datos
 * (supabase/sql/monitors_name_upper.sql), que es lo que la garantiza para
 * cualquier camino de escritura; esto es para que el estado local y la
 * pantalla digan ya lo mismo que la tabla, sin esperar a recargar.
 *
 * Para el campo mientras se escribe NO sirve: recortar los espacios a cada
 * tecla impediría separar las palabras. Allí basta con toUpperCase().
 */
export const toMonitorName = (name: string): string => name.trim().toUpperCase();

export const sortMonitorsByName = (monitors: Monitor[]): Monitor[] =>
  [...monitors].sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
