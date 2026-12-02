/**
 * Los calendarios, la mitad que no habla con la base de datos.
 *
 * Aparte de `calendarios.ts` por lo de siempre: `src/lib/supabaseClient.ts`
 * lanza al importarse si faltan las variables de entorno.
 *
 * ## Qué concentra
 *
 * Había dos lectores, `loadClassDays` y `loadMonitorActivityDays`, que eran
 * **la misma función copiada**: mismo agrupado por etapa, mismo
 * `String(date).slice(0, 10)`, mismo `sort`, misma caché offline. Y una
 * escritura, `toggleCalendarDay`, con un `if` por etapa repetido cuatro veces
 * -- para elegir tabla, texto, el estado que lee y el estado que escribe.
 *
 * Aquí la diferencia entre los dos calendarios es un dato: dos descriptores.
 *
 * ## Por qué `calendarioDe` y no un `if` en cada sitio
 *
 * La etapa ya dice de qué calendario se habla, así que quien llama no tiene
 * por qué saberlo. El reparto sale de los propios descriptores: añadir un
 * calendario es una entrada más, no un `else` más.
 */

import type { Stage } from "../utils/stages";
import { CATECHESIS_STAGES, MONITOR_STAGES } from "../utils/stages";


export interface Calendario {
  /** La tabla. Las dos tienen las mismas dos columnas, `stage` y `date`. */
  tabla: string;
  /** Las etapas que lleva este calendario. De aquí sale `calendarioDe`. */
  etapas: readonly Stage[];
  /** La clave de la copia offline. */
  claveDeCache: string;
  /** Lo que se intenta, para el aviso de sin conexión. */
  queSeIntenta: string;
  /** Cómo se llama un día de este calendario, para el aviso de error. */
  elDia: string;
  /**
   * Solo el lectivo: una caché de antes de `class_days_by_stage.sql` es una
   * lista de fechas sueltas, sin etapa, que valían para las dos etapas de
   * catequesis -- es lo que significaban entonces. Los monitores nacieron
   * después y nunca tuvieron esa forma.
   */
  cacheAntiguaDeFechasSueltas?: boolean;
}

export const CALENDARIO_LECTIVO: Calendario = {
  tabla: "class_days",
  etapas: CATECHESIS_STAGES,
  claveDeCache: "classDays",
  queSeIntenta: "modificar el calendario lectivo",
  elDia: "el día lectivo",
  cacheAntiguaDeFechasSueltas: true,
};

export const CALENDARIO_DE_ACTIVIDADES: Calendario = {
  tabla: "monitor_activity_days",
  etapas: MONITOR_STAGES,
  claveDeCache: "monitorActivityDays",
  queSeIntenta: "modificar el calendario de actividades",
  elDia: "el día de actividad",
};

export const CALENDARIOS: readonly Calendario[] = [
  CALENDARIO_LECTIVO,
  CALENDARIO_DE_ACTIVIDADES,
];

const POR_ETAPA: Record<string, Calendario> = {};

for (const calendario of CALENDARIOS) {
  for (const etapa of calendario.etapas) POR_ETAPA[etapa] = calendario;
}

/**
 * El calendario de una etapa. Las cuatro etapas están repartidas entre los dos
 * descriptores, y hay una prueba que lo comprueba: si alguien añade una etapa
 * y se olvida del calendario, salta ahí y no en una pantalla.
 */
export const calendarioDe = (stage: Stage): Calendario => POR_ETAPA[stage];


// ---------------------------------------------------------------------------
// Las filas
// ---------------------------------------------------------------------------

/** Lo que se guarda en la caché: una fila por etapa y día. */
export interface FilaDeCalendario {
  stage: string;
  date: string;
}

export const COLUMNAS_DE_CALENDARIO = "stage, date";

export const filaDeCalendario = (fila: {
  stage?: unknown;
  date?: unknown;
}): FilaDeCalendario => ({
  stage: String(fila.stage ?? ""),
  date: String(fila.date ?? ""),
});

/** La fila que se inserta al marcar un día. */
export const filaQueSeInserta = (
  stage: Stage,
  date: string
): { stage: Stage; date: string } => ({ stage, date });

/**
 * Los días de cada etapa de este calendario, ordenados.
 *
 * Las filas de otra etapa se descartan: la RLS ya filtra, pero una caché
 * antigua puede traer de todo. Las etapas del calendario siempre salen, aunque
 * sea vacías, para que quien lo reciba no tenga que comprobar si están.
 */
export const diasPorEtapa = (
  calendario: Calendario,
  filas: readonly FilaDeCalendario[]
): Record<string, string[]> => {
  const porEtapa: Record<string, string[]> = {};

  for (const etapa of calendario.etapas) porEtapa[etapa] = [];

  for (const fila of filas) {
    const dias = porEtapa[fila.stage];
    if (!dias) continue;
    dias.push(String(fila.date).slice(0, 10));
  }

  for (const etapa of calendario.etapas) porEtapa[etapa].sort();

  return porEtapa;
};

/**
 * Los días de una caché antigua de fechas sueltas, o `null` si esta caché no
 * tiene esa forma (o este calendario nunca la tuvo).
 *
 * Una lista de textos en vez de filas significa "estos días, para todas las
 * etapas de este calendario".
 */
export const diasDeCacheAntigua = (
  calendario: Calendario,
  guardado: readonly unknown[]
): Record<string, string[]> | null => {
  if (!calendario.cacheAntiguaDeFechasSueltas) return null;
  if (guardado.length === 0) return null;
  if (typeof guardado[0] !== "string") return null;

  const dias = (guardado as string[])
    .map((dia) => String(dia).slice(0, 10))
    .sort();

  const porEtapa: Record<string, string[]> = {};

  for (const etapa of calendario.etapas) porEtapa[etapa] = [...dias];

  return porEtapa;
};


// ---------------------------------------------------------------------------
// Marcar y desmarcar
// ---------------------------------------------------------------------------

export interface DiaAlternado {
  /** `true` si el día no estaba y hay que insertarlo; `false` si hay que quitarlo. */
  anadir: boolean;
  /** Los días de esa etapa después del cambio. */
  dias: string[];
}

export const diasTrasAlternar = (
  dias: readonly string[],
  date: string
): DiaAlternado =>
  dias.includes(date)
    ? { anadir: false, dias: dias.filter((dia) => dia !== date) }
    : { anadir: true, dias: [...dias, date].sort() };
