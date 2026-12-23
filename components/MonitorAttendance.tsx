import React, { useMemo, useState } from "react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Filter,
  Users,
  WifiOff,
} from "lucide-react";
import { fechaCorta } from "../src/utils/fechas";
import MarcaAsistencia from "./ui/MarcaAsistencia";
import Retrato from "./ui/Retrato";
import { AttendanceStatus, ParishEvent, getTodayStr } from "../types";
import type { MonitorStage } from "../src/utils/stages";
import {
  Monitor,
  MonitorSlot,
  getMonitorStageConfig,
  meetingAppliesToMonitor,
  sortMonitorsByName,
} from "../src/utils/monitors";

interface MonitorAttendanceProps {
  stage: MonitorStage;
  /** Monitores de esa etapa, con su historial ya cargado. */
  monitors: Monitor[];
  /** Días de actividad de esa etapa, del curso seleccionado. */
  activityDays: string[];
  /** Reuniones de esa etapa, del curso seleccionado. */
  meetings: ParishEvent[];
  onUpdate: (
    monitorId: string,
    type: "activity" | "event",
    status: AttendanceStatus,
    refId?: string,
    slot?: MonitorSlot,
    date?: string
  ) => void;
  isOnline: boolean;
}

/**
 * Pasar lista a los monitores de comunión o de postcomunión. Es la misma
 * pantalla que la de los catequistas, con dos diferencias: las casillas del
 * día las decide la etapa (comunión solo tiene catequesis; postcomunión, misa
 * y actividad, por ese orden) y los eventos son sus reuniones, que solo son
 * suyas.
 */
