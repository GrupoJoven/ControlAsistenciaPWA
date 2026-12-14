/**
 * Los monitores: la tabla `monitors`.
 *
 * Este módulo es el **único** del cliente que la toca. Antes eran nueve
 * escrituras repartidas por `App.tsx` -- alta, edición, baja, los dos caminos
 * de la foto, vincular con el perfil, marcar la ficha como coordinador
 * (actualizar o insertar) y quitarle el rol -- y una lectura en `loaders.ts`.
 *
 * Un monitor **no es un perfil de la app** (ver GLOSSARY.md): vive aquí y
 * puede no tener cuenta. Si la tiene, `profile_id` la señala, y es lo que le
 * permite conservar su historial cuando se le da acceso.
 *
 * El mapeo está en `monitoresMapeo.ts`, que no importa nada y por eso se
 * prueba; ahí se cuenta por qué estaba tres veces y en qué discrepaban.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario. Devuelve `Resultado`, y aquí eso importa más que en los
 *   otros módulos: dos de estas escrituras pasan de refilón al cambiar un
 *   coordinador y hoy avisan con `console.warn` y no con `alert`, porque no
 *   deben interrumpir. Quien llama decide si eso se grita o se susurra.
 * - mirar si hay conexión. La puerta está en App.
 * - subir la foto al Storage. Eso es del bucket `media`; aquí solo se guarda
 *   la ruta, igual que en el censo. Lo único que le pide a `fotos.ts` es
 *   vaciar la carpeta **antes** de borrar la ficha, por el mismo motivo que
 *   en el censo; está contado en `borrarMonitor`.
 * - crear el usuario de la app. Eso es una edge function; este módulo solo
 *   apunta la ficha al perfil que se haya creado.
 * - escribir en `monitor_attendance`. Esa tabla tiene su dueño, el libro de
 *   asistencia.
 */

import { supabase } from "../lib/supabaseClient";
import { borrarFotos, urlDeFoto } from "./fotos";
import { getOfflineData, saveOfflineData } from "../utils/offlineStorage";
import type { Monitor } from "../utils/monitors";
import type { MonitorStage } from "../utils/stages";
import { bien, mal, type Resultado } from "./resultado";
import {
  COLUMNAS,
  deEtapasDeMonitores,
  filaAMonitor,
  filaDeAlta,
  filaDeCoordinador,
  filaDeEdicion,
  rutaDeFoto,
  toMonitorName,
} from "./monitoresMapeo";
import type { DatosDeMonitor, FilaDeMonitor } from "./monitoresMapeo";

export {
  COLUMNAS,
  filaAMonitor,
  filaDeAlta,
  filaDeCoordinador,
  filaDeEdicion,
} from "./monitoresMapeo";
export type { DatosDeMonitor, FilaDeMonitor } from "./monitoresMapeo";


// ---------------------------------------------------------------------------
// Leer
// ---------------------------------------------------------------------------

/**
 * Todos los monitores que la RLS deje ver: a un coordinador de comunión, los
 * de comunión; al general, los cuatro; a un catequista, ninguno.
 *
 * Si Supabase no contesta se devuelve la última copia guardada. La caché
 * guarda la **ruta** de la foto y no la URL firmada, porque esa caduca.
 *
 * Era `loaders.loadMonitors`.
 */
export const leerMonitores = async (): Promise<Monitor[]> => {
  try {
    const { data, error } = await supabase
      .from("monitors")
      .select(COLUMNAS)
      .order("name", { ascending: true });

    if (error) throw error;

    const monitores = await Promise.all(
      (data ?? []).map(async (fila: any) => ({
        ...filaAMonitor(fila as FilaDeMonitor),
        photo: await urlDeFoto(rutaDeFoto(fila as FilaDeMonitor)),
      }))
    );

    await saveOfflineData(
      "monitors",
      monitores.map((monitor) => ({ ...monitor, photo: "" }))
    );

    return monitores;
  } catch (error) {
    console.warn(
      "No se pudieron cargar los monitores desde Supabase, intentando offline",
      error
    );

    const guardado = await getOfflineData<Monitor[]>("monitors");

    return deEtapasDeMonitores(guardado?.data ?? []);
  }
};


// ---------------------------------------------------------------------------
// Escribir
// ---------------------------------------------------------------------------

/**
 * Alta de un monitor. La fila se relee, así que el monitor que vuelve trae ya
 * el nombre en mayúsculas que ha puesto el trigger.
 */
export const crearMonitor = async (
  datos: DatosDeMonitor
): Promise<Resultado<Monitor>> => {
  const { data, error } = await supabase
    .from("monitors")
    .insert(filaDeAlta(datos))
    .select(COLUMNAS)
    .single();

  if (error) return mal("Error al añadir el monitor: " + error.message);

  return bien(filaAMonitor(data as FilaDeMonitor));
};

/**
 * Edición. **No se relee la fila**, que es como estaba: se devuelve el nombre
 * que se ha escrito para que quien llama parchee su estado con ese mismo valor
 * en vez de volver a calcularlo.
 */
