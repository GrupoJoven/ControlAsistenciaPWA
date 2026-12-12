import { describe, expect, it } from "vitest";
import { BIRTHDAY_SPLASH, birthdaySplashRemainingMs, type BirthdaySplashConfig } from "./birthdaySplashConfig";

const config: BirthdaySplashConfig = {
  nombre: "Prueba",
  desde: "2026-12-12T00:00",
  hasta: "2026-12-12T23:59",
  fotos: [{ src: "/cumple/prueba.jpg", alt: "Prueba", ancho: 100, alto: 200 }],
};

describe("birthdaySplashRemainingMs", () => {
  it("no la muestra antes de `desde`", () => {
    expect(birthdaySplashRemainingMs(config, new Date(2026, 11, 11, 23, 59, 59))).toBe(0);
  });

  it("la muestra desde la primera hora del día", () => {
    expect(birthdaySplashRemainingMs(config, new Date(2026, 11, 12, 0, 0))).toBeGreaterThan(0);
  });

  it("dice cuánto le queda hasta `hasta`", () => {
    expect(birthdaySplashRemainingMs(config, new Date(2026, 11, 12, 23, 58))).toBe(60_000);
  });

  it("caduca justo a la hora de `hasta`", () => {
    expect(birthdaySplashRemainingMs(config, new Date(2026, 11, 12, 23, 59))).toBe(0);
    expect(birthdaySplashRemainingMs(config, new Date(2026, 11, 13, 9, 0))).toBe(0);
  });

  it("no muestra nada sin configuración, sin fotos o con fechas mal escritas", () => {
    const now = new Date(2026, 11, 12, 12, 0);
    expect(birthdaySplashRemainingMs(null, now)).toBe(0);
    expect(birthdaySplashRemainingMs({ ...config, fotos: [] }, now)).toBe(0);
    expect(birthdaySplashRemainingMs({ ...config, hasta: "12/12/2026" }, now)).toBe(0);
  });

  it("la configuración actual tiene fechas que se entienden", () => {
    if (!BIRTHDAY_SPLASH) return;
    expect(Number.isNaN(new Date(BIRTHDAY_SPLASH.desde).getTime())).toBe(false);
    expect(Number.isNaN(new Date(BIRTHDAY_SPLASH.hasta).getTime())).toBe(false);
    expect(new Date(BIRTHDAY_SPLASH.hasta) > new Date(BIRTHDAY_SPLASH.desde)).toBe(true);
  });
});
