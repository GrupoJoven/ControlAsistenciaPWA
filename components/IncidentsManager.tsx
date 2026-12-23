// components/IncidentsManager.tsx
import React, { useEffect, useMemo, useState } from "react";
import Banda from "./ui/Banda";
import Dialogo, { CabeceraDeDialogo, DialogoDeConfirmacion } from "./ui/Dialogo";
import { fechaCorta } from "../src/utils/fechas";
import { Filter, Plus, Trash2, AlertTriangle } from "lucide-react";
import { Group, Student, User } from "../types";
import {
  avisosDeAlta,
  avisosDeBaja,
  borrarIncidencia,
  crearIncidencia,
  grupoDeLaFila,
  leerIncidencias,
  nombreDelAlumno,
  puedeBorrar,
  quienBorra,
  soloElDia,
} from "../src/app/incidencias";
import type {
  FilaDeIncidencia,
  FiltroDeIncidencias,
  Reparto,
} from "../src/app/incidencias";
import { avisar } from "../src/app/avisos";

type GroupCatechistLink = { group_id: string; profile_id: string };

type Props = {
  currentUser: User;
  groups: Group[];
  students: Student[];
  users: User[]; // "incidentUsers" que preparaste en App.tsx
  activeGroupId: string | null;
  groupCatechistLinks: GroupCatechistLink[];
  isOnline: boolean;
};

