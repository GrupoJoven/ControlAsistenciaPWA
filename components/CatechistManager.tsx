
import React, { useState, useRef, useMemo } from 'react';
import { guardarFotoDeCatequista } from "../src/app/equipo";
import { borrarFotos, subirFoto } from "../src/app/fotos";
import { 
  Users, 
  UserPlus, 
  Trash2, 
  Search, 
  Edit3, 
  Mail, 
  Cake, 
  Save, 
  ChevronRight,
  Briefcase,
  Calendar,
  BookOpen,
  Key
} from 'lucide-react';
import { User, Group, CatechistAttendanceRecord, AttendanceStatus, ParishEvent } from '../types';
import { fechaCorta } from '../src/utils/fechas';
import { mensajeLegible } from '../src/app/mensajes';
import BotonesDeFoto from './ui/BotonesDeFoto';
import Dialogo, { DialogoDeConfirmacion } from './ui/Dialogo';
import MarcaAsistencia from './ui/MarcaAsistencia';
import Retrato, { textoDeTasa } from './ui/Retrato';
import { tasaDeCatequista } from '../src/domain/tasas';
import {
  guardarDiasDeCatequista,
  guardarOcasionesDeCatequista,
  leerAsistenciaDeCatequista,
} from '../src/app/libroDeAsistencia';
import { AcademicYear, getAcademicYearCutoff, isPastEvent } from '../src/utils/academicYear';
import { MonitorStage, STAGE_LABELS, getEventsForUser, isMonitorStage } from '../src/utils/stages';

interface CatechistManagerProps {
  users: User[];
  filteredUsers?: User[];
  groups: Group[];
  /** Los días lectivos de un catequista: los de todas sus etapas. */
  classDaysOf: (user: User) => string[];
  events: ParishEvent[];
  academicYear: AcademicYear;
  onResetPassword: (userId: string, newPassword: string) => Promise<void>;

  // Alta: permite 0..N grupos
  onAddUser: (u: { name: string; email: string; password: string; birthDate?: string; groupIds: string[] }) => Promise<boolean>;

  // Edición de perfil (solo profiles)
  onUpdateUser: (u: User) => Promise<boolean>;

  // Edición de grupos (solo tabla puente)
  onSetUserGroups: (userId: string, groupIds: string[]) => Promise<void>;

  onRemoveUser: (id: string) => Promise<void>;

  // Para pintar tarjetas y abrir detalle con grupos actuales:
  getUserGroupIds: (userId: string) => string[];  // lo construyes en App con groupCatechistLinks
  isOnline: boolean;
  /** Solo consulta: ni altas, ni bajas, ni editar la ficha (coordinador de camino). */
  readOnly?: boolean;
}


