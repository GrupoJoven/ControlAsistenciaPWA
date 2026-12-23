/**
 * El libro de asistencia: lo que está registrado de quién vino.
 *
 * Este módulo es el **único** que toca las cinco tablas de asistencia:
 * `student_attendance`, `catechist_attendance`, `catechist_attendance_events`,
 * `monitor_attendance` y `monitor_attendance_events`. Antes eran tres
 * escritores en dos ficheros -- y `catechist_attendance` tenía dos, igual que
 * `students` antes del censo -- y cuatro lectores en tres ficheros.
 *
 * El mapeo y la regla de «no pisar la otra casilla» están en
 * `libroDeAsistenciaMapeo.ts`, que no importa nada y por eso se prueba. Aquí
 * solo quedan las llamadas.
 *
 * No confundir con `src/domain/asistencia.ts`, que es el **cálculo** (pesos,
 * denominador, tasas) y lo comparten la app y el informe mensual. Ese dice
 * cuánto vale lo que hay; este dice qué hay.
 *
 * ## Las vistas `*_norm` ya no se usan
 *
 * La carga inicial leía `v_catechist_attendance_norm`, que es un COALESCE a
 * "absent" en SQL. Ahora se lee la tabla, y ese COALESCE lo hace el mapeo, en
 * un solo sitio para los tres públicos. No cambia qué filas se ven: las
 * vistas son `security_invoker`, así que ya aplicaban las políticas de la
 * tabla (ver supabase/sql/stages.sql).
 *
 * Las dos vistas siguen en la base de datos sin que nadie las use. Y conviene
 * saber que `v_catechist_attendance_events_norm` **no selecciona `event_id`**,
 * así que nunca sirvió para emparejar una ocasión; por eso la app leía esa
 * tabla directamente.
 *
 * ## Qué hace cada lectura si falla
 *
 * No es uniforme, y es el comportamiento que había:
 *
 * - `leerAsistenciaDeAlumnos` y `leerRangoDeFechas` caen a la copia offline.
 *   Es lo que permite abrir la app sin conexión.
 * - `leerAsistenciaDeCatequistas` y `leerAsistenciaDeMonitores` lanzan. Quien
 *   llama ya tiene su propio `catch` que cae a la copia de `users`.
 * - `leerAsistenciaDeCatequista` lanza: la pantalla del catequista avisa.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario: devuelve `Resultado` y de eso se encarga App.
 * - mirar si hay conexión: la puerta está en App, una sola.
 * - decidir qué días lectivos o qué eventos le afectan a alguien. Eso es
 *   audiencia y calendario, y lo saben `stages.ts` y quien pregunta.
 */

import { supabase } from "../lib/supabaseClient";
import { getOfflineData, saveOfflineData } from "../utils/offlineStorage";
import type {
  AttendanceRecord,
  AttendanceStatus,
  CatechistAttendanceRecord,
} from "../../types";
import type { Casilla, ConfiguracionDeCasillas } from "../domain/asistencia";
import type { MonitorAttendanceRecord } from "../utils/monitors";
import type { AcademicYear } from "../utils/academicYear";
import { cargarTodasLasFilas } from "./paginado";
import { bien, mal, type Resultado } from "./resultado";
import {
  LISTA_DE_ALUMNOS,
  LISTA_DE_CATEQUISTAS,
  LISTA_DE_MONITORES,
  casillasSiguientes,
  columnasDeDia,
  columnasDeOcasion,
  conflictoDeDia,
  conflictoDeOcasion,
  diaDeAlumnoAFila,
  diaDeCatequistaAFila,
  estadoLeido,
  filaADiaDeAlumno,
  filaADiaDeCatequista,
  filaADiaDeMonitor,
  filaAOcasionDeCatequista,
  filaAOcasionDeMonitor,
  filaDeDia,
  filaDeOcasion,
  ocasionDeCatequistaAFila,
  soloElDia,
} from "./libroDeAsistenciaMapeo";
import type { CasillasEscritas, Lista } from "./libroDeAsistenciaMapeo";

export {
  LISTA_DE_ALUMNOS,
  LISTA_DE_CATEQUISTAS,
  LISTA_DE_MONITORES,
} from "./libroDeAsistenciaMapeo";
export type { CasillasEscritas, Lista } from "./libroDeAsistenciaMapeo";


// ---------------------------------------------------------------------------
// Escribir
// ---------------------------------------------------------------------------

