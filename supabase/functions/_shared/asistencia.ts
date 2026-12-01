/**
 * El cálculo de la asistencia, una sola vez para toda la aplicación.
 *
 * Lo importan la app (en el navegador) y la edge function
 * generate-monthly-report (en Deno). Hasta diciembre de 2026 cada una tenía su
 * copia, sincronizadas a mano con un comentario, y se desincronizaron: el
 * informe daba un 86 % donde la app daba un 43 %. Está contado en
 * docs/adr/0001, que además explica por qué este fichero vive aquí y no en
 * `src/`.
 *
 * Por eso no importa nada más que `./curso.ts`, que tampoco importa nada: sin
 * globales de Deno, sin paquetes `npm:`/`jsr:`, sin leer el reloj. El día que
 * algo de aquí necesite la base de datos, ese algo no va aquí.
 *
 * Lo que NO está aquí es la **audiencia**: a quién le aplica un evento. Esa
 * regla tiene su casa en SQL (`profile_sees_event()`), que es la que aplica la
 * RLS. Las funciones de este módulo reciben las ocasiones ya filtradas.
 */

import { corteDelCurso, isPastEvent } from "./curso.ts";
import type { AcademicYear } from "./curso.ts";

export type EstadoAsistencia = "present" | "absent" | "late";

/**
 * Las casillas que se marcan de un día. Son las tres que existen en el
 * dominio: `catechism` y `mass` en catequesis y confirmación, `activity` y
 * `mass` en los monitores de postcomunión, `activity` sola en los de comunión.
 */
export type Casilla = "catechism" | "mass" | "activity";

/**
 * El registro de un día, de cualquiera de las tres tablas. Solo se le piden la
 * fecha y las casillas: `AttendanceRecord`, `CatechistAttendanceRecord` y
 * `MonitorAttendanceRecord` encajan las tres sin tocarlas.
 */
export type CasillasDeUnDia = Partial<Record<Casilla, EstadoAsistencia>>;

export type RegistroDeDia = CasillasDeUnDia & {
  date: string;
};

/** Un evento o una reunión, ya filtrados por audiencia y por pasados. */
export interface OcasionBinaria {
  id: string;
}

/** El registro de una ocasión binaria: se asistió o no. */
export interface RegistroDeOcasion {
  refId?: string;
  status?: EstadoAsistencia;
}

/**
 * Cómo se reparte un día entre sus casillas. Los pesos de las casillas que se
 * usan suman 1, así que un día completo vale 1 y es comparable con una ocasión
 * binaria.
 */
export interface ConfiguracionDeCasillas {
  /** En el orden en que se pasan: en postcomunión la misa va antes. */
  casillas: readonly Casilla[];
  pesos: Readonly<Partial<Record<Casilla, number>>>;
}

/**
 * Catequesis y confirmación, y también los catequistas: catequesis 0,6 y misa
 * 0,4. Alumnos y catequistas comparten configuración porque las casillas son
 * literalmente las mismas; lo que los distingue son las ocasiones, que al
 * catequista le suman eventos y al alumno no.
 */
export const CASILLAS_CATEQUESIS: ConfiguracionDeCasillas = {
  casillas: ["catechism", "mass"],
  pesos: { catechism: 0.6, mass: 0.4 },
};

/** Comunión: una sola casilla, así que el día entero vale por ella. */
export const CASILLAS_COMUNION: ConfiguracionDeCasillas = {
  casillas: ["activity"],
  pesos: { activity: 1 },
};

/** Postcomunión: misa y actividad, con el reparto de siempre. */
export const CASILLAS_POSTCOMUNION: ConfiguracionDeCasillas = {
  casillas: ["mass", "activity"],
  pesos: { mass: 0.4, activity: 0.6 },
};

/** Lo que aporta una casilla: entera si se asistió, la mitad si se llegó tarde. */
export const puntosDeEstado = (estado: EstadoAsistencia | undefined): number => {
  if (estado === "present") return 1;
  if (estado === "late") return 0.5;
  return 0;
};

/**
 * Lo que suma un día, de 0 a 1, repartido entre sus casillas. Un día sin
 * registro vale 0, igual que uno con todas las casillas en ausente.
 */
export const pesoDelDia = (
  config: ConfiguracionDeCasillas,
  registro: RegistroDeDia | CasillasDeUnDia | null | undefined
): number => {
  let peso = 0;

  for (const casilla of config.casillas) {
    peso += (config.pesos[casilla] ?? 0) * puntosDeEstado(registro?.[casilla]);
  }

  return peso;
};

/**
 * Se queda con el primer registro de cada clave, no con el último, porque es lo
 * que hacía el `.find()` que había antes en cada sitio. Con datos sanos da
 * igual; con una fecha repetida, no.
 */
const indexar = <T>(
  elementos: readonly T[],
  clave: (elemento: T) => string | undefined
): Map<string, T> => {
  const porClave = new Map<string, T>();

  for (const elemento of elementos) {
    const k = clave(elemento);
    if (k === undefined) continue;
    if (!porClave.has(k)) porClave.set(k, elemento);
  }

  return porClave;
};

/**
 * Sin ocasiones pasadas devuelve 100: no hay nada que medir todavía, y es lo
 * que han hecho siempre las tres implementaciones que esto sustituye.
 *
 * Es discutible —100 se lee como asistencia perfecta cuando lo que hay es
 * ausencia de datos, y `HistoricoGrupos` para su caso análogo devuelve `null`—
 * pero cambiarlo es un cambio de regla, no parte de unificar. Se conserva tal
 * cual para que los números de antes y los de ahora sean comparables.
 */
