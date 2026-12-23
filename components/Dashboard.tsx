
import React, { useMemo } from 'react';
import { 
  Users, 
  Church, 
  BookOpen, 
  AlertCircle,
  Calendar
} from 'lucide-react';
import Cifras from './ui/Cifras';
import GraficaParticipacion from './ui/GraficaParticipacion';
import HojaDeDia, { EtiquetaDeCercania } from './ui/HojaDeDia';
import { Student, ParishEvent, getTodayStr, AttendanceRecord } from '../types';
import { CASILLAS_CATEQUESIS, pesoDelDia } from '../src/domain/asistencia';
import { tasaDeAlumno } from '../src/domain/tasas';
import { AcademicYear, getAcademicYearCutoff, getEventTimestamp } from '../src/utils/academicYear';
import { getEventAudienceLabel, isTargetedEvent } from '../src/utils/stages';

interface DashboardProps {
  students: Student[];
  /**
   * Los eventos de la agenda dirigidos al usuario, sin filtrar por curso
   * académico: el panel "Próximos Eventos" debe mostrar siempre lo que aún no
   * ha pasado, aunque caiga en un curso distinto al del selector.
   */
  events: ParishEvent[];
  onManageAgenda?: () => void;
  /**
   * Los días lectivos de un alumno, que son los de la etapa de su grupo:
   * preconfirmación y confirmación llevan calendarios distintos, así que no
   * hay una lista única con la que medir a todos.
   */
  classDaysOf: (student: Student) => string[];
  academicYear: AcademicYear;
}

