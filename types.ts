import type { EventGrade, EventStage, EventTarget, Stage, StageGrade } from './src/utils/stages';

/**
 * 'camino' es el coordinador de camino: un catequista con funciones de
 * coordinación en la etapa de su perfil (ver supabase/sql/camino.sql).
 */
export type UserRole = 'catechist' | 'coordinator' | 'camino';

export type AttendanceStatus = 'present' | 'absent' | 'late';

export interface User {
  id: string;
  name: string;
  email: string;
  password?: string; // Added password field
  role: UserRole;
  /**
   * Etapa del perfil (profiles.stage). En un coordinator, null = global. En
   * un coordinador de camino siempre hay una, de catequesis.
   * En un catequista es opcional: sus etapas reales salen de sus grupos.
   */
  stage?: Stage | null;
  /** Etapas efectivas (ver getUserStages). Lo calcula App, no viene de la BD. */
  stages?: Stage[];
  /** Etapas y cursos efectivos (ver getUserStageGrades). Lo calcula App. */
  stageGrades?: StageGrade[];
  assignedGroupId?: string; // Main group for catechist view
  birthDate?: string;
  photo?: string;
  attendanceHistory?: CatechistAttendanceRecord[];
}

export interface CatechistAttendanceRecord {
  date: string;
  type: 'class' | 'event';
  status?: AttendanceStatus; // Used for events (present/absent)
  catechism?: AttendanceStatus; // Used for class days
  mass?: AttendanceStatus; // Used for class days
  refId?: string; // event id if type is 'event'
}

export interface Group {
  id: string;
  name: string;
  /** Etapa derivada del nombre (groups.stage, columna generada). */
  stage: Stage | null;
  catechistIds: string[]; // IDs of users assigned to this group
}

export interface ParishEvent {
  id: string;
  title: string;
  date: string;
  /**
   * A quién afecta: una etapa o las dos. En un evento específico
   * (inviteOnly) solo dice quién lo gestiona, no a quién va dirigido.
   */
  stage: EventStage;
  /** Curso de esa etapa al que va dirigido. 0 = todos los cursos. */
  grade: EventGrade;
  /** Evento específico: solo lo ven (y les cuenta) los invitados. */
  inviteOnly: boolean;
  /** Si no cuenta, no entra en el porcentaje de asistencia de nadie. */
  countsForAttendance: boolean;
  /**
   * Invitados, solo en eventos específicos. Es lo que RLS deja leer: un
   * catequista solo ve su propia invitación, un coordinador las de los
   * eventos que gestiona.
   */
  inviteeIds: string[];
  /**
   * Monitores invitados (ids de `monitors`), solo en eventos específicos. Los
   * monitores no tienen perfil, así que van en su propia lista
   * (`parish_event_monitor_invitees`). RLS deja leer los que se gestionan:
   * todos al global, los de su etapa al coordinador de comunión o
   * postcomunión. Opcional porque las copias offline de antes no la traen.
   */
  monitorInviteeIds?: string[];
  /**
   * Las etapas de un evento de varias etapas, cada una con su curso
   * (`parish_event_targets`). Vacía o ausente en los de una sola etapa y en
   * los de 'ambas etapas', que lo dicen `stage` y `grade` como siempre. Para
   * preguntar a quién va dirigido, `eventTargets` (src/utils/stages.ts) junta
   * los dos casos.
   */
  targets?: EventTarget[];
  description?: string;
}

export interface Student {
  id: string;
  publicId: string,
  name: string;
  gender: string,
  dni: string,
  email: string;
  parentEmail: string;
  school: string;
  birthDate: string;
  groupId: string;
  attendanceHistory: AttendanceRecord[];
  photo?: string; // Base64 or URL of the student's photo
}

export interface AttendanceRecord {
  date: string;
  catechism: AttendanceStatus;
  mass: AttendanceStatus;
  note?: string;
}

/**
 * Formats a Date object to YYYY-MM-DD using local time to avoid UTC shifts.
 */
export const formatDateLocal = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Returns today's date string in YYYY-MM-DD format (local time).
 */
export const getTodayStr = (): string => formatDateLocal(new Date());

/*
 * Lo que había aquí abajo se ha ido a supabase/functions/_shared/asistencia.ts
 * y a src/domain/tasas.ts, en diciembre de 2026:
 *
 *   - calculateAttendanceWeight  ->  pesoDelDia
 *   - calculateStudentRate       ->  tasaDeAlumno
 *   - calculateCatechistRate     ->  tasaDeCatequista
 *   - getAcademicYearRange       ->  buildAcademicYear, que ya lo hacía
 *
 * El motivo: la edge function del informe mensual tenía su propia copia de esas
 * cuentas y se desincronizaron. Está contado en docs/adr/0001.
 *
 * Este fichero se queda con los tipos y con las dos utilidades de fecha que no
 * son del dominio de la asistencia.
 */
