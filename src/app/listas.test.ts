import { describe, expect, it } from "vitest";
import { quitar, reemplazar } from "./listas";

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
