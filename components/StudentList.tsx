
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { guardarFotoDeAlumno } from "../src/app/censo";
import { borrarFotos, subirFoto, urlDeFoto } from "../src/app/fotos";
import {
  NOMBRES,
  TIPOS,
  conjuntoTrasAlternar,
  fijarServicio,
  leerServicios,
  serviciosDe,
  type TipoDeServicio,
} from "../src/app/serviciosDeMisa";
import { 
  Plus, 
  ChevronRight,
  Filter,
  School,
  Cake,
  Save,
  Trash2,
  X,
  UserPlus,
  Edit3,
  Camera,
  Image as ImageIcon,
  Mail
} from 'lucide-react';
import { Student, AttendanceRecord, Group, AttendanceStatus } from '../types';
import { tasaDeAlumno } from '../src/domain/tasas';
import { AcademicYear, getAcademicYearCutoff, getAcademicYearState } from '../src/utils/academicYear';
import AttendanceDownloadButton from './AttendanceDownloadButton';
import Banda from './ui/Banda';
import MarcaAsistencia from './ui/MarcaAsistencia';
import Retrato, { textoDeTasa } from './ui/Retrato';

interface StudentListProps {
  students: Student[];
  onUpdateStudent: (updatedStudent: Student) => void;
  canEditCenso?: boolean;
  /**
   * Solo consulta: las fichas se abren pero no se editan. Es como ve a todos
   * los niños el coordinador de camino.
   */
  readOnly?: boolean;
  onAddStudent?: (s: Student) => void;
  onRemoveStudent?: (id: string) => Promise<void>;
  groups?: Group[];
  /** Los días lectivos de un alumno: los de la etapa de su grupo. */
  classDaysOf: (student: Student) => string[];
  academicYear: AcademicYear;
  availableAcademicYears: AcademicYear[];
  /** La asistencia de los cursos a exportar: en memoria solo está el curso visible. */
  loadAttendanceForExport: (
    years: AcademicYear[]
  ) => Promise<Map<string, AttendanceRecord[]>>;
  /** false en cursos ya cerrados cuando el usuario no es coordinator. */
  canEditAttendance: boolean;
  /** Etiqueta del conjunto mostrado, usada al descargar el histórico completo. */
  downloadScopeLabel: string;
  warningMessage?: string;
  warningType?: "no-group" | "no-students";
  enableMassServices?: boolean;
  schoolNames: { id: string; name: string }[];
  isOnline: boolean;
  /**
   * Si se pasa, "Email Padres" abre el correo dentro de la app (Correo, en
   * Redactar) en vez del programa de correo del dispositivo.
   */
  onEmailParents?: (draft: { to: string; subject: string }) => void;
}

