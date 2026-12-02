/**
 * Los informes mensuales: la forma de la fila y las frases de la pantalla.
 *
 * Este fichero no importa nada que hable con Supabase, y por eso se prueba.
 * `informes.ts`, que es el dueño de la tabla, sí, y no se puede cargar en una
 * prueba.
 *
 * Las **dos reglas** del informe --qué guardado no es un informe, y con qué
 * etapa se guarda-- no están aquí: las comparte con la edge function y viven
 * en `supabase/functions/_shared/informe.ts`, reexportadas en
 * `src/domain/informe.ts`. Ver docs/adr/0001.
 *
 * Aquí queda lo que es solo del cliente: el tipo de la fila, la frase que se
 * le enseña al usuario cuando la generación falla, y la regla de que el id de
 * grupo solo acompaña a los informes de grupo.
 *
 * ## Qué es un informe mensual
 *
 * Una fila de `monthly_reports` con el texto que ha escrito la IA para un mes,
 * un alcance y un tipo. Lo escribe `generate-monthly-report` con la clave de
 * servicio: **el cliente solo lee la tabla**, no tiene política de escritura.
 * Hay como mucho uno por combinación -- la clave única es
 * `(scope, scope_id, month, stage, report_type)` --, y eso es lo que bloquea
 * el botón: una vez generado el del mes, no se vuelve a pedir.
 *
 * Quién puede leer cuál lo deciden dos políticas de SELECT: un catequista, las
 * de los grupos a los que está vinculado; un coordinador, las de su etapa (o
 * todas, si es global). Es el ADR-0001: aquí no se filtra por permiso.
 */

import type { DetalleDelError } from "./erroresDeFuncion";
import type { AlcanceDelInforme, EtapaDelInforme } from "../domain/informe";

/** Los dos informes que se pueden pedir: de los niños o del equipo. */
export type TipoDeInforme = "students" | "catechists";

/** Una fila de `monthly_reports`, tal y como la devuelve la consulta. */
export interface FilaDeInforme {
  id: string;
  scope: AlcanceDelInforme;
  scope_id: string | null;
  stage: EtapaDelInforme;
  month: string;
  report_type: TipoDeInforme;
  generated_by: string;
  generated_at: string;
  payload: any;
}

/** Qué informe se busca o se pide. El mes es `YYYY-MM`. */
export interface QueInforme {
  alcance: AlcanceDelInforme;
  grupoId: string | null;
  mes: string;
  tipo: TipoDeInforme;
}

/**
 * El id de grupo solo acompaña a los informes de grupo.
 *
 * La función responde 400 si llega un `scopeId` con un alcance que no es de
 * grupo, y la consulta tiene que preguntar por `scope_id IS NULL` en ese caso
 * o no encontraría la fila. La pantalla lo resolvía con un ternario en cada
 * uno de los dos sitios; aquí se dice una vez.
 *
 * Un id vacío --que es lo que tiene la pantalla al arrancar sin grupo activo--
 * cuenta como que no hay.
 */
export const grupoDelAlcance = (
  alcance: AlcanceDelInforme,
  grupoId: string | null | undefined
): string | null => (alcance === "group" ? (grupoId || null) : null);

/** Lo que se enseña cuando no se sabe por qué ha fallado la generación. */
export const MOTIVO_GENERICO =
  "No se pudo generar el informe. Vuelve a intentarlo en unos minutos.";

/** Y cuando la IA ha contestado, pero lo que ha dicho no es un informe. */
export const MOTIVO_SIN_INFORME =
  "La IA no ha devuelto un informe válido. Vuelve a intentarlo en unos minutos.";

/**
 * Por qué no se ha generado el informe, para enseñárselo al usuario.
 *
 * `generate-monthly-report` es la única función del proyecto que manda un
 * `detail` además del `error`: el `finishReason` de Gemini, el trozo de
 * respuesta que no se pudo parsear, el mensaje de la consulta que falló. La
 * pantalla lo enseñaba debajo del motivo y lo sigue enseñando.
 *
 * Esto era `readInvokeErrorMessage`, dentro de `Reports.tsx`, y era el tercer
 * sitio del proyecto que se peleaba con el cuerpo de la respuesta de un
 * `invoke`. Leía con `context.json()` **sin clonar**, de modo que se gastaba
 * el cuerpo: si alguien lo hubiera querido mirar después, se lo habría
 * encontrado vacío. Ahora lo lee `detalleDelError`, que clona.
 */
export const motivoDelInforme = (detalle: DetalleDelError): string => {
  if (!detalle.razon) return MOTIVO_GENERICO;

  return detalle.detalle
    ? `${detalle.razon}\n\nDetalle técnico: ${detalle.detalle}`
    : detalle.razon;
};
