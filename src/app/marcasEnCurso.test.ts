import { describe, expect, it } from "vitest";
import { crearColaDeMarcas } from "./marcasEnCurso";

/** Una escritura que se resuelve cuando la prueba quiere. */
const aplazada = <T,>() => {
  let resolver!: (valor: T | null) => void;
  const promesa = new Promise<T | null>((r) => (resolver = r));
  return { promesa, resolver };
};

const respirar = () => new Promise((r) => setTimeout(r, 0));

describe("la cola de marcas", () => {
  it("no empieza la segunda escritura de una persona hasta que acaba la primera", async () => {
    const cola = crearColaDeMarcas<string>();
    const primera = aplazada<string>();
    const orden: string[] = [];

    const a = cola("ana|hoy", "no", () => {
      orden.push("sí");
      return primera.promesa;
    });
    const b = cola("ana|hoy", "sí", async () => {
      orden.push("tarde");
      return "tarde";
    });

    await respirar();
    expect(orden).toEqual(["sí"]);

    primera.resolver("sí");

    expect(await a).toBeNull();
    expect(await b).toEqual({ valor: "tarde" });
    expect(orden).toEqual(["sí", "tarde"]);
  });

  it("no hace esperar a otra persona", async () => {
    const cola = crearColaDeMarcas<string>();
    const lenta = aplazada<string>();

    const a = cola("ana|hoy", "no", () => lenta.promesa);

    expect(await cola("luis|hoy", "no", async () => "sí")).toEqual({ valor: "sí" });

    lenta.resolver("sí");
    expect(await a).toEqual({ valor: "sí" });
  });

  it("si falla, devuelve lo que había antes", async () => {
    const cola = crearColaDeMarcas<string>();

    expect(await cola("ana|hoy", "no", async () => null)).toEqual({ valor: "no" });
  });

  it("si falla la segunda, vuelve a lo que guardó la primera y no a lo del principio", async () => {
    const cola = crearColaDeMarcas<string>();

    const a = cola("ana|hoy", "no", async () => "sí");
    const b = cola("ana|hoy", "sí", async () => null);

    expect(await a).toBeNull();
    expect(await b).toEqual({ valor: "sí" });
  });

  it("si falla la primera y la segunda sale, vale la segunda", async () => {
    const cola = crearColaDeMarcas<string>();

    const a = cola("ana|hoy", "no", async () => null);
    const b = cola("ana|hoy", "sí", async () => "tarde");

    expect(await a).toBeNull();
    expect(await b).toEqual({ valor: "tarde" });
  });

  it("una escritura que lanza no atasca la fila", async () => {
    const cola = crearColaDeMarcas<string>();

    const a = cola("ana|hoy", "no", async () => {
      throw new Error("sin red");
    });
    const b = cola("ana|hoy", "sí", async () => "sí");

    await expect(a).rejects.toThrow("sin red");
    expect(await b).toEqual({ valor: "sí" });
  });

  it("vacía la fila, vuelve a creerse el `antes` que le dan", async () => {
    const cola = crearColaDeMarcas<string>();

    await cola("ana|hoy", "no", async () => "sí");

    expect(await cola("ana|hoy", "cambiado por otro", async () => null)).toEqual({
      valor: "cambiado por otro",
    });
  });
});
