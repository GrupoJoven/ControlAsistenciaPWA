/**
 * Las dos reglas del informe, comprobadas contra las copias que había.
 *
 * `comoFalloViejo` es copia **literal** de `isFailedReportPayload`, que estaba
 * igual en `Reports.tsx` y en `generate-monthly-report`.
 * `comoEtapaDeLaPantalla` y `comoEtapaDeLaFuncion` son las dos fórmulas de la
 * etapa, que **no** eran iguales: están las dos aquí para que la diferencia
 * quede por escrito y para que se vea cuál se ha quedado.
 *
 * Mutado: si `esFalloDeLaIA` deja de mirar el `summary` vacío, si se le cae
 * una de las dos marcas de Gemini, si `etapaDelCoordinador` deja pasar a un
 * catequista con etapa o al coordinador global, o si `etapaDelInforme` deja de
 * forzar `all` en los informes de grupo, alguna de estas falla.
 */

import { describe, expect, it } from "vitest";
import {
  esFalloDeLaIA,
  etapaDelCoordinador,
  etapaDelInforme,
  type AlcanceDelInforme,
} from "./informe";


/** `isFailedReportPayload`, literal, tal y como estaba en los dos sitios. */
const comoFalloViejo = (payload: any): boolean => {
  if (!payload || typeof payload !== "object") return true;
  if (payload.error === true) return true;

  const summary = typeof payload.summary === "string" ? payload.summary.trim() : "";
  if (!summary) return true;

  return /^error gemini\b/i.test(summary) || /^no se pudo (contactar|parsear)/i.test(summary);
};

/** `Reports.tsx`: la etapa salía de `currentUser.stage` sin acotar. */
const comoEtapaDeLaPantalla = (
  alcance: string,
  usuario: { role?: string | null; stage?: string | null }
): string => (alcance === "group" ? "all" : (usuario.stage ?? "all"));

/** `generate-monthly-report`: la acotaba antes a coordinador de catequesis. */
const comoEtapaDeLaFuncion = (
  alcance: string,
  usuario: { role?: string | null; stage?: string | null }
): string => {
  const esCoordinador = usuario.role === "coordinator";
  const suya =
    esCoordinador &&
    (usuario.stage === "preconfirmation" || usuario.stage === "confirmation")
      ? usuario.stage
      : null;

  return alcance === "group" ? "all" : (suya ?? "all");
};


describe("un guardado que no es un informe", () => {
  const malos: [string, unknown][] = [
    ["nada", null],
    ["un número", 7],
    ["una cadena", "informe"],
    ["el objeto vacío", {}],
    ["marcado como error", { error: true, summary: "Resumen del mes" }],
    ["sin resumen", { summary: "" }],
    ["con el resumen en blancos", { summary: "   " }],
    ["con un resumen que no es texto", { summary: 3 }],
    ["un fallo de Gemini", { summary: "Error Gemini 503: modelo saturado" }],
    ["un fallo de Gemini en minúsculas", { summary: "error gemini 429" }],
    ["sin poder contactar", { summary: "No se pudo contactar con la IA" }],
    ["sin poder parsear", { summary: "No se pudo parsear la respuesta" }],
  ];

  for (const [que, payload] of malos) {
    it(`no cuenta como informe: ${que}`, () => {
      expect(esFalloDeLaIA(payload)).toBe(true);
      expect(esFalloDeLaIA(payload)).toBe(comoFalloViejo(payload));
    });
  }

  const buenos: [string, unknown][] = [
    ["un informe normal", { summary: "La asistencia del mes ha subido." }],
    ["uno con error en falso", { error: false, summary: "Todo bien." }],
    [
      "uno que solo menciona a Gemini por el medio",
      { summary: "Segun Gemini, error ninguno." },
    ],
    [
      "uno que empieza por no se pudo, pero de otra cosa",
      { summary: "No se pudo evitar la lluvia." },
    ],
  ];

  for (const [que, payload] of buenos) {
    it(`sí cuenta como informe: ${que}`, () => {
      expect(esFalloDeLaIA(payload)).toBe(false);
      expect(esFalloDeLaIA(payload)).toBe(comoFalloViejo(payload));
    });
  }
});


