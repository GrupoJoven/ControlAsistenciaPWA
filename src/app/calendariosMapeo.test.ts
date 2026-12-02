/**
 * La prueba del mapeo de los calendarios.
 *
 * `comoLoadClassDays` y `comoLoadMonitorActivityDays` son copias literales de
 * los dos lectores de `loaders.ts`, y están aquí para demostrar que una sola
 * implementación dice lo mismo que las dos. Eran casi la misma función, que es
 * lo que motiva la tanda.
 *
 * Esto es una prueba y no un chequeo de tipos a propósito: `tsc --noEmit` no
 * está en el build y tiene 169 errores previos. `npm test` sí corre.
 */

import { describe, expect, it } from "vitest";

import {
  ALL_STAGES,
  CATECHESIS_STAGES,
  MONITOR_STAGES,
  isCatechesisStage,
  isMonitorStage,
} from "../utils/stages";
import type { Stage } from "../utils/stages";
import {
  CALENDARIOS,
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


// ---------------------------------------------------------------------------
// Los dos lectores viejos, copiados tal cual
// ---------------------------------------------------------------------------

/** `loadClassDays`, loaders.ts. */
const comoLoadClassDays = (rows: { stage: string; date: string }[]) => {
  const byStage: Record<string, string[]> = {
    preconfirmation: [],
    confirmation: [],
  };

  for (const row of rows) {
    if (!isCatechesisStage(row.stage)) continue;
    byStage[row.stage].push(String(row.date).slice(0, 10));
  }

  for (const stage of CATECHESIS_STAGES) byStage[stage].sort();

  return byStage;
};

/** `loadMonitorActivityDays`, loaders.ts. */
const comoLoadMonitorActivityDays = (rows: { stage: string; date: string }[]) => {
  const byStage: Record<string, string[]> = { communion: [], postcommunion: [] };

  for (const row of rows) {
    if (!isMonitorStage(row.stage)) continue;
    byStage[row.stage].push(String(row.date).slice(0, 10));
  }

  for (const stage of MONITOR_STAGES) byStage[stage].sort();

  return byStage;
};

/** La rama de caché antigua de `loadClassDays`. */
const comoCacheAntigua = (data: unknown[]) => {
  if (data.length > 0 && typeof data[0] === "string") {
    const days = (data as string[]).map((day) => String(day).slice(0, 10)).sort();
    return { preconfirmation: [...days], confirmation: [...days] };
  }
  return null;
};

/** El `toggle` de `toggleCalendarDay`, App.tsx. */
const comoToggle = (current: string[], date: string) =>
  !current.includes(date)
    ? { anadir: true, dias: [...current, date].sort() }
    : { anadir: false, dias: current.filter((d) => d !== date) };


const FILAS = [
  { stage: "confirmation", date: "2026-11-12" },
  { stage: "preconfirmation", date: "2026-11-05" },
  { stage: "preconfirmation", date: "2026-10-29" },
  { stage: "communion", date: "2026-11-07" },
  { stage: "postcommunion", date: "2026-11-14" },
  { stage: "postcommunion", date: "2026-10-31" },
];


describe("los dos descriptores", () => {
  it("se reparten las cuatro etapas, sin solaparse ni dejarse ninguna", () => {
    const repartidas = CALENDARIOS.flatMap((c) => [...c.etapas]);

    expect([...repartidas].sort()).toEqual([...ALL_STAGES].sort());
    expect(new Set(repartidas).size).toBe(repartidas.length);
  });

  it("calendarioDe acierta con las cuatro", () => {
    for (const etapa of CATECHESIS_STAGES) {
      expect(calendarioDe(etapa)).toBe(CALENDARIO_LECTIVO);
    }

    for (const etapa of MONITOR_STAGES) {
      expect(calendarioDe(etapa)).toBe(CALENDARIO_DE_ACTIVIDADES);
    }
  });

  it("calendarioDe dice lo mismo que el `isMonitorStage` que había en App", () => {
    for (const etapa of ALL_STAGES) {
      const viejo = isMonitorStage(etapa)
        ? "monitor_activity_days"
        : "class_days";

      expect(calendarioDe(etapa).tabla).toBe(viejo);
    }
  });

  it("conserva los cuatro textos de los avisos", () => {
    expect(CALENDARIO_LECTIVO.queSeIntenta).toBe("modificar el calendario lectivo");
    expect(CALENDARIO_LECTIVO.elDia).toBe("el día lectivo");

    expect(CALENDARIO_DE_ACTIVIDADES.queSeIntenta).toBe(
      "modificar el calendario de actividades"
    );
    expect(CALENDARIO_DE_ACTIVIDADES.elDia).toBe("el día de actividad");
  });

  it("las columnas y las claves de caché son las de antes", () => {
    expect(COLUMNAS_DE_CALENDARIO).toBe("stage, date");
    expect(CALENDARIO_LECTIVO.claveDeCache).toBe("classDays");
    expect(CALENDARIO_DE_ACTIVIDADES.claveDeCache).toBe("monitorActivityDays");
  });

  it("solo el lectivo tuvo cachés de fechas sueltas", () => {
    expect(CALENDARIO_LECTIVO.cacheAntiguaDeFechasSueltas).toBe(true);
    expect(CALENDARIO_DE_ACTIVIDADES.cacheAntiguaDeFechasSueltas).toBeUndefined();
  });
});


describe("diasPorEtapa", () => {
  it("agrupa y ordena, descartando las etapas del otro calendario", () => {
    expect(diasPorEtapa(CALENDARIO_LECTIVO, FILAS)).toEqual({
      preconfirmation: ["2026-10-29", "2026-11-05"],
      confirmation: ["2026-11-12"],
    });

    expect(diasPorEtapa(CALENDARIO_DE_ACTIVIDADES, FILAS)).toEqual({
      communion: ["2026-11-07"],
      postcommunion: ["2026-10-31", "2026-11-14"],
    });
  });

  it("las etapas del calendario salen aunque estén vacías", () => {
    expect(diasPorEtapa(CALENDARIO_LECTIVO, [])).toEqual({
      preconfirmation: [],
      confirmation: [],
    });
  });

  it("recorta la hora si alguna vez llegara", () => {
    expect(
      diasPorEtapa(CALENDARIO_LECTIVO, [
        { stage: "confirmation", date: "2026-11-12T19:30:00+01:00" },
      ])
    ).toEqual({ preconfirmation: [], confirmation: ["2026-11-12"] });
  });

  it("una etapa que no existe no revienta ni se cuela", () => {
    expect(
      diasPorEtapa(CALENDARIO_LECTIVO, [
        { stage: "inventada", date: "2026-11-12" },
      ])
    ).toEqual({ preconfirmation: [], confirmation: [] });
  });

  it("dice lo mismo que loadClassDays", () => {
    expect(diasPorEtapa(CALENDARIO_LECTIVO, FILAS)).toEqual(
      comoLoadClassDays(FILAS)
    );
    expect(diasPorEtapa(CALENDARIO_LECTIVO, [])).toEqual(comoLoadClassDays([]));
  });

  it("dice lo mismo que loadMonitorActivityDays", () => {
    expect(diasPorEtapa(CALENDARIO_DE_ACTIVIDADES, FILAS)).toEqual(
      comoLoadMonitorActivityDays(FILAS)
    );
    expect(diasPorEtapa(CALENDARIO_DE_ACTIVIDADES, [])).toEqual(
      comoLoadMonitorActivityDays([])
    );
  });

  it("los dos juntos cubren las cuatro etapas", () => {
    const juntos = {
      ...diasPorEtapa(CALENDARIO_LECTIVO, FILAS),
      ...diasPorEtapa(CALENDARIO_DE_ACTIVIDADES, FILAS),
    };

    expect(Object.keys(juntos).sort()).toEqual([...ALL_STAGES].sort());
  });
});


describe("diasDeCacheAntigua", () => {
  it("una lista de fechas sueltas vale para las dos etapas de catequesis", () => {
    const guardado = ["2026-11-12", "2026-10-29"];

    expect(diasDeCacheAntigua(CALENDARIO_LECTIVO, guardado)).toEqual({
      preconfirmation: ["2026-10-29", "2026-11-12"],
      confirmation: ["2026-10-29", "2026-11-12"],
    });
  });

  it("dice lo mismo que la rama que había en loadClassDays", () => {
    const guardado = ["2026-11-12T10:00:00Z", "2026-10-29"];

    expect(diasDeCacheAntigua(CALENDARIO_LECTIVO, guardado)).toEqual(
      comoCacheAntigua(guardado)
    );
  });

  it("da listas distintas a cada etapa, no la misma", () => {
    const resultado = diasDeCacheAntigua(CALENDARIO_LECTIVO, ["2026-11-12"])!;

    resultado.preconfirmation.push("2026-12-01");

    expect(resultado.confirmation).toEqual(["2026-11-12"]);
  });

  it("una caché de filas no es antigua", () => {
    expect(diasDeCacheAntigua(CALENDARIO_LECTIVO, FILAS)).toBe(null);
  });

  it("una caché vacía no es antigua", () => {
    expect(diasDeCacheAntigua(CALENDARIO_LECTIVO, [])).toBe(null);
  });

  it("el calendario de actividades nunca tuvo esa forma", () => {
    expect(diasDeCacheAntigua(CALENDARIO_DE_ACTIVIDADES, ["2026-11-07"])).toBe(
      null
    );
  });
});


describe("diasTrasAlternar", () => {
  it("un día que no está se añade, y la lista queda ordenada", () => {
    expect(diasTrasAlternar(["2026-11-12"], "2026-10-29")).toEqual({
      anadir: true,
      dias: ["2026-10-29", "2026-11-12"],
    });
  });

  it("un día que está se quita", () => {
    expect(diasTrasAlternar(["2026-10-29", "2026-11-12"], "2026-10-29")).toEqual({
      anadir: false,
      dias: ["2026-11-12"],
    });
  });

  it("sobre una lista vacía, añade", () => {
    expect(diasTrasAlternar([], "2026-11-05")).toEqual({
      anadir: true,
      dias: ["2026-11-05"],
    });
  });

  it("no toca la lista original", () => {
    const dias = ["2026-11-12"];
    diasTrasAlternar(dias, "2026-10-29");
    expect(dias).toEqual(["2026-11-12"]);
  });

  it("dice lo mismo que el toggle que había en App", () => {
    const casos: [string[], string][] = [
      [[], "2026-11-05"],
      [["2026-11-05"], "2026-11-05"],
      [["2026-11-12"], "2026-10-29"],
      [["2026-10-29", "2026-11-12"], "2026-11-12"],
    ];

    for (const [dias, date] of casos) {
      expect(diasTrasAlternar(dias, date)).toEqual(comoToggle(dias, date));
    }
  });
});


describe("las filas", () => {
  it("la que se inserta lleva la etapa y el día, como antes", () => {
    expect(filaQueSeInserta("confirmation" as Stage, "2026-11-12")).toEqual({
      stage: "confirmation",
      date: "2026-11-12",
    });
  });

  it("la que se lee se normaliza a texto", () => {
    expect(filaDeCalendario({ stage: "communion", date: "2026-11-07" })).toEqual({
      stage: "communion",
      date: "2026-11-07",
    });

    expect(filaDeCalendario({})).toEqual({ stage: "", date: "" });
  });
});
