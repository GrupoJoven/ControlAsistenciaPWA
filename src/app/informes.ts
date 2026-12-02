/**
 * Los informes mensuales: la tabla `monthly_reports`.
 *
 * Este módulo es el **único** del cliente que la toca, y el único que invoca
 * `generate-monthly-report`. Antes eran las dos cosas dentro de
 * `Reports.tsx`, que es también la única pantalla que las usa.
 *
 * Y aquí la tabla se parece poco a las anteriores: **el cliente solo la lee**.
 * No hay política de INSERT, UPDATE ni DELETE; la fila la escribe la función
 * con la clave de servicio. Así que de este módulo no sale ninguna escritura:
 * sale una lectura y una petición.
 *
 * El mapeo está en `informesMapeo.ts`, que no importa nada y por eso se
 * prueba; ahí se cuenta qué es un informe mensual y se arman las frases que ve
 * el usuario cuando algo falla.
 *
 * Las dos reglas que esto comparte con la función --qué guardado no es un
 * informe, y con qué etapa se guarda-- viven en
 * `supabase/functions/_shared/informe.ts`, porque las necesitan los dos
 * runtimes. Ver docs/adr/0001.
 *
 * ## La regla que NO está aquí
 *
 * Quién puede leer qué informe, y quién puede pedir que se genere. Lo primero
 * son las dos políticas de SELECT de `monthly_reports`; lo segundo, las
 * comprobaciones de la propia función, que corre con la clave de servicio. Es
 * el ADR-0001. Aquí no se filtra por permiso: la consulta pide lo que pide el
 * formulario y la RLS devuelve lo que toca.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario: devuelve `Resultado`.
 * - mirar si hay conexión: la puerta sigue en la pantalla, que además decide
 *   si lo que ha fallado merece un aviso o un silencio (una lectura que falla
 *   puede ser simplemente la RLS diciendo que ese informe no es tuyo).
 * - calcular nada del informe. Lo escribe la IA en el servidor; aquí se pide y
 *   se lee.
 */

import { supabase } from "../lib/supabaseClient";
import { bien, mal, type Resultado } from "./resultado";
import { detalleDelError } from "./erroresDeFuncion";
import {
  esFalloDeLaIA,
  etapaDelCoordinador,
  etapaDelInforme,
} from "../domain/informe";
import {
  MOTIVO_SIN_INFORME,
  grupoDelAlcance,
  motivoDelInforme,
} from "./informesMapeo";
import type { FilaDeInforme, QueInforme } from "./informesMapeo";

export {
  MOTIVO_GENERICO,
  MOTIVO_SIN_INFORME,
  grupoDelAlcance,
} from "./informesMapeo";
export type { FilaDeInforme, QueInforme, TipoDeInforme } from "./informesMapeo";

/** La función que escribe la fila. Es la única que la escribe. */
const FUNCION = "generate-monthly-report";

/**
 * Lo que hace falta saber de quien pide el informe: su etapa, si tiene.
 *
 * No se le pasa el usuario entero porque esto es lo único que se mira, y
 * porque la regla que lo interpreta es la compartida con la función.
 */
export interface QuienPide {
  role?: string | null;
  stage?: string | null;
}


// ---------------------------------------------------------------------------
// Leer
// ---------------------------------------------------------------------------

/**
 * Lo que hay guardado de un mes, y si sirve.
 *
 * `eraUnFallo` existe porque la pantalla tiene tres estados y no dos: hay
 * informe (y el mes queda bloqueado), hay fila pero lo guardado es un error de
 * la IA (y entonces el mes NO se bloquea, y se explica por qué parecía
 * generado), o no hay nada. El módulo no escribe esos textos; solo dice cuál
 * de los tres casos es.
 */
export interface LecturaDeInforme {
  fila: FilaDeInforme | null;
  eraUnFallo: boolean;
}

/**
 * El informe guardado de un mes, si lo hay.
 *
 * La etapa con la que se busca la calcula el módulo a partir de quien pide:
 * es parte de la clave única de la tabla, y la pantalla la calculaba con otra
 * fórmula que la de la función (ver `_shared/informe.ts`).
 *
 * Un error aquí no es necesariamente un fallo: puede ser la RLS diciendo que
 * ese informe no es de quien pregunta. Por eso vuelve como `Resultado` y es la
 * pantalla la que decide no dar la lata.
 */
export const leerInformeDelMes = async (
  que: QueInforme,
  quien: QuienPide
): Promise<Resultado<LecturaDeInforme>> => {
  const etapa = etapaDelInforme(que.alcance, etapaDelCoordinador(quien));
  const grupoId = grupoDelAlcance(que.alcance, que.grupoId);

  let consulta = supabase
    .from("monthly_reports")
    .select("*")
    .eq("month", que.mes)
    .eq("scope", que.alcance)
    .eq("stage", etapa)
    .eq("report_type", que.tipo);

  consulta = grupoId
    ? consulta.eq("scope_id", grupoId)
    : consulta.is("scope_id", null);

  const { data, error } = await consulta.maybeSingle();

  if (error) return mal(error.message || "No se pudo consultar el informe del mes.");

  const fila = (data ?? null) as FilaDeInforme | null;

  if (!fila) return bien({ fila: null, eraUnFallo: false });

  // Lo guardado es un fallo de la IA, no un informe: no bloquea el mes.
  if (esFalloDeLaIA(fila.payload)) return bien({ fila: null, eraUnFallo: true });

  return bien({ fila, eraUnFallo: false });
};


// ---------------------------------------------------------------------------
// Pedir
// ---------------------------------------------------------------------------

/**
 * Pedir el informe del mes a la IA.
 *
 * Devuelve el `payload` que ha escrito, que es lo que la pantalla enseña
 * mientras recarga la fila de verdad. Si viene mal, el motivo es el que da la
 * función -- con su detalle técnico, que es la única del proyecto que lo manda
 * -- y no el "non-2xx status code" que no dice nada.
 *
 * Que la IA conteste no quiere decir que haya informe: si lo que ha devuelto
 * es un error disfrazado de informe, esto también viene mal. La pantalla hacía
 * esa comprobación aparte, con el mismo texto, y hacía lo mismo en los dos
 * casos.
 *
 * Lo que la función guarda, lo guarda ella: aquí no se escribe la tabla.
 */
export const generarInforme = async (
  que: QueInforme
): Promise<Resultado<any>> => {
  const { data, error } = await supabase.functions.invoke(FUNCION, {
    body: {
      reportType: que.tipo,
      scope: que.alcance,
      scopeId: grupoDelAlcance(que.alcance, que.grupoId),
    },
  });

  if (error) return mal(motivoDelInforme(await detalleDelError(error)));

  // La función devuelve { payload, ... } o directamente el payload.
  const payload = (data as any)?.payload ?? data;

  if (esFalloDeLaIA(payload)) return mal(MOTIVO_SIN_INFORME);

  return bien(payload);
};
