/**
 * El mapeo de las incidencias: la tabla `incidents`.
 *
 * Esto no importa `supabaseClient` y por eso se puede probar. Las escrituras
 * están en `incidencias.ts`; mandar el aviso está en `avisos.ts`, que es el
 * dueño de la edge function.
 *
 * ## Qué es una incidencia
 *
 * Una nota que un catequista o un coordinador escribe sobre un alumno: la
 * fecha en que pasó (`incident_date`), la fecha en que se apuntó
 * (`registration_date`) y el texto. Quien la escribe queda en `profile_id`.
 *
 * ## Las reglas que NO están aquí
 *
 * Quién ve, escribe y borra la incidencia de quién vive en SQL, en las cuatro
 * políticas de `incidents`, todas colgadas de `can_access_student()`: el
 * coordinador a cualquiera, el catequista a los alumnos de sus grupos. Es el
 * ADR-0001.
 *
 * Y hay dos cosas que el servidor decide pase lo que pase, por el trigger
 * `trg_set_incident_profile_id` (BEFORE INSERT, SECURITY DEFINER):
 *
 * - `profile_id` lo pone a `auth.uid()` **siempre**, pise lo que mande el
 *   cliente. El alta lo sigue enviando porque la política de INSERT exige que
 *   valga `auth.uid()` y mandarlo no cuesta nada; lo que no se puede es
 *   confiar en él para decidir nada.
 * - `registration_date`, si no llega, lo pone a `current_date`. El alta no lo
 *   manda, así que el día de registro lo pone el servidor, no el navegador.
 *
 * ## La regla que NO está en ningún sitio
 *
 * **Quién puede borrar una incidencia no lo garantiza nadie.** El botón solo
 * sale si eres coordinador o si la escribiste tú (`puedeBorrar`), pero la
 * política de DELETE únicamente pide `can_access_student(student_id)`: un
 * catequista puede borrar la incidencia que otro catequista escribió de un
 * alumno de su grupo, si se salta la pantalla. Esto es justo lo contrario del
 * ADR-0001 -- la regla vive donde no se enforza -- y queda escrito aquí para
 * que se sepa, no porque esté bien.
 *
 * ## Lo que este mapeo NO hace
 *
 * No convierte la fila en un objeto del dominio. No hay un tipo `Incidencia`
 * en `types.ts` y meterlo ahora costaría dos cosas: la caché de sin conexión
 * guarda filas, así que habría que leer también la forma antigua (lo que en
 * la agenda es `deCacheAntigua`), y la pantalla necesita de todas formas el
 * mapa de alumnos de App para rellenar el nombre cuando el recurso empotrado
 * viene vacío. Se queda la fila, con su nombre.
 */

import { isGlobalCoordinator } from "../utils/stages";
import type { Group, User } from "../../types";
import type { GroupCatechistLink } from "../types/app";


// ---------------------------------------------------------------------------
// La fila
// ---------------------------------------------------------------------------

/**
 * Las columnas que se leen, con los dos recursos empotrados. Los alias
 * (`student:`, `reporter:`) son los que permiten pedir el nombre del alumno y
 * el de quien la escribió en la misma consulta.
 */
export const COLUMNAS = `
  incident_id,
  registration_date,
  incident_date,
  description,
  student_id,
  profile_id,
  student:students ( id, name, group_id ),
  reporter:profiles ( id, name )
`;

export interface FilaDeIncidencia {
  incident_id: string;
  registration_date: string;
  incident_date: string;
  description: string;
  student_id: string;
  profile_id: string;
  student?: { id: string; name: string; group_id: string | null } | null;
  reporter?: { id: string; name: string | null } | null;
}

/** Lo que la pantalla sabe de los alumnos; `Map<string, Student>` encaja. */
export type AlumnosPorId = ReadonlyMap<
  string,
  { name: string; groupId?: string | null }
>;


// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------

/**
 * El `YYYY-MM-DD` de una fecha. En las dos columnas de la tabla no hace nada,
 * porque son `date` y Postgres ya las devuelve así; sirve para el ISO del
 * `new Date()` con el que se estrena el formulario.
 */
export const soloElDia = (d: string): string => String(d).slice(0, 10);

/** La fecha como se lee en un aviso: `2/12/2026`. */
export const fechaParaAviso = (d: string): string => {
  const valor = soloElDia(d);

  if (!valor) return "";

  return new Date(`${valor}T00:00:00`).toLocaleDateString("es-ES");
};


// ---------------------------------------------------------------------------
// El filtro y su hueco en la caché
// ---------------------------------------------------------------------------

