import React, { useEffect, useMemo, useState } from "react";
import { BellOff, Calendar, Check, Lock, Pencil, Plus, Search, UserCheck, Users } from "lucide-react";
import { ParishEvent, User } from "../types";
import { normalizeSearchText } from "../src/utils/text";
import type { Monitor } from "../src/utils/monitors";
import {
  ALL_GRADES,
  ALL_STAGES,
  EventGrade,
  EventStage,
  EventTarget,
  GRADE_LABELS,
  MONITOR_STAGES,
  STAGE_LABELS,
  Stage,
  canManageEventStage,
  eventStorageOf,
  eventTargets,
  getEventAudienceLabel,
  isCatechesisStage,
  isGlobalCoordinator,
  isMonitorStage,
  isMonitorStageUser,
  isTargetedEvent,
} from "../src/utils/stages";

/**
 * A quién va un evento de etapa: una casilla por etapa y, en las de
 * catequesis marcadas, el curso. Sustituye al desplegable de una sola etapa
 * con "Ambas etapas", que ahora es marcar preconfirmación y confirmación.
 *
 * Quien coordina una etapa no elige: la suya, bloqueada (RLS lo impone
 * igualmente), con el curso si es de catequesis.
 *
 * Si va a comunión o postcomunión se avisa de que sus monitores no reciben
 * notificación: no tienen usuario de la app. El aviso push sí le llega a su
 * coordinador.
 */
