/**
 * Qué reuniones le tocan a un monitor. Es la regla de
 * supabase/sql/event_monitor_invitees.sql vista desde el cliente: la de etapa,
 * a todos los de la etapa; la específica, solo a los monitores invitados.
 */

import { describe, expect, it } from "vitest";
import type { ParishEvent, User } from "../../types";
import { isEventVisibleTo } from "./stages";
import {
  getMeetingsCountingForMonitor,
  getMeetingsForMonitor,
  getMeetingsForStage,
  meetingAppliesToMonitor,
  meetingAppliesToStage,
} from "./monitors";

const evento = (cambios: Partial<ParishEvent>): ParishEvent => ({
  id: "ev",
  title: "Reunión",
  date: "2027-03-01T19:00:00",
  stage: "communion",
  grade: 0,
  inviteOnly: false,
  countsForAttendance: true,
  inviteeIds: [],
  monitorInviteeIds: [],
  ...cambios,
});

const ANA = { id: "mo-ana", stage: "communion" as const };
const LUIS = { id: "mo-luis", stage: "communion" as const };
const EVA = { id: "mo-eva", stage: "postcommunion" as const };

const DE_ETAPA = evento({ id: "etapa" });
// Las específicas del global tienen la etapa 'all': no dicen de qué etapa son.
const SOLO_ANA = evento({ id: "solo-ana", stage: "all", inviteOnly: true, monitorInviteeIds: ["mo-ana"] });
const SOLO_EVA = evento({ id: "solo-eva", stage: "all", inviteOnly: true, monitorInviteeIds: ["mo-eva"] });
const SOLO_CATEQUISTAS = evento({ id: "cat", stage: "all", inviteOnly: true, inviteeIds: ["pe-1"] });
const SOLO_ANA_NO_CUENTA = evento({ ...SOLO_ANA, id: "solo-ana-info", countsForAttendance: false });

describe("meetingAppliesToMonitor", () => {
  it("una reunión de etapa es de todos los monitores de la etapa", () => {
    expect(meetingAppliesToMonitor(DE_ETAPA, ANA)).toBe(true);
    expect(meetingAppliesToMonitor(DE_ETAPA, LUIS)).toBe(true);
    expect(meetingAppliesToMonitor(DE_ETAPA, EVA)).toBe(false);
  });

  it("una específica, solo de los monitores invitados", () => {
    expect(meetingAppliesToMonitor(SOLO_ANA, ANA)).toBe(true);
    expect(meetingAppliesToMonitor(SOLO_ANA, LUIS)).toBe(false);
    expect(meetingAppliesToMonitor(SOLO_ANA, EVA)).toBe(false);
  });

  it("la lista de perfiles invitados no le dice nada a un monitor", () => {
    expect(meetingAppliesToMonitor(SOLO_CATEQUISTAS, ANA)).toBe(false);
  });

  it("un evento sin la lista (copia vieja) no invita a nadie", () => {
    const viejo = { ...SOLO_ANA, monitorInviteeIds: undefined };
    expect(meetingAppliesToMonitor(viejo, ANA)).toBe(false);
  });
});

describe("las reuniones de una etapa", () => {
  const TODAS = [DE_ETAPA, SOLO_ANA, SOLO_EVA, SOLO_CATEQUISTAS];

  it("son las de etapa más las específicas que invitan a alguno de sus monitores", () => {
    expect(getMeetingsForStage(TODAS, "communion", [ANA, LUIS]).map((e) => e.id))
      .toEqual(["etapa", "solo-ana"]);
    expect(getMeetingsForStage(TODAS, "postcommunion", [EVA]).map((e) => e.id))
      .toEqual(["solo-eva"]);
  });

  it("una específica no sale en una etapa a la que no invita a nadie", () => {
    expect(meetingAppliesToStage(SOLO_ANA, "communion", ["mo-luis"])).toBe(false);
  });
});

describe("las reuniones de un monitor", () => {
  const TODAS = [DE_ETAPA, SOLO_ANA, SOLO_ANA_NO_CUENTA, SOLO_EVA];

  it("le tocan las de su etapa y las específicas a las que está invitado", () => {
    expect(getMeetingsForMonitor(TODAS, ANA).map((e) => e.id))
      .toEqual(["etapa", "solo-ana", "solo-ana-info"]);
    expect(getMeetingsForMonitor(TODAS, LUIS).map((e) => e.id)).toEqual(["etapa"]);
  });

  it("para su porcentaje, solo las que cuentan", () => {
    expect(getMeetingsCountingForMonitor(TODAS, ANA).map((e) => e.id))
      .toEqual(["etapa", "solo-ana"]);
  });
});

describe("quién ve una reunión específica de monitores", () => {
  // De monitorInviteeIds la RLS solo devuelve los monitores que el usuario
  // gestiona: si le llega alguno, es que son suyos.
  const coordinadorDeComunion = {
    id: "pe-coord",
    name: "COORD",
    email: "",
    role: "coordinator",
    stage: "communion",
    birthDate: "",
    attendanceHistory: [],
    stageGrades: [],
  } as unknown as User;

  it("el coordinador de la etapa la ve si invita a alguno de sus monitores", () => {
    expect(isEventVisibleTo(SOLO_ANA, coordinadorDeComunion)).toBe(true);
  });

  it("si la RLS no le ha dado ningún monitor de la lista, no", () => {
    expect(isEventVisibleTo({ ...SOLO_ANA, monitorInviteeIds: [] }, coordinadorDeComunion)).toBe(false);
  });

  it("a un monitor con usuario de la app no le basta: no coordina", () => {
    const monitorConUsuario = { ...coordinadorDeComunion, role: "catechist" } as User;
    expect(isEventVisibleTo(SOLO_ANA, monitorConUsuario)).toBe(false);
  });
});

describe("una reunión de varias etapas", () => {
  // event_targets.sql: un evento de etapa puede ir a varias. Tiene la etapa
  // 'all' y sus etapas van en `targets`.
  const COMUNION_Y_PRECO = evento({
    id: "varias",
    stage: "all",
    targets: [
      { stage: "preconfirmation", grade: 1 },
      { stage: "communion", grade: 0 },
    ],
  });

  it("les toca a los monitores de las etapas que tiene", () => {
    expect(meetingAppliesToMonitor(COMUNION_Y_PRECO, ANA)).toBe(true);
    expect(meetingAppliesToStage(COMUNION_Y_PRECO, "communion", [ANA.id, LUIS.id])).toBe(true);
  });

  it("no a los de una etapa que no tiene", () => {
    expect(meetingAppliesToMonitor(COMUNION_Y_PRECO, EVA)).toBe(false);
    expect(meetingAppliesToStage(COMUNION_Y_PRECO, "postcommunion", [EVA.id])).toBe(false);
  });

  it("'ambas etapas' sigue sin ser una reunión de monitores", () => {
    expect(meetingAppliesToMonitor(evento({ stage: "all" }), ANA)).toBe(false);
  });
});