const IncidentsManager: React.FC<Props> = ({
  currentUser,
  groups,
  students,
  users,
  activeGroupId,
  groupCatechistLinks,
  isOnline,
}) => {
  const isCoordinator = currentUser.role === "coordinator";

  // -----------------------------
  // Filtros UI
  // -----------------------------
  const [filterGroupId, setFilterGroupId] = useState<string>(""); // solo coordinator
  const [filterStudentId, setFilterStudentId] = useState<string>("");
  const [filterProfileId, setFilterProfileId] = useState<string>("");

  // -----------------------------
  // Data / estado
  // -----------------------------
  const [rows, setRows] = useState<FilaDeIncidencia[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");

  // Modal alta
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  /** Los fallos del alta se dicen dentro de su ventana, no detrás. */
  const [createError, setCreateError] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<FilaDeIncidencia | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [newStudentId, setNewStudentId] = useState<string>("");
  const [newIncidentDate, setNewIncidentDate] = useState<string>(soloElDia(new Date().toISOString()));
  const [newDescription, setNewDescription] = useState<string>("");

  // -----------------------------
  // Derivados
  // -----------------------------
  const groupsById = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of groups) m.set(g.id, g.name);
    return m;
  }, [groups]);

  const effectiveGroupId = useMemo(() => {
    // catechist: siempre limitado al grupo activo
    if (!isCoordinator) return activeGroupId ?? "";
    // coordinator: filtro opcional
    return filterGroupId;
  }, [isCoordinator, activeGroupId, filterGroupId]);

  const studentsById = useMemo(() => {
    const m = new Map<string, Student>();
    for (const s of students) m.set(s.id, s);
    return m;
  }, [students]);

  const allowedStudentIdsForCreate = useMemo(() => {
    // Para el modal de alta: limitar alumnos según rol/grupo
    const gid = effectiveGroupId;
    if (!gid) {
      // coordinator sin grupo seleccionado: permite todos
      return new Set(students.map(s => s.id));
    }
    return new Set(students.filter(s => s.groupId === gid).map(s => s.id));
  }, [students, effectiveGroupId]);

  const studentOptionsForFilters = useMemo(() => {
    const gid = effectiveGroupId;
    const list = gid ? students.filter(s => s.groupId === gid) : students;
    return [...list].sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
  }, [students, effectiveGroupId]);

  const profileOptionsForFilters = useMemo(() => {
    // Coordinator: todos los incidentUsers
    if (isCoordinator) {
      return [...users].sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
    }

    // Catechist: solo catequistas vinculados al activeGroupId + coordinadores
    if (!activeGroupId) return [];

    const allowed = new Set<string>();
    for (const link of groupCatechistLinks) {
      if (link.group_id === activeGroupId) allowed.add(link.profile_id);
    }
    for (const u of users) {
      if (u.role === "coordinator") allowed.add(u.id);
    }

    return users
      .filter(u => allowed.has(u.id))
      .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
  }, [isCoordinator, users, groupCatechistLinks, activeGroupId]);

  // Si catechist cambia de grupo activo, reseteamos filtros que podrían quedar inconsistentes
  useEffect(() => {
    if (!isCoordinator) {
      setFilterStudentId("");
      setFilterProfileId("");
      // filterGroupId no aplica
    }
  }, [isCoordinator, activeGroupId]);

  // -----------------------------
  // Leer
  // -----------------------------

  /**
   * Los filtros, tal y como los pide el módulo. De aquí sale también el hueco
   * de la caché, así que cada combinación guarda su propia copia.
   */
  const filtro: FiltroDeIncidencias = {
    usuarioId: currentUser.id,
    esCoordinador: isCoordinator,
    grupoId: effectiveGroupId,
    alumnoId: filterStudentId,
    perfilId: filterProfileId,
  };

  /** Los alumnos del grupo filtrado: el censo lo tiene App, no la tabla. */
  const idsDelGrupo = useMemo(
    () =>
      effectiveGroupId
        ? students.filter((s) => s.groupId === effectiveGroupId).map((s) => s.id)
        : [],
    [students, effectiveGroupId]
  );

  const fetchIncidents = async () => {
    setLoading(true);
    setErrorMsg("");

    try {
      if (!isCoordinator && !activeGroupId) {
        setRows([]);
        setErrorMsg("No tienes un grupo activo seleccionado o asignado.");
        return;
      }

      const leido = await leerIncidencias(filtro, idsDelGrupo);

      // Los tres casos son de la pantalla, no del módulo: él solo dice si lo
      // que trae salió de Supabase o de la copia guardada.
      if (!leido.ok) {
        setRows([]);
        setErrorMsg(
          typeof navigator !== "undefined" && !navigator.onLine
            ? "No hay conexión y no hay incidencias guardadas para estos filtros."
            : leido.error
        );
        return;
      }

      setRows(leido.valor.filas);

      if (leido.valor.deLaCache) {
        setErrorMsg("No hay conexión. Mostrando las últimas incidencias guardadas para estos filtros.");
      }
    } finally {
      setLoading(false);
    }
  };
  // Debounce ligero al cambiar filtros
  useEffect(() => {
    const t = setTimeout(() => void fetchIncidents(), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveGroupId, filterStudentId, filterProfileId]);

  // -----------------------------
  // Crear incidencia
  // -----------------------------
  const canOpenCreate = useMemo(() => {
    if (isCoordinator) return true;
    return !!activeGroupId; // catechist necesita grupo activo
  }, [isCoordinator, activeGroupId]);

  const openCreate = () => {
    if (!canOpenCreate) return;
    setCreateError("");
    setNewIncidentDate(soloElDia(new Date().toISOString()));
    setNewDescription("");
    setNewStudentId("");

    // si solo hay un alumno, lo preselecciona
    const opts = Array.from(allowedStudentIdsForCreate);
    if (opts.length === 1) setNewStudentId(opts[0]);

    setIsCreateOpen(true);
  };

  // -----------------------------
  // Avisar
  // -----------------------------

  /** Quién es quién, para que el mapeo pueda repartir los avisos. */
  const reparto: Reparto = useMemo(
    () => ({ grupos: groups, usuarios: users, enlaces: groupCatechistLinks }),
    [groups, users, groupCatechistLinks]
  );

  /**
   * A quién se avisa y con qué palabras lo dice el mapeo; mandarlo es de
   * `avisos.ts`. Aquí solo queda que un push que no sale **no** deshace la
   * incidencia, que ya está guardada: se registra y se sigue.
   */
  const avisarDelAlta = async (alumnoId: string) => {
    try {
      const mandado = await avisar(avisosDeAlta(alumnoId, studentsById, reparto));

      if (!mandado.ok) {
        console.error("[incidents] Error enviando push:", mandado.error);
      }
    } catch (e) {
      console.error("[incidents] La incidencia se creó, pero falló el envío de push:", e);
    }
  };

  const avisarDeLaBaja = async (fila: FilaDeIncidencia) => {
    try {
      const mandado = await avisar(
        avisosDeBaja(fila, quienBorra(currentUser), studentsById, reparto)
      );

      if (!mandado.ok) {
        console.error("[incidents] Error enviando push de borrado:", mandado.error);
      }
    } catch (e) {
      console.error("[incidents] La incidencia se borró, pero falló el envío de push de borrado:", e);
    }
  };

  const createIncident = async () => {
    if (!isOnline) {
      setCreateError("No hay conexión. No se pueden crear incidencias hasta que vuelva internet.");
      return;
    }
    setCreateError("");

    const sid = newStudentId.trim();
    const d = newIncidentDate.trim();
    const desc = newDescription.trim();

    if (!sid) {
      setCreateError("Selecciona un alumno.");
      return;
    }
    if (!allowedStudentIdsForCreate.has(sid)) {
      setCreateError("No tienes permiso para registrar incidencias para ese alumno.");
      return;
    }
    if (!d) {
      setCreateError("Selecciona la fecha de la incidencia.");
      return;
    }
    if (!desc) {
      setCreateError("Escribe una descripción.");
      return;
    }

    setSaving(true);
    try {
      const creada = await crearIncidencia({
        alumnoId: sid,
        fecha: d,
        descripcion: desc,
        autorId: currentUser.id,
      });

      if (!creada.ok) {
        setCreateError(creada.error);
        return;
      }

      await avisarDelAlta(sid);

      setIsCreateOpen(false);
      await fetchIncidents();
    } finally {
      setSaving(false);
    }
  };

  // -----------------------------
  // Borrar incidencia
  // -----------------------------
  const deleteIncident = async (fila: FilaDeIncidencia) => {
    if (!isOnline) {
      setErrorMsg("No hay conexión. No se pueden eliminar incidencias hasta que vuelva internet.");
      return;
    }
    setLoading(true);
    setErrorMsg("");
    try {
      const borrada = await borrarIncidencia(fila.incident_id);

      if (!borrada.ok) {
        setConfirmDelete(null);
        setErrorMsg(borrada.error);
        return;
      }

      setConfirmDelete(null);
      await avisarDeLaBaja(fila);

      await fetchIncidents();
    } finally {
      setLoading(false);
    }
  };

  // -----------------------------
  // UI
  // -----------------------------
  const headerSubtitle = useMemo(() => {
    if (isCoordinator) return "Filtra por grupo, alumno y/o catequista.";
    const gname = activeGroupId ? groupsById.get(activeGroupId) : "";
    return gname ? `Mostrando incidencias del grupo activo: ${gname}` : "Mostrando incidencias del grupo activo.";
  }, [isCoordinator, activeGroupId, groupsById]);

  const clearFilters = () => {
    if (isCoordinator) setFilterGroupId("");
    setFilterStudentId("");
    setFilterProfileId("");
  };

  const groupFilterDisabled = !isCoordinator;
  const activeFilters = [isCoordinator && filterGroupId, filterStudentId, filterProfileId].filter(
    Boolean
  ).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <Banda subtitulo={headerSubtitle}>
          <button onClick={clearFilters} className="boton">
            Limpiar filtros
          </button>

          <button
            onClick={openCreate}
            disabled={!canOpenCreate || !isOnline}
            className="boton-principal"
          >
            <Plus size={18} />
            Nueva incidencia
          </button>
      </Banda>

      {/* Filtros: en el móvil, plegados, para que las incidencias salgan primero. */}
      <div className="bg-white rounded-2xl p-4 lg:p-6">
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          aria-controls="incidencias-filtros"
          className="boton w-full md:hidden"
        >
          <Filter size={18} aria-hidden="true" />
          {filtersOpen ? "Ocultar filtros" : "Filtros"}
          {activeFilters > 0 && ` (${activeFilters})`}
        </button>
        <div
          id="incidencias-filtros"
          className={`${filtersOpen ? "mt-4 grid" : "hidden"} grid-cols-1 gap-4 md:mt-0 md:grid md:grid-cols-3`}
        >
          {/* Grupo (solo coordinator) */}
          <div>
            <label htmlFor="incidencia-grupo" className="etiqueta">
              Grupo
            </label>
            <select id="incidencia-grupo"
              className={`w-full px-4 py-3 rounded-xl border-2 text-sm ${
                groupFilterDisabled
                  ? "bg-white border-campo text-slate-500 cursor-not-allowed"
                  : "bg-white border-campo"
              }`}
              value={isCoordinator ? filterGroupId : (activeGroupId ?? "")}
              onChange={(e) => setFilterGroupId(e.target.value)}
              disabled={groupFilterDisabled}
            >
              {isCoordinator && <option value="">Todos</option>}
              {(isCoordinator ? groups : groups.filter(g => g.id === activeGroupId)).map(g => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          {/* Alumno */}
          <div>
            <label htmlFor="incidencia-alumno" className="etiqueta">
              Alumno
            </label>
            <select id="incidencia-alumno"
              className="campo"
              value={filterStudentId}
              onChange={(e) => setFilterStudentId(e.target.value)}
            >
              <option value="">Todos</option>
              {studentOptionsForFilters.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Catequista */}
          <div>
            <label htmlFor="incidencia-catequista" className="etiqueta">
              Catequista
            </label>
            <select id="incidencia-catequista"
              className="campo"
              value={filterProfileId}
              onChange={(e) => setFilterProfileId(e.target.value)}
            >
              <option value="">Todos</option>
              {profileOptionsForFilters.map(u => (
                <option key={u.id} value={u.id}>
                  {u.name} {u.role === "coordinator" ? "(Coord.)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 p-4 rounded-2xl border border-red-200 bg-red-50 text-red-800 text-sm">
            <div className="flex items-start gap-2">
              <AlertTriangle size={18} className="mt-0.5" />
              <div>{errorMsg}</div>
            </div>
          </div>
        )}
      </div>

      {/* Lista */}
      <div className="bg-white rounded-3xl overflow-hidden">
        <div className="px-5 pt-5 pb-2 lg:px-7 flex flex-wrap items-baseline justify-between gap-x-4">
          <div className="text-lg font-extrabold text-black">
            {loading ? "Cargando..." : `Resultados: ${rows.length}`}
          </div>
          <div className="text-xs text-slate-500">
            Orden: más recientes a más antiguas
          </div>
        </div>

        {rows.length === 0 && !loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            No hay incidencias con los filtros actuales.
          </div>
        ) : (
          <div className="puntos-entre">
            {rows.map((r) => {
              const studentName = nombreDelAlumno(r, studentsById);

              const studentGroupId = grupoDeLaFila(r, studentsById);

              const groupName = studentGroupId ? (groupsById.get(studentGroupId) ?? "") : "";

              const reporterName = r.reporter?.name ?? "—";

              return (
                <div key={r.incident_id} className="px-5 py-[18px] lg:px-7">
                  <div className="flex flex-col lg:flex-row lg:items-start gap-4 justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mr-1 text-lg font-extrabold text-black">{studentName}</span>
                        {groupName && (
                          <span className="text-xs font-bold px-2 py-1 rounded-full bg-slate-100 text-slate-700">
                            {groupName}
                          </span>
                        )}
                        <span className="text-xs font-bold px-2 py-1 rounded-full bg-indigo-50 text-indigo-700">
                          {fechaCorta(r.incident_date)}
                        </span>
                        <span className="text-xs font-semibold text-slate-500">
                          Registrado: {fechaCorta(r.registration_date)}
                        </span>
                      </div>

                      <div className="text-xs text-slate-500">
                        Registrado por: <span className="font-semibold text-slate-700">{reporterName}</span>
                      </div>

                      <div className="pt-1 max-w-[68ch] text-base text-black whitespace-pre-wrap">
                        {r.description}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {puedeBorrar(r, currentUser) && (
                        <button
                          onClick={() => setConfirmDelete(r)}
                          disabled={!isOnline}
                          aria-label={`Eliminar la incidencia de ${studentName} del ${fechaCorta(r.incident_date)}`}
                          className="boton"
                        >
                          <Trash2 size={16} />
                          Eliminar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Crear */}
      {isCreateOpen && (
        <Dialogo
          etiqueta="Nueva incidencia"
          onCerrar={() => setIsCreateOpen(false)}
          ocupado={saving}
          className="max-w-xl p-5 sm:p-6 space-y-5"
        >
              <CabeceraDeDialogo
                titulo="Nueva incidencia"
                subtitulo={
                  isCoordinator
                    ? "Puedes registrarla para cualquier alumno. Si has filtrado por grupo, solo salen los de ese grupo."
                    : "Registrando en tu grupo activo."
                }
                onCerrar={() => setIsCreateOpen(false)}
                ocupado={saving}
              />
              <div className="space-y-4">
                <div>
                  <label htmlFor="incidencia-alumno-2" className="etiqueta">
                    Alumno
                  </label>
                  <select id="incidencia-alumno-2"
                    className="campo"
                    value={newStudentId}
                    onChange={(e) => setNewStudentId(e.target.value)}
                  >
                    <option value="">Selecciona...</option>
                    {studentOptionsForFilters
                      .filter(s => allowedStudentIdsForCreate.has(s.id))
                      .map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="incidencia-fecha-de-la-incidencia" className="etiqueta">
                    Fecha de la incidencia
                  </label>
                  <input id="incidencia-fecha-de-la-incidencia"
                    type="date"
                    className="campo"
                    value={newIncidentDate}
                    onChange={(e) => setNewIncidentDate(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="incidencia-descripcion" className="etiqueta">
                    Descripción
                  </label>
                  <textarea id="incidencia-descripcion"
                    className="campo min-h-[120px]"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Describe brevemente la incidencia..."
                  />
                </div>

                {createError && (
                  <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-red-800 text-sm">
                    <div className="flex items-start gap-2">
                      <AlertTriangle size={18} className="mt-0.5" />
                      <div role="alert">{createError}</div>
                    </div>
                  </div>
                )}

                <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(false)}
                    disabled={saving}
                    className="boton"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void createIncident()}
                    disabled={saving || !isOnline}
                    className="boton-principal"
                  >
                    {saving ? "Guardando..." : "Guardar"}
                  </button>
                </div>
              </div>
        </Dialogo>
      )}

      {confirmDelete && (
        <DialogoDeConfirmacion
          titulo="Eliminar incidencia"
          accion="Eliminar"
          accionEnCurso="Eliminando..."
          peligro
          ocupado={loading}
          onConfirmar={() => void deleteIncident(confirmDelete)}
          onCerrar={() => setConfirmDelete(null)}
        >
          <p>
            Vas a eliminar la incidencia de{" "}
            <span className="font-bold">{nombreDelAlumno(confirmDelete, studentsById)}</span> del{" "}
            {fechaCorta(confirmDelete.incident_date)}. No se puede deshacer.
          </p>
        </DialogoDeConfirmacion>
      )}
    </div>
  );
};

export default IncidentsManager;