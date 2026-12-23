import { describe, expect, it } from "vitest";
import {
  aQueHaFaltado,
  etiquetaParaEnviar,
  etiquetaRecibida,
  textoDelAviso,
} from "./avisoDeAusencia";
import { contactoDeLasFamilias } from "../../supabase/functions/_shared/family-mail-accounts.ts";

describe("a qué ha faltado", () => {
  it("las cuatro combinaciones", () => {
    expect(aQueHaFaltado("absent", "absent")).toBe("ni a catequesis ni a misa");
    expect(aQueHaFaltado("absent", "present")).toBe("a catequesis");
    expect(aQueHaFaltado("late", "absent")).toBe("a misa");
    expect(aQueHaFaltado("present", "late")).toBeNull();
  });

  it("la frase del correo no repite la preposición, venga de la app nueva o de la vieja", () => {
    for (const [etiqueta, frase] of [
      ["catequesis", "no ha asistido a catequesis."],
      ["a misa", "no ha asistido a misa."],
      ["ni a catequesis ni a misa", "no ha asistido ni a catequesis ni a misa."],
    ]) {
      expect(textoDelAviso("ANA", etiquetaRecibida(etiqueta), "x@y.es")).toContain(frase);
    }
  });

  it("lo que manda la app vuelve igual al recibirlo", () => {
    for (const faltas of ["a catequesis", "a misa", "ni a catequesis ni a misa"]) {
      expect(etiquetaRecibida(etiquetaParaEnviar(faltas))).toBe(faltas);
    }
  });
});

describe("el correo de contacto", () => {
  it("es el de la etapa del grupo del niño", () => {
    expect(contactoDeLasFamilias("confirmation")).toBe("confirmacion@sanpas.es");
    expect(contactoDeLasFamilias("preconfirmation")).toBe("preconfirmacion@sanpas.es");
  });

  it("sin etapa, el de preconfirmación, que es el que se ponía siempre", () => {
    expect(contactoDeLasFamilias(null)).toBe("preconfirmacion@sanpas.es");
  });

  it("va al final del correo", () => {
    expect(textoDelAviso("ANA", "a misa", contactoDeLasFamilias("confirmation"))).toMatch(
      /ELECTRÓNICO: confirmacion@sanpas\.es$/
    );
  });
});
