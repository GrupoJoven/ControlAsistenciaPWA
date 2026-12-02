/**
 * El libro de asistencia, la mitad que no habla con la base de datos.
 *
 * Está separada de `libroDeAsistencia.ts` por el mismo motivo que
 * `censoMapeo.ts` lo está de `censo.ts`: `src/lib/supabaseClient.ts` LANZA al
 * importarse si faltan las variables de entorno, así que cualquier módulo que
 * lo arrastre no se puede cargar en una prueba. Aquí no se importa nada que
 * hable con Supabase, y por eso esto sí se prueba.
 *
 * ## La regla que esto concentra
 *
 * Marcar una casilla de un día no puede pisar las otras casillas de ese día.
 * Estaba escrita tres veces -- alumnos, catequistas y monitores -- con el
 * mismo apaño (`?? "absent"`) y ya con diferencias entre sí.
 *
 * Lo mismo con "una columna nula es una ausencia", que estaba en SEIS sitios:
 * las vistas `v_catechist_attendance_norm` y
 * `v_catechist_attendance_events_norm` (un COALESCE en SQL), la carga inicial
 * de `App.tsx` (que lo repetía encima de la vista, que ya lo había hecho), el
 * lector de `CatechistManager`, el de monitores de `loaders.ts`... y NO el de
 * alumnos, que dejaba pasar el `null`.
 *
 * Vive aquí, y no en SQL, por el criterio del ADR-0001 al revés: la audiencia
 * se fue a SQL porque SQL es quien la hace cumplir (la RLS). Esto no lo hace
 * cumplir nadie: es un valor por defecto al leer, y quien decide si puede
 * aparecer un `null` es el que escribe la columna. Así que va con el escritor.
 *
 * ## Las casillas de comunión
 *
 * `mass: null` en comunión NO es un caso especial aquí: sale de que la
 * configuración de casillas de comunión no incluye la misa. El mismo constante
 * (`CASILLAS_COMUNION` y compañía) decide lo que vale un día y lo que se
 * guarda de él, así que no pueden discrepar.
 */

import type {
  AttendanceRecord,
  AttendanceStatus,
  CatechistAttendanceRecord,
} from "../../types";
import type {
  Casilla,
  CasillasDeUnDia,
  ConfiguracionDeCasillas,
} from "../domain/asistencia";
import type { MonitorAttendanceRecord } from "../utils/monitors";


// ---------------------------------------------------------------------------
// Las tres listas
//
// Lo único que cambia entre los tres públicos es la tabla, la columna de la
// persona y qué casillas tiene la tabla. Eso es un dato, no un seam: hay una
// sola implementación detrás de los tres.
// ---------------------------------------------------------------------------

export interface Lista {
  /** La tabla de los días. */
  tabla: string;
  /** La columna de la persona. Es la otra mitad de la clave, con `date`. */
  persona: string;
  /** Las casillas que tiene la tabla, en columnas del mismo nombre. */
  casillas: readonly Casilla[];
  /**
   * La tabla de las ocasiones (eventos y reuniones). Los alumnos no tienen:
   * los eventos no les cuentan, que es lo que ya dice `_shared/asistencia.ts`.
   */
  ocasiones?: string;
  /**
   * Los dos avisos, que NO siguen un patrón: los tres manejadores viejos
   * decían cosas distintas, y el de alumnos además distinguía la lectura del
   * guardado porque tenía dos `alert` separados en vez de un `try/catch`. Se
   * conservan uno a uno; la asimetría es la que había.
   */
  errorAlLeer: string;
  errorAlGuardar: string;
}

export const LISTA_DE_ALUMNOS: Lista = {
  tabla: "student_attendance",
  persona: "student_id",
  casillas: ["catechism", "mass"],
  errorAlLeer: "Error leyendo asistencia actual",
  errorAlGuardar: "Error guardando asistencia",
};

export const LISTA_DE_CATEQUISTAS: Lista = {
  tabla: "catechist_attendance",
  persona: "profile_id",
  casillas: ["catechism", "mass"],
  ocasiones: "catechist_attendance_events",
  errorAlLeer: "Error guardando asistencia catequista",
  errorAlGuardar: "Error guardando asistencia catequista",
};

export const LISTA_DE_MONITORES: Lista = {
  tabla: "monitor_attendance",
  persona: "monitor_id",
  casillas: ["activity", "mass"],
  ocasiones: "monitor_attendance_events",
  errorAlLeer: "Error guardando la asistencia del monitor",
  errorAlGuardar: "Error guardando la asistencia del monitor",
};

/**
 * La clave del upsert, derivada en vez de escrita. Estaba a mano en los cinco
 * sitios que escriben, y una letra mal puesta ahí duplica filas en silencio.
 */
export const conflictoDeDia = (lista: Lista): string => `${lista.persona},date`;

export const conflictoDeOcasion = (lista: Lista): string =>
  `${lista.persona},event_id,date`;

/** Las columnas que se piden al leer, derivadas de la misma lista. */
export const columnasDeDia = (lista: Lista): string =>
  [lista.persona, "date", ...lista.casillas].join(", ");

export const columnasDeOcasion = (lista: Lista): string =>
  [lista.persona, "event_id", "date", "status"].join(", ");


// ---------------------------------------------------------------------------
// Las dos conversiones de una celda
// ---------------------------------------------------------------------------

