/**
 * La prueba del mapeo de los grupos.
 *
 * Las funciones `como*` son copias literales de lo que había en
 * `loaders.loadGroupsAndLinks`, `addGroup` y `updateGroup`, y están aquí para
 * demostrar que lo nuevo dice lo mismo. Dos de las tres venían de manejadores
 * que además estaban muertos (nadie les pasaba `addGroup` ni `removeGroup`),
 * pero el mapeo que hacían es el que se conserva.
 *
 * Esto es una prueba y no un chequeo de tipos a propósito: `tsc --noEmit` no
 * está en el build y tiene 168 errores previos. `npm test` sí corre.
 */

import { describe, expect, it } from "vitest";

import { getGroupStage } from "../utils/stages";
import type { GroupCatechistLink } from "../types/app";
import {
  COLUMNAS_DE_GRUPO,
  COLUMNAS_DE_VINCULO,
  cambioDeVinculos,
  conGrupoMarcado,
  filaAGrupo,
  grupoAFila,
  vinculo,
  vinculosTrasElCambio,
} from "./gruposMapeo";


// ---------------------------------------------------------------------------
// Los tres mapeos viejos, copiados tal cual
// ---------------------------------------------------------------------------

/** `loaders.loadGroupsAndLinks`. El único que ponía la reserva del nombre. */
const comoLoader = (group: any) => ({
  id: group.id,
  name: group.name,
  stage: (group.stage as any) ?? getGroupStage(group.name),
  catechistIds: [],
});

/** `addGroup`, App.tsx. */
const comoAddGroup = (data: any) => ({
  id: data.id,
  name: data.name,
  stage: (data.stage as any) ?? null,
  catechistIds: [],
});

/** `updateGroup`, App.tsx. Parcheaba sobre el grupo que ya estaba en estado. */
const comoUpdateGroup = (g: any, data: any) => ({
  ...g,
  name: data.name,
  stage: (data.stage as any) ?? null,
});


const FILAS = [
  { id: "g1", name: "1º PRECONFIRMACIÓN (A)", stage: "preconfirmation" },
  { id: "g2", name: "2º CONFIRMACIÓN (B)", stage: "confirmation" },
  { id: "g3", name: "COMUNIÓN PEQUES", stage: null },
];


describe("filaAGrupo", () => {
  it("mapea los tres campos y deja los catequistas vacíos", () => {
    expect(filaAGrupo(FILAS[0])).toEqual({
      id: "g1",
      name: "1º PRECONFIRMACIÓN (A)",
      stage: "preconfirmation",
      catechistIds: [],
    });
  });

  it("dice lo mismo que el lector viejo", () => {
    for (const fila of FILAS) {
      expect(filaAGrupo(fila)).toEqual(comoLoader(fila));
    }
  });

  /**
   * La diferencia que había entre los tres, y que no se notaba: las dos
   * escrituras no aplicaban la reserva `getGroupStage`. Con la columna
   * generada de la base de datos da igual, porque implementa la misma regla;
   * con una caché antigua sin la columna, no.
   */
  it("aplica la reserva del nombre, que las dos escrituras no aplicaban", () => {
    const sinColumna = { id: "g1", name: "1º PRECONFIRMACIÓN (A)" };

    expect(filaAGrupo(sinColumna).stage).toBe("preconfirmation");
    expect(comoAddGroup(sinColumna).stage).toBe(null);
    expect(comoUpdateGroup({ id: "g1" }, sinColumna).stage).toBe(null);
  });

  it("con la columna puesta, coincide con las dos escrituras viejas", () => {
    for (const fila of FILAS) {
      const nuevo = filaAGrupo(fila);

      expect({ id: nuevo.id, name: nuevo.name, stage: nuevo.stage, catechistIds: [] })
        .toEqual(comoAddGroup(fila));

      expect(nuevo.stage).toEqual(comoUpdateGroup({}, fila).stage);
    }
  });

  it("un nombre que no es de ninguna etapa da etapa nula", () => {
    expect(filaAGrupo({ id: "g9", name: "VARIOS" }).stage).toBe(null);
  });

  it("las columnas son las que pedían las tres consultas", () => {
    expect(COLUMNAS_DE_GRUPO).toBe("id, name, stage");
    expect(COLUMNAS_DE_VINCULO).toBe("group_id, profile_id");
  });
});


describe("grupoAFila", () => {
  it("solo escribe el nombre: la etapa la genera la base de datos", () => {
    expect(grupoAFila({ name: "1º CONFIRMACIÓN (C)" })).toEqual({
      name: "1º CONFIRMACIÓN (C)",
    });
  });
});