const TargetPicker: React.FC<{
  value: EventTarget[];
  onChange: (targets: EventTarget[]) => void;
  fixedStage: Stage | null;
}> = ({ value, onChange, fixedStage }) => {
  const targetOf = (stage: Stage) => value.find((t) => t.stage === stage);

  const toggle = (stage: Stage) =>
    onChange(
      targetOf(stage)
        ? value.filter((t) => t.stage !== stage)
        : ALL_STAGES.flatMap((s) =>
            s === stage ? [{ stage, grade: 0 as EventGrade }] : value.filter((t) => t.stage === s)
          )
    );

  const setGrade = (stage: Stage, grade: EventGrade) =>
    onChange(value.map((t) => (t.stage === stage ? { ...t, grade } : t)));

  const gradeSelect = (stage: Stage) => (
    <select
      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-sm"
      value={targetOf(stage)?.grade ?? 0}
      onChange={(e) => setGrade(stage, Number(e.target.value) as EventGrade)}
      title={`¿A qué curso de ${STAGE_LABELS[stage].toLowerCase()} va?`}
    >
      <option value={0}>{GRADE_LABELS[0]}</option>
      {ALL_GRADES.map((g) => (
        <option key={g} value={g}>
          Solo {GRADE_LABELS[g]} curso
        </option>
      ))}
    </select>
  );

  const monitorStagesChosen = MONITOR_STAGES.filter((s) => !!targetOf(s));

  const monitorNotice = monitorStagesChosen.length > 0 && (
    <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      <BellOff size={14} className="mt-0.5 shrink-0" />
      <span>
        Los monitores de{" "}
        {monitorStagesChosen.map((s) => STAGE_LABELS[s].toLowerCase()).join(" y de ")} no
        recibirán ninguna notificación, porque no tienen usuario de la app (sí su
        coordinador). Se les podrá pasar lista igualmente.
      </span>
    </p>
  );

  if (fixedStage) {
    return (
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div
            className="px-4 py-2 bg-slate-100 border border-slate-200 rounded-xl text-sm text-slate-600 flex items-center gap-2 sm:flex-1"
            title="Solo puedes gestionar eventos de tu etapa"
          >
            <Lock size={14} className="text-slate-400 shrink-0" />
            {STAGE_LABELS[fixedStage]}
          </div>
          {isCatechesisStage(fixedStage) && <div className="sm:flex-1">{gradeSelect(fixedStage)}</div>}
        </div>
        {monitorNotice}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">
        ¿A quién va dirigido?
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {ALL_STAGES.map((stage) => {
          const chosen = !!targetOf(stage);

          return (
            <div
              key={stage}
              className={`rounded-xl border px-3 py-2 space-y-2 transition-colors ${
                chosen ? "border-indigo-200 bg-indigo-50/50" : "border-slate-200 bg-slate-50"
              }`}
            >
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-indigo-600 shrink-0"
                  checked={chosen}
                  onChange={() => toggle(stage)}
                />
                <span className={`text-sm font-semibold ${chosen ? "text-slate-800" : "text-slate-500"}`}>
                  {STAGE_LABELS[stage]}
                </span>
                {isMonitorStage(stage) && (
                  <span className="ml-auto text-[9px] font-bold uppercase tracking-wide text-violet-500">
                    Monitores
                  </span>
                )}
              </label>
              {chosen && isCatechesisStage(stage) && gradeSelect(stage)}
            </div>
          );
        })}
      </div>
      {value.length === 0 && (
        <p className="text-xs text-slate-400 ml-1">Marca al menos una etapa.</p>
      )}
      {monitorNotice}
    </div>
  );
};

interface AgendaManagerProps {
  currentUser: User;
  events: ParishEvent[];
  /** Perfiles a los que se puede invitar a un evento específico. */
  users: User[];
  /**
   * Monitores de comunión y postcomunión a los que se puede invitar. Son los
   * que el usuario puede leer: todos el global, los de su etapa el coordinador
   * de monitores, ninguno los demás.
   */
  monitors: Monitor[];
  /** Devuelve true si el evento se ha creado: solo entonces se limpia todo. */
  onAdd: (e: {
    title: string;
    date: string;
    stage: EventStage;
    grade: EventGrade;
    inviteOnly: boolean;
    countsForAttendance: boolean;
    inviteeIds: string[];
    monitorInviteeIds: string[];
    /** Las filas de parish_event_targets: vacío salvo en uno de varias etapas. */
    targets?: EventTarget[];
  }) => Promise<boolean>;
  /** Devuelve true si se ha guardado: solo entonces se cierra el diálogo. */
  onUpdate: (
    id: string,
    changes: {
      title: string;
      date: string;
      stage: EventStage;
      grade: EventGrade;
      countsForAttendance: boolean;
      inviteeIds: string[];
      monitorInviteeIds: string[];
      /** undefined = no tocarlos (un evento específico no tiene). */
      targets?: EventTarget[];
    }
  ) => Promise<boolean>;
  onRemove: (id: string) => void;
}

/**
 * Un invitado posible, sea perfil o monitor. Las dos listas se guardan en
 * tablas distintas y sus ids podrían coincidir, así que en el formulario van
 * con prefijo: "p:<id>" un perfil, "m:<id>" un monitor.
 */
interface InviteeCandidate {
  key: string;
  name: string;
  group: string;
}

const profileKey = (id: string) => `p:${id}`;
const monitorKey = (id: string) => `m:${id}`;

/** Las claves del formulario, separadas en las dos listas que se guardan. */
const splitInviteeKeys = (keys: readonly string[]) => ({
  inviteeIds: keys.filter((k) => k.startsWith("p:")).map((k) => k.slice(2)),
  monitorInviteeIds: keys.filter((k) => k.startsWith("m:")).map((k) => k.slice(2)),
});

const inviteeKeysOf = (event: ParishEvent): string[] => [
  ...event.inviteeIds.map(profileKey),
  ...(event.monitorInviteeIds ?? []).map(monitorKey),
];

const inviteeCountOf = (event: ParishEvent): number =>
  event.inviteeIds.length + (event.monitorInviteeIds ?? []).length;

/**
 * Buscador con casillas para elegir invitados. Lo comparten el formulario de
 * creación y el de edición, que se manejan igual.
 */
const InviteePicker: React.FC<{
  candidates: InviteeCandidate[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}> = ({ candidates, selectedIds, onChange }) => {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = normalizeSearchText(query);
    if (!needle) return candidates;
    return candidates.filter((u) => normalizeSearchText(u.name).includes(needle));
  }, [candidates, query]);

  // Con una sola clase de invitado no hace falta encabezado.
  const showGroups = new Set(candidates.map((c) => c.group)).size > 1;

  const toggle = (id: string) =>
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((v) => v !== id)
        : [...selectedIds, id]
    );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-bold text-slate-600 uppercase tracking-widest">
          Invitados · {selectedIds.length}
        </span>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-xs font-bold text-slate-500 hover:text-red-600"
          >
            Quitar todos
          </button>
        )}
      </div>

      <div className="relative">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          type="text"
          placeholder="Buscar por nombre..."
          className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="max-h-56 overflow-y-auto rounded-xl bg-white border border-slate-200 divide-y divide-slate-50">
        {filtered.map((u, i) => (
          <React.Fragment key={u.key}>
            {showGroups && u.group !== filtered[i - 1]?.group && (
              <p className="px-3 pt-3 pb-1 text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50/60">
                {u.group}
              </p>
            )}
            <label className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                className="w-4 h-4 accent-indigo-600 shrink-0"
                checked={selectedIds.includes(u.key)}
                onChange={() => toggle(u.key)}
              />
              <span className="text-sm text-slate-700 truncate">{u.name}</span>
            </label>
          </React.Fragment>
        ))}

        {filtered.length === 0 && (
          <p className="px-3 py-4 text-xs text-slate-400 text-center">
            Nadie con ese nombre.
          </p>
        )}
      </div>
    </div>
  );
};