/** Una columna nula es una ausencia. La regla, en un solo sitio. */
export const estadoLeido = (valor: unknown): AttendanceStatus =>
  (valor ?? "absent") as AttendanceStatus;

/**
 * El día, sin hora. Las cinco columnas son `date`, así que esto no hace nada
 * -- es el mismo caso que `birthDate` en el censo. Está porque de los cuatro
 * lectores que había, uno recortaba y tres no, y conviene que no sea una
 * diferencia que haya que recordar.
 */
export const soloElDia = (valor: unknown): string =>
  String(valor ?? "").slice(0, 10);


// ---------------------------------------------------------------------------
// Marcar una casilla sin pisar las demás
// ---------------------------------------------------------------------------

export type CasillasEscritas = Partial<Record<Casilla, AttendanceStatus | null>>;

/**
 * Las casillas que se escriben al marcar una: la marcada con su estado nuevo,
 * las demás con lo que ya tenían, y las que esta persona no tiene a `null`.
 *
 * `config` es la configuración de casillas del público (`CASILLAS_CATEQUESIS`,
 * `CASILLAS_COMUNION`, `CASILLAS_POSTCOMUNION`), la misma que usa el cálculo
 * de la tasa.
 */
export const casillasSiguientes = (
  lista: Lista,
  config: ConfiguracionDeCasillas,
  actual: CasillasDeUnDia | null | undefined,
  casilla: Casilla,
  estado: AttendanceStatus
): CasillasEscritas => {
  const escritas: CasillasEscritas = {};

  for (const columna of lista.casillas) {
    if (!config.casillas.includes(columna)) {
      // Esta persona no tiene esta casilla: comunión no tiene misa.
      escritas[columna] = null;
      continue;
    }

    escritas[columna] =
      columna === casilla ? estado : estadoLeido(actual?.[columna]);
  }

  return escritas;
};

/** La fila completa que se manda al upsert de un día. */
export const filaDeDia = (
  lista: Lista,
  personaId: string,
  dia: string,
  casillas: CasillasEscritas
): Record<string, unknown> => ({
  [lista.persona]: personaId,
  date: dia,
  ...casillas,
});

/** La fila completa que se manda al upsert de una ocasión. */
export const filaDeOcasion = (
  lista: Lista,
  personaId: string,
  ocasionId: string,
  dia: string,
  estado: AttendanceStatus
): Record<string, unknown> => ({
  [lista.persona]: personaId,
  event_id: ocasionId,
  date: dia,
  status: estado,
});


// ---------------------------------------------------------------------------
// De fila a registro
//
// Los tres públicos tienen tipos de registro distintos (`AttendanceRecord`,
// `CatechistAttendanceRecord`, `MonitorAttendanceRecord`), así que esto son
// cinco funciones y no una. Lo que comparten -- el estado leído y el día -- ya
// está arriba.
// ---------------------------------------------------------------------------

export interface FilaDeDia {
  date?: unknown;
  catechism?: unknown;
  mass?: unknown;
  activity?: unknown;
}

export interface FilaDeOcasion {
  date?: unknown;
  event_id?: unknown;
  status?: unknown;
}

export const filaADiaDeAlumno = (fila: FilaDeDia): AttendanceRecord => ({
  date: soloElDia(fila.date),
  catechism: estadoLeido(fila.catechism),
  mass: estadoLeido(fila.mass),
});

export const filaADiaDeCatequista = (fila: FilaDeDia): CatechistAttendanceRecord => ({
  type: "class",
  date: soloElDia(fila.date),
  catechism: estadoLeido(fila.catechism),
  mass: estadoLeido(fila.mass),
});

export const filaAOcasionDeCatequista = (
  fila: FilaDeOcasion
): CatechistAttendanceRecord => ({
  type: "event",
  refId: String(fila.event_id ?? ""),
  date: soloElDia(fila.date),
  status: estadoLeido(fila.status),
});

export const filaADiaDeMonitor = (fila: FilaDeDia): MonitorAttendanceRecord => ({
  type: "activity",
  date: soloElDia(fila.date),
  activity: estadoLeido(fila.activity),
  mass: estadoLeido(fila.mass),
});

export const filaAOcasionDeMonitor = (fila: FilaDeOcasion): MonitorAttendanceRecord => ({
  type: "event",
  date: soloElDia(fila.date),
  refId: String(fila.event_id ?? ""),
  status: estadoLeido(fila.status),
});


// ---------------------------------------------------------------------------
// De registro a fila
//
// Para los dos guardados en bloque: el histórico entero de un catequista
// (CatechistManager) y el de un alumno (updateStudent).
// ---------------------------------------------------------------------------

export const diaDeAlumnoAFila = (
  alumnoId: string,
  registro: AttendanceRecord
): Record<string, unknown> => ({
  student_id: alumnoId,
  date: registro.date,
  catechism: estadoLeido(registro.catechism),
  mass: estadoLeido(registro.mass),
});

export const diaDeCatequistaAFila = (
  perfilId: string,
  registro: CatechistAttendanceRecord
): Record<string, unknown> => ({
  profile_id: perfilId,
  date: registro.date,
  catechism: estadoLeido(registro.catechism),
  mass: estadoLeido(registro.mass),
});

export const ocasionDeCatequistaAFila = (
  perfilId: string,
  registro: CatechistAttendanceRecord
): Record<string, unknown> => ({
  profile_id: perfilId,
  event_id: registro.refId,
  date: registro.date,
  status: estadoLeido(registro.status),
});