const MonitorAttendance: React.FC<MonitorAttendanceProps> = ({
  stage,
  monitors,
  activityDays,
  meetings,
  onUpdate,
  isOnline,
}) => {
  const config = getMonitorStageConfig(stage);

  const [mode, setMode] = useState<"activity" | "event">("activity");
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const today = getTodayStr();

  // Solo se pasa lista en días que ya han llegado: son los únicos que cuentan.
  const pastDays = useMemo(
    () => activityDays.filter((d) => d <= today).sort((a, b) => b.localeCompare(a)),
    [activityDays, today]
  );

  const activeDate =
    selectedDate && pastDays.includes(selectedDate) ? selectedDate : pastDays[0] ?? null;
  const activeIndex = activeDate ? pastDays.indexOf(activeDate) : -1;
  const olderDate = activeIndex >= 0 ? pastDays[activeIndex + 1] ?? null : null;
  const newerDate = activeIndex > 0 ? pastDays[activeIndex - 1] : null;

  const sortedMonitors = useMemo(() => sortMonitorsByName(monitors), [monitors]);

  const sortedMeetings = useMemo(
    () => [...meetings].sort((a, b) => String(a.date).localeCompare(String(b.date))),
    [meetings]
  );

  const selectedMeeting = sortedMeetings.find((e) => e.id === selectedEventId) ?? null;

  // A quién se le pasa lista: los días de actividad y las reuniones de etapa
  // son de todos; una reunión específica, solo de sus monitores invitados.
  const rowMonitors = useMemo(
    () =>
      mode === "event" && selectedMeeting
        ? sortedMonitors.filter((monitor) => meetingAppliesToMonitor(selectedMeeting, monitor))
        : sortedMonitors,
    [mode, selectedMeeting, sortedMonitors]
  );

  const formatDate = (dateStr: string, style: "short" | "long") =>
    new Date(`${dateStr}T12:00:00`).toLocaleDateString(
      "es-ES",
      style === "long"
        ? { weekday: "long", year: "numeric", month: "long", day: "numeric" }
        : { weekday: "short", year: "numeric", month: "short", day: "numeric" }
    );

  const cycleStatus = (current: AttendanceStatus): AttendanceStatus => {
    if (current === "absent") return "present";
    if (current === "present") return "late";
    return "absent";
  };

  /** Lo marcado en cada casilla del día activo, por monitor. */
  const dayByMonitor = useMemo(() => {
    const map = new Map<string, Record<MonitorSlot, AttendanceStatus>>();

    for (const monitor of sortedMonitors) {
      const record = (monitor.attendanceHistory ?? []).find(
        (h) => h.date === activeDate && h.type === "activity"
      );

      map.set(monitor.id, {
        activity: (record?.activity ?? "absent") as AttendanceStatus,
        mass: (record?.mass ?? "absent") as AttendanceStatus,
      });
    }

    return map;
  }, [sortedMonitors, activeDate]);

  const meetingByMonitor = useMemo(() => {
    const map = new Map<string, AttendanceStatus>(); // clave: monitorId|eventId

    for (const monitor of sortedMonitors) {
      for (const record of monitor.attendanceHistory ?? []) {
        if (record.type !== "event" || !record.refId) continue;
        map.set(`${monitor.id}|${record.refId}`, (record.status ?? "absent") as AttendanceStatus);
      }
    }

    return map;
  }, [sortedMonitors]);

  const canShowTable =
    (mode === "activity" && activeDate) || (mode === "event" && selectedEventId);

  const MonitorCell: React.FC<{ monitor: Monitor }> = ({ monitor }) => (
    <td className="px-3 sm:px-6 py-4">
      <div className="flex items-center gap-3">
        <Retrato
          nombre={monitor.name}
          foto={monitor.photo}
          className={`h-11 w-11 text-lg ${monitor.photo ? "" : "hidden sm:flex"}`}
        />
        <div className="min-w-0">
          <span className="block font-extrabold leading-tight text-black">
            {monitor.name}
          </span>
          {monitor.role === "coordinator" && (
            <span className="text-xs font-bold text-violet-600">
              Coordinador
            </span>
          )}
        </div>
      </div>
    </td>
  );

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="bg-white p-4 sm:p-6 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="flex gap-2 sm:gap-4">
          <button
            onClick={() => setMode("activity")}
            className={`flex-1 sm:flex-none min-h-11 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all first-letter:uppercase ${
              mode === "activity"
                ? "bg-indigo-600 text-white"
                : "bg-slate-50 text-slate-500 hover:bg-slate-100"
            }`}
          >
            {config.dayLabelPlural}
          </button>
          <button
            onClick={() => setMode("event")}
            className={`flex-1 sm:flex-none min-h-11 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all first-letter:uppercase ${
              mode === "event"
                ? "bg-indigo-600 text-white"
                : "bg-slate-50 text-slate-500 hover:bg-slate-100"
            }`}
          >
            {config.meetingLabelPlural}
          </button>
        </div>

        {mode === "activity" && activeDate && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => olderDate && setSelectedDate(olderDate)}
              disabled={!olderDate}
              title={`${config.dayLabel} anterior`}
              aria-label={`${config.dayLabel} anterior`}
              className="grid h-11 w-11 place-items-center rounded-xl bg-slate-50 text-slate-500 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              <ChevronLeft size={18} />
            </button>
            <select
              className="flex-1 sm:flex-none min-h-11 min-w-0 px-4 py-2 border-2 border-campo rounded-xl text-sm bg-white focus:ring-2 focus:ring-indigo-500"
              value={activeDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label={config.dayLabel}
            >
              {pastDays.map((d) => (
                <option key={d} value={d}>
                  {formatDate(d, "short")}
                  {d === today ? " (hoy)" : ""}
                </option>
              ))}
            </select>
            <button
              onClick={() => newerDate && setSelectedDate(newerDate)}
              disabled={!newerDate}
              title={`${config.dayLabel} siguiente`}
              aria-label={`${config.dayLabel} siguiente`}
              className="grid h-11 w-11 place-items-center rounded-xl bg-slate-50 text-slate-500 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {mode === "event" && (
          <select
            className="w-full sm:w-auto px-4 py-2 border-2 border-campo rounded-xl text-sm bg-white focus:ring-2 focus:ring-indigo-500"
            aria-label="Reunión"
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
          >
            <option value="">Selecciona {config.meetingLabel}...</option>
            {sortedMeetings.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title} ({fechaCorta(e.date)}){e.inviteOnly ? " · solo invitados" : ""}
              </option>
            ))}
          </select>
        )}
      </div>

      {!isOnline && (
        <div className="flex items-start gap-3 rounded-2xl bg-llama-tenue p-4 text-sm text-black">
          <WifiOff size={20} className="shrink-0" aria-hidden="true" />
          <p>
            <span className="font-bold">Sin conexión no se puede pasar lista.</span> Las marcas
            volverán a funcionar en cuanto vuelva internet.
          </p>
        </div>
      )}

      {sortedMonitors.length === 0 && (
        <div className="py-20 text-center text-slate-400 bg-white rounded-2xl border-2 border-dashed border-slate-100">
          <Users size={48} className="mx-auto mb-4 opacity-20" />
          <p className="font-bold">Todavía no hay monitores</p>
          <p className="text-xs sm:text-sm">
            Añádelos desde el registro de monitores para poder pasar lista.
          </p>
        </div>
      )}

      {sortedMonitors.length > 0 && mode === "activity" && !activeDate && (
        <div className="py-20 text-center text-slate-400 bg-white rounded-2xl border-2 border-dashed border-slate-100">
          <Calendar size={48} className="mx-auto mb-4 opacity-20" />
          <p className="font-bold">No hay {config.dayLabelPlural} para pasar lista</p>
          <p className="text-xs sm:text-sm">
            Márcalos en el calendario de actividades de este curso.
          </p>
        </div>
      )}

      {mode === "activity" && activeDate && activeDate !== today && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 text-sm">
          Estás editando la asistencia del{" "}
          <span className="font-bold">{formatDate(activeDate, "long")}</span>
          {pastDays.includes(today) ? ", no la de hoy" : ""}. Los cambios se guardan en cuanto
          pulsas.
        </div>
      )}

      {mode === "event" && selectedMeeting?.inviteOnly && (
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-indigo-900 text-sm">
          Es una {config.meetingLabel} solo para invitados: salen los{" "}
          <span className="font-bold">{rowMonitors.length}</span> monitores de esta etapa que
          están en la lista.
        </div>
      )}

      {mode === "event" && selectedMeeting && !selectedMeeting.countsForAttendance && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 text-sm">
          Esta {config.meetingLabel} <span className="font-bold">no cuenta</span> para el
          porcentaje de asistencia. Puedes pasar lista igualmente para dejar constancia.
        </div>
      )}

      {mode === "event" && !selectedEventId && sortedMonitors.length > 0 && (
        <div className="py-20 text-center text-slate-400 bg-white rounded-2xl border-2 border-dashed border-slate-100">
          <Filter size={48} className="mx-auto mb-4 opacity-20" />
          <p className="font-bold">
            Selecciona una {config.meetingLabel} para pasar lista
          </p>
          {sortedMeetings.length === 0 && (
            <p className="text-xs sm:text-sm">
              Todavía no hay {config.meetingLabelPlural} en la agenda de este curso.
            </p>
          )}
        </div>
      )}

      {canShowTable && sortedMonitors.length > 0 && (
        <div className="bg-white rounded-2xl overflow-hidden">
          <table className="w-full text-left table-fixed">
            <thead>
              <tr className="bg-slate-50 border-b">
                <th className="px-3 sm:px-6 py-4 text-xs font-bold text-slate-400 w-[40%] sm:w-[35%]">
                  Monitor
                </th>
                {mode === "activity" ? (
                  config.slots.map((slot) => (
                    <th
                      key={slot}
                      className="px-1 sm:px-6 py-4 text-xs font-bold text-slate-400 text-center"
                    >
                      {config.slotLabels[slot].short}
                    </th>
                  ))
                ) : (
                  <th className="px-2 sm:px-6 py-4 text-xs font-bold text-slate-400 text-center">
                    Asistencia
                  </th>
                )}
              </tr>
            </thead>

            <tbody className="puntos-entre">
              {rowMonitors.map((monitor) => {
                if (mode === "activity") {
                  const row = dayByMonitor.get(monitor.id) ?? {
                    activity: "absent" as AttendanceStatus,
                    mass: "absent" as AttendanceStatus,
                  };

                  return (
                    <tr key={monitor.id} className="hover:bg-slate-50 transition-colors">
                      <MonitorCell monitor={monitor} />

                      {config.slots.map((slot) => {
                        const status = row[slot];

                        return (
                          <td key={slot} className="px-1 sm:px-6 py-3 text-center">
                            <MarcaAsistencia
                              tipo={slot === "mass" ? "misa" : "actividad"}
                              estado={status}
                              nombre={monitor.name}
                              title={config.slotLabels[slot].long}
                              disabled={!isOnline}
                              onClick={() =>
                                onUpdate(
                                  monitor.id,
                                  "activity",
                                  cycleStatus(status),
                                  undefined,
                                  slot,
                                  activeDate ?? undefined
                                )
                              }
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                }

                const status = meetingByMonitor.get(`${monitor.id}|${selectedEventId}`) ?? "absent";

                return (
                  <tr key={monitor.id} className="hover:bg-slate-50 transition-colors">
                    <MonitorCell monitor={monitor} />

                    <td className="px-2 sm:px-6 py-3 text-center">
                      <MarcaAsistencia
                        tipo="evento"
                        estado={status}
                        nombre={monitor.name}
                        disabled={!isOnline}
                        textos={{ present: "Asistió", late: "Tarde", absent: "No asistió" }}
                        onClick={() =>
                          onUpdate(monitor.id, "event", cycleStatus(status), selectedEventId)
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default MonitorAttendance;
