import { describe, expect, it } from "vitest";
import { quitar, reemplazar, reemplazarDonde } from "./listas";

const lista = [
  { id: "a", n: 1 },
  { id: "b", n: 2 },
  { id: "c", n: 3 },
];

describe("reemplazar", () => {
  it("cambia el que tiene ese id y deja el orden", () => {
    expect(reemplazar(lista, { id: "b", n: 20 })).toEqual([
      { id: "a", n: 1 },
      { id: "b", n: 20 },
      { id: "c", n: 3 },
    ]);
  });

  it("si no está, no cambia nada ni lo añade", () => {
    expect(reemplazar(lista, { id: "z", n: 9 })).toEqual(lista);
  });

  it("no toca la lista original", () => {
    const copia = [...lista];
    reemplazar(lista, { id: "a", n: 99 });
    expect(lista).toEqual(copia);
  });
});

describe("quitar", () => {
  it("quita el que tiene ese id", () => {
    expect(quitar(lista, "b")).toEqual([
      { id: "a", n: 1 },
      { id: "c", n: 3 },
    ]);
  });

  it("si no está, no cambia nada", () => {
    expect(quitar(lista, "z")).toEqual(lista);
  });
});

describe("reemplazarDonde", () => {
  const historial = [
    { type: "class", date: "2026-11-05", catechism: "present" },
    { type: "event", date: "2026-11-08", refId: "ev-1", status: "absent" },
    { type: "class", date: "2026-11-12", catechism: "absent" },
  ] as any[];

  it("sustituye el que cumple el predicado, en su sitio", () => {
    const nuevo = { type: "class", date: "2026-11-05", catechism: "late" };

    expect(
      reemplazarDonde(
        historial,
        (h: any) => h.type === "class" && h.date === "2026-11-05",
        nuevo
      )
    ).toEqual([nuevo, historial[1], historial[2]]);
  });

  it("si no hay ninguno, lo añade al final", () => {
    const nuevo = { type: "class", date: "2026-11-19", catechism: "present" };

    expect(
      reemplazarDonde(
        historial,
        (h: any) => h.type === "class" && h.date === "2026-11-19",
        nuevo
      )
    ).toEqual([...historial, nuevo]);
  });

  it("sustituye solo el primero que cumple", () => {
    const repetido = [{ k: 1 }, { k: 1 }, { k: 2 }];

    expect(reemplazarDonde(repetido, (x) => x.k === 1, { k: 9 })).toEqual([
      { k: 9 },
      { k: 1 },
      { k: 2 },
    ]);
  });

  it("empareja una ocasión por su evento, no por su fecha", () => {
    const nuevo = {
      type: "event",
      date: "2026-11-08",
      refId: "ev-1",
      status: "present",
    };

    expect(
      reemplazarDonde(
        historial,
        (h: any) => h.type === "event" && h.refId === "ev-1",
        nuevo
      )
    ).toEqual([historial[0], nuevo, historial[2]]);
  });

  it("no toca la lista original", () => {
    const copia = [...historial];
    reemplazarDonde(historial, () => true, { type: "class" } as any);
    expect(historial).toEqual(copia);
  });
});