/**
 * Lo que la pantalla pide. `grupoId`, `alumnoId` y `perfilId` vacíos quieren
 * decir "todos"; un catequista llega aquí siempre con su grupo activo.
 */
export interface FiltroDeIncidencias {
  usuarioId: string;
  esCoordinador: boolean;
  grupoId: string;
  alumnoId: string;
  perfilId: string;
}

/**
 * Cada combinación de filtros tiene su propia copia guardada, porque lo que
 * se guarda es el resultado de esa consulta y no la tabla entera.
 *
 * **La forma de esta clave es un contrato con lo que ya hay guardado en los
 * móviles.** Si cambia, todo el mundo se queda sin copia local sin que nadie
 * se entere: la consulta nueva no encontrará nada donde mirar. Por eso la
 * prueba la compara carácter por carácter con la que había.
 */
export const claveEnCache = (filtro: FiltroDeIncidencias): string =>
  [
    "incidents",
    filtro.usuarioId,
    filtro.esCoordinador ? "coordinator" : "catechist",
    filtro.grupoId || "all-groups",
    filtro.alumnoId || "all-students",
    filtro.perfilId || "all-profiles",
  ].join("::");


// ---------------------------------------------------------------------------
// El alta
// ---------------------------------------------------------------------------

export interface DatosDeIncidencia {
  alumnoId: string;
  fecha: string;
  descripcion: string;
  autorId: string;
}

/**
 * La fila que se inserta. Ver en la cabecera por qué va `profile_id` si el
 * trigger lo pisa, y por qué no va `registration_date`.
 */
export const filaDeAlta = (
  datos: DatosDeIncidencia
): {
  student_id: string;
  incident_date: string;
  description: string;
  profile_id: string;
} => ({
  student_id: datos.alumnoId,
  incident_date: datos.fecha,
  description: datos.descripcion,
  profile_id: datos.autorId,
});


// ---------------------------------------------------------------------------
// Leer una fila cuando el recurso empotrado viene vacío
// ---------------------------------------------------------------------------

/**
 * El grupo del alumno de una incidencia: el que vino empotrado, y si no, el
 * del mapa de alumnos de App. Estaba escrito dos veces, en el aviso de
 * borrado y al pintar la lista.
 *
 * **Y las dos copias no decían lo mismo.** La de la lista era esta. La del
 * aviso de borrado hacía antes `const student = row.student ?? mapa.get(...)`
 * y luego miraba `student?.groupId`, de modo que cuando el recurso empotrado
 * venía con `group_id` a `null` ya no miraba el mapa: se quedaba sin grupo y
 * no mandaba ningún aviso. Se queda la de la lista, que es la que sí mira,
 * porque un alumno con grupo en App y sin grupo en la fila empotrada es la
 * copia local yendo por detrás, no un alumno sin grupo.
 */
export const grupoDeLaFila = (
  fila: Pick<FilaDeIncidencia, "student" | "student_id">,
  alumnos: AlumnosPorId
): string =>
  fila.student?.group_id ?? alumnos.get(fila.student_id)?.groupId ?? "";

/**
 * El nombre del alumno de una incidencia, con el mismo relleno y el mismo
 * "Alumno desconocido" que había en los dos sitios.
 */
export const nombreDelAlumno = (
  fila: Pick<FilaDeIncidencia, "student" | "student_id">,
  alumnos: AlumnosPorId
): string =>
  fila.student?.name ?? alumnos.get(fila.student_id)?.name ?? "Alumno desconocido";


// ---------------------------------------------------------------------------
// A quién se le cuenta y con qué palabras
// ---------------------------------------------------------------------------

/**
 * Un push tal y como lo espera `send-push-notifications`. `avisos.ts` lo
 * recibe así; no se importa de allí a propósito, para que este fichero siga
 * sin importar nada que toque Supabase.
 */
export interface Aviso {
  title: string;
  body: string;
  url: string;
  userIds: string[];
}

/** Lo que hace falta saber para repartir: quién es quién. */
export interface Reparto {
  grupos: readonly Group[];
  usuarios: readonly User[];
  enlaces: readonly GroupCatechistLink[];
}

/** Los catequistas enlazados a un grupo, sin repetidos. */
export const catequistasDelGrupo = (
  grupoId: string,
  enlaces: readonly GroupCatechistLink[]
): string[] => [
  ...new Set(
    enlaces.filter((e) => e.group_id === grupoId).map((e) => e.profile_id)
  ),
];

/**
 * Los coordinadores a los que avisar de algo de un grupo: los globales y los
 * de la etapa de ese grupo. Al de la otra etapa no le incumbe.
 */