const Dashboard: React.FC<DashboardProps> = ({ students, events, onManageAgenda, classDaysOf, academicYear }) => {
  const today = getTodayStr();
  const cutoff = getAcademicYearCutoff(academicYear);

  const todayRecords = students.map(s => s.attendanceHistory.find(h => h.date === today)).filter(Boolean) as AttendanceRecord[];

  const stats = {
    total: students.length,
    attendedCatechism: todayRecords.filter(r => r.catechism === 'present' || r.catechism === 'late').length,
    attendedMass: todayRecords.filter(r => r.mass === 'present' || r.mass === 'late').length,
    atRisk: students.filter(s => tasaDeAlumno(s, classDaysOf(s), academicYear).media < 60).length,
  };

  // Solo los eventos que aún no han pasado, ordenados de más próximo a más
  // lejano. No se filtra por curso a propósito (ver DashboardProps.events).
  // Es el espejo de isPastEvent(): un evento sale de "Próximos Eventos" justo
  // cuando empieza a contar para la asistencia.
  const upcomingEvents = useMemo(() => {
    const nowTs = Date.now();

    return events
      .filter(event => {
        const ts = getEventTimestamp(event.date);
        return Number.isFinite(ts) && ts >= nowTs;
      })
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }, [events]);

  // Monthly chart data based on the selected academic year class days
  const chartData = useMemo(() => {
    const nStudents = students.length;

    // Último mes a representar: el actual si el curso está en marcha, o agosto
    // si ya se cerró.
    const cutoffMonthIdx = Number(cutoff.slice(5, 7)) - 1;

    // Si no hay alumnos, evita divisiones raras
    if (nStudents === 0) {
      const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
      return [
        { name: 'Sep', participación: 0 },
        { name: monthNames[cutoffMonthIdx], participación: 0 }
      ];
    }

    const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

    // 2) Acumuladores mensuales
    // monthTotals[month] = { totalWeight: suma de pesos, slots: nº de
    // (alumno, día lectivo suyo) que se han mirado }
    const monthTotals: Record<string, { totalWeight: number; slots: number }> = {};

    // 3) Se recorre ALUMNO a ALUMNO, cada uno por los días lectivos de SU
    // etapa: con un calendario por etapa ya no hay una lista de días común a
    // todos, así que el denominador se cuenta por alumno en vez de multiplicar
    // por el total. Con un solo calendario sale exactamente lo mismo que antes
    // (la suma de días de cada alumno es nAlumnos x nDías).
    students.forEach(student => {
      const studentDays = classDaysOf(student).filter(
        d => d >= academicYear.start && d <= cutoff
      );

      studentDays.forEach(day => {
        const record = student.attendanceHistory.find(h => h.date === day);
        const weight = record ? pesoDelDia(CASILLAS_CATEQUESIS, record) : 0;

        const monthKey = monthNames[Number(day.slice(5, 7)) - 1];

        if (!monthTotals[monthKey]) monthTotals[monthKey] = { totalWeight: 0, slots: 0 };
        monthTotals[monthKey].totalWeight += weight;
        monthTotals[monthKey].slots += 1; // cuenta aunque no haya asistido
      });
    });

    // 4) Construimos secuencia académica Sep->Ago, pero cortamos en el mes tope
    const yearSequence = [8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7]; // Sep..Ago

    const dataForChart: { name: string; participación: number }[] = [];
  
    for (const mIdx of yearSequence) {
      const mName = monthNames[mIdx];
      const m = monthTotals[mName];
  
      if (m && m.slots > 0) {
        // Media mensual: peso conseguido entre peso posible.
        const avg = (m.totalWeight / m.slots) * 100;
        dataForChart.push({ name: mName, participación: Math.round(avg) });
      } else {
        // Si prefieres mostrar 0 en meses sin datos, descomenta:
        // dataForChart.push({ name: mName, participación: 0 });
        // Si prefieres ocultarlos (como ahora), no haces nada.
      }
  
      if (mIdx === cutoffMonthIdx) break;
    }

    return dataForChart.length > 0 ? dataForChart : [
      { name: 'Sep', participación: 0 },
      { name: monthNames[cutoffMonthIdx], participación: 0 }
    ];
  }, [students, classDaysOf, academicYear, cutoff]);

  return (
    <div className="space-y-6 lg:space-y-8">
      <Cifras
        cifras={[
          { icono: Users, etiqueta: "Total Niños", valor: stats.total },
          { icono: BookOpen, etiqueta: "Catequesis Hoy", valor: stats.attendedCatechism },
          { icono: Church, etiqueta: "Misa Hoy", valor: stats.attendedMass },
          { icono: AlertCircle, etiqueta: "Baja Asistencia", valor: stats.atRisk, alerta: stats.atRisk > 0 },
        ]}
      />

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] gap-6 items-start">
        <div className="bg-white p-5 lg:p-7 rounded-2xl">
          <div className="flex flex-wrap items-center justify-between mb-2 gap-3">
            <div>
              <h2 className="text-xl font-extrabold">Participación Media</h2>
              <p className="text-suave text-xs">Curso {new Date(academicYear.start).getFullYear()} - {new Date(academicYear.end).getFullYear()}</p>
            </div>
            <span className="text-xs font-bold text-black bg-cielo-tenue px-3 py-0.5 rounded-full">
              Datos Lectivos
            </span>
          </div>
          <div className="h-72 w-full">
            <GraficaParticipacion datos={chartData} />
          </div>
        </div>

        <div className="bg-white p-5 lg:p-7 rounded-2xl flex flex-col">
          <h2 className="text-xl font-extrabold mb-3">Próximos Eventos</h2>
          <div className="puntos-entre flex-1">
            {upcomingEvents.length > 0 ? upcomingEvents.map(event => (
              <div key={event.id} className="py-3 flex items-center gap-4">
                <HojaDeDia fecha={new Date(event.date)} />
                <div className="min-w-0">
                  <h3 className="font-extrabold text-base leading-tight">{event.title}</h3>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm mt-0.5">
                    <EtiquetaDeCercania fecha={new Date(event.date)} />
                    {new Date(event.date).toLocaleString('es-ES', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {/* Los de todas las etapas y cursos no se etiquetan: son
                        los normales. */}
                    {isTargetedEvent(event) && (
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-cielo-tenue text-xs font-bold text-black">
                        {getEventAudienceLabel(event)}
                      </span>
                    )}
                  </p>
                </div>
              </div>
            )) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Calendar className="text-slate-200 mb-3" size={32} />
                <p className="text-suave text-sm">No hay futuros eventos programados</p>
              </div>
            )}
          </div>
          {onManageAgenda && (
            <button 
              onClick={onManageAgenda}
              className="boton-principal w-full mt-4"
            >
              Agenda Parroquial
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
