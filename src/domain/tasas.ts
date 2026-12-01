/**
 * De una entidad de la app a la tasa de asistencia.
 *
 * Estas tres funciones **no calculan nada**: traducen un alumno, un catequista
 * o un monitor a los datos planos que pide `calcularTasa` y le pasan la pelota.
 * Lo único que saben es de dónde sale cada cosa en cada caso:
 *
 *   - de qué tipo son los registros del día (`class`, `activity`) frente a los
 *     de las ocasiones (`event`);
 *   - qué eventos le aplican a quién, que es la **audiencia** y vive en
 *     `stages.ts` para los catequistas y en `monitors.ts` para los monitores.
 *
 * Son un adaptador, no una copia: aquí no hay ni un peso ni un denominador. Si
 * alguna vez aparece una cuenta en este fichero, está en el sitio equivocado —
 * va al módulo compartido, o el informe mensual no la va a aplicar.
 *
 * Sustituyen a `calculateStudentRate`, `calculateCatechistRate` y
 * `calculateMonitorRate`, que sí llevaban cada una su propia aritmética.
 */

import { getTodayStr } from "../../types";
import type { ParishEvent, Student, User } from "../../types";
import { CASILLAS_POR_ETAPA, getMeetingsCountingForStage } from "../utils/monitors";
import type { Monitor } from "../utils/monitors";
import { getEventsCountingForUser } from "../utils/stages";
import { getCurrentAcademicYear } from "../utils/academicYear";
import type { AcademicYear } from "../utils/academicYear";
import {
  CASILLAS_CATEQUESIS,
  calcularTasa,
  diasLectivosDelCurso,
  ocasionesPasadas,
} from "./asistencia";
import type { TasaDeAsistencia } from "./asistencia";

/**
 * La tasa de un alumno sobre los días lectivos de su etapa. Los alumnos no
 * tienen ocasiones binarias: a un niño no se le pasa lista en los eventos.
 */
export const tasaDeAlumno = (
  alumno: Student,
  diasLectivos: string[],
  curso?: AcademicYear | null,
  hoy?: string
): TasaDeAsistencia => {
  const elCurso = curso ?? getCurrentAcademicYear();

  return calcularTasa({
    casillas: CASILLAS_CATEQUESIS,
    diasLectivos: diasLectivosDelCurso(diasLectivos, elCurso, hoy ?? getTodayStr()),
    registrosDeDia: alumno.attendanceHistory ?? [],
  });
};

/**
 * La tasa de un catequista: sus días lectivos más los eventos que le aplican.
 *
 * Solo cuentan los eventos dirigidos a él: a uno de preconfirmación no se le
 * descuenta un evento de confirmación, ni a uno de 1º uno de 2º, ni un evento
 * específico al que no estaba invitado. Los marcados como que no cuentan para
 * la asistencia quedan fuera para todo el mundo.
 */
export const tasaDeCatequista = (
  catequista: User,
  diasLectivos: string[],
  eventos: ParishEvent[],
  curso?: AcademicYear | null,
  hoy?: string,
  ahora?: number
): TasaDeAsistencia => {
  const elCurso = curso ?? getCurrentAcademicYear();
  const historial = catequista.attendanceHistory ?? [];

  return calcularTasa({
    casillas: CASILLAS_CATEQUESIS,
    diasLectivos: diasLectivosDelCurso(diasLectivos, elCurso, hoy ?? getTodayStr()),
    registrosDeDia: historial.filter((registro) => registro.type === "class"),
    ocasiones: ocasionesPasadas(
      getEventsCountingForUser(eventos, catequista),
      elCurso,
      ahora
    ),
    registrosDeOcasion: historial.filter((registro) => registro.type === "event"),
  });
};

/**
 * La tasa de un monitor: sus días de actividad más las reuniones de su etapa.
 *
 * `diasActividad` son los de SU etapa: comunión y postcomunión tienen
 * calendarios independientes. Las reuniones son los eventos de la agenda con la
 * etapa de monitores, y los eventos específicos nunca le aplican, porque los
 * invitados son perfiles de la app y un monitor puede no tener ninguno.
 */
export const tasaDeMonitor = (
  monitor: Monitor,
  diasActividad: string[],
  eventos: ParishEvent[],
  curso?: AcademicYear | null,
  hoy?: string,
  ahora?: number
): TasaDeAsistencia => {
  const elCurso = curso ?? getCurrentAcademicYear();
  const historial = monitor.attendanceHistory ?? [];

  return calcularTasa({
    casillas: CASILLAS_POR_ETAPA[monitor.stage],
    diasLectivos: diasLectivosDelCurso(diasActividad, elCurso, hoy ?? getTodayStr()),
    registrosDeDia: historial.filter((registro) => registro.type === "activity"),
    ocasiones: ocasionesPasadas(
      getMeetingsCountingForStage(eventos, monitor.stage),
      elCurso,
      ahora
    ),
    registrosDeOcasion: historial.filter((registro) => registro.type === "event"),
  });
};