/**
 * Marcar una casilla de un día sin pisar las demás.
 *
 * Se escribe **solo la casilla tocada**. Antes se leía el día, se rellenaba la
 * otra casilla con lo leído y se guardaba el día entero, así que dos toques
 * seguidos (catequesis y misa del mismo niño), o dos personas pasando lista a
 * la vez, se pisaban: la segunda escribía lo que había leído antes de que la
 * primera guardara.
 *
 * 1. Se actualiza la casilla. Si el día ya existe, eso es todo.
 * 2. Si no existe, se crea entero, con las demás casillas en ausente.
 *    `ignoreDuplicates` hace que, si alguien lo acaba de crear, no se pise.
 * 3. Y en ese caso el día ya existe, así que se vuelve a 1.
 *
 * Que los toques de una misma persona vayan en orden es cosa de
 * `marcasEnCurso.ts`.
 *
 * Devuelve las casillas como han quedado en la base de datos, que es lo que
 * necesita quien llama para poner al día su estado local.
 */
export const marcarCasilla = async (
  lista: Lista,
  config: ConfiguracionDeCasillas,
  personaId: string,
  dia: string,
  casilla: Casilla,
  estado: AttendanceStatus
): Promise<Resultado<CasillasEscritas>> => {
  const columnas = lista.casillas.join(", ");

  const actualizar = () =>
    supabase
      .from(lista.tabla)
      .update({ [casilla]: estado })
      .eq(lista.persona, personaId)
      .eq("date", dia)
      .select(columnas)
      .maybeSingle();

  const crear = () =>
    supabase
      .from(lista.tabla)
      .upsert(
        filaDeDia(
          lista,
          personaId,
          dia,
          casillasSiguientes(lista, config, null, casilla, estado)
        ),
        { onConflict: conflictoDeDia(lista), ignoreDuplicates: true }
      )
      .select(columnas)
      .maybeSingle();

  for (const intento of [actualizar, crear, actualizar]) {
    const { data: fila, error } = await intento();

    if (error) return mal(`${lista.errorAlGuardar}: ${error.message}`);

    if (fila) {
      return bien(casillasSiguientes(lista, config, fila as any, casilla, estado));
    }
  }

  return mal(`${lista.errorAlGuardar}: no se ha podido guardar. Vuelve a intentarlo.`);
};

/**
 * Marcar una ocasión: un evento o una reunión. Es binaria, así que no hay que
 * leer nada antes.
 *
 * `dia` es la fecha del evento, no la de hoy: forma parte de la clave.
 */
export const marcarOcasion = async (
  lista: Lista,
  personaId: string,
  ocasionId: string,
  dia: string,
  estado: AttendanceStatus
): Promise<Resultado<string>> => {
  if (!lista.ocasiones) {
    return mal(`${lista.errorAlGuardar}: esta lista no registra ocasiones`);
  }

  const { error } = await supabase
    .from(lista.ocasiones)
    .upsert(filaDeOcasion(lista, personaId, ocasionId, dia, estado), {
      onConflict: conflictoDeOcasion(lista),
    });

  if (error) return mal(`${lista.errorAlGuardar}: ${error.message}`);

  return bien(dia);
};

/**
 * El histórico de días de un alumno, de golpe. Lo usa el guardado del alumno,
 * que trae su asistencia junto con sus datos.
 */
export const guardarDiasDeAlumno = async (
  alumnoId: string,
  registros: readonly AttendanceRecord[]
): Promise<Resultado<number>> => {
  if (registros.length === 0) return bien(0);

  const { error } = await supabase
    .from(LISTA_DE_ALUMNOS.tabla)
    .upsert(
      registros.map((registro) => diaDeAlumnoAFila(alumnoId, registro)),
      { onConflict: conflictoDeDia(LISTA_DE_ALUMNOS) }
    );

  if (error) {
    return mal(
      "Alumno actualizado, pero error guardando asistencia: " + error.message
    );
  }

  return bien(registros.length);
};

/**
 * El histórico de días de un catequista, de golpe, desde la pantalla del
 * equipo.
 *
 * Ojo con lo que se le pasa: esa pantalla manda el histórico **reconstruido**,
 * que incluye las ausencias que ella misma rellena para los días lectivos sin
 * registro. O sea que guardar materializa filas que no existían. No cambia
 * ninguna tasa (un día lectivo sin registro ya cuenta como ausencia) y el
 * único número que lo notaría, `diasConRegistro`, solo lo usa el informe
 * mensual y solo para alumnos. Se conserva tal cual: cambiarlo es decidir otra
 * cosa.
 */
export const guardarDiasDeCatequista = async (
  perfilId: string,
  registros: readonly CatechistAttendanceRecord[]
): Promise<Resultado<number>> => {
  const dias = registros.filter((registro) => registro.type === "class");

  if (dias.length === 0) return bien(0);

  const { error } = await supabase
    .from(LISTA_DE_CATEQUISTAS.tabla)
    .upsert(
      dias.map((registro) => diaDeCatequistaAFila(perfilId, registro)),
      { onConflict: conflictoDeDia(LISTA_DE_CATEQUISTAS) }
    );

  if (error) {
    return mal("Error guardando histórico de clases: " + error.message);
  }

  return bien(dias.length);
};

