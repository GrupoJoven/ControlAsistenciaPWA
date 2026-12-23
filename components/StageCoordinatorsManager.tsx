import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  Loader2,
  Mail,
  User as UserIcon,
  UserCog,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { Group, User } from "../types";
import {
  ALL_STAGES,
  CATECHESIS_STAGES,
  MONITOR_STAGES,
  STAGE_LABELS,
  Stage,
  StageRole,
  isGlobalCoordinator,
  isMonitorStage,
} from "../src/utils/stages";
import { familySenderOf } from "./FamilyContact";

export interface NewCoordinatorInput {
  stage: Stage;
  name: string;
  email: string;
  password: string;
  birthDate: string;
}

interface StageCoordinatorsManagerProps {
  /** Todos los perfiles, con sus etapas calculadas (usersWithStages). */
  users: User[];
  groups: Group[];
  getUserGroupIds: (userId: string) => string[];
  isOnline: boolean;
  /** Hace (assign) o deja de hacer a un perfil coordinador de la etapa, o de camino en ella. Devuelve si se ha guardado. */
  onSetCoordinator: (userId: string, stage: Stage, assign: boolean, role: StageRole) => Promise<boolean>;
  /**
   * Crea un perfil nuevo que ya entra como coordinador de la etapa. Hace falta
   * en comunión y postcomunión, donde no hay catequistas entre los que elegir:
   * sus monitores no tienen usuario de la app.
   */
  onCreateCoordinator: (input: NewCoordinatorInput) => Promise<boolean>;
}

/** Un puesto que se asigna desde aquí: coordinar una etapa, o su camino. */
type Post = { key: string; stage: Stage; role: StageRole };

const COORDINATOR_POSTS: Post[] = ALL_STAGES.map((stage) => ({ key: stage, stage, role: "coordinator" }));

/** Camino solo hay en la catequesis: lo impone también la base de datos (camino.sql). */
const CAMINO_POSTS: Post[] = CATECHESIS_STAGES.map((stage) => ({
  key: `camino-${stage}`,
  stage,
  role: "camino",
}));

/** En el orden en que se pintan, de dos en dos: catequesis, camino y monitores. */
const POSTS: Post[] = [
  ...COORDINATOR_POSTS.filter((p) => !isMonitorStage(p.stage)),
  ...CAMINO_POSTS,
  ...COORDINATOR_POSTS.filter((p) => isMonitorStage(p.stage)),
];

/** "preconfirmación", "camino de preconfirmación": lo que va detrás de "coordinador de". */
const postLabel = ({ stage, role }: Post): string =>
  `${role === "camino" ? "camino de " : ""}${STAGE_LABELS[stage].toLowerCase()}`;

type PendingChange = { user: User; post: Post; assign: boolean };

/**
 * Los otros puestos de la misma familia (catequesis o monitores), de los que
 * también se puede traer a alguien.
 */
const otherPosts = (post: Post): Post[] => {
  const family: Stage[] = isMonitorStage(post.stage) ? MONITOR_STAGES : CATECHESIS_STAGES;
  return POSTS.filter((p) => p.key !== post.key && family.includes(p.stage));
};

const holdsPost = (user: User, post: Post) => user.role === post.role && user.stage === post.stage;

const byName = (a: User, b: User) => a.name.localeCompare(b.name, "es", { sensitivity: "base" });

const Avatar: React.FC<{ user: User }> = ({ user }) => (
  <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center overflow-hidden shrink-0">
    {user.photo ? <img src={user.photo} alt="" className="w-full h-full object-cover" /> : <UserIcon size={18} />}
  </div>
);

