import React, { useMemo } from "react";
import {
  AlertCircle,
  Calendar,
  CalendarDays,
  Church,
  Sparkles,
  Users,
} from "lucide-react";
import Cifras from "./ui/Cifras";
import GraficaParticipacion from "./ui/GraficaParticipacion";
import HojaDeDia, { EtiquetaDeCercania } from "./ui/HojaDeDia";
import { ParishEvent, getTodayStr } from "../types";
import {
  AcademicYear,
  getAcademicYearCutoff,
  getEventTimestamp,
} from "../src/utils/academicYear";
import type { MonitorStage } from "../src/utils/stages";
import { pesoDelDia } from "../src/domain/asistencia";
import { tasaDeMonitor } from "../src/domain/tasas";
import {
  Monitor,
  MonitorSlot,
  CASILLAS_POR_ETAPA,
  getMeetingsForStage,
  getMonitorStageConfig,
} from "../src/utils/monitors";

interface MonitorDashboardProps {
  stage: MonitorStage;
  monitors: Monitor[];
  /** Días de actividad de la etapa, del curso seleccionado. */
  activityDays: string[];
  /**
   * Todos los eventos de la agenda dirigidos al usuario, sin filtrar por curso:
   * "Próximas reuniones" debe mostrar lo que aún no ha pasado, como en el
   * Resumen de la catequesis.
   */
  events: ParishEvent[];
  academicYear: AcademicYear;
  onManageAgenda?: () => void;
  /**
   * Un monitor con usuario de la app, que no coordina: solo ve lo suyo (RLS le
   * devuelve su ficha y nada más), así que el panel habla de él y no del
   * equipo.
   */
  personal?: boolean;
}

const MONTH_NAMES = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];

/**
 * Resumen de un coordinador de comunión o de postcomunión. Es el Resumen de la
 * catequesis adaptado: no tiene niños ni grupos, así que mide su equipo de
 * monitores sobre su calendario de actividades y sus reuniones.
 */
