import { describe, expect, it } from "vitest";
import { mensajeDeAcceso, mensajeLegible } from "./mensajes";

describe("mensajeDeAcceso", () => {
  it("explica las credenciales malas, por código o por texto", () => {
    expect(mensajeDeAcceso({ code: "invalid_credentials" })).toMatch(/no son correctos/);
    expect(mensajeDeAcceso({ message: "Invalid login credentials" })).toMatch(/no son correctos/);
  });

  it("distingue la cuenta sin confirmar, los demasiados intentos y la falta de red", () => {
    expect(mensajeDeAcceso({ message: "Email not confirmed" })).toMatch(/no está confirmada/);
    expect(mensajeDeAcceso({ status: 429, message: "x" })).toMatch(/demasiados intentos/);
    expect(mensajeDeAcceso({ message: "Failed to fetch" })).toMatch(/conexión/);
  });

  it("nunca enseña el texto en inglés", () => {
    expect(mensajeDeAcceso({ message: "Database error querying schema" })).not.toMatch(/Database/);
  });
});

describe("mensajeLegible", () => {
  it("traduce el fallo de red aunque venga con otro texto delante", () => {
    expect(
      mensajeLegible("Error guardando asistencia: TypeError: Failed to fetch")
    ).toMatch(/^No se ha podido conectar/);
  });

  it("deja los demás como están", () => {
    expect(mensajeLegible(new Error("El DNI ya existe"))).toBe("El DNI ya existe");
  });
});
