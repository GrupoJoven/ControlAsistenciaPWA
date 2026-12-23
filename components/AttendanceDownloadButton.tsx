import React, { useMemo, useState } from "react";
import Dialogo, { CabeceraDeDialogo } from "./ui/Dialogo";
import { Download, Loader2 } from "lucide-react";
import { AttendanceRecord, Group, Student } from "../types";
import { AcademicYear } from "../src/utils/academicYear";
import {
  buildAttendanceCsv,
  buildAttendanceFileName,
  downloadCsv,
} from "../src/utils/exportAttendance";

type Variant = "primary" | "onDark" | "subtle";

interface AttendanceDownloadButtonProps {
  /** Alumnos incluidos en la descarga. El llamante ya los filtra según el rol. */
  students: Student[];
  /** Los días lectivos de un alumno: los de la etapa de su grupo. */
  classDaysOf: (student: Student) => string[];
  groups: Group[];
  availableYears: AcademicYear[];
  /** Curso preseleccionado en el diálogo. */
  selectedYear: AcademicYear;
  /**
   * La asistencia de los cursos que se van a exportar.
   *
   * No se usa `students[].attendanceHistory` porque ahí solo está el curso que
   * se está viendo: exportar otro curso, o todos, daría un fichero a medias sin
   * avisar. Se pide siempre al descargar, que es una acción deliberada.
   */
  loadAttendanceForExport: (
    years: AcademicYear[]
  ) => Promise<Map<string, AttendanceRecord[]>>;
  /** Nombre del grupo o del alumno, usado en el nombre del fichero. */
  scopeLabel: string;
  buttonLabel?: string;
  variant?: Variant;
  className?: string;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary: "boton-principal",
  onDark: "boton",
  subtle: "boton",
};

const ALL_YEARS = "all";

const AttendanceDownloadButton: React.FC<AttendanceDownloadButtonProps> = ({
  students,
  classDaysOf,
  groups,
  availableYears,
  selectedYear,
  loadAttendanceForExport,
  scopeLabel,
  buttonLabel = "Descargar histórico",
  variant = "subtle",
  className = "",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [choice, setChoice] = useState<string>(selectedYear.key);
  const [isPreparing, setIsPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleOpen = (event: React.MouseEvent) => {
    event.stopPropagation();
    setChoice(selectedYear.key);
    setError(null);
    setIsOpen(true);
  };

  const yearsToExport = useMemo(() => {
    if (choice === ALL_YEARS) return availableYears;

    const found = availableYears.find((year) => year.key === choice);
    return found ? [found] : [selectedYear];
  }, [choice, availableYears, selectedYear]);

  /**
   * Filas que caerán en el fichero, para avisar si no hay nada que descargar.
   * Se cuentan por alumno porque cada etapa lleva su calendario.
   */
  const classDayCount = useMemo(() => {
    return yearsToExport.reduce((total, year) => {
      return (
        total +
        students.reduce(
          (perStudent, student) =>
            perStudent +
            classDaysOf(student).filter((day) => day >= year.start && day <= year.end).length,
          0
        )
      );
    }, 0);
  }, [yearsToExport, students, classDaysOf]);

  const hasData = students.length > 0 && classDayCount > 0;

  const handleDownload = async () => {
    setIsPreparing(true);
    setError(null);

    try {
      const porAlumno = await loadAttendanceForExport(yearsToExport);

      const alumnosConHistorico = students.map((student) => ({
        ...student,
        attendanceHistory: porAlumno.get(student.id) ?? [],
      }));

      const csv = buildAttendanceCsv({
        students: alumnosConHistorico,
        classDaysOf,
        groups,
        years: yearsToExport,
      });

      const fileName = buildAttendanceFileName(
        scopeLabel,
        choice === ALL_YEARS ? null : yearsToExport[0]
      );

      downloadCsv(fileName, csv);
      setIsOpen(false);
    } catch (e) {
      setError(
        "No se pudo reunir la asistencia: " +
          (e instanceof Error ? e.message : String(e))
      );
    } finally {
      setIsPreparing(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className={`${VARIANT_CLASSES[variant]} ${className}`}
        title="Descargar el histórico de asistencia en CSV"
      >
        <Download size={16} />
        {buttonLabel}
      </button>

      {isOpen && (
        <Dialogo
          etiqueta="Descargar histórico"
          onCerrar={() => setIsOpen(false)}
          ocupado={isPreparing}
          cerrarFuera
          className="max-w-md p-6 space-y-5"
        >
            <CabeceraDeDialogo
              titulo="Descargar histórico"
              subtitulo={scopeLabel}
              onCerrar={() => setIsOpen(false)}
              ocupado={isPreparing}
            />

            <div className="space-y-4">
              <label className="block">
                <span className="etiqueta">
                  Periodo
                </span>

                <select
                  className="campo"
                  value={choice}
                  onChange={(event) => setChoice(event.target.value)}
                >
                  {availableYears.map((year) => (
                    <option key={year.key} value={year.key}>
                      {year.label}
                    </option>
                  ))}
                  <option value={ALL_YEARS}>Todo el histórico</option>
                </select>
              </label>

              <p className="text-xs text-slate-500">
                Se descarga un CSV con una fila por alumno y día lectivo, listo
                para abrir en Excel. Los días sin lista pasada aparecen como
                ausencia y se marcan en la columna{" "}
                <span className="font-semibold">Con registro</span>.
              </p>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm text-slate-700">
                <span className="font-bold">{students.length}</span> alumno
                {students.length === 1 ? "" : "s"} ·{" "}
                <span className="font-bold">{classDayCount}</span> día
                {classDayCount === 1 ? "" : "s"} lectivo
                {classDayCount === 1 ? "" : "s"}
              </div>

              {!hasData && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  No hay datos para el periodo seleccionado.
                </div>
              )}

              {error && (
                <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {error}
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                disabled={isPreparing}
                className="boton"
              >
                Cancelar
              </button>

              <button
                type="button"
                disabled={!hasData || isPreparing}
                onClick={() => void handleDownload()}
                className="boton-principal"
              >
                {isPreparing ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <Download size={18} />
                )}
                {isPreparing ? "Reuniendo la asistencia..." : "Descargar CSV"}
              </button>
            </div>
        </Dialogo>
      )}
    </>
  );
};

export default AttendanceDownloadButton;
