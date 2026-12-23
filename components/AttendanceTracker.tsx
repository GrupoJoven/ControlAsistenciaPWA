
import React, { useState } from 'react';
import { X, Mail, AlertTriangle } from 'lucide-react';
import Banda from './ui/Banda';
import MarcaAsistencia from './ui/MarcaAsistencia';
import Retrato from './ui/Retrato';
import { Student, getTodayStr, AttendanceStatus } from '../types';
import { supabase } from "../src/lib/supabaseClient";

interface AttendanceTrackerProps {
  students: Student[];
  onUpdate: (id: string, type: 'catechism' | 'mass', status: AttendanceStatus) => void;
  classDays: string[];
  warningMessage?: string;
  warningType?: "no-group" | "no-students";
  isOnline: boolean;
}

const AttendanceTracker: React.FC<AttendanceTrackerProps> = ({ students, onUpdate, classDays, warningMessage, warningType, isOnline }) => {
  const todayRaw = getTodayStr();
  const todayPretty = new Date().toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const isClassDay = classDays.includes(todayRaw);

  const [confirmOne, setConfirmOne] = useState<{
    student: Student;
    absenceLabel: string;
  } | null>(null);

  const [confirmAll, setConfirmAll] = useState<{
    totalTargets: number;
  } | null>(null);

  const [isSendingOne, setIsSendingOne] = useState(false);
  const [isSendingAll, setIsSendingAll] = useState(false);

  const getAbsenceLabel = (cat: AttendanceStatus, mass: AttendanceStatus) => {
    const catAbsent = cat === "absent";
    const massAbsent = mass === "absent";
    if (catAbsent && massAbsent) return "ni a catequesis ni a misa";
    if (catAbsent) return "catequesis";
    return "misa";
  };

  const cycleStatus = (current: AttendanceStatus): AttendanceStatus => {
    if (current === 'absent') return 'present';
    if (current === 'present') return 'late';
    return 'absent';
  };

  const sendStandardEmailOne = async () => {
    if (!isOnline) {
      alert("No hay conexión. No se puede enviar el email hasta que vuelva internet.");
      return;
    }
    if (!confirmOne) return;

    const st: any = confirmOne.student;
    const parentEmail = st.parent_email || st.parentEmail;
    if (!parentEmail) {
      alert("Este alumno no tiene email de padres (parent_email).");
      setConfirmOne(null);
      return;
    }

    setIsSendingOne(true);
    console.log("SUPABASE URL", import.meta.env.VITE_SUPABASE_URL);
    console.log("SUPABASE ANON KEY exists?", Boolean(import.meta.env.VITE_SUPABASE_ANON_KEY));
    try {
      const { data: { session }, error: sErr } = await supabase.auth.getSession();
      if (sErr || !session?.access_token) {
        alert("No hay sesión válida. Cierra sesión y vuelve a entrar.");
        setIsSendingOne(false);
        return;
      }

      const { error } = await supabase.functions.invoke("send-absence-email", {
        body: {
          student_id: confirmOne.student.id,
          date: todayRaw,
          absence_label: confirmOne.absenceLabel,
        },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) {
        console.log("invoke error", error);
        // supabase-js suele meter details en error.context o error.message; si no, lo vemos por logs
        throw error;
      }

      alert("Email enviado correctamente.");
      setConfirmOne(null);
    } catch (e: any) {
      alert("Error enviando email: " + (e?.message ?? String(e)));
    } finally {
      setIsSendingOne(false);
    }
  };

  const sendStandardEmailAll = async () => {
    if (!isOnline) {
      alert("No hay conexión. No se pueden enviar los emails hasta que vuelva internet.");
      return;
    }
    setIsSendingAll(true);
    try {
      const student_ids = students.map(s => s.id);
      const { data, error } = await supabase.functions.invoke("send-absence-emails-bulk", {
        body: { date: todayRaw, student_ids }
      });
      if (error) throw error;

      // data puede traer resumen: sent, skipped_no_email, errors
      alert(`Proceso terminado. Enviados: ${data?.sent ?? "?"}, sin email: ${data?.skipped_no_email ?? "?"}, errores: ${data?.errors ?? 0}`);
      setConfirmAll(null);
    } catch (e: any) {
      alert("Error en envío masivo: " + (e?.message ?? String(e)));
    } finally {
      setIsSendingAll(false);
    }
  };

  if (!isClassDay) {
    return (
      <div className="flex flex-col items-center justify-center py-20 px-6 text-center animate-in fade-in duration-500">
        <div className="w-16 h-16 lg:w-20 lg:h-20 bg-amber-100 text-amber-600 rounded-2xl lg:rounded-full flex items-center justify-center mb-6">
          <AlertTriangle size={32} />
        </div>
        <h2 className="text-xl lg:text-2xl font-bold text-slate-900">Hoy no es día de clase</h2>
        <p className="text-sm text-slate-500 mt-2 max-w-md">El registro de asistencia solo está disponible en días lectivos. Tan solo el coordinador/a puede modificar qué días son lectivos.</p>
        <p className="text-indigo-600 font-semibold mt-4 text-sm lg:text-base first-letter:uppercase">{todayPretty}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Banda titulo="Control Diario" subtitulo={todayPretty}>
        {(() => {
          const targets = students.filter(st => {
            const r = st.attendanceHistory.find(h => h.date === todayRaw);
            const cat = r?.catechism || "absent";
            const ms  = r?.mass || "absent";
            const faltadoAlgo = (cat === "absent" || ms === "absent");
            const hasEmail = Boolean(
              (st as any).parent_email || (st as any).parentEmail
            );
            return faltadoAlgo && hasEmail;
          });

          if (targets.length === 0) return null;

          return (
            <button
              disabled={!isOnline}
              onClick={() => {
                setConfirmAll({ totalTargets: targets.length });
              }}
              className="boton"
            >
              <Mail size={20} className="shrink-0" />
              Informar a todos los padres ({targets.length})
            </button>
          );
        })()}
      </Banda>

      {warningMessage && (
        <div className="p-4 rounded-2xl bg-llama-tenue text-black text-sm">
          <span className="font-bold">Aviso:</span> {warningMessage}
        </div>
      )}

      <div className="bg-white rounded-2xl overflow-hidden">
        <div className="w-full overflow-x-hidden">
          <table className="w-full text-left table-fixed">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-3 lg:px-6 py-4 text-xs font-bold text-slate-500 w-[40%] sm:w-[35%]">Alumno</th>
                <th className="px-1 lg:px-6 py-4 text-xs font-bold text-slate-500 text-center">Cat.</th>
                <th className="px-1 lg:px-6 py-4 text-xs font-bold text-slate-500 text-center">Misa</th>
                <th className="px-2 lg:px-6 py-4 text-xs font-bold text-slate-500 text-right w-12 sm:w-24"></th>
              </tr>
            </thead>
            <tbody className="puntos-entre">
              {students.map(student => {
                const record = student.attendanceHistory.find(h => h.date === todayRaw);
                const statusCat = record?.catechism || 'absent';
                const statusMass = record?.mass || 'absent';
                
                const showAviso = statusCat === 'absent' || statusMass === 'absent';
                
                return (
                  <tr key={student.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 lg:px-6 py-4">
                      <div className="flex items-center gap-3">
                        <Retrato
                          nombre={student.name}
                          foto={student.photo}
                          className={`h-11 w-11 text-lg ${student.photo ? "" : "hidden sm:flex"}`}
                        />
                        <div className="min-w-0">
                          <p className="font-extrabold text-black leading-tight">{student.name}</p>
                          <p className="text-xs text-suave truncate">{student.school}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-0.5 lg:px-6 py-3 text-center">
                      <MarcaAsistencia
                        tipo="catequesis"
                        estado={statusCat}
                        nombre={student.name}
                        onClick={() => onUpdate(student.id, 'catechism', cycleStatus(statusCat))}
                      />
                    </td>
                    <td className="px-0.5 lg:px-6 py-3 text-center">
                      <MarcaAsistencia
                        tipo="misa"
                        estado={statusMass}
                        nombre={student.name}
                        onClick={() => onUpdate(student.id, 'mass', cycleStatus(statusMass))}
                      />
                    </td>
                    <td className="pl-0 pr-1.5 lg:px-6 py-3 text-right">
                      {showAviso && (
                        <button
                          disabled={!isOnline}
                          onClick={() => {
                            const record = student.attendanceHistory.find(h => h.date === todayRaw);
                            const statusCat = record?.catechism || "absent";
                            const statusMass = record?.mass || "absent";
                            const absenceLabel = getAbsenceLabel(statusCat, statusMass);
                            setConfirmOne({ student, absenceLabel });
                          }}
                          className="inline-grid h-11 w-11 place-items-center rounded-full text-suave transition-colors hover:bg-cielo-suelo hover:text-black disabled:cursor-not-allowed disabled:opacity-40"
                          aria-label={`Enviar aviso a los padres de ${student.name}`}
                          title={isOnline ? "Enviar aviso a los padres" : "Sin conexión"}
                        >
                          <Mail size={20} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {confirmOne && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Confirmar envío</h3>
              <button onClick={() => setConfirmOne(null)} className="text-slate-400 hover:text-slate-600 p-1"><X size={24} /></button>
            </div>

            <div className="p-6 text-sm text-slate-700 space-y-2">
              <p>
                ¿Seguro que quieres enviar un correo a los padres de <span className="font-bold">{confirmOne.student.name}</span>
                {" "}informando de que hoy no ha asistido a <span className="font-bold">{confirmOne.absenceLabel}</span>?
              </p>
              <p className="text-xs text-slate-500">
                Se enviará desde no-reply@sanpas.es (si la configuración del servidor está correcta).
              </p>
            </div>

            <div className="p-6 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
              <button onClick={() => setConfirmOne(null)} className="min-h-11 px-6 py-2 rounded-full text-slate-600 font-bold text-sm">Cancelar</button>
              <button
                onClick={() => void sendStandardEmailOne()}
                disabled={isSendingOne || !isOnline}
                className="min-h-11 px-6 py-2 bg-indigo-600 hover:bg-neutral-800 disabled:opacity-60 text-white font-bold rounded-full text-sm"
              >
                {isSendingOne ? "Enviando..." : "Enviar"}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmAll && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Confirmar envío masivo</h3>
              <button onClick={() => setConfirmAll(null)} className="text-slate-400 hover:text-slate-600 p-1"><X size={24} /></button>
            </div>

            <div className="p-6 text-sm text-slate-700 space-y-2">
              <p>
                ¿Seguro que quieres enviar correos personalizados a todos los padres de los niños que hoy han faltado a algo?
              </p>
              <p className="text-xs text-slate-500">
                Se enviarán <span className="font-bold">{confirmAll.totalTargets}</span> correos personalizados
                (solo a alumnos que hoy han faltado a algo y tienen email de padres registrado).
              </p>
            </div>

            <div className="p-6 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
              <button onClick={() => setConfirmAll(null)} className="min-h-11 px-6 py-2 rounded-full text-slate-600 font-bold text-sm">Cancelar</button>
              <button
                onClick={() => void sendStandardEmailAll()}
                disabled={isSendingAll || confirmAll.totalTargets === 0 || !isOnline}
                className="min-h-11 px-6 py-2 bg-indigo-600 hover:bg-neutral-800 disabled:opacity-60 text-white font-bold rounded-full text-sm"
              >
                {isSendingAll ? "Enviando..." : "Enviar a todos"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AttendanceTracker;
