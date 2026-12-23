
import React, { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays, AlertTriangle, X, Check } from 'lucide-react';
import { formatDateLocal, getTodayStr } from '../types';
import { AcademicYear } from '../src/utils/academicYear';

/**
 * Textos de la pantalla. Por defecto son los del calendario lectivo de la
 * catequesis; el calendario de actividades de los monitores de comunión y
 * postcomunión usa el mismo calendario con otras palabras.
 */
export interface ClassDayManagerLabels {
  title: string;
  subtitle: string;
  /** Etiqueta del día marcado, en el cuadradito: "LECTIVO", "ACTIVIDAD"... */
  badge: string;
  /** "día lectivo" / "día de actividad", en minúscula y singular. */
  day: string;
  /** "días lectivos" / "días de actividad". */
  days: string;
}

const DEFAULT_LABELS: ClassDayManagerLabels = {
  title: "Calendario Escolar",
  subtitle: "Marca los días lectivos del curso.",
  badge: "LECTIVO",
  day: "día lectivo",
  days: "días lectivos",
};

interface ClassDayManagerProps {
  classDays: string[];
  academicYear: AcademicYear;
  onToggle: (date: string) => void;
  labels?: Partial<ClassDayManagerLabels>;
}

const ClassDayManager: React.FC<ClassDayManagerProps> = ({ classDays, academicYear, onToggle, labels }) => {
  const text: ClassDayManagerLabels = { ...DEFAULT_LABELS, ...labels };
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [dateToConfirm, setDateToConfirm] = useState<string | null>(null);

  const nextMonth = () => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));
  };

  const prevMonth = () => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
  };

  const monthName = currentMonth.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

  const getDaysInMonth = (date: Date) => {
    const days = [];
    const firstDay = new Date(date.getFullYear(), date.getMonth(), 1);
    const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    
    // Day of week of first day (0-6, 0=Sun) - adjust to 0=Mon
    let startDay = firstDay.getDay();
    startDay = startDay === 0 ? 6 : startDay - 1;

    // Add empty slots for days before start of month
    for (let i = 0; i < startDay; i++) {
      days.push(null);
    }

    // Add actual days
    for (let i = 1; i <= lastDay.getDate(); i++) {
      days.push(new Date(date.getFullYear(), date.getMonth(), i));
    }

    return days;
  };

  const calendarDays = getDaysInMonth(currentMonth);
  const todayStr = getTodayStr();
  
  // Días lectivos del curso académico seleccionado
  const currentAcademicYearDaysCount = useMemo(() => {
    return classDays.filter(
      day => day >= academicYear.start && day <= academicYear.end
    ).length;
  }, [classDays, academicYear]);

  const handleDayClick = (dateStr: string) => {
    const isSelected = classDays.includes(dateStr);
    if (isSelected) {
      setDateToConfirm(dateStr);
    } else {
      onToggle(dateStr);
    }
  };

  const confirmRemoval = () => {
    if (dateToConfirm) {
      onToggle(dateToConfirm);
      setDateToConfirm(null);
    }
  };

  return (
    <div className="max-w-3xl space-y-8">
      <div className="bg-white p-6 lg:p-8 rounded-3xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 mb-8">
          <div>
            <div>
              <h2 className="text-2xl font-extrabold">{text.title}</h2>
              <p className="text-slate-500 text-xs sm:text-sm">{text.subtitle}</p>
            </div>
          </div>
          
          <div className="flex items-center gap-1 w-full sm:w-auto justify-between sm:justify-center">
            <button 
              onClick={prevMonth}
              aria-label="Mes anterior"
              className="grid h-11 w-11 place-items-center rounded-full text-black transition-colors hover:bg-cielo-tenue"
            >
              <ChevronLeft size={20} />
            </button>
            <span className="inline-block text-lg font-extrabold text-black first-letter:uppercase min-w-[120px] sm:min-w-[140px] text-center">{monthName}</span>
            <button 
              onClick={nextMonth}
              aria-label="Mes siguiente"
              className="grid h-11 w-11 place-items-center rounded-full text-black transition-colors hover:bg-cielo-tenue"
            >
              <ChevronRight size={20} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-y-1.5 mb-8">
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(day => (
            <div key={day} className="py-2 text-center text-sm text-suave">
              {day}
            </div>
          ))}
          {calendarDays.map((date, i) => {
            if (!date) return <div key={`empty-${i}`} />;
            
            const dateStr = formatDateLocal(date);
            const isSelected = classDays.includes(dateStr);
            const isToday = dateStr === todayStr;
            const isWeekend = date.getDay() === 0 || date.getDay() === 6;

            return (
              <button
                key={dateStr}
                onClick={() => handleDayClick(dateStr)}
                aria-pressed={isSelected}
                title={isSelected ? text.badge : undefined}
                className={`mx-auto grid h-11 w-11 place-items-center rounded-full text-lg transition-colors sm:h-14 sm:w-14 ${
                  isSelected
                    ? "bg-olivo font-extrabold text-white hover:bg-olivo-tinta"
                    : `hover:bg-cielo-tenue ${isWeekend ? "text-suave" : "text-black"}`
                } ${isToday ? "font-extrabold outline-dotted outline-[3px] outline-offset-2 outline-black" : ""}`}
              >
                {date.getDate()}
              </button>
            );
          })}
        </div>

        <div className="bg-cielo-tenue rounded-2xl p-4 sm:p-6">
          <h4 className="text-sm font-bold text-indigo-900 mb-2 flex items-center gap-2">
            <CalendarDays size={18} />
            Resumen del Curso Pastoral
          </h4>
          <p className="text-xs sm:text-sm text-indigo-700 leading-relaxed">
            Has marcado un total de <strong>{currentAcademicYearDaysCount} {text.days}</strong> para el {academicYear.label}.
          </p>
        </div>
      </div>

      {dateToConfirm && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl p-8 space-y-6">
            <div className="flex items-center gap-4 text-amber-600">
              <div className="p-3 bg-amber-50 rounded-2xl">
                <AlertTriangle size={32} />
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-900">Quitar {text.day}</h3>
                <p className="text-sm text-slate-500 font-medium">{new Date(dateToConfirm).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
              </div>
            </div>
            <p className="text-slate-600 text-sm leading-relaxed">
              ¿Estás seguro de que deseas desmarcar este {text.day}?
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button 
                onClick={() => setDateToConfirm(null)}
                className="order-2 sm:order-1 flex-1 py-3 min-h-11 px-4 bg-slate-100 text-slate-600 font-bold rounded-full hover:bg-slate-200 transition-colors flex items-center justify-center gap-2"
              >
                <X size={18} />
                Cancelar
              </button>
              <button 
                onClick={confirmRemoval}
                className="order-1 sm:order-2 flex-1 py-3 min-h-11 px-4 bg-indigo-600 text-white font-bold rounded-full hover:bg-neutral-800 flex items-center justify-center gap-2 transition-all"
              >
                <Check size={18} />
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClassDayManager;
