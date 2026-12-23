

import React, { useState, useEffect, useMemo } from 'react';
import Dialogo, { DialogoDeConfirmacion } from './ui/Dialogo';
import {
  Users,
  ChevronRight,
  Edit2,
  User as UserIcon,
  Check,
  X,
  ArrowRightLeft,
  GraduationCap,
  UserPlus
} from 'lucide-react';
import { AttendanceRecord, Group, Student, User } from '../types';
import { isPromotionMonth } from '../src/utils/coursePromotion';
import { Stage } from '../src/utils/stages';
import { ImportedStudent } from '../src/utils/studentImport';
import PromoteYearDialog from './PromoteYearDialog';
import ImportGroupDialog from './ImportGroupDialog';

interface GroupManagerProps {
  groups: Group[];
  students: Student[];
  users: User[];
  /** Días de todas las etapas, para el selector de cursos del diálogo de promoción. */
  classDays: string[];
  /** Los días lectivos de un alumno: los de la etapa de su grupo. */
  classDaysOf: (student: Student) => string[];
  isOnline: boolean;
  /** Fecha de la última promoción del curso en marcha, o null si no se ha hecho. */
  lastPromotionAt: string | null;
  /**
   * Solo el coordinador global promociona el curso: afecta a los grupos de
   * las dos etapas a la vez.
   */
  canPromote: boolean;
  /**
   * Etapa del coordinador, o null si es global. Un coordinador de etapa solo
   * puede crear grupos de la suya.
   */
  importStage: Stage | null;
  onUpdateGroup: (g: Group) => void;
  onUpdateStudent: (s: Student) => void;
  onAssignCatechist: (
    catechistId: string,
    groupId: string | null,
    assign: boolean
  ) => void;
  onPromoteYear: () => Promise<void>;
  onCreateGroupWithStudents: (
    name: string,
    catechistIds: string[],
    students: ImportedStudent[]
  ) => Promise<void>;
  /**
   * El histórico completo de asistencia, todos los cursos. `students` solo
   * trae el del curso que se está viendo, y la copia de seguridad previa a
   * promocionar necesita el historial entero de los que se dan de baja.
   */
  loadFullAttendance: () => Promise<Map<string, AttendanceRecord[]>>;
}

