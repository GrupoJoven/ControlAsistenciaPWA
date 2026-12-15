/**
 * Los avisos push: la edge function `send-push-notifications`.
 *
 * Este módulo es el **único** del cliente que la llama. Antes eran cinco
 * llamadas en dos ficheros que no se conocían: cuatro en `IncidentsManager`
 * (dos al apuntar una incidencia y dos al borrarla) y una en `App.tsx`
 * (`avisarDelEvento`, de la agenda). Las cinco repetían lo mismo: montar el
 * cuerpo, mandarlo, mirar si volvió error y pelearse con el cuerpo de la
 * respuesta para saber por qué.
 *
 * No es una tabla, así que esto no es el ADR-0002 del todo. Es la otra mitad
 * de la misma regla, la que ya estaba escrita en `duenosDeTablas.test.ts`
 * desde que el equipo se quedó con sus tres funciones: **una edge function,
 * un dueño**. Era la única que no lo tenía.
 *
 * El motivo de verdad por el que una llamada falla lo saca
 * `erroresDeFuncion.ts`, que no es de nadie en particular porque lo usan este
 * módulo y `equipo.ts`.
 *
 * ## Lo que este módulo NO decide
 *
 * **A quién se avisa y con qué palabras.** Eso es de quien tiene el asunto
 * entre manos, y son dos reglas distintas que no se parecen:
 *
 * - de una incidencia, `avisosDeAlta` y `avisosDeBaja` en
 *   `incidenciasMapeo.ts`: los catequistas del grupo con una redacción y los
 *   coordinadores de fuera con otra;
 * - de un evento, `destinatariosDelAviso` en `agendaMapeo.ts`: los invitados
 *   si es específico, y si no, la etapa y el curso, que los resuelve la
 *   propia función en el servidor.
 *
 * Las dos acaban en un `Aviso`, que es lo único que este módulo sabe.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario de que el aviso no salió: devuelve `Resultado`. Los
 *   tres sitios lo registran en la consola y siguen, porque un push que no
 *   sale no puede deshacer la incidencia que ya está guardada.
 * - reintentar. No lo hacía nadie y sigue sin hacerlo.
 * - mirar si hay conexión.
 */

import { supabase } from "../lib/supabaseClient";
import { bien, mal, type Resultado } from "./resultado";
import { motivoDelFallo } from "./erroresDeFuncion";

const FUNCION = "send-push-notifications";

/**
 * Un push tal y como lo espera la función.
 *
 * El destino es una de dos cosas, y no las dos: una lista de usuarios, o una
 * etapa y un curso, que la función convierte en usuarios en el servidor. Lo
 * segundo solo lo usa la agenda, y en un evento de varias etapas lleva además
 * `targets`, todas ellas (ver `destinatariosDelAviso`).
 */
export type Aviso = {
  title: string;
  body: string;
  url: string;
} & (
  | { userIds: readonly string[] }
  | {
      stage: string;
      grade: string | number;
      targets?: readonly { stage: string; grade: string | number }[];
    }
);

/**
 * Mandar los avisos, todos a la vez.
 *
 * Devuelve cuántos salieron. Si la lista viene vacía no se llama a nada y
 * salen cero, que es lo que querían decir los `if (recipients.length > 0)`
 * que había antes de cada llamada.
 *
 * Uno que falle no para a los demás: era `Promise.allSettled` y sigue
 * siéndolo. Si alguno falla, el `Resultado` viene mal y el motivo dice
 * cuántos y por qué, con la razón que da la función y no el "non-2xx status
 * code" que no dice nada.
 */
export const avisar = async (
  avisos: readonly Aviso[]
): Promise<Resultado<number>> => {
  if (avisos.length === 0) return bien(0);

  const idas = await Promise.allSettled(
    avisos.map((aviso) =>
      supabase.functions.invoke(FUNCION, { body: aviso })
    )
  );

  const motivos: string[] = [];

  for (let i = 0; i < idas.length; i++) {
    const ida = idas[i];
    const prefijo = avisos[i].title;

    if (ida.status === "rejected") {
      motivos.push(`${prefijo}: ${String(ida.reason)}`);
      continue;
    }

    if (ida.value?.error) {
      motivos.push(await motivoDelFallo(prefijo, ida.value.error));
    }
  }

  if (motivos.length === 0) return bien(avisos.length);

  return mal(
    `No salieron ${motivos.length} de ${avisos.length} avisos. ` +
      motivos.join(" | ")
  );
};
