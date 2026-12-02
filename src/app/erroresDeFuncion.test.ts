/**
 * El motivo de verdad por el que ha fallado una edge function, comprobado
 * contra lo que había.
 *
 * `comoErrorDeAddUser` y `comoErrorDeLosOtros` son copias **literales** de
 * los dos modos en que App.tsx leía el cuerpo del error: uno con `.text()` y
 * sin clonar, el otro con `.clone().json()` y el campo `error`. La prueba es
 * que lo que hay ahora dice lo que decían los dos.
 *
 * Estas pruebas vivían en `equipoMapeo.test.ts` y se han venido con la
 * función cuando dejó de ser del equipo.
 *
 * Mutado: si `detalleDelError` lee el cuerpo sin clonar, o si `mensajeDeError`
 * cambia el orden de sus tres casos, alguna de estas falla.
 */

import { describe, expect, it } from "vitest";
import { detalleDelError, mensajeDeError } from "./erroresDeFuncion";


/** App.tsx, `addUser`: el cuerpo del error, con `.text()` y sin clonar. */
const comoErrorDeAddUser = async (resError: any): Promise<string> => {
  let extra = "";

  if (resError?.context instanceof Response) {
    try {
      const txt = await resError.context.text();
      extra = txt ? ` | body: ${txt}` : "";
    } catch (e) {
      extra = ` | (no pude leer body: ${String(e)})`;
    }
  }

  return extra;
};

/** App.tsx, los otros dos: con `.clone().json()` y el campo `error`. */
const comoErrorDeLosOtros = async (resError: any): Promise<string> => {
  let extra = "";

  if (resError?.context instanceof Response) {
    try {
      const body = await resError.context.clone().json();
      extra = body?.error ? `: ${body.error}` : "";
    } catch {
      extra = "";
    }
  }

  return extra;
};


describe("el error de una edge function", () => {
  const conCuerpo = (cuerpo: string, status = 400) => ({
    context: new Response(cuerpo, { status }),
  });

  it("saca la razón del JSON, como hacían dos de los tres sitios", async () => {
    const error = conCuerpo(JSON.stringify({ error: "Prohibido: solo coordinator" }));

    const detalle = await detalleDelError(error);

    expect(detalle.razon).toBe("Prohibido: solo coordinator");
    expect(`: ${detalle.razon}`).toBe(await comoErrorDeLosOtros(error));
  });

  it("y el cuerpo entero, como hacía el tercero", async () => {
    const crudo = JSON.stringify({ error: "Faltan email/password/name" });
    const error = conCuerpo(crudo);

    const detalle = await detalleDelError(error);

    expect(detalle.texto).toBe(crudo);
    expect(` | body: ${detalle.texto}`).toBe(await comoErrorDeAddUser(error));
  });

  it("lee el cuerpo clonado, así que el de al lado sigue pudiendo leerlo", async () => {
    // Esto es lo que se rompía: `addUser` leía con `.text()` sin clonar, y un
    // segundo lector se encontraba el cuerpo gastado.
    const error = conCuerpo(JSON.stringify({ error: "vaya" }));

    await detalleDelError(error);

    expect(await error.context.text()).toBe(JSON.stringify({ error: "vaya" }));
  });

  it("un cuerpo que no es JSON deja texto y no razón", async () => {
    const detalle = await detalleDelError(conCuerpo("502 Bad Gateway"));

    expect(detalle.texto).toBe("502 Bad Gateway");
    expect(detalle.razon).toBeNull();
    expect(detalle.fallo).toBeNull();
  });

  it("un JSON sin campo `error` deja texto y no razón", async () => {
    const detalle = await detalleDelError(conCuerpo(JSON.stringify({ ok: false })));

    expect(detalle.razon).toBeNull();
    expect(detalle.texto).toBe(JSON.stringify({ ok: false }));
  });

  it("un cuerpo vacío no deja nada", async () => {
    const detalle = await detalleDelError(conCuerpo(""));

    expect(detalle).toEqual({ texto: null, razon: null, detalle: null, fallo: null });
  });

  it("un cuerpo que revienta al leerse deja dicho por qué", async () => {
    const roto = new Response(
      new ReadableStream({
        start(control) {
          control.error(new Error("conexión cortada"));
        },
      })
    );

    const detalle = await detalleDelError({ context: roto });

    expect(detalle.texto).toBeNull();
    expect(detalle.razon).toBeNull();
    expect(detalle.fallo).toContain("conexión cortada");
  });

  it("un error que no trae respuesta no deja nada", async () => {
    expect(await detalleDelError(new Error("sin contexto"))).toEqual({
      texto: null,
      razon: null,
      detalle: null,
      fallo: null,
    });

    expect(await detalleDelError(null)).toEqual({
      texto: null,
      razon: null,
      detalle: null,
      fallo: null,
    });
  });
});