export const actualizarMonitor = async (
  monitor: Monitor
): Promise<Resultado<{ name: string }>> => {
  const fila = filaDeEdicion(monitor);

  const { error } = await supabase
    .from("monitors")
    .update(fila)
    .eq("id", monitor.id);

  if (error) return mal("Error al guardar el monitor: " + error.message);

  return bien({ name: fila.name as string });
};

/**
 * Dar de baja a un monitor: primero su carpeta de fotos y después su ficha.
 *
 * **El orden importa y no es el natural**, por lo mismo que en `borrarAlumno`,
 * donde está contado entero: la política del bucket pregunta por la ficha con
 * un EXISTS, así que en cuanto la fila se va, la foto solo la alcanza la clave
 * de servicio. Y un fallo con las fotos tampoco aborta la baja. Lo fija una
 * prueba, porque mirando la función no se ve que el orden sea obligatorio.
 *
 * Hasta este cambio la foto de un monitor se quedaba en el bucket para
 * siempre: era uno de los dos huecos que quedaban apuntados en el ADR-0001.
 */
export const borrarMonitor = async (id: string): Promise<Resultado<string>> => {
  const fotos = await borrarFotos("monitor", id);

  if (!fotos.ok) {
    console.error(`No se pudieron borrar las fotos de ${id}: ${fotos.error}`);
  }

  const { error } = await supabase.from("monitors").delete().eq("id", id);

  if (error) return mal("Error al eliminar el monitor: " + error.message);

  return bien(id);
};

/**
 * La ruta de la foto de un monitor, o `null` para quitarla. Subir el fichero
 * al Storage y borrarlo es de quien tenga el fichero; esto solo guarda la
 * ruta, igual que `guardarFotoDeAlumno`.
 */
export const guardarFotoDeMonitor = async (
  id: string,
  ruta: string | null
): Promise<Resultado<string | null>> => {
  const { error } = await supabase
    .from("monitors")
    .update({ photo_path: ruta })
    .eq("id", id);

  if (error) {
    return mal(
      ruta === null
        ? "Error al quitar la foto: " + error.message
        : "Imagen subida, pero no se pudo guardar en la ficha: " + error.message
    );
  }

  return bien(ruta);
};

/**
 * Apunta la ficha de monitor al perfil que acaba de tener acceso. El correo se
 * guarda también porque es el que se ha usado para crear la cuenta, y así la
 * ficha y el perfil no se separan.
 */
export const vincularConPerfil = async (
  id: string,
  profileId: string,
  email: string
): Promise<Resultado<{ profileId: string; email: string }>> => {
  const { error } = await supabase
    .from("monitors")
    .update({ profile_id: profileId, email })
    .eq("id", id);

  if (error) {
    return mal(
      "El usuario existe, pero no se ha podido vincular con la ficha del monitor: " +
        error.message +
        "\n\nVuelve a intentarlo con el mismo correo: se reconocerá el usuario ya creado."
    );
  }

  return bien({ profileId, email });
};

/**
 * Marca una ficha que ya existe como la del coordinador de una etapa. Se
 * reutiliza la que tuviera de antes, cuando era monitor, para que no pierda su
 * historial.
 */
export const marcarFichaDeCoordinador = async (
  id: string,
  stage: MonitorStage
): Promise<Resultado<{ stage: MonitorStage }>> => {
  const { error } = await supabase
    .from("monitors")
    .update({ role: "coordinator", stage, active: true })
    .eq("id", id);

  if (error) {
    return mal(
      "No se pudo marcar la ficha de monitor del coordinador: " + error.message
    );
  }

  return bien({ stage });
};

/** Crea la ficha del coordinador de una etapa, cuando no tenía ninguna. */
export const crearFichaDeCoordinador = async (
  usuario: { id: string; name: string; email: string; birthDate?: string },
  stage: MonitorStage
): Promise<Resultado<Monitor>> => {
  const { data, error } = await supabase
    .from("monitors")
    .insert(filaDeCoordinador(usuario, stage))
    .select(COLUMNAS)
    .single();

  if (error) {
    return mal(
      "No se pudo crear la ficha de monitor del coordinador: " + error.message
    );
  }

  return bien(filaAMonitor(data as FilaDeMonitor));
};

/**
 * Le quita el rol de coordinador a una ficha, dejándola como monitor.
 *
 * Con `desactivar` además la da de baja (`active = false`), sin borrarla: es
 * para quien vuelve a ser catequista de sus grupos, que no es monitor de la
 * etapa y no debe salir en su lista, pero conserva el historial por si vuelve.
 */
export const quitarRolDeCoordinador = async (
  id: string,
  desactivar = false
): Promise<Resultado<string>> => {
  const { error } = await supabase
    .from("monitors")
    .update(desactivar ? { role: "monitor", active: false } : { role: "monitor" })
    .eq("id", id);

  if (error) {
    return mal(
      "No se pudo quitar el rol de coordinador de la ficha de monitor: " +
        error.message
    );
  }

  return bien(id);
};

export { toMonitorName };