export const coordinadoresDelGrupo = (
  grupoId: string,
  grupos: readonly Group[],
  usuarios: readonly User[]
): string[] => {
  const etapaDelGrupo = grupos.find((g) => g.id === grupoId)?.stage ?? null;

  const ids = usuarios
    .filter((u) => u.role === "coordinator")
    .filter(
      (u) =>
        isGlobalCoordinator(u) ||
        (etapaDelGrupo !== null && (u.stages ?? []).includes(etapaDelGrupo))
    )
    .map((u) => u.id);

  return Array.from(new Set<string>(ids));
};

/**
 * El reparto: los del grupo por un lado y los coordinadores de fuera por
 * otro, cada uno con su redacción.
 *
 * Esto era lo que estaba escrito dos veces, en el alta y en la baja, con las
 * mismas tres líneas de `new Set`, el mismo `filter` para no avisar dos veces
 * al coordinador que además es catequista del grupo, y los mismos dos
 * `if (length > 0)`. Los `if` ya no hacen falta: un grupo vacío no produce
 * aviso, y una lista de avisos vacía no manda nada.
 *
 * **Quien escribe la incidencia está entre los del grupo**, así que se avisa
 * a sí mismo de lo que acaba de hacer. Era así antes y sigue igual; quitarlo
 * es cambiar lo que la app hace, y esta tanda no cambia comportamiento.
 */
const repartir = (
  texto: { title: string; delGrupo: string; deFuera: string },
  grupoId: string,
  reparto: Reparto
): Aviso[] => {
  if (!grupoId) return [];

  const delGrupo = catequistasDelGrupo(grupoId, reparto.enlaces);

  const deFuera = coordinadoresDelGrupo(
    grupoId,
    reparto.grupos,
    reparto.usuarios
  ).filter((id) => !delGrupo.includes(id));

  const avisos: Aviso[] = [];

  if (delGrupo.length > 0) {
    avisos.push({
      title: texto.title,
      body: texto.delGrupo,
      url: "/",
      userIds: delGrupo,
    });
  }

  if (deFuera.length > 0) {
    avisos.push({
      title: texto.title,
      body: texto.deFuera,
      url: "/",
      userIds: deFuera,
    });
  }

  return avisos;
};

/**
 * Los avisos de que se ha registrado una incidencia.
 *
 * Si del alumno no se sabe el grupo no sale ninguno, que es lo que pasaba
 * antes: había un `console.warn` y se volvía sin mandar nada. El aviso al
 * programador se ha ido con él; no decía nada que se pudiera arreglar.
 */
export const avisosDeAlta = (
  alumnoId: string,
  alumnos: AlumnosPorId,
  reparto: Reparto
): Aviso[] =>
  repartir(
    {
      title: "Nueva incidencia registrada",
      delGrupo:
        "Nueva incidencia registrada para un participante de tu grupo. Accede para ver más información.",
      deFuera:
        "Nueva incidencia registrada para un participante de otro grupo. Accede para ver más información.",
    },
    alumnos.get(alumnoId)?.groupId ?? "",
    reparto
  );

/**
 * Los avisos de que se ha borrado una incidencia. Estos sí dicen qué se ha
 * borrado: quién, de quién y de qué fecha.
 */
export const avisosDeBaja = (
  fila: Pick<
    FilaDeIncidencia,
    "student" | "student_id" | "incident_date"
  >,
  quienBorra: string,
  alumnos: AlumnosPorId,
  reparto: Reparto
): Aviso[] => {
  const alumno = nombreDelAlumno(fila, alumnos);
  const cuando = fechaParaAviso(fila.incident_date);

  return repartir(
    {
      title: "Incidencia eliminada",
      delGrupo: `${quienBorra} ha borrado una incidencia de ${alumno} (fecha: ${cuando}).`,
      deFuera: `${quienBorra} ha borrado una incidencia de un participante de otro grupo: ${alumno} (fecha: ${cuando}).`,
    },
    grupoDeLaFila(fila, alumnos),
    reparto
  );
};

/** Quien borra: el nombre de quien lo hace, o "Un usuario". */
export const quienBorra = (usuario: Pick<User, "name">): string =>
  usuario.name?.trim() || "Un usuario";


// ---------------------------------------------------------------------------
// Quién ve el botón de borrar
// ---------------------------------------------------------------------------

/**
 * El coordinador, o quien la escribió. Ver en la cabecera por qué esto es
 * solo el botón y no una garantía.
 */
export const puedeBorrar = (
  fila: Pick<FilaDeIncidencia, "profile_id">,
  usuario: Pick<User, "id" | "role">
): boolean =>
  usuario.role === "coordinator" || fila.profile_id === usuario.id;