describe("la etapa de quien pide el informe", () => {
  it("es la suya si coordina una de las dos etapas de catequesis", () => {
    expect(
      etapaDelCoordinador({ role: "coordinator", stage: "preconfirmation" })
    ).toBe("preconfirmation");

    expect(etapaDelCoordinador({ role: "coordinator", stage: "confirmation" })).toBe(
      "confirmation"
    );
  });

  it("no la tiene el coordinador global: sus informes son de las dos", () => {
    expect(etapaDelCoordinador({ role: "coordinator", stage: null })).toBeNull();
  });

  it("no la tiene un coordinador de comunión ni de postcomunión", () => {
    // La función además les responde 403: los informes son de la catequesis.
    expect(etapaDelCoordinador({ role: "coordinator", stage: "communion" })).toBeNull();

    expect(
      etapaDelCoordinador({ role: "coordinator", stage: "postcommunion" })
    ).toBeNull();
  });

  it("no la tiene un catequista, aunque su perfil traiga una", () => {
    expect(etapaDelCoordinador({ role: "catechist", stage: "confirmation" })).toBeNull();
  });

  it("ni un perfil que no está", () => {
    expect(etapaDelCoordinador(null)).toBeNull();
    expect(etapaDelCoordinador(undefined)).toBeNull();
    expect(etapaDelCoordinador({})).toBeNull();
  });
});


describe("la etapa con la que se guarda el informe", () => {
  const alcances: AlcanceDelInforme[] = ["group", "all_students", "all_catechists"];

  it("los de grupo van siempre con all: el grupo ya es de una etapa", () => {
    expect(etapaDelInforme("group", "confirmation")).toBe("all");
    expect(etapaDelInforme("group", null)).toBe("all");
  });

  it("los de todos y los del equipo llevan la etapa del coordinador", () => {
    expect(etapaDelInforme("all_students", "preconfirmation")).toBe("preconfirmation");
    expect(etapaDelInforme("all_catechists", "confirmation")).toBe("confirmation");
  });

  it("y all si quien pide no tiene etapa", () => {
    expect(etapaDelInforme("all_students", null)).toBe("all");
    expect(etapaDelInforme("all_catechists", null)).toBe("all");
  });

  it("dice lo mismo que la función para todos los perfiles", () => {
    const perfiles = [
      { role: "coordinator", stage: null },
      { role: "coordinator", stage: "preconfirmation" },
      { role: "coordinator", stage: "confirmation" },
      { role: "coordinator", stage: "communion" },
      { role: "catechist", stage: null },
      { role: "catechist", stage: "confirmation" },
    ];

    for (const alcance of alcances) {
      for (const perfil of perfiles) {
        expect(
          etapaDelInforme(alcance, etapaDelCoordinador(perfil)),
          `${alcance} / ${perfil.role} ${perfil.stage}`
        ).toBe(comoEtapaDeLaFuncion(alcance, perfil));
      }
    }
  });

  it("y donde la pantalla NO decía lo mismo que la función", () => {
    // Un coordinador de comunión pidiendo todos los niños: la pantalla
    // buscaba filas con stage = communion, que la función nunca escribe, y se
    // quedaba sin informe. La función habría dicho all.
    //
    // No se veía: la RLS de monthly_reports solo le deja leer las filas de su
    // propia etapa (coordinator_stage() devuelve communion), así que con all
    // tampoco habría encontrado nada. Mismo resultado por otro camino.
    const deComunion = { role: "coordinator", stage: "communion" };

    expect(comoEtapaDeLaPantalla("all_students", deComunion)).toBe("communion");
    expect(comoEtapaDeLaFuncion("all_students", deComunion)).toBe("all");

    expect(etapaDelInforme("all_students", etapaDelCoordinador(deComunion))).toBe("all");
  });

  it("y donde un catequista con etapa en el perfil tampoco", () => {
    // Hoy no llega: el alcance de un catequista es siempre de grupo, y con
    // grupo las dos fórmulas dicen all. Se deja escrito porque lo que lo
    // impide es la pantalla, no la regla.
    const catequista = { role: "catechist", stage: "confirmation" };

    expect(comoEtapaDeLaPantalla("group", catequista)).toBe("all");
    expect(comoEtapaDeLaFuncion("group", catequista)).toBe("all");

    expect(comoEtapaDeLaPantalla("all_students", catequista)).toBe("confirmation");
    expect(comoEtapaDeLaFuncion("all_students", catequista)).toBe("all");
  });
});