export const guardarOcasionesDeCatequista = async (
  perfilId: string,
  registros: readonly CatechistAttendanceRecord[]
): Promise<Resultado<number>> => {
  const ocasiones = registros.filter(
    (registro) => registro.type === "event" && registro.refId
  );

  if (ocasiones.length === 0) return bien(0);

  const { error } = await supabase
    .from(LISTA_DE_CATEQUISTAS.ocasiones as string)
    .upsert(
      ocasiones.map((registro) => ocasionDeCatequistaAFila(perfilId, registro)),
      { onConflict: conflictoDeOcasion(LISTA_DE_CATEQUISTAS) }
    );

  if (error) {
    return mal("Error guardando histórico de eventos: " + error.message);
  }

  return bien(ocasiones.length);
};


// ---------------------------------------------------------------------------
// Leer
// ---------------------------------------------------------------------------

const agrupar = <T>(
  filas: readonly any[],
  clave: string,
  aRegistro: (fila: any) => T
): Map<string, T[]> => {
  const porPersona = new Map<string, T[]>();

  for (const fila of filas) {
    const id = String(fila[clave]);
    const registros = porPersona.get(id) ?? [];
    registros.push(aRegistro(fila));
    porPersona.set(id, registros);
  }

  return porPersona;
};

/**
 * Primera y última fecha con asistencia de alumnos registrada, o null si no
 * hay ninguna. Sirve para saber qué cursos ofrecer en el selector sin traerse
 * el histórico entero: con el mínimo y el máximo ya se sabe entre qué cursos
 * se mueve.
 *
 * La contrapartida es que un curso intermedio sin ningún registro aparecería
 * igualmente en la lista. Es cosmético, y cuesta 2 filas en vez de miles.
 */
export const leerRangoDeFechas = async (): Promise<{
  min: string | null;
  max: string | null;
}> => {
  const extremo = async (ascending: boolean) => {
    const { data, error } = await supabase
      .from(LISTA_DE_ALUMNOS.tabla)
      .select("date")
      .order("date", { ascending })
      .limit(1);

    if (error) throw error;

    return data?.[0]?.date ? String(data[0].date) : null;
  };

  try {
    const [min, max] = await Promise.all([extremo(true), extremo(false)]);

    await saveOfflineData("attendanceRange", { min, max });

    return { min, max };
  } catch (error) {
    console.warn(
      "No se pudo leer el rango de fechas de asistencia, intentando offline",
      error
    );

    const guardado = await getOfflineData<{
      min: string | null;
      max: string | null;
    }>("attendanceRange");

    return guardado?.data ?? { min: null, max: null };
  }
};

/**
 * Asistencia de alumnos. Con `curso`, solo la de ese curso: es lo que miran
 * todas las pantallas, y el histórico completo ya pasa de 5.000 filas y crece
 * cada semana. Sin `curso`, el histórico entero, que es lo que necesita la
 * copia de seguridad previa a promocionar.
 *
 * La caché offline va por curso para que una carga acotada no pise el
 * histórico guardado de otro.
 *
 * Lanza si no hay ni conexión ni copia: sin registro cuenta como ausente, así
 * que un histórico vacío pondría falta a todos los niños.
 */
export const leerAsistenciaDeAlumnos = async (
  curso?: AcademicYear
): Promise<Map<string, AttendanceRecord[]>> => {
  const claveCache = curso ? `attendance:${curso.key}` : "attendance";

  try {
    const filas = await cargarTodasLasFilas(
      LISTA_DE_ALUMNOS.tabla,
      columnasDeDia(LISTA_DE_ALUMNOS),
      [LISTA_DE_ALUMNOS.persona, "date"],
      curso
        ? (query: any) => query.gte("date", curso.start).lte("date", curso.end)
        : undefined
    );

    const porAlumno = agrupar(
      filas ?? [],
      LISTA_DE_ALUMNOS.persona,
      filaADiaDeAlumno
    );

    await saveOfflineData(claveCache, Array.from(porAlumno.entries()));

    return porAlumno;
  } catch (error) {
    console.warn(
      "No se pudo cargar la asistencia de estudiantes desde Supabase, intentando offline",
      error
    );

    const guardado = await getOfflineData<Map<string, AttendanceRecord[]>>(
      claveCache
    );

    if (!guardado) throw error;

    return new Map(guardado.data);
  }
};

