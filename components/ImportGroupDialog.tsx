import React, { useMemo, useState } from "react";
import Dialogo, { CabeceraDeDialogo } from "./ui/Dialogo";
import {
  AlertTriangle,
  Check,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { Group, User } from "../types";
import {
  ImportIssue,
  ImportedStudent,
  REQUIRED_COLUMNS,
  buildTemplateCsv,
  parseStudentFile,
} from "../src/utils/studentImport";
import { downloadCsv } from "../src/utils/exportAttendance";
import { Stage, getGroupStage } from "../src/utils/stages";

/** Prefijos admitidos. Deben coincidir con los de create_group_with_students(). */
const VALID_PREFIXES = [
  "1º PRECONFIRMACIÓN",
  "2º PRECONFIRMACIÓN",
  "1º CONFIRMACIÓN",
  "2º CONFIRMACIÓN",
];

interface ImportGroupDialogProps {
  groups: Group[];
  catechists: User[];
  /** Etapa a la que se limita el coordinador, o null si puede crear de las dos. */
  allowedStage: Stage | null;
  onClose: () => void;
  onCreate: (
    name: string,
    catechistIds: string[],
    students: ImportedStudent[]
  ) => Promise<void>;
}

const ImportGroupDialog: React.FC<ImportGroupDialogProps> = ({
  groups,
  catechists,
  allowedStage,
  onClose,
  onCreate,
}) => {
  // Un coordinador de etapa solo ve los prefijos de la suya. La RPC vuelve a
  // comprobarlo en el servidor.
  const validPrefixes = useMemo(
    () =>
      allowedStage
        ? VALID_PREFIXES.filter((prefix) => getGroupStage(prefix) === allowedStage)
        : VALID_PREFIXES,
    [allowedStage]
  );

  const [name, setName] = useState("");
  const [selectedCatechistIds, setSelectedCatechistIds] = useState<string[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [students, setStudents] = useState<ImportedStudent[]>([]);
  const [issues, setIssues] = useState<ImportIssue[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedName = name.trim();

  const nameError = useMemo(() => {
    if (trimmedName === "") return null; // Todavía no ha escrito nada: no se regaña.

    if (!validPrefixes.some((prefix) => trimmedName.startsWith(prefix))) {
      return `Debe empezar por ${validPrefixes.join(", ")}.`;
    }

    const exists = groups.some(
      (group) => group.name.trim().toUpperCase() === trimmedName.toUpperCase()
    );
    if (exists) return "Ya existe un grupo con ese nombre.";

    return null;
  }, [trimmedName, groups, validPrefixes]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;

    setIsParsing(true);
    setError(null);
    setFileName(file.name);

    try {
      const result = await parseStudentFile(file);
      setStudents(result.students);
      setIssues(result.issues);
    } catch (e: any) {
      setStudents([]);
      setIssues([{ row: 1, message: e?.message ?? "No se pudo leer el fichero." }]);
    } finally {
      setIsParsing(false);
    }
  };

  const toggleCatechist = (id: string) => {
    setSelectedCatechistIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const canCreate =
    trimmedName !== "" &&
    !nameError &&
    selectedCatechistIds.length > 0 &&
    students.length > 0 &&
    issues.length === 0 &&
    !isParsing &&
    !isCreating;

  const handleCreate = async () => {
    setIsCreating(true);
    setError(null);

    try {
      await onCreate(trimmedName, selectedCatechistIds, students);
    } catch (e: any) {
      setError(e?.message ?? "No se pudo crear el grupo.");
      setIsCreating(false);
    }
  };

  return (
    <Dialogo
      etiqueta="Crear grupo nuevo"
      onCerrar={onClose}
      ocupado={isCreating}
      className="max-w-3xl p-5 sm:p-6 space-y-6"
    >
        <CabeceraDeDialogo titulo="Crear grupo nuevo" onCerrar={onClose} ocupado={isCreating} />

        <div className="space-y-6">
          {/* --- Nombre --- */}
          <div>
            <label htmlFor="grupo-nombre" className="etiqueta">
              Nombre del grupo
            </label>
            <input
              id="grupo-nombre"
              aria-describedby="grupo-nombre-ayuda"
              aria-invalid={!!nameError}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`${validPrefixes[0]} (A)`}
              className={`mt-2 w-full px-4 py-3 border-2 rounded-xl text-sm font-semibold focus:ring-2 ${
                nameError
                  ? "border-red-300 focus:ring-red-400"
                  : "border-campo focus:ring-indigo-500"
              }`}
            />
            {nameError ? (
              <p id="grupo-nombre-ayuda" className="text-sm text-baja mt-2 font-bold">{nameError}</p>
            ) : (
              <p id="grupo-nombre-ayuda" className="text-xs text-slate-500 mt-2">
                Los espacios sobrantes al principio y al final se quitan solos.
              </p>
            )}
          </div>

          {/* --- Catequistas --- */}
          <div>
            <p className="etiqueta">
              Catequistas asignados ({selectedCatechistIds.length})
            </p>

            <div className="mt-2 border border-slate-200 rounded-2xl max-h-44 overflow-y-auto puntos-entre">
              {catechists.length === 0 && (
                <p className="px-4 py-3 text-sm text-slate-500">No hay catequistas disponibles.</p>
              )}

              {catechists.map((catechist) => {
                const selected = selectedCatechistIds.includes(catechist.id);

                return (
                  <button
                    key={catechist.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleCatechist(catechist.id)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 text-left"
                  >
                    <span className="text-sm font-semibold text-slate-800 truncate">
                      {catechist.name || catechist.email}
                    </span>

                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                        selected
                          ? "bg-indigo-600 border-indigo-600 text-white"
                          : "border-slate-300"
                      }`}
                    >
                      {selected && <Check size={14} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* --- Fichero --- */}
          <div>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="etiqueta">
                Fichero de alumnos
              </p>

              <button
                type="button"
                onClick={() => downloadCsv("plantilla_alumnos.csv", buildTemplateCsv())}
                className="flex min-h-11 items-center gap-1 text-sm font-bold text-black underline underline-offset-4"
              >
                <Download size={14} />
                Descargar plantilla
              </button>
            </div>

            <label className="mt-2 flex flex-col items-center justify-center gap-2 px-4 py-8 border-2 border-dashed border-slate-300 rounded-2xl cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/40 transition-colors focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-black">
              <input
                type="file"
                accept=".csv,.xlsx"
                className="sr-only"
                onChange={(e) => void handleFile(e.target.files?.[0])}
              />

              {isParsing ? (
                <Loader2 size={28} className="text-indigo-500 animate-spin" />
              ) : fileName ? (
                <FileSpreadsheet size={28} className="text-indigo-600" />
              ) : (
                <Upload size={28} className="text-slate-400" />
              )}

              <span className="text-sm font-semibold text-slate-700">
                {fileName ?? "Selecciona un fichero .csv o .xlsx"}
              </span>

              <span className="text-xs text-slate-500 text-center">
                Columnas: {REQUIRED_COLUMNS.join(", ")}
              </span>
            </label>
          </div>

          {/* --- Resultado del análisis --- */}
          {issues.length > 0 && (
            <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-4">
              <p className="font-extrabold text-red-800 flex items-center gap-2 text-sm">
                <AlertTriangle size={16} />
                {issues.length} problema{issues.length === 1 ? "" : "s"} en el fichero. No se
                importará nada hasta corregirlo.
              </p>

              <ul className="mt-3 space-y-1 max-h-48 overflow-y-auto text-sm text-red-900">
                {issues.slice(0, 50).map((issue, i) => (
                  <li key={i}>
                    <span className="font-bold">Fila {issue.row}</span>
                    {issue.column ? ` · ${issue.column}` : ""} — {issue.message}
                  </li>
                ))}
                {issues.length > 50 && (
                  <li className="font-bold">…y {issues.length - 50} más.</li>
                )}
              </ul>
            </div>
          )}

          {students.length > 0 && issues.length === 0 && (
            <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-4">
              <p className="font-extrabold text-emerald-800 text-sm flex items-center gap-2">
                <Check size={16} />
                {students.length} alumno{students.length === 1 ? "" : "s"} listos para importar
              </p>

              <div className="mt-3 max-h-40 overflow-y-auto text-sm text-emerald-900 space-y-1">
                {students.slice(0, 10).map((student, i) => (
                  <div key={i} className="truncate">
                    {student.name}
                    {student.dni ? ` · ${student.dni}` : ""}
                  </div>
                ))}
                {students.length > 10 && (
                  <div className="font-bold">…y {students.length - 10} más.</div>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-2xl border-2 border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
              <span className="font-bold">No se ha creado nada.</span> {error}
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={isCreating}
            className="boton"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={() => void handleCreate()}
            disabled={!canCreate}
            className={`min-h-11 px-6 py-3 rounded-full font-extrabold flex items-center justify-center gap-2 ${
              canCreate
                ? "bg-indigo-600 text-white hover:bg-neutral-800"
                : "bg-slate-200 text-slate-500 cursor-not-allowed"
            }`}
          >
            {isCreating && <Loader2 size={16} className="animate-spin" />}
            {isCreating ? "Creando..." : "Crear"}
          </button>
        </div>
    </Dialogo>
  );
};

export default ImportGroupDialog;
