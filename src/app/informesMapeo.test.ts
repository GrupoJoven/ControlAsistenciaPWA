/**
 * Las frases del informe, comprobadas contra la copia que había.
 *
 * `comoReadInvokeErrorMessage` es copia **literal** de lo que tenía
 * `Reports.tsx`, incluido el `context.json()` sin clonar. La prueba es que lo
 * que hay ahora dice exactamente lo mismo, y que además deja el cuerpo sin
 * gastar.
 *
 * Mutado: si se le cae el `\n\nDetalle técnico:`, si enseña el detalle sin
 * razón, si cambia alguna de las dos frases genéricas, o si `grupoDelAlcance`
 * deja pasar un id con un alcance que no es de grupo, alguna de estas falla.
 */

import { describe, expect, it } from "vitest";
import { detalleDelError } from "./erroresDeFuncion";
import {
  MOTIVO_GENERICO,
  MOTIVO_SIN_INFORME,
  grupoDelAlcance,
  motivoDelInforme,
} from "./informesMapeo";


/** `Reports.tsx`, literal: `context.json()`, sin clonar. */
const comoReadInvokeErrorMessage = async (error: any): Promise<string> => {
  try {
    const context = error?.context;
    const body = typeof context?.json === "function" ? await context.json() : null;
    const message = typeof body?.error === "string" ? body.error : "";
    const detail = typeof body?.detail === "string" ? body.detail : "";
    if (message) return detail ? `${message}\n\nDetalle técnico: ${detail}` : message;
  } catch {
    // Cuerpo ilegible (o ya consumido): nos quedamos con el mensaje genérico.
  }
  return "No se pudo generar el informe. Vuelve a intentarlo en unos minutos.";
};

const conCuerpo = (cuerpo: string, status = 500) => ({
  context: new Response(cuerpo, { status }),
});

/** Lo mismo que hace `informes.ts` al recibir el error de un `invoke`. */
const motivo = async (error: unknown): Promise<string> =>
  motivoDelInforme(await detalleDelError(error));


describe("por qué no se ha generado el informe", () => {
  it("la razón y su detalle técnico, en dos párrafos", async () => {
    const error = conCuerpo(
      JSON.stringify({
        error: "No se pudo parsear la respuesta de la IA.",
        detail: "finishReason: MAX_TOKENS",
      })
    );

    expect(await motivo(error)).toBe(
      "No se pudo parsear la respuesta de la IA.\n\nDetalle técnico: finishReason: MAX_TOKENS"
    );

    expect(await motivo(error)).toBe(await comoReadInvokeErrorMessage(error));
  });

  it("la razón sola, si la función no manda detalle", async () => {
    const error = conCuerpo(
      JSON.stringify({ error: "Los informes son de la catequesis." }),
      403
    );

    expect(await motivo(error)).toBe("Los informes son de la catequesis.");
    expect(await motivo(error)).toBe(await comoReadInvokeErrorMessage(error));
  });

  it("y la frase genérica cuando no hay razón que enseñar", async () => {
    const sinRazon = [
      conCuerpo(JSON.stringify({ detail: "solo el detalle" })),
      conCuerpo(JSON.stringify({ error: "" })),
      conCuerpo(JSON.stringify({ error: 7 })),
      conCuerpo("502 Bad Gateway"),
      conCuerpo(""),
    ];

    for (const error of sinRazon) {
      expect(await motivo(error)).toBe(MOTIVO_GENERICO);
    }

    expect(MOTIVO_GENERICO).toBe(
      "No se pudo generar el informe. Vuelve a intentarlo en unos minutos."
    );
  });

  it("ni un error sin respuesta dentro dice nada más", async () => {
    expect(await motivo(new Error("se cayó la red"))).toBe(MOTIVO_GENERICO);
    expect(await motivo(null)).toBe(MOTIVO_GENERICO);
  });

  it("deja el cuerpo sin gastar, que es lo que la copia vieja no hacía", async () => {
    const crudo = JSON.stringify({ error: "vaya", detail: "lo tecnico" });

    const mio = conCuerpo(crudo);
    await motivo(mio);
    expect(await mio.context.text()).toBe(crudo);

    // La copia vieja lo consumía: el segundo lector se lo encontraba gastado.
    const viejo = conCuerpo(crudo);
    await comoReadInvokeErrorMessage(viejo);
    await expect(viejo.context.json()).rejects.toThrow();
  });

  it("la otra frase, la de cuando la IA contesta algo que no es informe", () => {
    expect(MOTIVO_SIN_INFORME).toBe(
      "La IA no ha devuelto un informe válido. Vuelve a intentarlo en unos minutos."
    );
  });
});


describe("el id de grupo de un informe", () => {
  it("acompaña al informe de grupo", () => {
    expect(grupoDelAlcance("group", "g1")).toBe("g1");
  });

  it("y no a los otros dos, que preguntan por scope_id nulo", () => {
    expect(grupoDelAlcance("all_students", "g1")).toBeNull();
    expect(grupoDelAlcance("all_catechists", "g1")).toBeNull();
  });

  it("un id vacío cuenta como que no hay", () => {
    // Es lo que tiene la pantalla al arrancar un catequista sin grupo activo.
    expect(grupoDelAlcance("group", "")).toBeNull();
    expect(grupoDelAlcance("group", null)).toBeNull();
    expect(grupoDelAlcance("group", undefined)).toBeNull();
  });
});
