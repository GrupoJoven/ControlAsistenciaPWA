import { describe, expect, it, vi } from "vitest";
import { canManageEventStage, getRoleLabel, getUserStageGrades, isGlobalCoordinator, isStageCoordinator } from "./stages";
import type { Stage } from "./stages";
import type { User } from "../../types";
import { FAMILY_EMAIL_SENDERS, familySenderOf } from "../../components/FamilyContact";
import {
  FAMILY_MAIL_ACCOUNTS,
  MAILBOXES,
  canUseFamilyMail,
  ownAccountKey,
} from "../../supabase/functions/_shared/family-mail-accounts";

// FamilyContact arrastra el cliente de Supabase, que sin .env.local no arranca.
vi.mock("../lib/supabaseClient", () => ({ supabase: {} }));

const perfil = (role: User["role"], stage: Stage | null): User => ({
  id: "u1",
  name: "Perfil de prueba",
  email: "prueba@example.org",
  role,
  stage,
});

const caminoPreco = perfil("camino", "preconfirmation");

describe("coordinador de camino", () => {
  it("no cuenta como coordinador de etapa ni como general", () => {
    expect(isStageCoordinator(caminoPreco)).toBe(false);
    expect(isGlobalCoordinator(caminoPreco)).toBe(false);
    expect(isGlobalCoordinator(perfil("camino", null))).toBe(false);
  });

  it("gestiona los eventos de su etapa, y ni los de la otra ni los de todas", () => {
    expect(canManageEventStage(caminoPreco, "preconfirmation")).toBe(true);
    expect(canManageEventStage(caminoPreco, "confirmation")).toBe(false);
    expect(canManageEventStage(caminoPreco, "all")).toBe(false);
  });

  it("sin etapa no gestiona nada", () => {
    expect(canManageEventStage(perfil("camino", null), "preconfirmation")).toBe(false);
    expect(canManageEventStage(perfil("camino", null), "all")).toBe(false);
  });

  it("lleva los mismos cursos que el coordinador de su etapa", () => {
    expect(getUserStageGrades(caminoPreco, [], [])).toEqual(
      getUserStageGrades(perfil("coordinator", "preconfirmation"), [], [])
    );
  });

  it("se presenta con su papel y su etapa", () => {
    expect(getRoleLabel(caminoPreco)).toBe("Coord. de camino · Preconfirmación");
  });
});

describe("la cuenta de correo de cada papel", () => {
  it("camino usa la suya, no la de su etapa", () => {
    expect(familySenderOf(caminoPreco)).toBe("camino_preconfirmacion@sanpas.es");
    expect(familySenderOf(perfil("camino", "confirmation"))).toBe("camino_confirmacion@sanpas.es");
  });

  it("camino sin una etapa de catequesis no tiene cuenta, y nunca la del general", () => {
    expect(ownAccountKey({ role: "camino", stage: null })).toBeNull();
    expect(ownAccountKey({ role: "camino", stage: "communion" })).toBeNull();
  });

  it("un catequista no tiene correo", () => {
    expect(canUseFamilyMail("catechist")).toBe(false);
    expect(ownAccountKey({ role: "catechist", stage: "confirmation" })).toBeNull();
  });

  it("Supercoordinación abre los buzones de camino, con las cuentas del servidor", () => {
    expect(MAILBOXES).toContain("camino_preconfirmation");
    expect(MAILBOXES).toContain("camino_confirmation");
    for (const buzon of MAILBOXES) {
      expect(FAMILY_EMAIL_SENDERS[buzon]).toBe(FAMILY_MAIL_ACCOUNTS[buzon].email);
    }
  });

  it("la app anuncia la misma cuenta que usa el servidor", () => {
    const usuarios = [
      caminoPreco,
      perfil("camino", "confirmation"),
      perfil("coordinator", null),
      perfil("coordinator", "preconfirmation"),
      perfil("coordinator", "confirmation"),
      perfil("coordinator", "communion"),
      perfil("coordinator", "postcommunion"),
    ];
    for (const usuario of usuarios) {
      const cuenta = ownAccountKey(usuario);
      expect(cuenta).not.toBeNull();
      expect(familySenderOf(usuario)).toBe(FAMILY_MAIL_ACCOUNTS[cuenta!].email);
    }
  });
});