/**
 * Asistencia de los catequistas, días y ocasiones en el mismo histórico.
 *
 * Se trae entera, no solo la de hoy: el pase de lista de cualquier fecha y los
 * porcentajes la necesitan, y al refrescar parecería que nadie asistió.
 *
 * Lanza si falla. Quien llama cae a la copia offline de `users`.
 */
export const leerAsistenciaDeCatequistas = async (): Promise<
  Map<string, CatechistAttendanceRecord[]>
> => {
  const [dias, ocasiones] = await Promise.all([
    cargarTodasLasFilas(
      LISTA_DE_CATEQUISTAS.tabla,
      columnasDeDia(LISTA_DE_CATEQUISTAS),
      [LISTA_DE_CATEQUISTAS.persona, "date"]
    ),
    cargarTodasLasFilas(
      LISTA_DE_CATEQUISTAS.ocasiones as string,
      columnasDeOcasion(LISTA_DE_CATEQUISTAS),
      [LISTA_DE_CATEQUISTAS.persona, "event_id", "date"]
    ),
  ]);

  const porPerfil = agrupar(
    dias ?? [],
    LISTA_DE_CATEQUISTAS.persona,
    filaADiaDeCatequista
  );

  for (const fila of ocasiones ?? []) {
    const id = String(fila[LISTA_DE_CATEQUISTAS.persona]);
    const registros = porPerfil.get(id) ?? [];
    registros.push(filaAOcasionDeCatequista(fila));
    porPerfil.set(id, registros);
  }

  return porPerfil;
};

/**
 * Lo registrado de UN catequista entre dos fechas, sin rellenar nada.
 *
 * Quien llama decide qué días lectivos y qué eventos le afectan y rellena las
 * ausencias: eso es calendario y audiencia, no libro. Devuelve lo que hay,
 * indexado como lo necesita.
 *
 * Lanza si falla.
 */
export const leerAsistenciaDeCatequista = async (
  perfilId: string,
  desde: string,
  hasta: string
): Promise<{
  porDia: Map<string, { catechism: AttendanceStatus; mass: AttendanceStatus }>;
  porOcasion: Map<string, AttendanceStatus>;
}> => {
  const acotar = (query: any) =>
    query.eq(LISTA_DE_CATEQUISTAS.persona, perfilId).gte("date", desde).lte("date", hasta);

  const [dias, ocasiones] = await Promise.all([
    acotar(
      supabase
        .from(LISTA_DE_CATEQUISTAS.tabla)
        .select(columnasDeDia(LISTA_DE_CATEQUISTAS))
    ),
    acotar(
      supabase
        .from(LISTA_DE_CATEQUISTAS.ocasiones as string)
        .select(columnasDeOcasion(LISTA_DE_CATEQUISTAS))
    ),
  ]);

  if (dias.error) throw dias.error;
  if (ocasiones.error) throw ocasiones.error;

  const porDia = new Map<
    string,
    { catechism: AttendanceStatus; mass: AttendanceStatus }
  >();

  for (const fila of dias.data ?? []) {
    const registro = filaADiaDeCatequista(fila as any);
    porDia.set(soloElDia((fila as any).date), {
      catechism: registro.catechism as AttendanceStatus,
      mass: registro.mass as AttendanceStatus,
    });
  }

  const porOcasion = new Map<string, AttendanceStatus>();

  for (const fila of ocasiones.data ?? []) {
    const id = (fila as any).event_id;
    if (!id) continue;
    porOcasion.set(String(id), estadoLeido((fila as any).status));
  }

  return { porDia, porOcasion };
};

/**
 * Asistencia de los monitores, por monitor, días y reuniones en el mismo
 * histórico. Entera, por lo mismo que la de los catequistas.
 *
 * Lanza si falla.
 */
export const leerAsistenciaDeMonitores = async (): Promise<
  Map<string, MonitorAttendanceRecord[]>
> => {
  const [dias, ocasiones] = await Promise.all([
    supabase
      .from(LISTA_DE_MONITORES.tabla)
      .select(columnasDeDia(LISTA_DE_MONITORES)),
    supabase
      .from(LISTA_DE_MONITORES.ocasiones as string)
      .select(columnasDeOcasion(LISTA_DE_MONITORES)),
  ]);

  if (dias.error) throw dias.error;
  if (ocasiones.error) throw ocasiones.error;

  const porMonitor = agrupar(
    dias.data ?? [],
    LISTA_DE_MONITORES.persona,
    filaADiaDeMonitor
  );

  for (const fila of ocasiones.data ?? []) {
    const id = String((fila as any)[LISTA_DE_MONITORES.persona]);
    const registros = porMonitor.get(id) ?? [];
    registros.push(filaAOcasionDeMonitor(fila as any));
    porMonitor.set(id, registros);
  }

  return porMonitor;
};
