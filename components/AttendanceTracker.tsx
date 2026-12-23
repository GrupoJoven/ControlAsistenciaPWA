
import React, { useState } from 'react';
import { BookOpen, Church, Mail, MailCheck, AlertTriangle, Undo2, WifiOff } from 'lucide-react';
import { aQueHaFaltado, etiquetaParaEnviar } from '../src/domain/avisoDeAusencia';
import { apuntarAvisos, horaDelAviso, leerAvisos } from '../src/app/avisosEnviados';
import { esFalloDeRed } from '../src/app/mensajes';
import { DialogoDeConfirmacion } from './ui/Dialogo';
import Banda from './ui/Banda';
import MarcaAsistencia from './ui/MarcaAsistencia';
import Retrato from './ui/Retrato';
import { Student, getTodayStr, AttendanceStatus } from '../types';
import { supabase } from "../src/lib/supabaseClient";

/** Cuántos niños admite cada llamada a send-absence-emails-bulk. */
const NINOS_POR_TANDA = 30;

const COLUMNAS = [
  { casilla: 'catechism', nombre: 'Catequesis', Icono: BookOpen },
  { casilla: 'mass', nombre: 'Misa', Icono: Church },
] as const;

interface AttendanceTrackerProps {
  students: Student[];
  onUpdate: (id: string, type: 'catechism' | 'mass', status: AttendanceStatus) => void;
  /** La misma marca a varios niños de una vez. */
  onUpdateMany: (ids: string[], type: 'catechism' | 'mass', status: AttendanceStatus) => Promise<void>;
  classDays: string[];
  warningMessage?: string;
  warningType?: "no-group" | "no-students";
  isOnline: boolean;
}

/** Por qué no ha salido un correo, para quien pasa lista y no para quien programa. */
const motivoDelFallo = (e: any): string =>
  esFalloDeRed(String(e?.message ?? e))
    ? "Comprueba la conexión a internet y vuelve a intentarlo."
    : "Vuelve a intentarlo y, si sigue fallando, avisa a tu coordinador.";