const CatechistManager: React.FC<CatechistManagerProps> = ({
  users,
  filteredUsers,
  groups,
  classDaysOf,
  events,
  academicYear,
  onResetPassword,
  onAddUser,
  onUpdateUser,
  onSetUserGroups,
  onRemoveUser,
  getUserGroupIds,
  isOnline,
  readOnly = false,
}) => {
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState<'foto' | 'catequista' | null>(null);
  /** El historial como se cargó, para que "Cancelar" vuelva a él. */
  const historialGuardado = useRef<CatechistAttendanceRecord[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form states
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(''); // Will be used for NEW password only
  const [birthDate, setBirthDate] = useState('');
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [tempHistory, setTempHistory] = useState<CatechistAttendanceRecord[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const cycleStatusValue = (current: AttendanceStatus): AttendanceStatus => {
    if (current === "absent") return "present";
    if (current === "present") return "late";
    return "absent";
  };

  const loadFullHistoryFromDB = async (user: User) => {
    const userId = user.id;
    const end = getAcademicYearCutoff(academicYear);

    // Días lectivos y eventos relevantes (solo pasado). De los eventos, solo
    // los de las etapas del catequista (más los de 'all'): los de la otra
    // etapa no le afectan y no deben aparecer como ausencias.
    const relevantClassDays = classDaysOf(user).filter(d => d >= academicYear.start && d <= end);
    const relevantEvents = getEventsForUser(events, user).filter(e =>
      isPastEvent(e.date, academicYear)
    );

    // 1) Lo que hay registrado. Las dos tablas las lee el libro de asistencia,
    //    que es su único dueño.
    const { porDia: classByDate, porOcasion: eventById } =
      await leerAsistenciaDeCatequista(userId, academicYear.start, end);

    // 2) Construir histórico completo (rellenando ausencias)
    const history: CatechistAttendanceRecord[] = [];

    for (const day of relevantClassDays) {
      const v = classByDate.get(day);
      history.push({
        type: "class",
        date: day,
        catechism: v?.catechism ?? "absent",
        mass: v?.mass ?? "absent",
      });
    }

    for (const ev of relevantEvents) {
      const st = eventById.get(ev.id) ?? "absent";
      history.push({
        type: "event",
        date: ev.date,
        status: st,
        refId: ev.id,
      });
    }

    // Sort desc
    history.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return history;
  };

  // Use filtered list if available, otherwise filter by role
  const catechistsToDisplay = filteredUsers || users;


  const resetForm = () => {
    setName(''); setEmail(''); setPassword(''); setBirthDate(''); setPhoto(undefined); setSelectedGroupIds([]); setTempHistory([]);
    setIsAdding(false);
    setSelectedUser(null);
    setIsEditing(false);
  };

  /** Los campos de la ficha, como están guardados. También es lo que hace "Cancelar". */
  const rellenarFicha = (user: User) => {
    setName(user.name);
    setEmail(user.email);
    setPassword("");
    setBirthDate((user.birthDate || "").slice(0, 10));
    setPhoto(user.photo);
    setSelectedGroupIds(getUserGroupIds(user.id));
    setIsEditing(false);
  };

  const handleOpenDetail = async (user: User) => {
    setSelectedUser(user);
    rellenarFicha(user);

    const ponerHistorial = (historial: CatechistAttendanceRecord[]) => {
      historialGuardado.current = historial;
      setTempHistory(historial);
    };

    // Cargar histórico desde BD
    if (!isOnline) {
      ponerHistorial(user.attendanceHistory ?? []);
      return;
    }

    setIsLoadingHistory(true);
    try {
      const full = await loadFullHistoryFromDB(user);
      ponerHistorial(full);
    } catch (e: any) {
      alert("No se ha podido cargar su historial. " + mensajeLegible(e));
      ponerHistorial(user.attendanceHistory ?? []);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const handleSave = async () => {
    if (!isOnline) {
      alert("No hay conexión. No se pueden guardar cambios del catequista hasta que vuelva internet.");
      return;
    }

    setSaving(true);
    try {
      await guardar();
    } finally {
      setSaving(false);
    }
  };

  // Si algo no se guarda se sale antes de `resetForm`: la ficha sigue abierta
  // con lo escrito.
  const guardar = async () => {
    if (!name.trim()) { alert("Nombre obligatorio."); return; }

    if (isAdding) {
      if (!email.trim()) { alert("Email obligatorio."); return; }
      if (!password || password.length < 8) { alert("La contraseña debe tener al menos 8 caracteres."); return; }

      const creado = await onAddUser({
        name,
        email: email.trim(),
        password,
        birthDate: birthDate || undefined,
        groupIds: selectedGroupIds,
      });

      if (creado) resetForm();
      return;
    }

    if (selectedUser) {
      const updated: User = {
        ...selectedUser,
        name,
        birthDate,
        photo,
        attendanceHistory: tempHistory,
      };

      if (!(await onUpdateUser(updated))) return;
      await onSetUserGroups(selectedUser.id, selectedGroupIds);
      // 1) Persistir el histórico, que lo escribe el libro de asistencia.
      //    Ojo: `tempHistory` es el histórico RECONSTRUIDO, con las ausencias
      //    que esta pantalla rellena para los días sin registro, así que
      //    guardar materializa filas que no existían. Ver libroDeAsistencia.ts.
      const dias = await guardarDiasDeCatequista(selectedUser.id, tempHistory);

      if (!dias.ok) {
        alert(dias.error);
        return;
      }

      const ocasiones = await guardarOcasionesDeCatequista(
        selectedUser.id,
        tempHistory
      );

      if (!ocasiones.ok) {
        alert(ocasiones.error);
        return;
      }

      resetForm();
    }
  };


  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isOnline) {
      alert("No hay conexión. No se puede subir la foto hasta que vuelva internet.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    try {
      const file = e.target.files?.[0];
      if (!file) return;

      // Necesitamos un user target: si estás creando (isAdding), aún no hay id
      if (!selectedUser?.id) {
        alert("Primero crea el usuario y después podrás subir la foto.");
        return;
      }

      // 1) Subir. El fichero, la ruta y el bucket son de `fotos.ts`, que es
      //    el único que toca el Storage, y que ya comprueba que sea una
      //    imagen y que no pase de 2MB.
      const subida = await subirFoto("catequista", selectedUser.id, file);

      if (!subida.ok) {
        alert(subida.error);
        return;
      }

      // 2) Guardar ruta en BD, que es de src/app/equipo.ts.
      const guardada = await guardarFotoDeCatequista(selectedUser.id, subida.valor!);

      if (!guardada.ok) {
        alert(guardada.error);
        return;
      }

      // 3) Preview local inmediata (sin base64)
      setPhoto(URL.createObjectURL(file));

      // 4) Refrescar datos globales
      // Actualizamos la foto de perfil globalmente
      const conFoto = { ...selectedUser, photo: URL.createObjectURL(file) };
      setSelectedUser(conFoto);
      void onUpdateUser(conFoto);

    } finally {
      // Permitir re-subir el mismo fichero
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handlePhotoDelete = async () => {
    if (!isOnline) {
      alert("No hay conexión. No se puede eliminar la foto hasta que vuelva internet.");
      return;
    }
    if (!selectedUser?.id) return;

    if (!photo) {
      alert("Este catequista no tiene foto de perfil.");
      return;
    }

    // 1) Borrar la carpeta entera, que es lo que limpia también el fichero
    //    que dejó un cambio de extensión. Es de `fotos.ts`.
    const borradas = await borrarFotos("catequista", selectedUser.id);

    if (!borradas.ok) {
      alert(borradas.error);
      return;
    }

    // 2) Limpiar photo_path en la base de datos
    const limpiada = await guardarFotoDeCatequista(selectedUser.id, null);

    if (!limpiada.ok) alert(limpiada.error);

    // 3) Reflejo en UI y actualización global
    setPhoto(undefined);  // Actualiza el estado local para que la foto se elimine de la UI.
    const sinFoto = { ...selectedUser, photo: undefined };
    setSelectedUser(sinFoto);
    void onUpdateUser(sinFoto);  // Actualiza el estado global
  };

  const cycleStatus = (index: number, subType?: "catechism" | "mass") => {
    if (!isEditing) return;

    const h = [...tempHistory];
    const rec = { ...h[index] };

    if (rec.type === "class") {
      const current = (rec as any)[subType!] as AttendanceStatus;
      (rec as any)[subType!] = cycleStatusValue(current);
    } else {
      const current = rec.status ?? "absent";
      rec.status = cycleStatusValue(current);
    }

    h[index] = rec;
    setTempHistory(h);
  };


  const selectedGroupNames = useMemo(() => {
    const names = selectedGroupIds
      .map(id => groups.find(g => g.id === id)?.name)
      .filter(Boolean) as string[];
    return names;
  }, [selectedGroupIds, groups]);

  const toggleGroup = (groupId: string) => {
    if (!isEditing) return;
    setSelectedGroupIds(prev =>
      prev.includes(groupId) ? prev.filter(x => x !== groupId) : [...prev, groupId]
    );
  };

  const GroupChipsReadOnly: React.FC = () => {
    if (selectedGroupNames.length === 0) {
      return <div className="text-sm text-slate-500">Sin grupo</div>;
    }
    return (
      <div className="flex flex-wrap gap-2">
        {selectedGroupNames.map(name => (
          <span
            key={name}
            className="px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200"
          >
            {name}
          </span>
        ))}
      </div>
    );
  };

  const GroupChipsEditable: React.FC = () => {
    if (groups.length === 0) {
      return <div className="text-sm text-slate-500">No hay grupos creados.</div>;
    }

    return (
      <div className="flex flex-wrap gap-2">
        {groups.map(g => {
          const active = selectedGroupIds.includes(g.id);
          return (
            <button
              key={g.id}
              type="button"
              disabled={!isEditing}
              onClick={() => toggleGroup(g.id)}
              className={[
                "min-h-11 px-4 rounded-full text-sm font-bold border-2 transition-colors",
                active
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50",
                !isEditing ? "opacity-60 cursor-not-allowed" : "cursor-pointer",
              ].join(" ")}
              aria-pressed={active}
            >
              {g.name}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {!readOnly && <div className="flex justify-end">
        <button 
          disabled={!isOnline}
          onClick={() => {
            setIsAdding(true);
            setIsEditing(true);
            setName(''); setEmail(''); setPassword(''); setBirthDate('');
            setPhoto(undefined); setSelectedGroupIds([]); setTempHistory([]);
          }}
          className="boton-principal"
        >
          <UserPlus size={18} /> <span className="hidden sm:inline">Añadir Catequista</span><span className="sm:hidden">Nuevo</span>
        </button>
      </div>}

      <div className="grid grid-cols-1 gap-x-9 rounded-2xl bg-white px-5 py-2 lg:grid-cols-2 lg:px-7 2xl:grid-cols-3">
        {catechistsToDisplay.map(cat => {
          const ids = getUserGroupIds(cat.id);
          const names = ids
            .map(id => groups.find(g => g.id === id)?.name)
            .filter(Boolean) as string[];

          // Un perfil de comunión o postcomunión no es catequista de ningún
          // grupo: su asistencia se lleva en "Asistencia Monitores", sobre su
          // calendario de actividades, así que aquí no se enseña un porcentaje
          // calculado sobre días lectivos que no son suyos.
          const isMonitorProfile = isMonitorStage(cat.stage);
          const catGroupLabel = isMonitorProfile
            ? STAGE_LABELS[cat.stage as MonitorStage]
            : names.length ? names.join(", ") : "Sin grupo";
          const rate = tasaDeCatequista(cat, classDaysOf(cat), events, academicYear).media;

          return (
            <button
              type="button"
              key={cat.id}
              onClick={() => { void handleOpenDetail(cat); }}
              className="group flex min-w-0 items-center gap-4 border-b-[3px] border-dotted border-linea py-3.5 text-left last:border-b-0 lg:[&:nth-last-child(2):nth-child(odd)]:border-b-0"
            >
              <Retrato
                nombre={cat.name}
                foto={cat.photo}
                tasa={isMonitorProfile ? undefined : rate}
                className="h-[84px] w-[84px] text-3xl"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-extrabold leading-tight text-black decoration-2 underline-offset-4 group-hover:underline">{cat.name}</span>
                <span className="mt-0.5 block text-sm text-suave">{catGroupLabel}</span>
                {isMonitorProfile ? (
                  <span className="mt-0.5 block text-sm">
                    <strong className="block text-black">Equipo de monitores</strong>
                    <span className="block text-suave">Su asistencia está en Asistencia Monitores</span>
                  </span>
                ) : (
                  <span className="mt-0.5 block text-sm">
                    Asistencia Media <strong className={`text-lg ${textoDeTasa(rate)}`}>{rate}%</strong>
                  </span>
                )}
                <span className="mt-0.5 flex items-center gap-2 text-sm text-suave"><Mail size={16} className="shrink-0"/> <span className="truncate">{cat.email}</span></span>
                <span className="flex items-center gap-2 text-sm text-suave"><Cake size={16} className="shrink-0"/> {fechaCorta(cat.birthDate) || 'No registrada'}</span>
              </span>
            </button>
          );
        })}
        {catechistsToDisplay.length === 0 && (
          <div className="col-span-full py-12 text-center text-slate-400">
            No se encontraron catequistas con ese nombre.
          </div>
        )}
      </div>

      {(isAdding || selectedUser) && (
        <Dialogo
          forma="panel"
          etiqueta={isAdding ? 'Nuevo Catequista' : `Ficha de ${selectedUser?.name}`}
          onCerrar={resetForm}
          ocupado={saving}
          className="max-w-lg"
        >
          <div className="flex min-h-full flex-col px-5 pb-6 lg:px-8 lg:pb-8 space-y-8">
            <div className="-mx-5 flex items-center justify-between gap-3 bg-cielo px-5 py-4 lg:-mx-8 lg:px-8 sticky top-0 z-10">
              <button onClick={resetForm} aria-label="Volver" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-black hover:bg-white"><ChevronRight className="rotate-180" size={24} /></button>
              <h2 className="text-xl font-black truncate">{isAdding ? 'Nuevo Catequista' : 'Ficha'}</h2>
              {!isAdding && !readOnly && (
                <button
                  disabled={saving}
                  onClick={() => {
                    if (!isEditing || !selectedUser) {
                      setIsEditing(true);
                      return;
                    }
                    rellenarFicha(selectedUser);
                    setTempHistory(historialGuardado.current);
                  }}
                  className={isEditing ? "boton-principal" : "boton"}>
                  {isEditing ? 'Cancelar' : 'Editar'}
                </button>
              )}

            </div>

            <div className="-mx-5 !mt-0 flex flex-col items-center gap-4 bg-cielo px-5 pb-6 lg:-mx-8">
              <div className="relative h-[148px] w-[148px] rounded-full bg-white p-2">
                <Retrato
                  nombre={name}
                  foto={photo}
                  tasa={
                    selectedUser && !isMonitorStage(selectedUser.stage)
                      ? tasaDeCatequista(selectedUser, classDaysOf(selectedUser), events, academicYear).media
                      : undefined
                  }
                  className="h-full w-full text-5xl"
                />
                {isEditing && !isAdding && (
                  <BotonesDeFoto
                    nombre={name}
                    tieneFoto={!!photo}
                    disabled={!isOnline || saving}
                    inputRef={fileInputRef}
                    onElegir={(e) => void handlePhotoUpload(e)}
                    onEliminar={() => setConfirming('foto')}
                  />
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div><label htmlFor="catequista-nombre-completo" className="etiqueta">Nombre Completo</label><input id="catequista-nombre-completo" disabled={!isEditing} className="campo" value={name} onChange={e => setName(e.target.value)} /></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="catequista-email" className="etiqueta">Email</label>
                  <input id="catequista-email"
                    type="email"
                    disabled={!isAdding}
                    className="campo"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ej: catequista@parroquia.es"
                  />
                  {!isAdding && !readOnly && (
                    <p className="mt-1 text-xs text-slate-400">
                      El email no se puede cambiar desde aquí.
                    </p>
                  )}
                </div>

                {!isAdding && !readOnly && (
                  <div>
                    <label htmlFor="catequista-nueva-contrasena" className="etiqueta">
                      Nueva Contraseña
                    </label>
                    <input id="catequista-nueva-contrasena"
                      type="password"
                      disabled={!isEditing}
                      className="campo"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Escribe una nueva..."
                    />
                    {isEditing && (
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={async () => {
                          if (!selectedUser) return;
                          if (!password || password.length < 8) {
                            alert("La contraseña debe tener al menos 8 caracteres.");
                            return;
                          }
                          await onResetPassword(selectedUser.id, password);
                          setPassword("");
                        }}
                        className="boton mt-2 w-full"
                      >
                        Resetear contraseña
                      </button>
                    )}
                  </div>
                )}


                {isAdding && (
                  <div>
                    <label htmlFor="catequista-contrasena-inicial" className="etiqueta">
                      Contraseña Inicial
                    </label>
                    <input id="catequista-contrasena-inicial"
                      type="password"
                      disabled={!isEditing}
                      className="campo"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Contraseña..."
                    />
                  </div>
                )}

              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label htmlFor="catequista-fecha-nacimiento" className="etiqueta">Fecha Nacimiento</label><input id="catequista-fecha-nacimiento" type="date" disabled={!isEditing} className="campo" value={birthDate} onChange={e => setBirthDate(e.target.value)} /></div>
                <div>
                  <label className="text-xs font-bold text-slate-400 ml-1">
                    Grupos asignados
                  </label>
                  <div className="mt-2 rounded-xl border border-slate-200 p-3 bg-white">
                    {!isEditing ? <GroupChipsReadOnly /> : <GroupChipsEditable />}
                  </div>
                </div>
              </div>
            </div>

            {/* El historial de un perfil de monitores se lleva en su propia
                pantalla, sobre su calendario de actividades. */}
            {!isAdding && selectedUser && isMonitorStage(selectedUser.stage) && (
              <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-4 text-sm text-slate-600">
                <p className="font-bold text-slate-800">
                  Monitor de {STAGE_LABELS[selectedUser.stage as MonitorStage].toLowerCase()}
                </p>
                <p className="mt-1 text-xs leading-relaxed">
                  Su asistencia y su historial están en el registro y la asistencia de monitores,
                  sobre el calendario de actividades de su etapa.
                </p>
              </div>
            )}

            {!isAdding && selectedUser && !isMonitorStage(selectedUser.stage) && (
              <div className="space-y-4 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-extrabold text-black">Historial</h3>
                  {isEditing && <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-1 rounded">Edición</span>}
                </div>
                <div className="puntos-entre">
                  {tempHistory.map((record, i) => {
                    const eventTitle = record.type === 'event' ? events.find(e => e.id === record.refId)?.title : 'Día Lectivo';
                    return (
                      <div key={i} className="flex items-center justify-between gap-3 py-2">
                        <div className="flex flex-col min-w-0">
                          <span className="font-extrabold text-black first-letter:uppercase">
                            {new Date(`${record.date.slice(0, 10)}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}
                          </span>
                          <span className="text-xs text-slate-400 flex items-center gap-1 truncate">
                            {record.type === 'event' ? <Calendar size={14} className="shrink-0"/> : <BookOpen size={14} className="shrink-0"/>}
                            {eventTitle}
                          </span>
                        </div>
                        
                        <div className="flex shrink-0 gap-4">
                          {record.type === 'class' ? (
                            <>
                              <MarcaAsistencia
                                compacta
                                tipo="catequesis"
                                dia={fechaCorta(record.date)}
                                estado={record.catechism ?? "absent"}
                                disabled={!isEditing}
                                onClick={() => cycleStatus(i, 'catechism')}
                              />
                              <MarcaAsistencia
                                compacta
                                tipo="misa"
                                dia={fechaCorta(record.date)}
                                estado={record.mass ?? "absent"}
                                disabled={!isEditing}
                                onClick={() => cycleStatus(i, 'mass')}
                              />
                            </>
                          ) : (
                            <MarcaAsistencia
                              compacta
                              tipo="evento"
                              dia={fechaCorta(record.date)}
                              estado={record.status ?? "absent"}
                              textos={{ present: "Sí", late: "Tarde", absent: "No" }}
                              disabled={!isEditing}
                              onClick={() => cycleStatus(i)}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {tempHistory.length === 0 && (
                    <p className="text-center py-8 text-suave text-sm">
                      {isLoadingHistory ? 'Cargando...' : 'Sin actividad registrada'}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="pt-6 border-t flex flex-col gap-3 pb-8">
              {(isEditing || isAdding) && (
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={!isOnline || saving}
                  className="boton-principal w-full"
                ><Save size={18} /> {saving ? 'Guardando...' : isAdding ? 'Inscribir' : 'Guardar'}
                </button>
              )}
              {!isAdding && selectedUser && isEditing && (
                <button
                  disabled={!isOnline}
                  type="button"
                  onClick={() => setConfirming('catequista')}
                  className="boton w-full text-baja"
                ><Trash2 size={18} /> Eliminar</button>
              )}
            </div>
          </div>
        </Dialogo>
      )}

      {confirming === 'foto' && selectedUser && (
        <DialogoDeConfirmacion
          titulo="Eliminar la foto"
          accion="Eliminar foto"
          peligro
          onConfirmar={() => { setConfirming(null); void handlePhotoDelete(); }}
          onCerrar={() => setConfirming(null)}
        >
          <p>
            Se borrará la foto de <span className="font-bold">{selectedUser.name}</span>. Podrás
            subir otra cuando quieras.
          </p>
        </DialogoDeConfirmacion>
      )}

      {confirming === 'catequista' && selectedUser && (
        <DialogoDeConfirmacion
          titulo={`Eliminar a ${selectedUser.name}`}
          accion="Eliminar definitivamente"
          accionEnCurso="Eliminando..."
          peligro
          ocupado={saving}
          desactivado={!isOnline}
          onCerrar={() => setConfirming(null)}
          onConfirmar={async () => {
            setSaving(true);
            try {
              await onRemoveUser(selectedUser.id);
              setConfirming(null);
              resetForm();
            } finally {
              setSaving(false);
            }
          }}
        >
          <p>
            ¿Deseas eliminar a este catequista? Se borran su usuario, sus grupos asignados y{" "}
            <span className="font-bold">toda su asistencia</span>. No se puede deshacer.
          </p>
        </DialogoDeConfirmacion>
      )}
    </div>
  );
};

export default CatechistManager;