const MonitorDashboard: React.FC<MonitorDashboardProps> = ({
  stage,
  monitors,
  activityDays,
  events,
  academicYear,
  onManageAgenda,
  personal = false,
}) => {
  const config = getMonitorStageConfig(stage);
  const today = getTodayStr();
  const cutoff = getAcademicYearCutoff(academicYear);

  const me = personal ? monitors[0] ?? null : null;
  const myRate = me ? tasaDeMonitor(me, activityDays, events, academicYear).media : 0;

  // Días de actividad del curso que ya han llegado: el último es el que se
  // resume arriba (hoy, si hoy toca).
  const pastDays = useMemo(
    () => activityDays.filter((d) => d <= today).sort(),
    [activityDays, today]
  );

  const lastDay = pastDays[pastDays.length - 1] ?? null;

  const presentBySlot = useMemo(() => {
    const counts: Record<MonitorSlot, number> = { activity: 0, mass: 0 };
    if (!lastDay) return counts;

    for (const monitor of monitors) {
      const record = (monitor.attendanceHistory ?? []).find(
        (h) => h.date === lastDay && h.type === "activity"
      );

      for (const slot of config.slots) {
        const status = slot === "mass" ? record?.mass : record?.activity;
        if (status === "present" || status === "late") counts[slot] += 1;
      }
    }

    return counts;
  }, [monitors, lastDay, config]);

  const atRisk = useMemo(
    () =>
      monitors.filter(
        (monitor) => tasaDeMonitor(monitor, activityDays, events, academicYear).media < 60
      ).length,
    [monitors, activityDays, events, academicYear]
  );

  const upcomingMeetings = useMemo(() => {
    const nowTs = Date.now();

    return getMeetingsForStage(events, stage, monitors)
      .filter((event) => {
        const ts = getEventTimestamp(event.date);
        return Number.isFinite(ts) && ts >= nowTs;
      })
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }, [events, stage, monitors]);

  /** Participación media del equipo, mes a mes, sobre los días de actividad. */
  const chartData = useMemo(() => {
    const cutoffMonthIdx = Number(cutoff.slice(5, 7)) - 1;

    if (monitors.length === 0) {
      return [
        { name: "Sep", participación: 0 },
        { name: MONTH_NAMES[cutoffMonthIdx], participación: 0 },
      ];
    }

    const relevantDays = activityDays.filter((d) => d >= academicYear.start && d <= cutoff);
    const monthTotals: Record<string, { totalWeight: number; nDays: number }> = {};

    for (const day of relevantDays) {
      let dayWeight = 0;

      for (const monitor of monitors) {
        const record = (monitor.attendanceHistory ?? []).find(
          (h) => h.date === day && h.type === "activity"
        );
        dayWeight += pesoDelDia(CASILLAS_POR_ETAPA[stage], record);
      }

      const monthKey = MONTH_NAMES[Number(day.slice(5, 7)) - 1];

      if (!monthTotals[monthKey]) monthTotals[monthKey] = { totalWeight: 0, nDays: 0 };
      monthTotals[monthKey].totalWeight += dayWeight;
      monthTotals[monthKey].nDays += 1;
    }

    const yearSequence = [8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7]; // Sep..Ago
    const data: { name: string; participación: number }[] = [];

    for (const monthIdx of yearSequence) {
      const monthName = MONTH_NAMES[monthIdx];
      const totals = monthTotals[monthName];

      if (totals && totals.nDays > 0) {
        const avg = (totals.totalWeight / (monitors.length * totals.nDays)) * 100;
        data.push({ name: monthName, participación: Math.round(avg) });
      }

      if (monthIdx === cutoffMonthIdx) break;
    }

    return data.length > 0
      ? data
      : [
          { name: "Sep", participación: 0 },
          { name: MONTH_NAMES[cutoffMonthIdx], participación: 0 },
        ];
  }, [monitors, activityDays, academicYear, cutoff, stage]);

  const lastDayLabel = lastDay
    ? lastDay === today
      ? "hoy"
      : new Date(`${lastDay}T12:00:00`).toLocaleDateString("es-ES", {
          day: "numeric",
          month: "short",
        })
    : "—";

  return (
    <div className="space-y-6 lg:space-y-8">
      <Cifras
        cifras={[
          {
            icono: Users,
            etiqueta: personal ? "Tu asistencia" : config.teamLabel,
            valor: personal ? (me ? `${myRate}%` : "—") : monitors.length,
            // Los cortes de los monitores: 80 y 60.
            tono:
              personal && me
                ? myRate >= 80
                  ? "text-olivo-tinta"
                  : myRate >= 60
                    ? "text-llama-tinta"
                    : "text-baja"
                : undefined,
          },
          ...config.slots.map((slot) => ({
            icono: slot === "mass" ? Church : Sparkles,
            etiqueta: `${config.slotLabels[slot].long} · ${lastDayLabel}`,
            valor: personal ? (
              lastDay ? (presentBySlot[slot] > 0 ? "Sí" : "No") : "—"
            ) : (
              <>
                {presentBySlot[slot]}
                <span className="text-xl font-bold text-suave">/{monitors.length}</span>
              </>
            ),
          })),
          ...(personal
            ? []
            : [{ icono: AlertCircle, etiqueta: "Baja Asistencia", valor: atRisk, alerta: atRisk > 0 }]),
        ]}
      />

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] gap-6 items-start">
        <div className="bg-white p-5 lg:p-7 rounded-2xl">
          <div className="flex flex-wrap items-center justify-between mb-2 gap-3">
            <div>
              <h2 className="text-xl font-extrabold">
                {personal ? "Tu participación" : "Participación Media"}
              </h2>
              <p className="text-suave text-xs">
                Curso {new Date(academicYear.start).getFullYear()} -{" "}
                {new Date(academicYear.end).getFullYear()}
              </p>
            </div>
            <span className="inline-block text-xs font-bold text-black bg-cielo-tenue px-3 py-0.5 rounded-full first-letter:uppercase">
              {config.dayLabelPlural}
            </span>
          </div>
          <div className="h-72 w-full">
            <GraficaParticipacion
              datos={chartData}
              color={(tasa) => (tasa >= 80 ? "#47702b" : tasa >= 60 ? "#f5bd2b" : "#b3261e")}
            />
          </div>
        </div>

        <div className="bg-white p-5 lg:p-7 rounded-2xl flex flex-col">
          <h2 className="text-xl font-extrabold mb-3">Próximas {config.meetingLabelPlural}</h2>
          <div className="puntos-entre flex-1">
            {upcomingMeetings.length > 0 ? (
              upcomingMeetings.map((meeting) => (
                <div
                  key={meeting.id}
                  className="py-3 flex items-center gap-4"
                >
                  <HojaDeDia fecha={new Date(String(meeting.date).replace(" ", "T"))} />
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-base leading-tight">{meeting.title}</h3>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm mt-0.5">
                      <EtiquetaDeCercania fecha={new Date(String(meeting.date).replace(" ", "T"))} />
                      {new Date(String(meeting.date).replace(" ", "T")).toLocaleString("es-ES", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {meeting.countsForAttendance === false && (
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-llama-tenue text-xs font-bold text-black">
                          No cuenta
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Calendar className="text-slate-200 mb-3" size={32} />
                <p className="text-suave text-sm">
                  No hay {config.meetingLabelPlural} programadas
                </p>
              </div>
            )}
          </div>

          <div className="mt-6 rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 text-xs text-slate-500 flex items-start gap-2">
            <CalendarDays size={14} className="shrink-0 mt-0.5" />
            <span>
              {activityDays.length} {config.dayLabelPlural} marcados en{" "}
              {academicYear.label.toLowerCase()}.
            </span>
          </div>

          {onManageAgenda && (
            <button
              onClick={onManageAgenda}
              className="boton-principal w-full mt-4"
            >
              Gestionar {config.meetingLabelPlural}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default MonitorDashboard;
