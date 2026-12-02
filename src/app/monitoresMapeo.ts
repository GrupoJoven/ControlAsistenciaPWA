/**
 * Los monitores, la mitad que no habla con la base de datos.
 *
 * Aparte de `monitores.ts` por lo de siempre: `src/lib/supabaseClient.ts` lanza
 * al importarse si faltan las variables de entorno.
 *
 * ## Qué concentra
 *
 * El mapeo fila<->monitor estaba **tres veces**: `loaders.loadMonitors`,
 * `addMonitor` y `ensureCoordinatorMonitorRow`. Y la lista de columnas también,
 * escrita a mano las tres veces. A diferencia del censo, estas tres ya
 * discrepaban:
 *
 * - `ensureCoordinatorMonitorRow` ponía `role: "coordinator"` a pelo en vez de
 *   leer lo que devolvía la fila. Hoy coincide, porque inserta con ese rol,
 *   pero era una copia que ya no decía lo mismo.
 * - Solo el lector filtraba la caché offline por `isMonitorStage`. Los otros
 *   dos no filtraban nada.
 *
 * Gana la versión del lector en las dos: `role` se lee de la fila y la caché se
 * filtra por etapa.
 *
 * ## El nombre en mayúsculas está en dos sitios a propósito
 *
 * Lo pone un trigger de la base de datos (`monitors_name_upper.sql`), que es
 * quien lo hace cumplir; por el criterio del ADR-0001, ese es el sitio
 * canónico. La copia del cliente (`toMonitorName`) no sobra, y es más precisa
 * de lo que parece:
 *
 * - en el **alta** es redundante: la fila se relee y vuelve con el nombre que
 *   ha puesto el trigger;
 * - en la **edición** es necesaria: no se relee nada, y el estado local se
 *   parchea con lo que se acaba de escribir.
 *
 * Por eso las escrituras devuelven el nombre que han escrito, en vez de dejar
 * que quien llama lo vuelva a calcular.
 */

import type { Monitor, MonitorRole } from "../utils/monitors";
import { toMonitorName } from "../utils/monitors";
import type { MonitorStage } from "../utils/stages";
import { isMonitorStage } from "../utils/stages";


/** Las columnas de `monitors`, al lado del mapeo a propósito. */
export const COLUMNAS =
  "id, stage, name, email, phone, birth_date, photo_path, role, active, profile_id, notes";

export interface FilaDeMonitor {
  id?: unknown;
  stage?: unknown;
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  birth_date?: unknown;
  photo_path?: unknown;
  role?: unknown;
  active?: unknown;
  profile_id?: unknown;
  notes?: unknown;
}

/**
 * La foto **no** se firma aquí: firmarla es una llamada a Supabase. Sale
 * siempre a `""` y de la URL firmada se encarga `monitores.ts`, igual que en
 * el censo.
 */
export const filaAMonitor = (fila: FilaDeMonitor): Monitor => ({
  id: String(fila.id ?? ""),
  stage: fila.stage as MonitorStage,
  name: (fila.name as string) ?? "",
  email: (fila.email as string) ?? "",
  phone: (fila.phone as string) ?? "",
  birthDate: fila.birth_date ? String(fila.birth_date).slice(0, 10) : "",
  photoPath: (fila.photo_path as string | null) ?? null,
  photo: "",
  role: (fila.role as MonitorRole) ?? "monitor",
  active: fila.active !== false,
  profileId: (fila.profile_id as string | null) ?? null,
  notes: (fila.notes as string) ?? "",
  attendanceHistory: [],
});

export const rutaDeFoto = (fila: FilaDeMonitor): string | null =>
  (fila.photo_path as string | null) ?? null;

/** Lo que trae la caché offline, descartando lo que no sea de una etapa de monitores. */
export const deEtapasDeMonitores = (
  monitores: readonly Monitor[]
): Monitor[] => monitores.filter((monitor) => isMonitorStage(monitor.stage));


// ---------------------------------------------------------------------------
// Lo que se escribe
//
// Son tres payloads distintos y se conservan tal cual: el alta no manda
// `active` (vale el valor por omisión de la columna), la edición sí, y la
// ficha de un coordinador no manda teléfono ni notas porque no los tiene.
// ---------------------------------------------------------------------------

export interface DatosDeMonitor {
  stage: MonitorStage;
  name: string;
  email: string;
  phone: string;
  birthDate: string;
  notes: string;
}

/** El alta. El nombre va en mayúsculas; ver la cabecera. */
export const filaDeAlta = (datos: DatosDeMonitor): Record<string, unknown> => ({
  stage: datos.stage,
  name: toMonitorName(datos.name),
  email: datos.email || null,
  phone: datos.phone || null,
  birth_date: datos.birthDate || null,
  notes: datos.notes || null,
});

/** La edición. Es el alta más `active`, que en el alta lo pone la columna. */
export const filaDeEdicion = (
  monitor: DatosDeMonitor & { active: boolean }
): Record<string, unknown> => ({
  ...filaDeAlta(monitor),
  active: monitor.active,
});

/**
 * La ficha de monitor de un coordinador de etapa: se le pasa lista como a los
 * demás, así que necesita la suya. Sin teléfono ni notas, que es lo que había.
 */
export const filaDeCoordinador = (
  usuario: { id: string; name: string; email: string; birthDate?: string },
  stage: MonitorStage
): Record<string, unknown> => ({
  stage,
  name: toMonitorName(usuario.name),
  email: usuario.email || null,
  birth_date: usuario.birthDate || null,
  role: "coordinator",
  profile_id: usuario.id,
});

export { toMonitorName } from "../utils/monitors";
