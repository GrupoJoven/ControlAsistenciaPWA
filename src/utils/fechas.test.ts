import { describe, expect, it } from "vitest";
import { fechaCorta } from "./fechas";

describe("fechaCorta", () => {
  it("escribe el mismo día, venga con hora o sin ella", () => {
    expect(fechaCorta("2026-12-03")).toMatch(/^3 dic\.? 2026$/);
    expect(fechaCorta("2026-12-03T23:30:00")).toBe(fechaCorta("2026-12-03"));
  });

  it("no inventa una fecha donde no la hay", () => {
    expect(fechaCorta("")).toBe("");
    expect(fechaCorta(null)).toBe("");
    expect(fechaCorta("mañana")).toBe("mañana");
  });
});
