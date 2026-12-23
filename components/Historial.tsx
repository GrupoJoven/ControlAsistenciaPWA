import React, { useMemo, useState } from "react";
import { AlertTriangle, CalendarDays, ChevronLeft, Filter } from "lucide-react";
import Banda from "./ui/Banda";
import MarcaAsistencia from "./ui/MarcaAsistencia";
import Retrato, { colorDeTasa, textoDeTasa } from "./ui/Retrato";
import { AttendanceRecord, AttendanceStatus, Group, Student, getTodayStr } from "../types";
import { AcademicYear, getAcademicYearState } from "../src/utils/academicYear";
import AttendanceDownloadButton from "./AttendanceDownloadButton";

interface HistorialProps {
  /** Días lectivos del curso seleccionado. */
  students: Student[];
  classDays: string[];
  /** Todos los días lectivos, de cualquier curso, para la descarga completa. */
  allClassDays: string[];
  groups: Group[];
  academicYear: AcademicYear;
  availableAcademicYears: AcademicYear[];
  /** La asistencia de los cursos a exportar: en memoria solo está el curso visible. */
  loadAttendanceForExport: (
    years: AcademicYear[]
  ) => Promise<Map<string, AttendanceRecord[]>>;
  /** false en cursos ya cerrados cuando el usuario no es coordinator. */
  canEdit: boolean;
  /**
   * Solo consulta sea cual sea el curso (coordinador de camino): no se ofrece
   * editar, ni se dice que el motivo sea que el curso está cerrado.
   */
  readOnly?: boolean;
  /** Nombre del grupo, usado en el fichero descargado. */
  scopeLabel: string;
  onUpdate: (
    date: string,
    studentId: string,
    type: "catechism" | "mass",
    status: AttendanceStatus
  ) => void;
  warningMessage?: string;
  warningType?: "no-group" | "no-students";
  isOnline: boolean;
  parentLabel?: string;
  parentBackLabel?: string;
  onParentBack?: () => void;
}