/**
 * Supercoordinación → Coordinadores: el coordinador general elige quién
 * coordina cada etapa entre los perfiles que ya existen.
 *
 * Ser coordinador de una etapa es profiles.role = 'coordinator' con
 * profiles.stage = esa etapa. Al quitarlo pasa a catequista: si tiene grupos
 * vuelve a la etapa de sus grupos y pierde la que coordinaba; si no, conserva
 * esa etapa para seguir viéndola (ver etapaAlQuitarCoordinacion). El
 * coordinador de camino es lo mismo con profiles.role = 'camino'. Los
 * coordinadores generales (sin etapa) no se tocan desde aquí.
 */
const StageCoordinatorsManager: React.FC<StageCoordinatorsManagerProps> = ({
  users,
  groups,
  getUserGroupIds,
  isOnline,
  onSetCoordinator,
  onCreateCoordinator,
}) => {
  const [selectedIds, setSelectedIds] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Alta de un coordinador nuevo, solo en las etapas de monitores.
  const [creatingStage, setCreatingStage] = useState<Stage | null>(null);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newBirthDate, setNewBirthDate] = useState("");

  const groupNameById = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const globalCoordinators = useMemo(() => users.filter(isGlobalCoordinator).sort(byName), [users]);

  const holdersByPost = useMemo(() => {
    const result: Record<string, User[]> = {};
    for (const post of POSTS) result[post.key] = users.filter((u) => holdsPost(u, post)).sort(byName);
    return result;
  }, [users]);

  /** Quién puede pasar a ocupar el puesto: primero los perfiles que ya están en su etapa. */
  const candidatesByPost = useMemo(() => {
    const result: Record<string, { label: string; users: User[] }[]> = {};

    for (const post of POSTS) {
      const { stage } = post;
      const catechists = users.filter((u) => u.role === "catechist");
      const inStage = catechists.filter((u) => (u.stages ?? []).includes(stage) || u.stage === stage);
      const inStageIds = new Set(inStage.map((u) => u.id));

      const inStageLabel = isMonitorStage(stage)
        ? `Perfiles de ${STAGE_LABELS[stage].toLowerCase()}`
        : `Catequistas de ${STAGE_LABELS[stage].toLowerCase()}`;

      result[post.key] = [
        { label: inStageLabel, users: inStage.sort(byName) },
        { label: "Otros perfiles", users: catechists.filter((u) => !inStageIds.has(u.id)).sort(byName) },
        ...otherPosts(post).map((other) => ({
          label: `Coordinadores de ${postLabel(other)}`,
          users: users.filter((u) => holdsPost(u, other)).sort(byName),
        })),
      ].filter((section) => section.users.length > 0);
    }

    return result;
  }, [users]);

  const resetCreateForm = () => {
    setCreatingStage(null);
    setNewName("");
    setNewEmail("");
    setNewPassword("");
    setNewBirthDate("");
  };

  const canCreate = !!newName.trim() && !!newEmail.trim() && newPassword.length >= 6;

  const handleCreate = async () => {
    if (!creatingStage || !canCreate || isSaving) return;

    setIsSaving(true);
    setNotice(null);

    try {
      const ok = await onCreateCoordinator({
        stage: creatingStage,
        name: newName.trim(),
        email: newEmail.trim(),
        password: newPassword,
        birthDate: newBirthDate,
      });

      if (!ok) return;

      setNotice(
        `${newName.trim()} ya es coordinador de ${STAGE_LABELS[creatingStage].toLowerCase()}.`
      );
      resetCreateForm();
    } finally {
      setIsSaving(false);
    }
  };

  const groupNamesOf = (user: User) =>
    getUserGroupIds(user.id)
      .map((id) => groupNameById.get(id))
      .filter(Boolean) as string[];

  // La misma pregunta que se hace App al quitar la coordinación: con grupos,
  // vuelve a ser catequista de ellos.
  const hasGroups = (user: User) => getUserGroupIds(user.id).length > 0;

  const askAssign = (post: Post) => {
    const user = users.find((u) => u.id === selectedIds[post.key]);
    if (!user) return;
    setNotice(null);
    setPending({ user, post, assign: true });
  };

  const askRemove = (user: User, post: Post) => {
    setNotice(null);
    setPending({ user, post, assign: false });
  };

  const confirmPending = async () => {
    if (!pending || isSaving) return;
    const { user, post, assign } = pending;
    const { stage } = post;

    setIsSaving(true);
    try {
      const ok = await onSetCoordinator(user.id, stage, assign, post.role);
      if (!ok) return;

      const label = postLabel(post);
      setNotice(
        assign
          ? `${user.name} ya es coordinador de ${label}.`
          : hasGroups(user)
            ? `${user.name} ya no es coordinador de ${label}: sigue en la app como catequista de sus grupos.`
            : `${user.name} ya no es coordinador de ${label}: sigue en la app como ${
                isMonitorStage(stage) ? "monitor" : "catequista"
              } de ${STAGE_LABELS[stage].toLowerCase()}.`
      );
      if (assign) setSelectedIds((prev) => ({ ...prev, [post.key]: "" }));
      setPending(null);
    } finally {
      setIsSaving(false);
    }
  };

  const renderConfirm = () => {
    if (!pending) return null;
    const { user, post, assign } = pending;
    const { stage } = post;
    const label = postLabel(post);
    const movingFrom = assign ? POSTS.find((p) => holdsPost(user, p)) ?? null : null;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
          <h3 className="text-lg font-semibold text-slate-800">
            {assign ? "Asignar coordinador" : "Quitar coordinador"}
          </h3>

          {assign ? (
            <div className="text-slate-600 space-y-3 text-sm">
              <p>
                <span className="font-semibold text-slate-800">{user.name}</span> pasará a ser coordinador de {label}.{" "}
                {post.role === "camino"
                  ? `Podrá consultar los niños, el histórico y los catequistas de ${STAGE_LABELS[stage].toLowerCase()}, llevar sus eventos de la agenda`
                  : isMonitorStage(stage)
                    ? `Podrá gestionar los monitores de ${label}, su calendario de actividades y sus reuniones`
                    : `Podrá gestionar los grupos, niños y catequistas de ${label}`}{" "}
                y usar el correo <span className="font-semibold">{familySenderOf(post)}</span>.
              </p>
              {movingFrom && (
                <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 flex gap-2">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                  <span>
                    Ahora es coordinador de {postLabel(movingFrom)}: dejará de serlo, porque cada persona
                    solo puede llevar una coordinación.
                  </span>
                </p>
              )}
            </div>
          ) : (
            <p className="text-slate-600 text-sm">
              <span className="font-semibold text-slate-800">{user.name}</span> dejará de ser coordinador de {label}.
              {hasGroups(user)
                ? ` Volverá a ser catequista de sus grupos (${groupNamesOf(user).join(", ")})${
                    isMonitorStage(stage)
                      ? `, y su ficha de monitor de ${label} se dará de baja, con su asistencia guardada`
                      : ""
                  }.`
                : isMonitorStage(stage)
                  ? ` Seguirá entrando en la app como monitor de ${label}, pero sin la coordinación: su ficha y su asistencia se quedan como están.`
                  : ` Seguirá en la app como catequista de ${STAGE_LABELS[stage].toLowerCase()}.`}
            </p>
          )}

          <p className="text-xs text-slate-500">Si tiene la app abierta, verá el cambio al volver a abrirla.</p>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-3">
            <button
              type="button"
              onClick={() => setPending(null)}
              disabled={isSaving}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void confirmPending()}
              disabled={isSaving || !isOnline}
              className={`px-4 py-2 rounded-lg text-white flex items-center justify-center gap-2 disabled:opacity-60 ${
                assign ? "bg-indigo-600 hover:bg-indigo-700" : "bg-red-600 hover:bg-red-700"
              }`}
            >
              {isSaving && <Loader2 size={16} className="animate-spin" />}
              {assign ? "Asignar" : "Quitar"}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {renderConfirm()}

      <div className="space-y-6">
        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <UserCog size={20} />
          </div>
          <div className="min-w-0 text-sm text-slate-600 space-y-1">
            <p className="font-bold text-slate-800">Quién coordina cada etapa</p>
            <p>
              Un coordinador de etapa ve y gestiona solo lo de su etapa y usa su correo. En preconfirmación y
              confirmación se elige entre los perfiles que ya existen; para dar de alta a alguien nuevo, hazlo antes en
              Registro Catequistas.
            </p>
            <p>
              El coordinador de camino es un catequista que además consulta todo lo de su etapa y lleva sus eventos,
              con su propio correo. No edita a los niños, los grupos ni el calendario.
            </p>
            <p>
              En comunión y postcomunión sus monitores no tienen usuario de la app, así que aquí mismo se puede crear
              el coordinador desde cero.
            </p>
          </div>
        </div>

        {!isOnline && (
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-2">
            <AlertTriangle size={18} className="shrink-0" /> Sin conexión: los coordinadores no se pueden cambiar
            hasta que vuelva internet.
          </p>
        )}

        {notice && (
          <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-2xl p-4 flex items-center gap-2">
            <CheckCircle2 size={18} className="shrink-0" />
            <span className="flex-1 min-w-0 break-words">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-1 rounded-lg hover:bg-green-100"
              aria-label="Cerrar aviso"
            >
              <X size={14} />
            </button>
          </p>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {POSTS.map((post) => {
            const { stage } = post;
            const coordinators = holdersByPost[post.key];
            const candidateSections = candidatesByPost[post.key];
            const selectedId = selectedIds[post.key] ?? "";

            return (
              <section
                key={post.key}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col"
              >
                <div className="p-4 sm:p-6 border-b border-slate-100 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2">
                      {post.role === "camino" ? `Camino · ${STAGE_LABELS[stage]}` : STAGE_LABELS[stage]}
                      {isMonitorStage(stage) && (
                        <span className="px-2 py-0.5 rounded-full bg-violet-50 text-[9px] font-bold uppercase tracking-wide text-violet-600">
                          Monitores
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-1 min-w-0">
                      <Mail size={12} className="shrink-0" />
                      <span className="truncate">{familySenderOf(post)}</span>
                    </p>
                  </div>
                  <span className="shrink-0 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700">
                    {coordinators.length} {coordinators.length === 1 ? "coordinador" : "coordinadores"}
                  </span>
                </div>

                {coordinators.length === 0 ? (
                  <p className="p-4 sm:p-6 text-sm text-slate-500">
                    Todavía no hay coordinadores de {postLabel(post)}.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {coordinators.map((user) => {
                      const groupNames = groupNamesOf(user);
                      return (
                        <li key={user.id} className="px-4 sm:px-6 py-3 flex items-center gap-3">
                          <Avatar user={user} />
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-800 truncate">{user.name || user.email}</p>
                            <p className="text-xs text-slate-500 truncate">{user.email}</p>
                            {groupNames.length > 0 && (
                              <p className="text-[11px] text-slate-400 truncate" title={groupNames.join(", ")}>
                                {groupNames.join(" · ")}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => askRemove(user, post)}
                            disabled={!isOnline || isSaving}
                            className="shrink-0 p-2 sm:px-3 sm:py-1.5 rounded-xl text-xs font-bold border border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50 flex items-center gap-1.5 disabled:opacity-40"
                            aria-label={`Quitar a ${user.name} como coordinador`}
                            title="Quitar como coordinador"
                          >
                            <UserMinus size={16} />
                            <span className="hidden sm:inline">Quitar</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="mt-auto p-4 sm:p-6 border-t border-slate-100 bg-slate-50/60 space-y-2">
                  <label
                    htmlFor={`add-coordinator-${post.key}`}
                    className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1"
                  >
                    Añadir coordinador
                  </label>
                  {candidateSections.length === 0 ? (
                    <p className="text-sm text-slate-500">No hay más perfiles que se puedan asignar.</p>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        id={`add-coordinator-${post.key}`}
                        className="flex-1 min-w-0 px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm"
                        value={selectedId}
                        onChange={(e) => setSelectedIds((prev) => ({ ...prev, [post.key]: e.target.value }))}
                        disabled={!isOnline || isSaving}
                      >
                        <option value="">Elige un perfil…</option>
                        {candidateSections.map((section) => (
                          <optgroup key={section.label} label={section.label}>
                            {section.users.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name || u.email}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => askAssign(post)}
                        disabled={!selectedId || !isOnline || isSaving}
                        className="px-4 py-2 rounded-xl font-bold text-sm bg-indigo-600 text-white hover:bg-indigo-700 flex items-center justify-center gap-2 disabled:bg-slate-200 disabled:text-slate-500"
                      >
                        <UserPlus size={16} /> Asignar
                      </button>
                    </div>
                  )}

                  {/* En comunión y postcomunión no hay catequistas entre los
                      que elegir: se crea el coordinador aquí. */}
                  {isMonitorStage(stage) && (
                    <div className="pt-2">
                      {creatingStage === stage ? (
                        <div className="space-y-2 rounded-xl border border-violet-100 bg-white p-3">
                          <p className="text-[10px] font-bold text-violet-600 uppercase tracking-widest">
                            Nuevo coordinador de {STAGE_LABELS[stage].toLowerCase()}
                          </p>

                          <input
                            type="text"
                            placeholder="Nombre y apellidos"
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                          />
                          <input
                            type="email"
                            placeholder="Correo de acceso"
                            autoComplete="off"
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                            value={newEmail}
                            onChange={(e) => setNewEmail(e.target.value)}
                          />
                          <input
                            type="text"
                            placeholder="Contraseña inicial (mínimo 6)"
                            autoComplete="off"
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                          />
                          <input
                            type="date"
                            aria-label="Fecha de nacimiento"
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                            value={newBirthDate}
                            onChange={(e) => setNewBirthDate(e.target.value)}
                          />

                          <div className="flex flex-col-reverse sm:flex-row gap-2">
                            <button
                              type="button"
                              onClick={resetCreateForm}
                              disabled={isSaving}
                              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm font-bold hover:bg-slate-50 disabled:opacity-50"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCreate()}
                              disabled={!canCreate || !isOnline || isSaving}
                              className="flex-1 px-3 py-2 rounded-xl bg-violet-600 text-white text-sm font-bold hover:bg-violet-700 flex items-center justify-center gap-2 disabled:bg-slate-200 disabled:text-slate-500"
                            >
                              {isSaving && <Loader2 size={14} className="animate-spin" />}
                              Crear
                            </button>
                          </div>

                          <p className="text-[11px] text-slate-500">
                            Entrará con ese correo y esa contraseña, y podrá cambiarla luego en Seguridad.
                          </p>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setNotice(null);
                            resetCreateForm();
                            setCreatingStage(stage);
                          }}
                          disabled={!isOnline || isSaving}
                          className="w-full px-3 py-2 rounded-xl border border-dashed border-violet-200 text-violet-700 text-sm font-bold hover:bg-violet-50 flex items-center justify-center gap-2 disabled:opacity-40"
                        >
                          <UserPlus size={16} /> Crear coordinador nuevo
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-slate-100">
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <Crown size={16} className="text-violet-600" /> Coordinadores generales
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Ven y gestionan todo, también esta sección. No se cambian desde aquí.
            </p>
          </div>
          <ul className="divide-y divide-slate-100">
            {globalCoordinators.map((user) => (
              <li key={user.id} className="px-4 sm:px-6 py-3 flex items-center gap-3">
                <Avatar user={user} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-800 truncate">{user.name || user.email}</p>
                  <p className="text-xs text-slate-500 truncate">{user.email}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
};

export default StageCoordinatorsManager;