const GroupManager: React.FC<GroupManagerProps> = ({
  groups,
  students,
  users,
  classDays,
  classDaysOf,
  isOnline,
  lastPromotionAt,
  canPromote: canPromoteRole,
  importStage,
  onUpdateGroup,
  onUpdateStudent,
  onAssignCatechist,
  onPromoteYear,
  onCreateGroupWithStudents,
  loadFullAttendance
}) => {
  const [showPromoteDialog, setShowPromoteDialog] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [movingStudent, setMovingStudent] = useState<Student | null>(null);
  const [targetGroupId, setTargetGroupId] = useState('');

  const selectedGroup = useMemo(
    () => groups.find(g => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId]
  );

  const [isEditingName, setIsEditingName] = useState(false);
  const [newName, setNewName] = useState('');
  const [isEditingCatechists, setIsEditingCatechists] = useState(false);

  const catechists = users.filter(u => u.role === 'catechist' || u.role === 'coordinator' || u.role === 'camino');
  const groupStudents = students.filter(s => s.groupId === selectedGroup?.id);

  const assignedCatechists = selectedGroup
    ? catechists.filter(c => selectedGroup.catechistIds.includes(c.id))
    : [];

  // Reset editing states when group is deselected
  useEffect(() => {
    if (!selectedGroupId) {
      setIsEditingName(false);
      setIsEditingCatechists(false);
      cancelMoveStudent();
    }
  }, [selectedGroupId]);

  const handleUpdateName = async () => {
    if (!selectedGroup) return;
    try {
      await onUpdateGroup({ ...selectedGroup, name: newName });
      setIsEditingName(false);
    } catch (e) {
      console.error(e);
    }
  };

  const toggleCatechist = (userId: string) => {
    if (!selectedGroup) return;
    const isAssigned = selectedGroup.catechistIds.includes(userId);
    onAssignCatechist(userId, selectedGroup.id, !isAssigned);
  };

  const startMoveStudent = (student: Student) => {
    const firstAvailableGroup = groups.find(g => g.id !== student.groupId);

    setMovingStudent(student);
    setTargetGroupId(firstAvailableGroup?.id ?? '');
  };

  const cancelMoveStudent = () => {
    setMovingStudent(null);
    setTargetGroupId('');
  };

  const confirmMoveStudent = async () => {
    if (!movingStudent || !targetGroupId) return;

    try {
      await onUpdateStudent({
        ...movingStudent,
        groupId: targetGroupId,
      });

      cancelMoveStudent();
    } catch (e) {
      console.error(e);
    }
  };

  // El botón solo tiene sentido al principio del curso y una única vez.
  // Se comprueba contra el registro de promociones, no contra la existencia de
  // grupos de entrada: esa heurística se rearmaba en cuanto se creaba el grupo
  // de entrada del curso nuevo, permitiendo promocionar dos veces.
  const inPromotionWindow = isPromotionMonth();
  const alreadyPromoted = lastPromotionAt !== null;
  const canPromote = canPromoteRole && inPromotionWindow && !alreadyPromoted && isOnline;

  const promoteBlockedReason = !canPromoteRole
    ? 'Solo el coordinador global puede promocionar el curso: afecta a las dos etapas.'
    : !inPromotionWindow
    ? 'Solo se puede promocionar en agosto, septiembre u octubre.'
    : alreadyPromoted
    ? `Ya se promocionó el ${new Date(lastPromotionAt!).toLocaleDateString('es-ES', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })}. No se puede repetir este curso.`
    : !isOnline
    ? 'Necesitas conexión para promocionar el curso.'
    : '';

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-extrabold text-black flex items-center gap-2">
            <GraduationCap size={20} className="text-indigo-600 shrink-0" />
            Cambio de curso
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {canPromote
              ? 'Sube todos los grupos un nivel y da de baja a los que terminan la catequesis.'
              : promoteBlockedReason}
          </p>
        </div>

        <button
          type="button"
          disabled={!canPromote}
          onClick={() => setShowPromoteDialog(true)}
          title={canPromote ? undefined : promoteBlockedReason}
          className="boton-principal shrink-0"
        >
          Nuevo curso
        </button>
      </div>

      {showImportDialog && (
        <ImportGroupDialog
          groups={groups}
          catechists={catechists}
          allowedStage={importStage}
          onClose={() => setShowImportDialog(false)}
          onCreate={async (name, catechistIds, importedStudents) => {
            await onCreateGroupWithStudents(name, catechistIds, importedStudents);
            setShowImportDialog(false);
          }}
        />
      )}

      {showPromoteDialog && (
        <PromoteYearDialog
          groups={groups}
          students={students}
          classDays={classDays}
          classDaysOf={classDaysOf}
          loadFullAttendance={loadFullAttendance}
          onClose={() => setShowPromoteDialog(false)}
          onConfirm={async () => {
            await onPromoteYear();
            setShowPromoteDialog(false);
          }}
        />
      )}

      <div className="flex items-center justify-between gap-4 pt-2">
        <h2 className="text-xl font-extrabold text-black">
          Grupos
          <span className="ml-2 text-sm font-bold text-slate-400">{groups.length}</span>
        </h2>

        <button
          type="button"
          disabled={!isOnline}
          onClick={() => setShowImportDialog(true)}
          title={isOnline ? undefined : 'Necesitas conexión para crear un grupo.'}
          className="boton shrink-0"
        >
          <UserPlus size={18} />
          Crear grupo nuevo
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {groups.map(group => (
          <button
            type="button"
            key={group.id}
            onClick={() => { setSelectedGroupId(group.id); setNewName(group.name); }}
            className="group bg-white p-6 rounded-2xl text-left transition-shadow hover:ring-2 hover:ring-black"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                <Users size={24} />
              </div>
              <span className="text-xs font-bold text-slate-400">
                {students.filter(s => s.groupId === group.id).length} Catecúmenos
              </span>
            </div>
            <h3 className="text-lg font-extrabold text-black mb-1">{group.name}</h3>
            <p className="text-xs text-slate-500">
              {group.catechistIds.length} Catequistas asignados
            </p>
          </button>
        ))}
      </div>

      {selectedGroup && (
        <>
          <Dialogo
            forma="panel"
            etiqueta={`Configuración de ${selectedGroup.name}`}
            onCerrar={() => setSelectedGroupId(null)}
            className="max-w-2xl"
          >
            <div className="flex flex-col">
              <div className="px-5 py-4 lg:px-8 flex items-center justify-between bg-cielo sticky top-0 z-10">
                <button 
                  onClick={() => setSelectedGroupId(null)}  // This will close the group editor
                  aria-label="Volver"
                  className="grid h-11 w-11 place-items-center rounded-full text-black transition-colors hover:bg-white"
                >
                  <ChevronRight className="rotate-180" size={24} />
                </button>
                <h2 className="text-xl font-bold text-slate-900">Configuración de Grupo</h2>
                <div className="w-10"></div>
              </div>

              <div className="px-5 py-6 lg:px-8 space-y-8">
                {/* Group Name Section */}
                <section>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-extrabold text-black">Nombre del Grupo</h3>
                    {!isEditingName && (
                      <button type="button" onClick={() => setIsEditingName(true)} aria-label="Cambiar el nombre del grupo" className="grid h-11 w-11 place-items-center rounded-full text-black hover:bg-cielo-tenue">
                        <Edit2 size={16} />
                      </button>
                    )}
                  </div>
                  {isEditingName ? (
                    <div className="flex gap-2">
                      <input 
                        aria-label="Nombre del grupo"
                        className="campo min-w-0 flex-1"
                        value={newName} 
                        onChange={e => setNewName(e.target.value)}
                      />
                      <button type="button" onClick={handleUpdateName} aria-label="Guardar el nombre" className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full bg-black text-white hover:bg-neutral-800"><Check size={20} /></button>
                      <button type="button" onClick={() => { setIsEditingName(false); setNewName(selectedGroup.name); }} aria-label="Cancelar" className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full border-2 border-black bg-white text-black hover:bg-cielo-tenue"><X size={20} /></button>
                    </div>
                  ) : (
                    <p className="text-2xl font-bold text-slate-900">{selectedGroup.name}</p>
                  )}
                </section>

                {/* Catechists Section */}
                <section>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-extrabold text-black">
                      Catequistas Autorizados
                    </h3>
                    <button
                      onClick={() => setIsEditingCatechists(v => !v)}
                      className="boton"
                    >
                      {isEditingCatechists ? 'Cerrar' : 'Editar'}
                    </button>
                  </div>

                  {!isEditingCatechists ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {assignedCatechists.map(cat => (
                        <div
                          key={cat.id}
                          className="flex items-center gap-3 p-4 rounded-xl border border-slate-100 bg-white text-slate-700"
                        >
                          <UserIcon size={18} className="text-slate-400" />
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-sm truncate">{cat.name}</p>
                            <p className="text-xs text-slate-400 truncate">{cat.email}</p>
                          </div>
                        </div>
                      ))}

                      {assignedCatechists.length === 0 && (
                        <div className="col-span-full p-6 bg-slate-50 rounded-2xl text-sm text-slate-500">
                          Este grupo no tiene catequistas autorizados.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {catechists.map(cat => {
                        const isAssigned = selectedGroup.catechistIds.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            aria-pressed={isAssigned}
                            onClick={() => toggleCatechist(cat.id)}
                            className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all text-left ${
                              isAssigned
                                ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                                : 'border-slate-100 bg-white text-slate-500 hover:border-slate-200'
                            }`}
                          >
                            <UserIcon size={18} />
                            <div className="flex-1 min-w-0">
                              <p className="font-bold text-sm truncate">{cat.name}</p>
                              <p className="text-xs truncate">{cat.email}</p>
                            </div>
                            {isAssigned && <Check size={16} />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Participants Section */}
                <section>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-extrabold text-black">Niños Participantes</h3>
                    <span className="bg-slate-100 px-3 py-1 rounded-full text-xs font-bold text-slate-500">{groupStudents.length} Niños</span>
                  </div>
                  <div className="bg-white rounded-2xl overflow-hidden puntos-entre">
                    {groupStudents.map(student => (
                      <div key={student.id} className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 group">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="w-10 h-10 shrink-0 rounded-xl bg-slate-100 flex items-center justify-center font-bold text-slate-500 overflow-hidden">
                            {student.photo ? (
                              <img src={student.photo} alt={student.name} className="w-full h-full object-cover" />
                            ) : (
                              student.name[0]
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-sm text-slate-800">{student.name}</p>
                            <p className="text-xs text-slate-400">{student.school}</p>
                          </div>
                        </div>
                        <button
                          onClick={() => startMoveStudent(student)}
                          type="button"
                          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-suave transition-colors hover:bg-cielo-tenue hover:text-black"
                          title="Cambiar de grupo"
                          aria-label={`Cambiar de grupo a ${student.name}`}
                        >
                          <ArrowRightLeft size={16} />
                        </button>
                      </div>
                    ))}
                    {groupStudents.length === 0 && (
                      <div className="p-8 text-center text-slate-400 text-sm">No hay niños asignados a este grupo.</div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </Dialogo>
          {movingStudent && (
            <DialogoDeConfirmacion
              titulo="Cambiar de grupo"
              accion="Cambiar"
              onConfirmar={confirmMoveStudent}
              onCerrar={cancelMoveStudent}
              desactivado={!targetGroupId}
            >
                <p>
                  Selecciona el nuevo grupo para{" "}
                  <span className="font-bold">{movingStudent.name}</span>.
                </p>

                <div>
                  <label htmlFor="grupo-nuevo" className="etiqueta">
                    Nuevo grupo
                  </label>

                  <select
                    id="grupo-nuevo"
                    value={targetGroupId}
                    onChange={e => setTargetGroupId(e.target.value)}
                    className="campo"
                  >
                    {groups
                      .filter(group => group.id !== movingStudent.groupId)
                      .map(group => (
                        <option key={group.id} value={group.id}>
                          {group.name}
                        </option>
                      ))}
                  </select>

                  {groups.filter(group => group.id !== movingStudent.groupId).length === 0 && (
                    <p className="text-sm text-red-500 mt-2">
                      No hay otros grupos disponibles.
                    </p>
                  )}
                </div>

            </DialogoDeConfirmacion>
          )}
        </>
      )}
    </div>
  );
};

export default GroupManager;