describe("el aviso cuando falla una edge function", () => {
  const conCuerpo = (cuerpo: string) => ({ context: new Response(cuerpo, { status: 400 }) });

  it("dice la razón que da la función", async () => {
    const detalle = await detalleDelError(
      conCuerpo(JSON.stringify({ error: "Prohibido: solo coordinator" }))
    );

    expect(mensajeDeError("Error al crear el coordinador", detalle)).toBe(
      "Error al crear el coordinador: Prohibido: solo coordinator"
    );
  });

  it("si el cuerpo no era JSON, lo pone entero", async () => {
    const detalle = await detalleDelError(conCuerpo("502 Bad Gateway"));

    expect(mensajeDeError("Error creando catequista", detalle)).toBe(
      "Error creando catequista | body: 502 Bad Gateway"
    );
  });

  it("si no se pudo leer, dice por qué", () => {
    expect(
      mensajeDeError("Error creando catequista", {
        texto: null,
        razon: null,
        detalle: null,
        fallo: "Error: conexión cortada",
      })
    ).toBe("Error creando catequista | (no pude leer body: Error: conexión cortada)");
  });

  it("sin nada que añadir, solo el prefijo", () => {
    expect(
      mensajeDeError("Error eliminando catequista", {
        texto: null,
        razon: null,
        detalle: null,
        fallo: null,
      })
    ).toBe("Error eliminando catequista");
  });

  it("la razón gana al cuerpo entero", async () => {
    // Las dos están, porque un JSON con `error` deja texto y razón. El aviso
    // enseña la legible, que es lo que hacían dos de los tres sitios.
    const detalle = await detalleDelError(conCuerpo(JSON.stringify({ error: "vaya" })));

    expect(detalle.texto).not.toBeNull();
    expect(mensajeDeError("X", detalle)).toBe("X: vaya");
  });
});


describe("el detalle técnico, que solo manda el informe", () => {
  const conCuerpo = (cuerpo: string) => ({ context: new Response(cuerpo, { status: 500 }) });

  it("sale del campo `detail`, junto a la razón", async () => {
    const detalle = await detalleDelError(
      conCuerpo(
        JSON.stringify({
          error: "No se pudo generar el informe.",
          detail: "finishReason: MAX_TOKENS",
        })
      )
    );

    expect(detalle.razon).toBe("No se pudo generar el informe.");
    expect(detalle.detalle).toBe("finishReason: MAX_TOKENS");
  });

  it("y no está si la función no lo manda, que son las otras cuatro", async () => {
    const detalle = await detalleDelError(
      conCuerpo(JSON.stringify({ error: "Prohibido: solo coordinator" }))
    );

    expect(detalle.razon).toBe("Prohibido: solo coordinator");
    expect(detalle.detalle).toBeNull();
  });

  it("ni si viene vacío o no es texto", async () => {
    expect((await detalleDelError(conCuerpo(JSON.stringify({ detail: "" })))).detalle).toBeNull();
    expect((await detalleDelError(conCuerpo(JSON.stringify({ detail: 7 })))).detalle).toBeNull();
  });

  it("no cambia el aviso de los que no lo enseñan", async () => {
    // El equipo y los avisos no lo mostraban, así que `mensajeDeError` sigue
    // diciendo exactamente lo mismo aunque el cuerpo traiga `detail`.
    const detalle = await detalleDelError(
      conCuerpo(JSON.stringify({ error: "vaya", detail: "lo tecnico" }))
    );

    expect(mensajeDeError("X", detalle)).toBe("X: vaya");
  });
});