describe("cambioDeVinculos", () => {
  it("calcula lo que hay que quitar y lo que hay que añadir", () => {
    expect(cambioDeVinculos(["a", "b"], ["b", "c"])).toEqual({
      destino: ["b", "c"],
      quitar: ["a"],
      anadir: ["c"],
    });
  });

  it("quita los repetidos de lo deseado", () => {
    expect(cambioDeVinculos([], ["a", "a", "b"])).toEqual({
      destino: ["a", "b"],
      quitar: [],
      anadir: ["a", "b"],
    });
  });

  it("sin cambios, no hay nada que escribir", () => {
    expect(cambioDeVinculos(["a", "b"], ["b", "a"])).toEqual({
      destino: ["b", "a"],
      quitar: [],
      anadir: [],
    });
  });

  it("quedarse sin grupos es un cambio válido", () => {
    expect(cambioDeVinculos(["a", "b"], [])).toEqual({
      destino: [],
      quitar: ["a", "b"],
      anadir: [],
    });
  });

  it("dice lo mismo que el cálculo que había dentro de setUserGroups", () => {
    const comoSetUserGroups = (current: string[], groupIds: string[]) => {
      const next = Array.from(new Set(groupIds));
      return {
        destino: next,
        quitar: current.filter((gid) => !next.includes(gid)),
        anadir: next.filter((gid) => !current.includes(gid)),
      };
    };

    const casos: [string[], string[]][] = [
      [[], []],
      [[], ["a"]],
      [["a"], []],
      [["a", "b"], ["b", "c"]],
      [["a"], ["a", "a"]],
      [["a", "b", "c"], ["c", "a"]],
    ];

    for (const [actuales, deseados] of casos) {
      expect(cambioDeVinculos(actuales, deseados)).toEqual(
        comoSetUserGroups(actuales, deseados)
      );
    }
  });
});


describe("conGrupoMarcado", () => {
  it("marcar añade", () => {
    expect(conGrupoMarcado(["a"], "b", true)).toEqual(["a", "b"]);
  });

  it("marcar lo que ya está no lo duplica", () => {
    expect(conGrupoMarcado(["a", "b"], "b", true)).toEqual(["a", "b"]);
  });

  it("desmarcar quita", () => {
    expect(conGrupoMarcado(["a", "b"], "a", false)).toEqual(["b"]);
  });

  it("desmarcar lo que no está no cambia nada", () => {
    expect(conGrupoMarcado(["a"], "z", false)).toEqual(["a"]);
  });

  /**
   * Lo que hacía `setCatechistInGroup`: un insert o un delete de una fila, y
   * después `loadBaseData`, o sea recargar la aplicación entera. Expresado
   * así, el cambio que sale es exactamente el de una fila.
   */
  it("pasado por cambioDeVinculos, toca una sola fila", () => {
    const alta = cambioDeVinculos(["a"], conGrupoMarcado(["a"], "b", true));
    expect(alta.anadir).toEqual(["b"]);
    expect(alta.quitar).toEqual([]);

    const baja = cambioDeVinculos(["a", "b"], conGrupoMarcado(["a", "b"], "b", false));
    expect(baja.anadir).toEqual([]);
    expect(baja.quitar).toEqual(["b"]);
  });
});


describe("vinculosTrasElCambio", () => {
  const vinculos: GroupCatechistLink[] = [
    { profile_id: "p1", group_id: "a" },
    { profile_id: "p1", group_id: "b" },
    { profile_id: "p2", group_id: "a" },
  ];

  it("quita los de ese catequista y añade los nuevos, sin tocar a los demás", () => {
    const cambio = cambioDeVinculos(["a", "b"], ["b", "c"]);

    expect(vinculosTrasElCambio(vinculos, "p1", cambio)).toEqual([
      { profile_id: "p1", group_id: "b" },
      { profile_id: "p2", group_id: "a" },
      { profile_id: "p1", group_id: "c" },
    ]);
  });

  it("no toca los vínculos de otro catequista con el mismo grupo", () => {
    const cambio = cambioDeVinculos(["a", "b"], []);
    const despues = vinculosTrasElCambio(vinculos, "p1", cambio);

    expect(despues).toEqual([{ profile_id: "p2", group_id: "a" }]);
  });

  it("dice lo mismo que el parcheo que había dentro de setUserGroups", () => {
    const comoSetUserGroups = (
      prev: GroupCatechistLink[],
      userId: string,
      toRemove: string[],
      toAdd: string[]
    ) => {
      const kept = prev.filter(
        (l) => !(l.profile_id === userId && toRemove.includes(l.group_id))
      );
      const added = toAdd.map((gid) => ({ profile_id: userId, group_id: gid }));
      return [...kept, ...added];
    };

    const cambio = cambioDeVinculos(["a", "b"], ["b", "c"]);

    expect(vinculosTrasElCambio(vinculos, "p1", cambio)).toEqual(
      comoSetUserGroups(vinculos, "p1", cambio.quitar, cambio.anadir)
    );
  });

  it("no toca la lista original", () => {
    const copia = [...vinculos];
    vinculosTrasElCambio(vinculos, "p1", cambioDeVinculos(["a"], ["z"]));
    expect(vinculos).toEqual(copia);
  });
});


describe("vinculo", () => {
  it("es la pareja, en el orden de las columnas de la tabla", () => {
    expect(vinculo("p1", "g1")).toEqual({ profile_id: "p1", group_id: "g1" });
  });
});
