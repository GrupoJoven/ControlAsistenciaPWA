/**
 * A quién va un evento de etapa cuando puede ir a varias (event_targets.sql):
 * cómo se lee (`eventTargets`), cómo se guarda (`eventStorageOf`) y quién lo
 * ve (`eventAppliesToStageGrades`). Lo de siempre, una etapa o "ambas
 * etapas", tiene que seguir guardándose y leyéndose igual.
 */

import { describe, expect, it } from "vitest";
import type { ParishEvent } from "../../types";
import {
  eventAppliesToStageGrades,
  eventStorageOf,
  eventTargets,
  getEventAudienceLabel,
  isTargetedEvent,
  type EventTarget,
} from "./stages";

const evento = (cambios: Partial<ParishEvent>): ParishEvent => ({
  id: "ev",
  title: "Reunión",
  date: "2027-03-01T19:00:00",
  stage: "all",
  grade: 0,
  inviteOnly: false,
  countsForAttendance: true,
  inviteeIds: [],
  monitorInviteeIds: [],
  targets: [],
  ...cambios,
});

const PRE_1: EventTarget = { stage: "preconfirmation", grade: 1 };
const PRE: EventTarget = { stage: "preconfirmation", grade: 0 };
const CONF: EventTarget = { stage: "confirmation", grade: 0 };
const COMUNION: EventTarget = { stage: "communion", grade: 0 };
const POST: EventTarget = { stage: "postcommunion", grade: 0 };

describe("eventTargets: los destinatarios de un evento", () => {
  it("un evento de una etapa va a esa etapa y curso", () => {
    expect(eventTargets(evento({ stage: "confirmation", grade: 2 }))).toEqual([
      { stage: "confirmation", grade: 2 },
    ]);
  });

  it("'ambas etapas' son las dos de catequesis, con el curso del evento", () => {
    expect(eventTargets(evento({ stage: "all", grade: 1 }))).toEqual([
      { stage: "preconfirmation", grade: 1 },
      { stage: "confirmation", grade: 1 },
    ]);
  });

  it("si tiene filas de destinatarios, mandan ellas", () => {
    expect(eventTargets(evento({ targets: [PRE_1, COMUNION] }))).toEqual([PRE_1, COMUNION]);
  });
});

describe("eventStorageOf: cómo se guardan", () => {
  it("una sola etapa se guarda como siempre, sin filas", () => {
    expect(eventStorageOf([PRE_1])).toEqual({ stage: "preconfirmation", grade: 1, targets: [] });
    expect(eventStorageOf([COMUNION])).toEqual({ stage: "communion", grade: 0, targets: [] });
  });

  it("las dos de catequesis para todos los cursos son 'ambas etapas', sin filas", () => {
    expect(eventStorageOf([CONF, PRE])).toEqual({ stage: "all", grade: 0, targets: [] });
  });

  it("cualquier otra combinación va en filas, en el orden de las etapas", () => {
    expect(eventStorageOf([POST, PRE_1, COMUNION])).toEqual({
      stage: "all",
      grade: 0,
      targets: [PRE_1, COMUNION, POST],
    });
  });

  it("las dos de catequesis con un curso concreto también van en filas", () => {
    expect(eventStorageOf([PRE_1, CONF])).toEqual({
      stage: "all",
      grade: 0,
      targets: [PRE_1, CONF],
    });
  });

  it("las etapas de monitores no tienen curso", () => {
    expect(eventStorageOf([{ stage: "communion", grade: 2 }])).toEqual({
      stage: "communion",
      grade: 0,
      targets: [],
    });
  });

  it("se lee igual que se guarda", () => {
    const combinaciones: EventTarget[][] = [
      [PRE_1],
      [COMUNION],
      [PRE, CONF],
      [PRE_1, CONF],
      [PRE_1, COMUNION, POST],
      [CONF, POST],
    ];

    for (const destinos of combinaciones) {
      expect(eventTargets(evento(eventStorageOf(destinos)))).toEqual(destinos);
    }
  });
});

describe("eventAppliesToStageGrades con varias etapas", () => {
  const PRECO_Y_COMUNION = evento({ targets: [PRE_1, COMUNION] });

  it("le llega a quien tiene alguna de sus etapas y cursos", () => {
    expect(eventAppliesToStageGrades(PRECO_Y_COMUNION, ["preconfirmation:1"])).toBe(true);
    expect(eventAppliesToStageGrades(PRECO_Y_COMUNION, ["communion:1"])).toBe(true);
  });

  it("no le llega al de otro curso de la misma etapa ni al de otra etapa", () => {
    expect(eventAppliesToStageGrades(PRECO_Y_COMUNION, ["preconfirmation:2"])).toBe(false);
    expect(eventAppliesToStageGrades(PRECO_Y_COMUNION, ["confirmation:1"])).toBe(false);
    expect(eventAppliesToStageGrades(PRECO_Y_COMUNION, ["postcommunion:1"])).toBe(false);
  });

  it("'ambas etapas' sigue sin llegar a los monitores", () => {
    expect(eventAppliesToStageGrades(evento({ stage: "all" }), ["communion:1"])).toBe(false);
  });
});

describe("la etiqueta de un evento de varias etapas", () => {
  it("enumera sus etapas", () => {
    const e = evento({ targets: [PRE_1, COMUNION] });

    expect(getEventAudienceLabel(e)).toBe("1º Preconfirmación · Comunión");
    expect(isTargetedEvent(e)).toBe(true);
  });

  it("'ambas etapas' para todos sigue sin etiqueta", () => {
    expect(isTargetedEvent(evento({}))).toBe(false);
  });
});