/** parish_events.date llega como "2026-09-11T18:00:00" (o con espacio), y el
 *  input datetime-local quiere exactamente "2026-09-11T18:00". */
const toDateTimeInput = (date: string): string =>
  String(date).replace(" ", "T").slice(0, 16);

const AgendaManager: React.FC<AgendaManagerProps> = ({
  currentUser,
  events,
  users,
  monitors,
  onAdd,
  onUpdate,
  onRemove,
}) => {
  const isGlobal = isGlobalCoordinator(currentUser);

  /**
   * Un coordinador de comunión o de postcomunión no gestiona eventos de la
   * catequesis: gestiona las REUNIONES de sus monitores. No tienen cursos, así
   * que una reunión de etapa es solo título, fecha y si cuenta para la
   * asistencia; y una de solo invitados, la lista de sus monitores invitados.
   */
  const isMonitorAgenda = isMonitorStageUser(currentUser);

  const words = isMonitorAgenda
    ? { one: "reunión", add: "Añadir nueva reunión", list: "Reuniones programadas", remove: "Eliminar reunión", edit: "Editar reunión", created: "Reunión" }
    : { one: "evento", add: "Añadir Nuevo Evento", list: "Eventos Activos", remove: "Eliminar evento", edit: "Editar evento", created: "Evento" };


  // El coordinador global elige a quién afecta el evento; el de etapa solo
  // puede crear eventos de la suya (RLS lo impone igualmente).
  const fixedStage: Stage | null = isGlobal ? null : (currentUser.stage ?? null);

  /** Los destinatarios con los que empieza el formulario: ninguno, o su etapa. */
  const initialTargets = (): EventTarget[] =>
    fixedStage ? [{ stage: fixedStage, grade: 0 }] : [];

  const [newTitle, setNewTitle] = useState("");
  const [newDateTime, setNewDateTime] = useState("");
  const [newTargets, setNewTargets] = useState<EventTarget[]>(initialTargets);
  const [inviteOnly, setInviteOnly] = useState(false);
  const [countsForAttendance, setCountsForAttendance] = useState(true);
  const [inviteeIds, setInviteeIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<{ action: string; detail: string } | null>(null);
  const [eventToDelete, setEventToDelete] = useState<ParishEvent | null>(null);

  // Evento que se está editando, con sus campos aparte: así se puede cancelar
  // sin tocar nada y el diálogo no depende de que la lista se recargue.
  const [editing, setEditing] = useState<ParishEvent | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDateTime, setEditDateTime] = useState("");
  const [editTargets, setEditTargets] = useState<EventTarget[]>([]);
  const [editCounts, setEditCounts] = useState(true);
  const [editInviteeIds, setEditInviteeIds] = useState<string[]>([]);

  // El aviso se va solo: si se quedara fijo, al rato ya no se sabría a qué
  // evento se refiere.
  useEffect(() => {
    if (!notice) return;

    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  /**
   * Cómo se guarda lo que dice el formulario. En un evento específico la etapa
   * solo decide quién lo gestiona (y RLS la comprueba), no a quién va
   * dirigido: eso lo dice la lista de invitados, así que no lleva
   * destinatarios. En uno de etapa, `eventStorageOf` decide si basta con
   * `stage` y `grade` o hacen falta filas.
   */
  const storageFor = (isInviteOnly: boolean, targets: EventTarget[]) =>
    isInviteOnly
      ? { stage: (fixedStage ?? "all") as EventStage, grade: 0 as EventGrade, targets: [] }
      : eventStorageOf(targets);

  /**
   * A quién se puede invitar: los perfiles de la app y los monitores de
   * comunión y postcomunión, cada uno en su grupo. El coordinador de una etapa
   * de monitores solo invita a sus monitores: los perfiles de la catequesis no
   * son cosa suya. Los monitores dados de baja no salen, salvo los que ya
   * estén en la lista del evento que se edita, para poder quitarlos.
   */
  const buildCandidates = (keepKeys: readonly string[]): InviteeCandidate[] => {
    const byName = (a: { name: string }, b: { name: string }) =>
      a.name.localeCompare(b.name, "es", { sensitivity: "base" });

    const profiles: InviteeCandidate[] = isMonitorAgenda
      ? []
      : users
          .filter((u) => u.role === "catechist" || u.role === "coordinator" || u.role === "camino")
          // Los de comunión y postcomunión se invitan por su ficha de monitor.
          .filter((u) => !isMonitorStage(u.stage))
          .sort(byName)
          .map((u) => ({ key: profileKey(u.id), name: u.name, group: "Catequistas" }));

    const monitorGroups = MONITOR_STAGES.flatMap((s) =>
      monitors
        .filter((m) => m.stage === s && (m.active || keepKeys.includes(monitorKey(m.id))))
        .sort(byName)
        .map((m) => ({
          key: monitorKey(m.id),
          name: m.active ? m.name : `${m.name} (de baja)`,
          group: `Monitores de ${STAGE_LABELS[s].toLowerCase()}`,
        }))
    );

    return [...profiles, ...monitorGroups];
  };

  const candidates = useMemo(() => buildCandidates([]), [users, monitors, isMonitorAgenda]);

  const editCandidates = useMemo(
    () => buildCandidates(editing ? inviteeKeysOf(editing) : []),
    [users, monitors, isMonitorAgenda, editing]
  );

  const nameByKey = useMemo(
    () =>
      new Map<string, string>([
        ...users.map((u) => [profileKey(u.id), u.name] as [string, string]),
        ...monitors.map((m) => [monitorKey(m.id), m.name] as [string, string]),
      ]),
    [users, monitors]
  );

  const canAdd =
    !!newTitle &&
    !!newDateTime &&
    (inviteOnly ? inviteeIds.length > 0 : newTargets.length > 0);

  const formatDateTime = (value: string) =>
    new Date(value).toLocaleString("es-ES", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  /** Vuelve a dejar el formulario como al entrar. */
  const resetForm = () => {
    setNewTitle("");
    setNewDateTime("");
    setNewTargets(initialTargets());
    setInviteOnly(false);
    setCountsForAttendance(true);
    setInviteeIds([]);
  };

  const handleAdd = async () => {
    if (!canAdd || isSaving) return;

    // El formulario se limpia DESPUÉS de saber que el evento está creado: si
    // falla, el coordinador no tiene que volver a escribirlo todo.
    const titleCreated = newTitle;
    const dateCreated = newDateTime;

    setIsSaving(true);
    setNotice(null);

    const ok = await onAdd({
      title: newTitle,
      date: newDateTime,
      ...storageFor(inviteOnly, newTargets),
      inviteOnly,
      countsForAttendance: inviteOnly || isMonitorAgenda ? countsForAttendance : true,
      ...splitInviteeKeys(inviteOnly ? inviteeIds : []),
    });

    setIsSaving(false);

    if (!ok) return;

    resetForm();
    setNotice({
      action: "creado",
      detail: `${titleCreated} · ${formatDateTime(dateCreated)}`,
    });
  };

  const openEdit = (event: ParishEvent) => {
    setEditing(event);
    setEditTitle(event.title);
    setEditDateTime(toDateTimeInput(event.date));
    setEditTargets(eventTargets(event));
    setEditCounts(event.countsForAttendance);
    setEditInviteeIds(inviteeKeysOf(event));
  };

  const canSaveEdit =
    !!editTitle &&
    !!editDateTime &&
    (editing?.inviteOnly ? editInviteeIds.length > 0 : editTargets.length > 0);

  const handleSaveEdit = async () => {
    if (!editing || !canSaveEdit || isSaving) return;

    setIsSaving(true);
    setNotice(null);

    // Mismas reglas que al crear, salvo que un evento específico conserva su
    // etapa (quién lo gestiona) y sus destinatarios no se tocan: no tiene.
    const ok = await onUpdate(editing.id, {
      title: editTitle,
      date: editDateTime,
      ...(editing.inviteOnly
        ? { stage: editing.stage, grade: 0 as EventGrade, targets: undefined }
        : eventStorageOf(editTargets)),
      countsForAttendance: editing.inviteOnly || isMonitorAgenda ? editCounts : true,
      ...splitInviteeKeys(editing.inviteOnly ? editInviteeIds : []),
    });

    setIsSaving(false);

    // Si falla, el diálogo se queda abierto con lo escrito para reintentarlo.
    if (!ok) return;

    setEditing(null);
    setNotice({
      action: "actualizado",
      detail: `${editTitle} · ${formatDateTime(editDateTime)}`,
    });
  };

  /** Invitados de un evento, con los nombres que este usuario pueda leer. */
  const inviteeLabel = (event: ParishEvent): string =>
    inviteeKeysOf(event)
      .map((key) => nameByKey.get(key) ?? "¿?")
      .sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }))
      .join(", ");

  return (
    <>
      {eventToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="text-lg font-semibold text-slate-800 mb-3">
              {words.remove}
            </h3>

            <p className="text-slate-600 mb-6">
              ¿Seguro que quieres eliminar {isMonitorAgenda ? "la reunión" : "el evento"}
              <span className="font-semibold"> "{eventToDelete.title}"</span> del día
              <span className="font-semibold"> {formatDateTime(eventToDelete.date)}</span>
              ?
            </p>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setEventToDelete(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>

              <button
                onClick={() => {
                  onRemove(eventToDelete.id);
                  setEventToDelete(null);
                }}
                className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/40 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4 my-auto">
            <h3 className="text-lg font-semibold text-slate-800">{words.edit}</h3>

            <input
              type="text"
              placeholder="Título"
              className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />

            <input
              type="datetime-local"
              className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              value={editDateTime}
              onChange={(e) => setEditDateTime(e.target.value)}
            />

            {/* La clase de evento no se cambia: de etapa a solo invitados (o al
                revés) cambiaría a quién le cuenta la asistencia ya pasada. */}
            {editing.inviteOnly ? (
              <div className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600 uppercase tracking-wide">
                  <UserCheck size={14} className="text-indigo-500" />
                  Evento solo para invitados
                </div>

                <InviteePicker
                  candidates={editCandidates}
                  selectedIds={editInviteeIds}
                  onChange={setEditInviteeIds}
                />

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-indigo-600 shrink-0"
                    checked={editCounts}
                    onChange={(e) => setEditCounts(e.target.checked)}
                  />
                  <span className="text-sm text-slate-700">
                    Cuenta para el porcentaje de asistencia
                  </span>
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <TargetPicker
                  value={editTargets}
                  onChange={setEditTargets}
                  fixedStage={fixedStage}
                />

                {isMonitorAgenda && (
                  <label className="flex items-center gap-3 cursor-pointer rounded-xl border border-violet-100 bg-violet-50/40 px-4 py-3">
                    <input
                      type="checkbox"
                      className="w-4 h-4 accent-violet-600 shrink-0"
                      checked={editCounts}
                      onChange={(e) => setEditCounts(e.target.checked)}
                    />
                    <span className="text-sm text-slate-700">
                      Cuenta para el porcentaje de asistencia
                    </span>
                  </label>
                )}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>

              <button
                onClick={() => void handleSaveEdit()}
                disabled={!canSaveEdit || isSaving}
                title={
                  editing.inviteOnly && editInviteeIds.length === 0
                    ? "Un evento específico necesita al menos un invitado"
                    : !editing.inviteOnly && editTargets.length === 0
                      ? "Marca al menos una etapa"
                      : "Guardar los cambios"
                }
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-6 max-w-2xl mx-auto">
        {notice && (
          <div className="flex items-start gap-2 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            <Check size={16} className="mt-0.5 shrink-0" />
            <span>
              {words.created} {notice.action}: <span className="font-bold">{notice.detail}</span>
            </span>
          </div>
        )}

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <h3 className="text-lg font-bold text-slate-800 mb-4">{words.add}</h3>

          {/* Dos clases de evento: el de siempre, dirigido a una etapa y un
              curso, y el específico, que solo les llega a los invitados. Un
              coordinador de monitores tiene las dos: la reunión de toda su
              etapa y la de solo unos monitores. */}
          <div className="flex gap-2 mb-4">
            <button
              type="button"
              onClick={() => setInviteOnly(false)}
              className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                !inviteOnly
                  ? "bg-indigo-600 text-white shadow-md"
                  : "bg-slate-50 text-slate-500 hover:bg-slate-100"
              }`}
            >
              <Users size={14} /> {isMonitorAgenda ? "Toda la etapa" : "Por etapa y curso"}
            </button>
            <button
              type="button"
              onClick={() => setInviteOnly(true)}
              className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                inviteOnly
                  ? "bg-indigo-600 text-white shadow-md"
                  : "bg-slate-50 text-slate-500 hover:bg-slate-100"
              }`}
            >
              <UserCheck size={14} /> Solo invitados
            </button>
          </div>

          {/* Varias filas: título; a quién va (las casillas de etapa, con su
              curso); y fecha + botón. */}
          <div className="flex flex-col gap-4">
            <input
              type="text"
              placeholder="Título"
              className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />

            {!inviteOnly && (
              <TargetPicker
                value={newTargets}
                onChange={setNewTargets}
                fixedStage={fixedStage}
              />
            )}

            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-4">
              <input
                type="datetime-local"
                className="px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl w-full sm:w-auto sm:flex-1 max-w-[300px] sm:max-w-full"
                value={newDateTime}
                onChange={(e) => setNewDateTime(e.target.value)}
              />

              <button
                onClick={() => void handleAdd()}
                disabled={!canAdd || isSaving}
                title={
                  inviteOnly && inviteeIds.length === 0
                    ? "Selecciona al menos un invitado"
                    : !inviteOnly && newTargets.length === 0
                      ? "Marca al menos una etapa"
                      : "Añadir evento"
                }
                className="w-full sm:w-auto p-2 bg-indigo-600 text-white rounded-xl flex items-center justify-center shrink-0 disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Plus size={24} />
              </button>
            </div>

            {/* Las reuniones de monitores son el único evento de su etapa, así
                que aquí sí se puede dejar una fuera del porcentaje (una
                informativa, por ejemplo). */}
            {isMonitorAgenda && !inviteOnly && (
              <label className="flex items-center gap-3 cursor-pointer rounded-xl border border-violet-100 bg-violet-50/40 px-4 py-3">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-violet-600 shrink-0"
                  checked={countsForAttendance}
                  onChange={(e) => setCountsForAttendance(e.target.checked)}
                />
                <span className="text-sm text-slate-700">
                  Cuenta para el porcentaje de asistencia
                </span>
              </label>
            )}

            {inviteOnly && (
              <div className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                <InviteePicker
                  candidates={candidates}
                  selectedIds={inviteeIds}
                  onChange={setInviteeIds}
                />

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-indigo-600 shrink-0"
                    checked={countsForAttendance}
                    onChange={(e) => setCountsForAttendance(e.target.checked)}
                  />
                  <span className="text-sm text-slate-700">
                    Cuenta para el porcentaje de asistencia
                  </span>
                </label>

                <p className="text-xs text-slate-500">
                  {isMonitorAgenda
                    ? "Solo se pasará lista a los monitores invitados. No les llega ningún aviso: no tienen usuario de la app."
                    : "Solo los invitados verán el evento en su agenda y recibirán el aviso. A los monitores no les llega: se invitan para pasarles lista."}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-100">
            <h3 className="font-bold text-slate-800">{words.list}</h3>
          </div>

          <div className="divide-y divide-slate-100">
            {events.map((event) => (
              <div
                key={event.id}
                className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg shrink-0">
                    <Calendar size={18} />
                  </div>

                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{event.title}</p>
                    <p className="text-xs text-slate-500">
                      {formatDateTime(event.date)}
                      <span
                        className={`ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                          isTargetedEvent(event)
                            ? "bg-indigo-50 text-indigo-600"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {event.inviteOnly
                          ? `${inviteeCountOf(event)} invitado${
                              inviteeCountOf(event) === 1 ? "" : "s"
                            }`
                          : getEventAudienceLabel(event)}
                      </span>
                      {!event.countsForAttendance && (
                        <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-amber-50 text-amber-700">
                          No cuenta
                        </span>
                      )}
                    </p>

                    {event.inviteOnly && inviteeCountOf(event) > 0 && (
                      <p
                        className="text-[11px] text-slate-400 truncate"
                        title={inviteeLabel(event)}
                      >
                        {inviteeLabel(event)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Un coordinador de etapa no toca los eventos de 'ambas etapas'. */}
                {canManageEventStage(currentUser, event.stage) ? (
                  <div className="flex items-center shrink-0">
                    <button
                      onClick={() => openEdit(event)}
                      title="Editar evento"
                      className="p-2 text-slate-300 hover:text-indigo-600 transition-colors"
                    >
                      <Pencil size={16} />
                    </button>

                    <button
                      onClick={() => setEventToDelete(event)}
                      title="Eliminar evento"
                      className="p-2 text-slate-300 hover:text-red-500 transition-colors"
                    >
                      <Plus size={18} className="rotate-45" />
                    </button>
                  </div>
                ) : (
                  <span
                    className="p-2 text-slate-200 shrink-0"
                    title="Este evento lo gestiona el coordinador global"
                  >
                    <Lock size={16} />
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
};

export default AgendaManager;