const porcentaje = (valor: number, total: number): number => {
  if (total === 0) return 100;
  return Math.min(100, Math.max(0, Math.round((valor / total) * 100)));
};

export interface EntradaDeTasa {
  casillas: ConfiguracionDeCasillas;
  /** Ya acotados al curso: pásalos por `diasLectivosDelCurso`. */
  diasLectivos: readonly string[];
  /** Solo los registros de día (no los de evento): fíltralos por tipo antes. */
  registrosDeDia: readonly RegistroDeDia[];
  /** Ya filtradas por audiencia y por pasadas: pásalas por `ocasionesPasadas`. */
  ocasiones?: readonly OcasionBinaria[];
  registrosDeOcasion?: readonly RegistroDeOcasion[];
}

export interface TasaDeAsistencia {
  /** El porcentaje, de 0 a 100. Es el número que se le enseña a la gente. */
  media: number;
  /** Puntos conseguidos, sin redondear. */
  puntos: number;
  /** El denominador: días lectivos más ocasiones binarias. */
  ocasiones: number;
  diasLectivos: number;
  /** Días lectivos que tienen registro. Los que no, cuentan como ausencia. */
  diasConRegistro: number;
  ocasionesBinarias: number;
  /**
   * El porcentaje de cada casilla por separado, sobre los días lectivos (las
   * ocasiones binarias no tienen casillas). Sin ponderar: aquí una casilla
   * presente vale 1 y un retraso 0,5, se reparta el día como se reparta.
   */
  porCasilla: Partial<Record<Casilla, number>>;
}

/**
 * La tasa de asistencia de alguien: puntos conseguidos entre ocasiones
 * pasadas.
 *
 * Un día lectivo se reparte entre sus casillas y vale 1 como máximo; una
 * ocasión binaria (un evento, una reunión) vale 1 y solo si se asistió — un
 * retraso no puntúa ahí, que es como ha funcionado siempre.
 *
 * **Un día lectivo sin registro cuenta como ausencia.** Es la regla que más se
 * olvida al reimplementar esto: dividir por los días con registro en vez de por
 * los días lectivos le daba un 100 % a quien solo había venido tres días.
 */
export const calcularTasa = (entrada: EntradaDeTasa): TasaDeAsistencia => {
  const {
    casillas,
    diasLectivos,
    registrosDeDia,
    ocasiones = [],
    registrosDeOcasion = [],
  } = entrada;

  const registroDelDia = indexar(registrosDeDia, (r) => r.date);
  const registroDeLaOcasion = indexar(registrosDeOcasion, (r) => r.refId);

  let puntos = 0;
  let diasConRegistro = 0;
  const puntosPorCasilla = new Map<Casilla, number>();

  for (const dia of diasLectivos) {
    const registro = registroDelDia.get(dia);
    if (!registro) continue;

    diasConRegistro += 1;
    puntos += pesoDelDia(casillas, registro);

    for (const casilla of casillas.casillas) {
      const acumulado = puntosPorCasilla.get(casilla) ?? 0;
      puntosPorCasilla.set(casilla, acumulado + puntosDeEstado(registro[casilla]));
    }
  }

  for (const ocasion of ocasiones) {
    const registro = registroDeLaOcasion.get(ocasion.id);
    if (registro?.status === "present") puntos += 1;
  }

  const porCasilla: Partial<Record<Casilla, number>> = {};
  for (const casilla of casillas.casillas) {
    porCasilla[casilla] = porcentaje(
      puntosPorCasilla.get(casilla) ?? 0,
      diasLectivos.length
    );
  }

  return {
    media: porcentaje(puntos, diasLectivos.length + ocasiones.length),
    puntos,
    ocasiones: diasLectivos.length + ocasiones.length,
    diasLectivos: diasLectivos.length,
    diasConRegistro,
    ocasionesBinarias: ocasiones.length,
    porCasilla,
  };
};

/**
 * Los días lectivos del curso que ya han pasado, que son el denominador.
 *
 * `hoy` se recibe en vez de leerlo del reloj para que esto se pueda probar por
 * tabla. Un día lectivo cuenta desde que empieza el día; para los eventos, que
 * cuentan desde su hora, está `ocasionesPasadas`.
 */
export const diasLectivosDelCurso = (
  dias: readonly string[],
  curso: AcademicYear,
  hoy: string
): string[] => {
  const corte = corteDelCurso(curso, hoy);
  return dias.filter((dia) => dia >= curso.start && dia <= corte);
};

/**
 * Las ocasiones del curso que ya han empezado.
 *
 * Un evento cuenta desde su fecha Y SU HORA: a las 18:00, de uno que empieza a
 * las 19:00 todavía no se ha podido pasar lista, así que no es ausencia de
 * nadie. Por eso no vale el corte por día entero de `diasLectivosDelCurso`.
 *
 * Recibe los eventos **ya filtrados por audiencia**: este módulo no sabe a
 * quién le aplica cada uno.
 */
export const ocasionesPasadas = <T extends OcasionBinaria & { date: string }>(
  eventos: readonly T[],
  curso: AcademicYear,
  ahora: number = Date.now()
): T[] => eventos.filter((evento) => isPastEvent(evento.date, curso, ahora));