const AttendanceTracker: React.FC<AttendanceTrackerProps> = ({ students, onUpdate, onUpdateMany, classDays, warningMessage, warningType, isOnline }) => {
  const todayRaw = getTodayStr();
  const todayPretty = new Date().toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const isClassDay = classDays.includes(todayRaw);

  const [confirmOne, setConfirmOne] = useState<{ student: Student; faltas: string } | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  const [isSendingOne, setIsSendingOne] = useState(false);
  const [isSendingAll, setIsSendingAll] = useState(false);
  const [avisados, setAvisados] = useState(() => leerAvisos(todayRaw));

  // Los que ha marcado el último "Marcar a todos", para poder deshacerlo.
  const [marcadosDeGolpe, setMarcadosDeGolpe] = useState<{
    casilla: 'catechism' | 'mass';
    ids: string[];
  } | null>(null);
  const [marcandoATodos, setMarcandoATodos] = useState(false);

  /** Sin registrar es ausente, a todos los efectos. */
  const marcasDeHoy = (student: Student) => {
    const record = student.attendanceHistory.find(h => h.date === todayRaw);
    return { catechism: record?.catechism || 'absent', mass: record?.mass || 'absent' };
  };

  const faltasDeHoy = (student: Student) => {
    const { catechism, mass } = marcasDeHoy(student);
    return aQueHaFaltado(catechism, mass);
  };

  const destinatarios = students.flatMap(student => {
    const faltas = faltasDeHoy(student);
    return faltas && student.parentEmail ? [{ student, faltas }] : [];
  });

  const marcarATodos = async (casilla: 'catechism' | 'mass') => {
    const ids = students.filter(s => marcasDeHoy(s)[casilla] === 'absent').map(s => s.id);
    setMarcadosDeGolpe({ casilla, ids });
    setMarcandoATodos(true);
    await onUpdateMany(ids, casilla, 'present');
    setMarcandoATodos(false);
  };

  // Solo vuelve atrás a quien sigue como lo dejó "Marcar a todos": si después
  // se le ha cambiado la marca a mano, esa es la buena.
  const deshacerMarcarATodos = async () => {
    if (!marcadosDeGolpe) return;
    const { casilla, ids } = marcadosDeGolpe;
    const siguen = students
      .filter(s => ids.includes(s.id) && marcasDeHoy(s)[casilla] === 'present')
      .map(s => s.id);
    setMarcadosDeGolpe(null);
    setMarcandoATodos(true);
    await onUpdateMany(siguen, casilla, 'absent');
    setMarcandoATodos(false);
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

    if (!confirmOne.student.parentEmail) {
      alert("Este niño no tiene apuntado el email de sus padres.");
      setConfirmOne(null);
      return;
    }

    setIsSendingOne(true);
    try {
      const { data: { session }, error: sErr } = await supabase.auth.getSession();
      if (sErr || !session?.access_token) {
        alert("Tu sesión ha caducado. Cierra sesión y vuelve a entrar.");
        return;
      }

      const { error } = await supabase.functions.invoke("send-absence-email", {
        body: {
          student_id: confirmOne.student.id,
          date: todayRaw,
          absence_label: etiquetaParaEnviar(confirmOne.faltas),
        },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;

      setAvisados(apuntarAvisos(todayRaw, [confirmOne.student.id]));
      alert("Email enviado correctamente.");
      setConfirmOne(null);
    } catch (e: any) {
      console.error("Error enviando el aviso de ausencia:", e);
      alert(
        "No se ha podido enviar el email. " +
          motivoDelFallo(e)
      );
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

    const ids = destinatarios.map(d => d.student.id);
    let enviados = 0;
    let fallidos = 0;

    try {
      for (let i = 0; i < ids.length; i += NINOS_POR_TANDA) {
        const tanda = ids.slice(i, i + NINOS_POR_TANDA);
        const { data, error } = await supabase.functions.invoke("send-absence-emails-bulk", {
          body: { date: todayRaw, student_ids: tanda }
        });
        if (error) throw error;

        enviados += data?.sent ?? 0;
        fallidos += data?.errors ?? 0;

        // Si la función no dice quiénes han salido, solo se sabe si han salido todos.
        const salidos: string[] = data?.sent_ids ?? (data?.sent === tanda.length ? tanda : []);
        setAvisados(apuntarAvisos(todayRaw, salidos));
      }

      alert(
        `Emails enviados: ${enviados}.` +
          (fallidos > 0
            ? ` No se han podido enviar ${fallidos}: vuelve a intentarlo con esas familias desde el sobre de cada niño.`
            : "")
      );
      setConfirmAll(false);
    } catch (e: any) {
      console.error("Error enviando los avisos de ausencia:", e);
      alert(
        (enviados > 0
          ? `Se han enviado ${enviados} emails, pero el resto no. `
          : "No se han podido enviar los emails. ") + motivoDelFallo(e)
      );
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
        {destinatarios.length > 0 && (
          <button
            disabled={!isOnline}
            onClick={() => setConfirmAll(true)}
            className="boton"
          >
            <Mail size={20} className="shrink-0" />
            Informar a todos los padres ({destinatarios.length})
          </button>
        )}
      </Banda>

      {warningMessage && (
        <div className="p-4 rounded-2xl bg-llama-tenue text-black text-sm">
          <span className="font-bold">Aviso:</span> {warningMessage}
        </div>
      )}

      {!isOnline && (
        <div className="flex items-start gap-3 rounded-2xl bg-llama-tenue p-4 text-sm text-black">
          <WifiOff size={20} className="shrink-0" aria-hidden="true" />
          <p>
            <span className="font-bold">Sin conexión no se puede pasar lista.</span> Las marcas
            volverán a funcionar en cuanto vuelva internet.
          </p>
        </div>
      )}

      {students.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-full text-sm font-bold text-black sm:w-auto">Marcar a todos:</span>
          {COLUMNAS.map(({ casilla, nombre, Icono }) => {
            const faltan = students.some(s => marcasDeHoy(s)[casilla] === 'absent');
            return (
              <button
                key={casilla}
                type="button"
                disabled={!isOnline || !faltan || marcandoATodos}
                onClick={() => void marcarATodos(casilla)}
                aria-label={`Marcar a todos en ${nombre}`}
                className="boton"
              >
                <Icono size={18} aria-hidden="true" />
                {nombre}
              </button>
            );
          })}
          {marcadosDeGolpe && students.some(s => marcadosDeGolpe.ids.includes(s.id)) && (
            <button
              type="button"
              disabled={!isOnline || marcandoATodos}
              onClick={() => void deshacerMarcarATodos()}
              className="boton-principal"
            >
              <Undo2 size={18} aria-hidden="true" />
              Deshacer
            </button>
          )}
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
                const { catechism: statusCat, mass: statusMass } = marcasDeHoy(student);
                const faltas = faltasDeHoy(student);
                const avisadoA = avisados[student.id];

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
                        disabled={!isOnline}
                        onClick={() => onUpdate(student.id, 'catechism', cycleStatus(statusCat))}
                      />
                    </td>
                    <td className="px-0.5 lg:px-6 py-3 text-center">
                      <MarcaAsistencia
                        tipo="misa"
                        estado={statusMass}
                        nombre={student.name}
                        disabled={!isOnline}
                        onClick={() => onUpdate(student.id, 'mass', cycleStatus(statusMass))}
                      />
                    </td>
                    <td className="pl-0 pr-1.5 lg:px-6 py-3 text-right">
                      {faltas && (
                        <button
                          disabled={!isOnline}
                          onClick={() => setConfirmOne({ student, faltas })}
                          className={`inline-grid h-11 w-11 place-items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                            avisadoA
                              ? "bg-olivo-tenue text-olivo-tinta"
                              : "text-suave hover:bg-cielo-suelo hover:text-black"
                          }`}
                          aria-label={
                            avisadoA
                              ? `Padres de ${student.name} avisados hoy a las ${horaDelAviso(avisadoA)}. Enviar otro aviso`
                              : `Enviar aviso a los padres de ${student.name}`
                          }
                          title={
                            !isOnline
                              ? "Sin conexión"
                              : avisadoA
                                ? `Avisados hoy a las ${horaDelAviso(avisadoA)}`
                                : "Enviar aviso a los padres"
                          }
                        >
                          {avisadoA ? <MailCheck size={20} /> : <Mail size={20} />}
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
        <DialogoDeConfirmacion
          titulo="Confirmar envío"
          accion="Enviar"
          accionEnCurso="Enviando..."
          onConfirmar={() => void sendStandardEmailOne()}
          onCerrar={() => setConfirmOne(null)}
          ocupado={isSendingOne}
          desactivado={!isOnline}
        >
          <p>
            ¿Seguro que quieres enviar un correo a los padres de{" "}
            <span className="font-bold">{confirmOne.student.name}</span> informando de que hoy no ha
            asistido <span className="font-bold">{confirmOne.faltas}</span>?
          </p>
          {avisados[confirmOne.student.id] && (
            <p className="rounded-xl bg-llama-tenue p-3 text-sm text-black">
              Ya se les ha avisado hoy a las {horaDelAviso(avisados[confirmOne.student.id])} desde
              este dispositivo.
            </p>
          )}
          <p className="text-sm text-suave">Se enviará desde no-reply@sanpas.es.</p>
        </DialogoDeConfirmacion>
      )}
      {confirmAll && (
        <DialogoDeConfirmacion
          titulo="Confirmar envío masivo"
          accion="Enviar a todos"
          accionEnCurso="Enviando..."
          onConfirmar={() => void sendStandardEmailAll()}
          onCerrar={() => setConfirmAll(false)}
          ocupado={isSendingAll}
          desactivado={destinatarios.length === 0 || !isOnline}
        >
          <p>
            ¿Seguro que quieres enviar correos personalizados a todos los padres de los niños que hoy
            han faltado a algo? {destinatarios.length === 1 ? "Se enviará" : "Se enviarán"}{" "}
            <span className="font-bold">{destinatarios.length}</span>:
          </p>
          <ul className="puntos-entre max-h-[40vh] overflow-y-auto rounded-xl bg-slate-50 px-4" tabIndex={0} aria-label="Familias que recibirán el correo">
            {destinatarios.map(({ student, faltas }) => (
              <li key={student.id} className="py-2 text-sm">
                <span className="block font-extrabold leading-tight text-black">{student.name}</span>
                <span className="block text-suave">No ha asistido {faltas}</span>
                {avisados[student.id] && (
                  <span className="block font-bold text-llama-tinta">
                    Ya avisados hoy a las {horaDelAviso(avisados[student.id])} desde este dispositivo
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="text-sm text-suave">
            Solo se escribe a las familias que tienen email registrado.
          </p>
        </DialogoDeConfirmacion>
      )}
    </div>
  );
};

export default AttendanceTracker;