const Historial: React.FC<HistorialProps> = ({
  students,
  classDays,
  allClassDays,
  groups,
  academicYear,
  availableAcademicYears,
  loadAttendanceForExport,
  canEdit,
  readOnly = false,
  scopeLabel,
  onUpdate,
  warningMessage,
  warningType,
  isOnline,
  parentLabel,
  parentBackLabel,
  onParentBack,
}) => {
  const todayRaw = getTodayStr();
  const hasNoGroupAssigned = warningType === "no-group";

  const [showOnlySuspicious, setShowOnlySuspicious] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  const formatPrettyDate = (dateStr: string) => {
    return new Date(`${dateStr}T12:00:00`).toLocaleDateString("es-ES", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const cycleStatus = (current: AttendanceStatus): AttendanceStatus => {
    if (current === "absent") return "present";
    if (current === "present") return "late";
    return "absent";
  };

  const hasParticipationOnDay = (student: Student, day: string) => {
    const record = student.attendanceHistory?.find((record) => record.date === day);

    if (!record) return false;

    const catechismParticipated =
      record.catechism === "present" || record.catechism === "late";

    const massParticipated =
      record.mass === "present" || record.mass === "late";

    return catechismParticipated || massParticipated;
  };

  const historicalDays = useMemo(() => {
    return [...classDays]
      .filter((day) => day <= todayRaw)
      .sort((a, b) => b.localeCompare(a));
  }, [classDays, todayRaw]);

  const suspiciousDays = useMemo(() => {
    if (students.length === 0) return new Set<string>();

    const result = historicalDays.filter((day) => {
      if (day >= todayRaw) return false;

      return students.every((student) => !hasParticipationOnDay(student, day));
    });

    return new Set(result);
  }, [historicalDays, students, todayRaw]);

  const visibleDays = useMemo(() => {
    if (hasNoGroupAssigned) return [];

    if (showOnlySuspicious) {
      return historicalDays.filter((day) => suspiciousDays.has(day));
    }

    return historicalDays;
  }, [historicalDays, showOnlySuspicious, suspiciousDays, hasNoGroupAssigned]);

  const selectedDatePretty = selectedDate ? formatPrettyDate(selectedDate) : "";

  const handleOpenDay = (date: string) => {
    setSelectedDate(date);
    setIsEditing(false);
  };

  const handleBackToList = () => {
    setSelectedDate(null);
    setIsEditing(false);
  };

  if (!selectedDate) {
    return (
      <div className="space-y-6">
        <Banda
          titulo={
            <>
              {onParentBack && (
                <button
                  onClick={onParentBack}
                  className="boton mb-4 flex"
                >
                  <ChevronLeft size={18} />
                  {parentBackLabel ?? "Volver"}
                </button>
              )}
              {/* Dentro de un grupo la cabecera dice otra cosa; si no, ya es este título. */}
              {parentLabel && "Histórico de asistencia"}
            </>
          }
          subtitulo={
            <>
              Aquí puedes revisar días lectivos anteriores y reabrir su asistencia.
              {parentLabel && <span className="mt-1 block font-bold">Grupo: {parentLabel}</span>}
            </>
          }
        >
            {!hasNoGroupAssigned && (
              <>
                <button
                  onClick={() => setShowOnlySuspicious((prev) => !prev)}
                  aria-pressed={showOnlySuspicious}
                  className={showOnlySuspicious ? "boton-principal" : "boton"}
                >
                  <Filter size={16} />
                  {showOnlySuspicious
                    ? "Mostrando sospechosos"
                    : "Filtrar por días sospechosos"}
                </button>

                <AttendanceDownloadButton
                  students={students}
                  // Un histórico es siempre de un grupo, así que todos sus
                  // alumnos comparten el calendario de su etapa.
                  classDaysOf={() => allClassDays}
                  groups={groups}
                  availableYears={availableAcademicYears}
                  loadAttendanceForExport={loadAttendanceForExport}
                  selectedYear={academicYear}
                  scopeLabel={parentLabel ?? scopeLabel}
                  variant="onDark"
                />
              </>
            )}
        </Banda>

        {warningMessage && (
          <div className="p-4 rounded-2xl bg-llama-tenue text-black text-sm">
            <span className="font-bold">Aviso:</span> {warningMessage}
          </div>
        )}

        <div className="bg-white rounded-2xl overflow-hidden">
          <div className="px-4 lg:px-6 pt-5 pb-3">
            <p className="max-w-[70ch] text-sm text-suave">
              Un día se considera sospechoso cuando es lectivo, ya ha pasado y
              ningún catecúmeno tiene registrada participación en esa fecha.
              Tener solo ausencias también cuenta como día sospechoso.
            </p>
          </div>

          {visibleDays.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <div className="w-16 h-16 mx-auto bg-slate-100 text-slate-500 rounded-2xl flex items-center justify-center mb-4">
                <CalendarDays size={28} />
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                No hay días para mostrar
              </h2>
              <p className="text-sm text-slate-500 mt-2">
                {hasNoGroupAssigned
                  ? "No se muestran días porque no tienes ningún grupo asignado."
                  : showOnlySuspicious
                  ? "No hay días sospechosos con los criterios actuales."
                  : getAcademicYearState(academicYear) === "future"
                  ? `El ${academicYear.label} todavía no ha comenzado.`
                  : "Todavía no hay días lectivos pasados en el histórico."}
              </p>
            </div>
          ) : (
            <div className="puntos-entre">
              {visibleDays.map((day) => {
                const isSuspicious = suspiciousDays.has(day);
                const isToday = day === todayRaw;
                const vinieron = students.filter((s) => hasParticipationOnDay(s, day)).length;
                const tasa = students.length ? (vinieron / students.length) * 100 : 0;

                return (
                  <button
                    key={day}
                    onClick={() => handleOpenDay(day)}
                    className="w-full text-left px-4 lg:px-6 py-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-extrabold text-black first-letter:uppercase">
                          {formatPrettyDate(day)}
                        </p>
                        {vinieron > 0 && (
                          <p className={`mt-0.5 text-sm font-bold ${textoDeTasa(tasa)}`}>
                            <span
                              className="mr-2 inline-block h-3 w-3 rounded-full"
                              style={{ backgroundColor: colorDeTasa(tasa) }}
                              aria-hidden="true"
                            />
                            {vinieron === 1 ? "Vino" : "Vinieron"} {vinieron} de {students.length}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isToday && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-700">
                            Hoy
                          </span>
                        )}

                        {isSuspicious && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-700 flex items-center gap-1">
                            <AlertTriangle size={12} />
                            Sospechoso
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Banda
        titulo={
          <>
            <button onClick={handleBackToList} className="boton mb-4 flex">
              <ChevronLeft size={18} />
              Volver al listado
            </button>
            Revisión de asistencia
          </>
        }
        subtitulo={selectedDatePretty}
      >
          {readOnly ? null : !isEditing ? (
            <button
              disabled={!isOnline || !canEdit}
              onClick={() => setIsEditing(true)}
              title={
                !canEdit
                  ? `El ${academicYear.label} está cerrado: solo lo puede corregir un coordinador.`
                  : undefined
              }
              className="boton"
            >
              Editar asistencia
            </button>
          ) : (
            <p className="rounded-full bg-olivo px-5 py-2.5 text-sm font-extrabold text-white">
              Modo edición activo
            </p>
          )}
      </Banda>

      {warningMessage && (
        <div className="p-4 rounded-2xl bg-llama-tenue text-black text-sm">
          <span className="font-bold">Aviso:</span> {warningMessage}
        </div>
      )}

      {isEditing && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800 text-sm">
          <span className="font-bold">Edición activada.</span> Los cambios se
          guardan automáticamente en cuanto marcas o desmarcas asistencia.
        </div>
      )}

      {!isEditing && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-700 text-sm">
          {readOnly ? (
            <>Aquí la asistencia es solo de consulta.</>
          ) : canEdit ? (
            <>
              Pulsa <span className="font-bold">Editar asistencia</span> para
              desbloquear la revisión de este día.
            </>
          ) : (
            <>
              El <span className="font-bold">{academicYear.label}</span> ya está
              cerrado, así que este día es solo de consulta. Si hay que corregir
              algo, contacta con el coordinador.
            </>
          )}
        </div>
      )}

      <div className="bg-white rounded-2xl overflow-hidden">
        <div className="w-full overflow-x-hidden">
          <table className="w-full text-left table-fixed">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-3 lg:px-6 py-4 text-xs font-bold text-slate-500 w-[50%] sm:w-[45%]">
                  Alumno
                </th>
                <th className="px-1 lg:px-6 py-4 text-xs font-bold text-slate-500 text-center">
                  Cat.
                </th>
                <th className="px-1 lg:px-6 py-4 text-xs font-bold text-slate-500 text-center">
                  Misa
                </th>
              </tr>
            </thead>

            <tbody className="puntos-entre">
              {students.map((student) => {
                const record = student.attendanceHistory.find(
                  (h) => h.date === selectedDate
                );

                const statusCat = record?.catechism || "absent";
                const statusMass = record?.mass || "absent";

                return (
                  <tr
                    key={student.id}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="px-3 lg:px-6 py-4">
                      <div className="flex items-center gap-3">
                        <Retrato
                          nombre={student.name}
                          foto={student.photo}
                          className={`h-11 w-11 text-lg ${student.photo ? "" : "hidden sm:flex"}`}
                        />
                        <div className="min-w-0">
                          <p className="font-extrabold leading-tight text-black">{student.name}</p>
                          <p className="text-xs text-suave truncate">{student.school ?? ""}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-1 lg:px-6 py-3 text-center">
                      <MarcaAsistencia
                        tipo="catequesis"
                        estado={statusCat}
                        nombre={student.name}
                        disabled={!isEditing || !isOnline}
                        onClick={() =>
                          onUpdate(selectedDate, student.id, "catechism", cycleStatus(statusCat))
                        }
                      />
                    </td>

                    <td className="px-1 lg:px-6 py-3 text-center">
                      <MarcaAsistencia
                        tipo="misa"
                        estado={statusMass}
                        nombre={student.name}
                        disabled={!isEditing || !isOnline}
                        onClick={() =>
                          onUpdate(selectedDate, student.id, "mass", cycleStatus(statusMass))
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {isEditing && (
        <div className="flex justify-end">
          <button
            onClick={() => setIsEditing(false)}
            className="min-h-11 px-5 py-3 rounded-full bg-indigo-600 text-white font-bold hover:bg-neutral-800 transition-colors"
          >
            Finalizar revisión
          </button>
        </div>
      )}
    </div>
  );
};

export default Historial;