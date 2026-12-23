/**
 * Los calendarios: los días lectivos de catequesis (`class_days`) y los días
 * de actividad de los monitores (`monitor_activity_days`).
 *
 * Este módulo es el **único** del cliente que toca las dos tablas. Antes eran
 * dos lectores en `loaders.ts` -- la misma función copiada -- y una escritura
 * en `App.tsx` que elegía la tabla con una variable:
 *
 *     const table = monitorStage ? "monitor_activity_days" : "class_days";
 *     await supabase.from(table).insert({ stage, date });
 *
 * Que el nombre fuera una variable es lo que hacía que no apareciera en
 * ninguna búsqueda de `.from("class_days")`, ni en la prueba de dueños. Ahora
 * esa prueba vigila también la forma: un `.from()` con el nombre en una
 * variable solo puede estar en un módulo que sea dueño de tablas.
 *
 * El reparto por etapa está en `calendariosMapeo.ts` (`calendarioDe`), así que
 * quien llama no tiene que preguntar si una etapa es de monitores.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario: devuelve `Resultado` y de eso se encarga App.
 * - mirar si hay conexión: la puerta está en App; el texto de ese aviso sale
 *   del descriptor (`queSeIntenta`).
 * - decidir quién puede modificar qué calendario. Eso es RLS: las dos tablas
 *   comprueban `can_access_stage`.
 */

import { supabase } from "../lib/supabaseClient";
import { getOfflineData, saveOfflineData } from "../utils/offlineStorage";
import type { Stage } from "../utils/stages";
import type { StageCalendars } from "../utils/calendars";
import { bien, mal, type Resultado } from "./resultado";
import {
  CALENDARIO_DE_ACTIVIDADES,
  CALENDARIO_LECTIVO,
  COLUMNAS_DE_CALENDARIO,
  calendarioDe,
  diasDeCacheAntigua,
  diasPorEtapa,
  diasTrasAlternar,
  filaDeCalendario,
  filaQueSeInserta,
} from "./calendariosMapeo";
import type { Calendario, FilaDeCalendario } from "./calendariosMapeo";

export {
  CALENDARIOS,
  CALENDARIO_DE_ACTIVIDADES,
  CALENDARIO_LECTIVO,
  calendarioDe,
} from "./calendariosMapeo";
export type { Calendario } from "./calendariosMapeo";


/**
 * Un calendario, por etapas. Si Supabase no contesta se devuelve la última
 * copia guardada, que es lo que permite abrir la app sin conexión.
 */
const leerCalendario = async (
  calendario: Calendario
): Promise<Record<string, string[]>> => {
  try {
    const { data, error } = await supabase
      .from(calendario.tabla)
      .select(COLUMNAS_DE_CALENDARIO)
      .order("date", { ascending: true });

    if (error) throw error;

    const filas = (data ?? []).map((fila) => filaDeCalendario(fila as any));

    await saveOfflineData(calendario.claveDeCache, filas);

    return diasPorEtapa(calendario, filas);
  } catch (error) {
    console.warn(
      `No se pudo cargar ${calendario.tabla} desde Supabase, intentando offline`,
      error
    );

    const guardado = await getOfflineData<FilaDeCalendario[] | string[]>(
      calendario.claveDeCache
    );
    // Sin copia no se devuelve un calendario vacío, que daría porcentajes falsos.
    if (!guardado) throw error;

    const datos = guardado.data;

    return (
      diasDeCacheAntigua(calendario, datos) ??
      diasPorEtapa(calendario, datos as FilaDeCalendario[])
    );
  }
};

/**
 * Los cuatro calendarios, que es como los quiere la app: `StageCalendars`,
 * una lista de días por etapa. Antes eran dos estados y un `useMemo` que los
 * juntaba "para que el resto de la app pregunte siempre igual"; ahora vienen
 * juntos de donde salen.
 *
 * **Las dos consultas van por separado, cada una con su propio fallo.** Un
 * catequista recibe cero días de actividad porque la RLS no se los da, y eso
 * no puede llevarse por delante sus días lectivos. Las dos juntas cubren las
 * cuatro etapas, así que el resultado siempre las trae todas.
 */
export const leerCalendarios = async (): Promise<StageCalendars> => {
  const [lectivo, actividades] = await Promise.all([
    leerCalendario(CALENDARIO_LECTIVO),
    leerCalendario(CALENDARIO_DE_ACTIVIDADES),
  ]);

  return { ...lectivo, ...actividades } as StageCalendars;
};

/**
 * Marcar o desmarcar un día en el calendario de una etapa.
 *
 * Se le pasan los días que esa etapa tiene ahora, que es lo que decide si el
 * día se añade o se quita; es lo que hacía App leyendo su propio estado.
 * Devuelve los días de esa etapa después del cambio.
 */
export const alternarDia = async (
  stage: Stage,
  date: string,
  dias: readonly string[]
): Promise<Resultado<string[]>> => {
  const calendario = calendarioDe(stage);
  const cambio = diasTrasAlternar(dias, date);

  if (cambio.anadir) {
    const { error } = await supabase
      .from(calendario.tabla)
      .insert(filaQueSeInserta(stage, date));

    if (error) {
      return mal(`Error al añadir ${calendario.elDia}: ` + error.message);
    }

    return bien(cambio.dias);
  }

  const { error } = await supabase
    .from(calendario.tabla)
    .delete()
    .eq("stage", stage)
    .eq("date", date);

  if (error) {
    return mal(`Error al quitar ${calendario.elDia}: ` + error.message);
  }

  return bien(cambio.dias);
};