const StudentList: React.FC<StudentListProps> = ({
  students,
  onUpdateStudent,
  canEditCenso,
  readOnly = false,
  onAddStudent,
  onRemoveStudent,
  groups = [],
  classDaysOf,
  academicYear,
  availableAcademicYears,
  loadAttendanceForExport,
  canEditAttendance,
  downloadScopeLabel,
  warningMessage,
  warningType,
  enableMassServices = false,
  schoolNames,
  isOnline,
  onEmailParents
}) => {
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [tempName, setTempName] = useState('');
  const [tempSchool, setTempSchool] = useState('');
  const [tempEmail, setTempEmail] = useState('');
  const [tempParentEmail, setTempParentEmail] = useState('');
  const [tempBirthDate, setTempBirthDate] = useState('');
  const [tempGender, setTempGender] = useState('');
  const [tempPhoto, setTempPhoto] = useState<string | undefined>(undefined);
  const [tempHistory, setTempHistory] = useState<AttendanceRecord[]>([]);

  const [isAddingNew, setIsAddingNew] = useState(false);
  const [filterGroupId, setFilterGroupId] = useState<string>('all');

  const [newName, setNewName] = useState('');
  const [newSchool, setNewSchool] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDni, setNewDni] = useState('');
  const [newGender, setNewGender] = useState('');
  const [newParentEmail, setNewParentEmail] = useState('');

  const [newBirthDate, setNewBirthDate] = useState('2015-01-01');
  const [newGroup, setNewGroup] = useState(groups[0]?.id || '');
  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<Student | null>(null);

  // Los tipos y su orden son del dominio y viven en serviciosDeMisaMapeo;
  // aquí solo está cómo se pintan.
  const COLOR: Record<TipoDeServicio, string> = {
    B: "bg-olivo text-white",
    L: "bg-olivo text-white",
    P: "bg-olivo text-white",
  };

  // `label` es lo que se pinta, la inicial. `nombre` es lo que se lee al pasar
  // por encima: el `title` decía «Marcar B», que no es ni una cosa ni la otra.
  const SERVICES = TIPOS.map((key) => ({
    key,
    label: key,
    nombre: NOMBRES[key],
    onClasses: COLOR[key],
  }));

  const offClasses = "border-[3px] border-dotted border-punto bg-white text-suave";

  // Sin fecha: la tabla guarda "lo ha hecho", no "lo hizo hoy". Antes esto se
  // llamaba `servicesToday` y había un `getTodayStr()` que no se usaba.
  const [servicios, setServicios] = useState<Set<TipoDeServicio>>(new Set());
  const [servicesLoading, setServicesLoading] = useState(false);
  const [servicesToggling, setServicesToggling] = useState<TipoDeServicio | null>(null);


  const filteredStudents = useMemo(() => {
    if (filterGroupId === 'all') return students.sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
    return students
      .filter(s => s.groupId === filterGroupId)
      .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
  }, [students, filterGroupId]);

  const getFullHistory = (student: Student) => {
    const cutoff = getAcademicYearCutoff(academicYear);
    const relevantClassDays = classDaysOf(student).filter(day => day >= academicYear.start && day <= cutoff);

    const fullHistory = relevantClassDays.map(day => {
      const existing = student.attendanceHistory.find(h => h.date === day);
      if (existing) return { ...existing };
      return { date: day, catechism: 'absent' as AttendanceStatus, mass: 'absent' as AttendanceStatus };
    });

    return fullHistory.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  };

  const cargarServiciosDelAlumno = async (studentId: string) => {
    if (!isOnline) {
      setServicios(new Set());
      return;
    }
    setServicesLoading(true);
    try {
      const leidos = await leerServicios([studentId]);

      if (!leidos.ok) throw new Error(leidos.error);

      setServicios(serviciosDe(leidos.valor!, studentId));
    } catch (e: any) {
      console.error(e);
      alert(e?.message ?? "Error cargando servicios");
      setServicios(new Set());
    } finally {
      setServicesLoading(false);
    }
  };

  // Al cambiar de curso académico con la ficha abierta, se recarga el detalle
  // para que no siga mostrando los días del curso anterior.
  useEffect(() => {
    if (!selectedStudent) return;

    setTempHistory(getFullHistory(selectedStudent));
    setIsEditing(false);
  }, [academicYear.key]);

  const handleOpenDetail = (student: Student) => {
    setSelectedStudent(student);
    setTempName(student.name);
    setTempSchool(student.school ?? '');
    setTempEmail(student.email ?? '');
    setTempParentEmail(student.parentEmail ?? '');
    setTempBirthDate(student.birthDate);
    setTempGender(student.gender ?? '');
    setTempPhoto(student.photo);
    setTempHistory(getFullHistory(student));
    setIsEditing(false);
    if (enableMassServices && isOnline) {
      void cargarServiciosDelAlumno(student.id);
    } else {
      setServicios(new Set());
    }
  };

  const handleContact = (student: Student) => {
    const subject = `Parroquia San Pascual Baylón - Información sobre ${student.name}`;
    const to = (isEditing ? tempParentEmail : student.parentEmail) || student.parentEmail;
    if (!to) {
      alert("No hay email de padres para este alumno.");
      return;
    }
    if (onEmailParents) {
      onEmailParents({ to, subject });
      return;
    }
    window.location.href = `mailto:${to}?subject=${encodeURIComponent(subject)}`;
  };

  const handlePhotoDelete = async () => {
    if (!isOnline) {
      alert("No hay conexión. No se puede eliminar la foto hasta que vuelva internet.");
      return;
    }
    if (!selectedStudent?.id) return;

    if (!tempPhoto) {
      alert("Este alumno no tiene foto de perfil.");
      return;
    }

    const ok = window.confirm(
      "¿Eliminar la foto de perfil? Se borrará del Storage y se quitará del alumno."
    );
    if (!ok) return;

    // 1) borrar la carpeta entera del alumno. El Storage es de `fotos.ts`,
    //    que es el único que lo toca.
    const borradas = await borrarFotos("alumno", selectedStudent.id);

    if (!borradas.ok) {
      alert(borradas.error);
      return;
    }

    // 2) limpiar photo_path en BD. La tabla `students` solo la escribe el
    //    módulo del censo. Si falla se avisa y se sigue, como antes: el
    //    fichero ya no está, así que dejar la ruta puesta tampoco ayudaría.
    const quitada = await guardarFotoDeAlumno(selectedStudent.id, null);

    if (!quitada.ok) alert(quitada.error);

    // 3) reflejo en UI
    setTempPhoto(undefined);
    const updated: Student = { ...selectedStudent, photo: undefined };
    onUpdateStudent(updated);
    setSelectedStudent(updated);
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

      if (!selectedStudent?.id) {
        alert("Primero guarda/crea el alumno y después podrás subir la foto.");
        return;
      }

      // 1) subir. El fichero, la ruta y el bucket son de `fotos.ts`, que ya
      //    comprueba que sea una imagen y que no pase de 2MB.
      const subida = await subirFoto("alumno", selectedStudent.id, file);

      if (!subida.ok) {
        alert(subida.error);
        return;
      }

      const path = subida.valor!;

      // 2) guardar ruta en BD, por el módulo del censo
      const guardada = await guardarFotoDeAlumno(selectedStudent.id, path);

      if (!guardada.ok) {
        alert(guardada.error);
        return;
      }

      // 3) preview inmediata
      const signedUrl = await urlDeFoto(path);
      setTempPhoto(signedUrl || URL.createObjectURL(file));

      if (selectedStudent) {
        const updated: Student = {
          ...selectedStudent,
          photo: signedUrl || selectedStudent.photo,
        };
        // esto actualiza la lista en App.tsx porque updateStudent ya hace setStudents
        onUpdateStudent(updated);
        setSelectedStudent(updated);
      }
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const alternarServicio = async (serviceType: TipoDeServicio) => {
    if (!isOnline) {
      alert("No hay conexión. No se pueden modificar los servicios hasta que vuelva internet.");
      return;
    }
    if (!selectedStudent) return;

    // Solo editable en modo edición
    if (!isEditing) return;

    if (servicesToggling) return;
    setServicesToggling(serviceType);

    // optimista: se pinta antes de guardar y se devuelve si falla
    const prev: Set<TipoDeServicio> = new Set(servicios);
    const next = conjuntoTrasAlternar(prev, serviceType);
    setServicios(next);

    try {
      const guardado = await fijarServicio(
        selectedStudent.id,
        serviceType,
        next.has(serviceType)
      );

      if (!guardado.ok) throw new Error(guardado.error);
    } catch (e: any) {
      console.error(e);
      // rollback
      setServicios(prev);
      alert(e?.message ?? "Error guardando servicio");
    } finally {
      setServicesToggling(null);
    }
  };
  const handleSave = () => {
    if (!isOnline) {
      alert("No hay conexión. No se pueden guardar cambios hasta que vuelva internet.");
      return;
    }
    if (!selectedStudent) return;

    if (!tempEmail.trim()) {
      alert("El email del niño es obligatorio.");
      return;
    }
    if (!tempGender.trim()) {
      alert("Debes seleccionar el género.");
      return;
    }

    // tempHistory solo contiene el curso que se está viendo. Se conservan los
    // registros del resto de cursos para no vaciarlos en la vista al guardar.
    const otherYearsHistory = (selectedStudent.attendanceHistory ?? []).filter(
      record => record.date < academicYear.start || record.date > academicYear.end
    );

    const updated: Student = {
      ...selectedStudent,
      name: tempName,
      gender: tempGender.trim(),
      school: tempSchool.trim() ? tempSchool.trim() : null,
      birthDate: tempBirthDate,
      photo: tempPhoto,
      email: tempEmail.trim(),
      parentEmail: tempParentEmail.trim(),
      attendanceHistory: [...otherYearsHistory, ...tempHistory],
    };

    onUpdateStudent(updated);
    setSelectedStudent(updated);
    setIsEditing(false);
  };


  const cycleStatus = (current: AttendanceStatus): AttendanceStatus => {
    if (current === 'absent') return 'present';
    if (current === 'present') return 'late';
    return 'absent';
  };

  const handleAddNew = () => {
    if (!isOnline) {
      alert("No hay conexión. No se puede crear el alumno hasta que vuelva internet.");
      return;
    }

    if (!onAddStudent || !newName.trim()) {
      alert("Debes introducir el nombre completo.");
      return;
    }

    if (!newDni.trim()) {
      alert("Debes introducir el DNI.");
      return;
    }

    if (!newGender.trim()) {
      alert("Debes seleccionar el género.");
      return;
    }

    if (!newEmail.trim()) {
      alert("Debes introducir el email del niño.");
      return;
    }

    if (!newParentEmail.trim()) {
      alert("Debes introducir el email de los padres.");
      return;
    }

    const s: Student = {
      id: "",
      publicId: "",
      name: newName.trim(),
      dni: newDni.trim(),
      gender: newGender.trim(),
      school: newSchool.trim() ? newSchool.trim() : null,
      email: newEmail.trim(),
      parentEmail: newParentEmail.trim(),
      birthDate: newBirthDate,
      groupId: newGroup,
      attendanceHistory: [],
    };

    onAddStudent(s);
    setIsAddingNew(false);
    setNewName('');
    setNewSchool('');
    setNewEmail('');
    setNewParentEmail('');
    setNewDni('');
    setNewGender('');
  };

  return (
    <div className="space-y-6">
      <Banda>
          {(canEditCenso || readOnly) && (
            <div className="flex h-[46px] items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-black focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-black">
              <Filter size={18} className="shrink-0" />
              <select aria-label="Grupo" className="min-w-0 flex-1 cursor-pointer bg-transparent outline-none focus-visible:outline-none" value={filterGroupId} onChange={(e) => setFilterGroupId(e.target.value)}>
                <option value="all">Todos los grupos</option>
                {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
          )}
          <AttendanceDownloadButton
            students={filteredStudents}
            classDaysOf={classDaysOf}
            groups={groups}
            availableYears={availableAcademicYears}
            loadAttendanceForExport={loadAttendanceForExport}
            selectedYear={academicYear}
            scopeLabel={
              filterGroupId === 'all'
                ? downloadScopeLabel
                : groups.find(g => g.id === filterGroupId)?.name ?? downloadScopeLabel
            }
            variant="subtle"
          />

        {canEditCenso && (
          <button
            disabled={!isOnline}
            onClick={() => setIsAddingNew(true)}
            className="boton-principal"
          >
            <UserPlus size={18} /> Nuevo Niño
          </button>
        )}
      </Banda>

      {warningMessage && (
        <div className="p-4 rounded-2xl bg-llama-tenue text-black text-sm">
          <span className="font-bold">Aviso:</span> {warningMessage}
        </div>
      )}

      {filteredStudents.length > 0 && (
      <ul className="grid grid-cols-1 gap-x-9 rounded-2xl bg-white px-5 py-2 md:grid-cols-2 lg:px-7 2xl:grid-cols-3">
        {filteredStudents.map(student => {
          const rate = tasaDeAlumno(student, classDaysOf(student), academicYear).media;
          const groupName = groups.find(g => g.id === student.groupId)?.name || 'SIN GRUPO';

          return (
            <li key={student.id} className="flex items-center gap-1 border-b-[3px] border-dotted border-linea last:border-b-0 md:[&:nth-last-child(2):nth-child(odd)]:border-b-0">
              <button
                type="button"
                className="group flex min-w-0 flex-1 items-center gap-4 py-3.5 text-left"
                onClick={() => handleOpenDetail(student)}
              >
                <Retrato nombre={student.name} foto={student.photo} tasa={rate} className="h-[84px] w-[84px] text-[1.7rem]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-extrabold leading-tight text-black decoration-2 underline-offset-4 group-hover:underline">{student.name}</span>
                  <span className="mt-0.5 block text-xs text-suave">{groupName}</span>
                  <span className="mt-0.5 block text-sm">Asistencia Real <strong className={`text-lg ${textoDeTasa(rate)}`}>{rate}%</strong></span>
                </span>
              </button>
              {canEditCenso && (
                <button
                  onClick={() => setConfirmDeleteStudent(student)}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-suave transition-colors hover:bg-baja-tenue hover:text-baja"
                  title="Eliminar alumno"
                  aria-label={`Eliminar a ${student.name}`}
                >
                  <Trash2 size={18} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      )}

      {isAddingNew && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-8 space-y-6">
            <h3 className="text-xl font-bold text-slate-900">Nuevo Catecúmeno</h3>
            <div className="space-y-4">
              <input
                type="text"
                placeholder="Nombre completo"
                className="w-full px-4 py-2 border-2 border-campo rounded-xl"
                value={newName}
                onChange={e => setNewName(e.target.value)}
              />

              <input
                type="text"
                placeholder="DNI"
                className="w-full px-4 py-2 border-2 border-campo rounded-xl"
                value={newDni}
                onChange={e => setNewDni(e.target.value)}
              />

              <select
                className="w-full px-4 py-2 border-2 border-campo rounded-xl"
                value={newGender}
                onChange={e => setNewGender(e.target.value)}
              >
                <option value="">Selecciona género</option>
                <option value="male">Masculino</option>
                <option value="female">Femenino</option>
              </select>

              <select
                className="w-full px-4 py-2 border-2 border-campo rounded-xl"
                value={newSchool ?? ""}
                onChange={(e) => setNewSchool(e.target.value)}
              >
                <option value="">(Sin colegio)</option>
                {schoolNames.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>

              <input
                type="date"
                className="w-full px-4 py-2 border-2 border-campo rounded-xl"
                value={newBirthDate}
                onChange={e => setNewBirthDate(e.target.value)}
              />

              <input
                type="email"
                placeholder="Email del niño (si tiene)"
                className="w-full px-4 py-2 border-2 border-campo rounded-xl"
                value={newEmail}
                onChange={e => setNewEmail(e.target.value)}
              />

              <input
                type="email"
                placeholder="Email de los padres"
                className="w-full px-4 py-2 border-2 border-campo rounded-xl"
                value={newParentEmail}
                onChange={e => setNewParentEmail(e.target.value)}
              />

              <select
                className="w-full px-4 py-2 border-2 border-campo rounded-xl"
                value={newGroup}
                onChange={e => setNewGroup(e.target.value)}
              >
                {groups.map(g => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-4"><button onClick={() => setIsAddingNew(false)} className="flex-1 py-2 text-slate-500 font-bold">Cancelar</button><button onClick={handleAddNew} className="flex-1 py-2 bg-indigo-600 text-white font-bold rounded-xl">Inscribir</button></div>
          </div>
        </div>
      )}

      {selectedStudent && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-end">
          <div className="bg-white w-full max-w-xl h-full shadow-2xl overflow-y-auto flex flex-col">
            <div className="px-5 py-4 lg:px-8 flex items-center justify-between gap-3 bg-cielo sticky top-0 z-10">
              <button onClick={() => setSelectedStudent(null)} aria-label="Volver" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-black hover:bg-white"><ChevronRight className="rotate-180" size={24} /></button>
              <div className="flex gap-2">
                {!readOnly && (
                  <button 
                    onClick={() => setIsEditing(!isEditing)} 
                    className={isEditing ? "boton-principal" : "boton"}
                  >
                    {isEditing ? <X size={16} className="inline mr-1" /> : <Edit3 size={16} className="inline mr-1" />}
                    {isEditing ? 'Cancelar' : 'Editar'}
                  </button>
                )}
                {!isEditing && (
                  <button 
                    onClick={() => handleContact(selectedStudent)} 
                    className="boton-principal"
                  >
                    <Mail size={16} />
                    Email Padres
                  </button>
                )}
              </div>
            </div>
            <div className="px-5 pb-10 lg:px-8 space-y-8 flex-1">
              <div className="-mx-5 lg:-mx-8 bg-cielo px-5 pb-6 pt-1 lg:px-8 flex flex-col items-start gap-5 sm:flex-row">
                <div className="relative group/photo shrink-0 h-[124px] w-[124px] rounded-full bg-white p-[7px]">
                  <Retrato
                    nombre={selectedStudent.name}
                    foto={tempPhoto}
                    tasa={tasaDeAlumno(selectedStudent, classDaysOf(selectedStudent), academicYear).media}
                    className="h-full w-full text-[2.4rem]"
                  />
                  {isEditing && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-full opacity-0 group-hover/photo:opacity-100 transition-opacity">
                      <div className="flex items-center gap-2">
                        <button onClick={() => fileInputRef.current?.click()} className="p-2 bg-white text-indigo-600 rounded-full"><Camera size={20} /></button>
                        {tempPhoto && (
                          <button
                            type="button"
                            onClick={() => void handlePhotoDelete()}
                            className="p-2 bg-white text-red-600 rounded-full"
                            title="Eliminar foto"
                          >
                            <Trash2 size={20} />
                          </button>
                        )}
                      </div>
                      <input type="file" ref={fileInputRef} onChange={handlePhotoUpload} accept="image/*" className="hidden" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0 w-full">
                  {isEditing ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        className="w-full px-3 py-2 border-2 border-campo rounded-xl text-lg font-bold"
                        value={tempName}
                        onChange={e => setTempName(e.target.value)}
                      />

                      <p className="text-sm text-slate-500">
                        ID público: <span className="font-semibold text-slate-700">{selectedStudent.publicId || "No asignado"}</span>
                      </p>

                      <p className="text-sm text-slate-500">
                        DNI: <span className="font-semibold text-slate-700">{selectedStudent.dni || "No consta"}</span>
                      </p>

                      <select
                        className="w-full px-3 py-2 border-2 border-campo rounded-xl"
                        value={tempGender}
                        onChange={e => setTempGender(e.target.value)}
                      >
                        <option value="">Selecciona género</option>
                        <option value="male">Masculino</option>
                        <option value="female">Femenino</option>
                      </select>

                      <select
                        className="w-full px-3 py-2 border-2 border-campo rounded-xl"
                        value={tempSchool ?? ""}
                        onChange={(e) => setTempSchool(e.target.value)}
                      >
                        <option value="">(Sin colegio)</option>
                        {schoolNames.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="email"
                        className="w-full px-3 py-2 border-2 border-campo rounded-xl"
                        value={tempEmail}
                        onChange={e => setTempEmail(e.target.value)}
                        placeholder="Email del niño"
                      />

                      <input
                        type="email"
                        className="w-full px-3 py-2 border-2 border-campo rounded-xl"
                        value={tempParentEmail}
                        onChange={e => setTempParentEmail(e.target.value)}
                        placeholder="Email de padres"
                      />

                    </div>
                  ) : (
                    <>
                      <h2 className="mb-2 text-2xl font-black leading-tight">{selectedStudent.name}</h2>

                      <p className="text-sm text-black [overflow-wrap:anywhere]">
                        ID público: <span className="font-extrabold">{selectedStudent.publicId || "No asignado"}</span>
                      </p>

                      <p className="text-sm text-black [overflow-wrap:anywhere]">
                        DNI: <span className="font-extrabold">{selectedStudent.dni || "No consta"}</span>
                      </p>

                      <p className="text-sm text-black [overflow-wrap:anywhere]">
                        Género:{" "}
                        <span className="font-extrabold">
                          {selectedStudent.gender === "male"
                            ? "Masculino"
                            : selectedStudent.gender === "female"
                            ? "Femenino"
                            : "No consta"}
                        </span>
                      </p>

                      <p className="text-sm text-black [overflow-wrap:anywhere]">{selectedStudent.school || "SIN COLEGIO REGISTRADO"}</p>
                      <p className="text-sm text-black [overflow-wrap:anywhere]">{selectedStudent.email}</p>
                      {selectedStudent.parentEmail && (
                        <p className="text-sm text-black [overflow-wrap:anywhere]">Padres: {selectedStudent.parentEmail}</p>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div>

              {enableMassServices && (
                <div className="bg-white mb-8">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-lg font-extrabold">
                      Servicios
                    </h4>
                    {servicesLoading && (
                      <span className="text-xs text-slate-500 bg-slate-100 px-2 py-1 rounded-lg">
                        Cargando...
                      </span>
                    )}
                  </div>
                    <div className="flex gap-3">
                      {SERVICES.map((svc) => {
                        const on = servicios.has(svc.key);
                        const disabled = !isEditing || !!servicesToggling;
                        return (
                          <button
                            key={svc.key}
                            type="button"
                            disabled={disabled}
                            onClick={() => void alternarServicio(svc.key)}
                            className={[
                              "w-[52px] h-[52px] rounded-full text-lg font-extrabold flex items-center justify-center transition-transform select-none",
                              on ? svc.onClasses : offClasses,
                              disabled ? "cursor-default" : "active:scale-90",
                              servicesToggling === svc.key ? "opacity-60" : "",
                            ].join(" ")}
                            title={
                              isEditing
                                ? on ? `Quitar ${svc.nombre}` : `Marcar ${svc.nombre}`
                                : readOnly ? svc.nombre : "Pulsa Editar para modificar"
                            }
                          >
                            {svc.label}
                          </button>
                        );
                      })}
                    </div>
                    {!isEditing && !readOnly && (
                    <p className="mt-3 text-xs text-slate-500">
                      Para cambiar servicios, pulsa <span className="font-bold">Editar</span>.
                    </p>
                  )}
                </div>
              )}
                <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
                  <div className="min-w-0">
                    <h4 className="text-lg font-bold">Asistencia {academicYear.label}</h4>
                    {!canEditAttendance && !readOnly && (
                      <p className="text-xs text-amber-700 mt-0.5">
                        {getAcademicYearState(academicYear) === 'future'
                          ? 'Este curso todavía no ha comenzado.'
                          : 'Curso cerrado: la asistencia es solo de consulta.'}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <AttendanceDownloadButton
                      students={[selectedStudent]}
                      classDaysOf={classDaysOf}
                      groups={groups}
                      availableYears={availableAcademicYears}
                      loadAttendanceForExport={loadAttendanceForExport}
                      selectedYear={academicYear}
                      scopeLabel={selectedStudent.name}
                      buttonLabel="Descargar"
                      variant="subtle"
                    />

                  {isEditing && <button
                    onClick={handleSave}
                    disabled={!isOnline}
                    className="boton-principal"
                  ><Save size={14} />Guardar</button>}
                  </div>
                </div>
                <div className="puntos-entre">
                  {tempHistory.map((record, i) => (
                    <div key={i} className="flex items-center justify-between gap-3 py-2">
                      <span className="font-bold text-black">{new Date(record.date).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                      <div className="flex items-center gap-4">
                        <MarcaAsistencia
                          compacta
                          tipo="catequesis"
                          estado={record.catechism}
                          disabled={!isEditing || !canEditAttendance}
                          onClick={() => { const h = [...tempHistory]; h[i].catechism = cycleStatus(h[i].catechism); setTempHistory(h); }}
                        />
                        <MarcaAsistencia
                          compacta
                          tipo="misa"
                          estado={record.mass}
                          disabled={!isEditing || !canEditAttendance}
                          onClick={() => { const h = [...tempHistory]; h[i].mass = cycleStatus(h[i].mass); setTempHistory(h); }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteStudent && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center">
          <div
            className="absolute inset-0 bg-slate-900/60"
            onClick={() => setConfirmDeleteStudent(null)}
          />

          <div className="relative w-full max-w-xl mx-4 bg-white rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-6 sm:p-8 border-b border-slate-100 bg-red-50">
              <h3 className="text-lg sm:text-xl font-extrabold text-red-700">
                Acción irreversible
              </h3>
              <p className="mt-2 text-sm sm:text-base text-red-900">
                Vas a eliminar a{" "}
                <span className="font-bold">{confirmDeleteStudent.name}</span>.
                Esto borrará también{" "}
                <span className="font-bold">todos sus registros de asistencia</span> y no se puede deshacer.
              </p>
            </div>

            <div className="p-6 sm:p-8 flex flex-col sm:flex-row gap-3 sm:justify-end">
              <button
                onClick={() => setConfirmDeleteStudent(null)}
                className="min-h-11 px-5 py-3 rounded-full border-2 border-black bg-white text-black font-bold hover:bg-cielo-tenue"
              >
                Cancelar
              </button>

              <button
                disabled={!isOnline}
                onClick={async () => {
                  const id = confirmDeleteStudent.id;
                  setConfirmDeleteStudent(null);

                  try {
                    await onRemoveStudent?.(id);
                  } catch (e: any) {
                    alert(e?.message ?? "Error eliminando alumno.");
                  }
                }}
                className={`min-h-11 px-5 py-3 rounded-full font-extrabold ${
                  isOnline
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "bg-slate-200 text-slate-500 cursor-not-allowed"
                }`}
              >
                Eliminar definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentList;
