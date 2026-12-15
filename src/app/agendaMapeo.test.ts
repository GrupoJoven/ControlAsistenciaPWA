/**
 * La prueba del mapeo de la agenda.
 *
 * Las funciones `como*` son copias literales de los tres mapeos que había
 * -- `loaders.mapEventRow`, `addEvent` y `updateEvent` -- y de la rama de
 * caché antigua del lector. Están aquí para demostrar que uno solo dice lo
 * mismo, y para señalar la única diferencia que importaba.
 *
 * Esto es una prueba y no un chequeo de tipos a propósito: `tsc --noEmit` no
 * está en el build y tiene 168 errores previos. `npm test` sí corre.
 */

import { describe, expect, it } from "vitest";

import type { ParishEvent } from "../../types";
import { toCountsForAttendance, toEventGrade } from "../utils/stages";
import type { EventStage } from "../utils/stages";
import {
  COLUMNAS,
  COLUMNAS_ANTIGUAS,
  COLUMNAS_CON_INVITADOS,
  COLUMNAS_CON_TODOS_LOS_INVITADOS,
  COLUMNAS_COMPLETAS,
  LECTURAS_DE_LA_AGENDA,
  cambioDeInvitados,
  deCacheAntigua,
  destinatariosDelAviso,
  faltanInvitados,
  filaAEvento,
  destinosDeFila,
  filaDeAlta,
  filaDeDestino,
  filaDeEvento,
  filaDeInvitado,
  filaDeMonitorInvitado,
  invitadosDe,
  ordenadaPorFecha,
} from "./agendaMapeo";


/**
 * Los mapeos viejos no conocían los monitores invitados, que llegaron después
 * (event_monitor_invitees.sql). Para compararse con ellos se quita la lista.
 */
const sinMonitores = <T extends { monitorInviteeIds?: unknown; targets?: unknown }>(
  evento: T
) => {
  // Tampoco los destinatarios de varias etapas (event_targets.sql).
  const { monitorInviteeIds: _, targets: __, ...resto } = evento;
  return resto;
};


// ---------------------------------------------------------------------------
// Los tres mapeos viejos, copiados tal cual
// ---------------------------------------------------------------------------

/** `loaders.mapEventRow`. El camino canónico: por aquí entra toda la agenda. */
const comoMapEventRow = (e: any) => ({
  id: e.id,
  title: e.title,
  date: String(e.date),
  stage: (e.stage as EventStage | null) ?? "all",
  grade: toEventGrade(e.grade),
  inviteOnly: e.invite_only === true,
  countsForAttendance: toCountsForAttendance(e.counts_for_attendance),
  inviteeIds: Array.isArray(e.parish_event_invitees)
    ? e.parish_event_invitees.map((row: any) => String(row.profile_id))
    : [],
});

/** El `createdEvent` de `addEvent`, App.tsx. */
const comoAddEvent = (data: any, event: any, inviteeIds: string[]) => ({
  id: data.id,
  title: data.title,
  date: String(data.date),
  stage: (data.stage as EventStage) ?? event.stage,
  grade: toEventGrade(data.grade ?? event.grade),
  inviteOnly: (data.invite_only ?? event.inviteOnly) === true,
  countsForAttendance: toCountsForAttendance(
    data.counts_for_attendance ?? event.countsForAttendance
  ),
  inviteeIds,
});

/** El `updatedEvent` de `updateEvent`, App.tsx. */
const comoUpdateEvent = (
  current: any,
  data: any,
  changes: any,
  inviteeIds: string[]
) => ({
  ...current,
  title: data.title,
  date: String(data.date),
  stage: (data.stage as EventStage) ?? changes.stage,
  grade: toEventGrade(data.grade ?? changes.grade),
  countsForAttendance: toCountsForAttendance(
    data.counts_for_attendance ?? changes.countsForAttendance
  ),
  inviteeIds,
});

/** La rama de caché antigua de `loadEvents`. */
const comoCacheAntigua = (e: any) => ({
  ...e,
  stage: e.stage ?? "all",
  grade: toEventGrade(e.grade),
  inviteOnly: e.inviteOnly === true,
  countsForAttendance: toCountsForAttendance(e.countsForAttendance),
  inviteeIds: e.inviteeIds ?? [],
});

/** El diferencial de invitados que había dentro de `updateEvent`. */
const comoDiffDeInvitados = (current: any, inviteeIds: string[]) => ({
  anadir: inviteeIds.filter((pid) => !current.inviteeIds.includes(pid)),
  quitar: current.inviteeIds.filter((pid: string) => !inviteeIds.includes(pid)),
});

/** La decisión de destinatarios que había en `addEvent` y en `removeEvent`. */
const comoDestinatarios = (ev: any) =>
  ev.inviteOnly
    ? { userIds: ev.inviteeIds }
    : { stage: ev.stage, grade: ev.grade };


const FILA = {
  id: "ev-1",
  title: "Vigilia de Pentecostés",
  date: "2027-05-15T19:00:00+02:00",
  stage: "confirmation",
  grade: 2,
  invite_only: false,
  counts_for_attendance: true,
  parish_event_invitees: [],
};

const FILA_ESPECIFICA = {
  id: "ev-2",
  title: "Reunión de preparación",
  date: "2027-04-10T18:30:00+02:00",
  stage: "all",
  grade: 0,
  invite_only: true,
  counts_for_attendance: false,
  parish_event_invitees: [{ profile_id: "pe-1" }, { profile_id: "pe-2" }],
};


describe("filaAEvento", () => {
  it("mapea los siete campos y los invitados anidados", () => {
    expect(filaAEvento(FILA_ESPECIFICA)).toEqual({
      id: "ev-2",
      title: "Reunión de preparación",
      date: "2027-04-10T18:30:00+02:00",
      stage: "all",
      grade: 0,
      inviteOnly: true,
      countsForAttendance: false,
      inviteeIds: ["pe-1", "pe-2"],
      monitorInviteeIds: [],
      targets: [],
    });
  });

  it("sin invitados anidados, la lista sale vacía", () => {
    expect(filaAEvento({ id: "ev-9", title: "X", date: "2027-01-01" }).inviteeIds)
      .toEqual([]);
  });

  it("una fila sin etapa es un evento para todo el mundo", () => {
    expect(filaAEvento({ ...FILA, stage: null }).stage).toBe("all");
  });

  it("solo un false explícito deja el evento fuera del porcentaje", () => {
    expect(filaAEvento({ ...FILA, counts_for_attendance: false }).countsForAttendance).toBe(false);
    expect(filaAEvento({ ...FILA, counts_for_attendance: null }).countsForAttendance).toBe(true);
    expect(filaAEvento({ ...FILA, counts_for_attendance: undefined }).countsForAttendance).toBe(true);
  });

  it("un curso que no es 1 ni 2 significa todos los cursos", () => {
    expect(filaAEvento({ ...FILA, grade: 1 }).grade).toBe(1);
    expect(filaAEvento({ ...FILA, grade: 7 }).grade).toBe(0);
    expect(filaAEvento({ ...FILA, grade: null }).grade).toBe(0);
  });

  it("solo un true explícito hace específico un evento", () => {
    expect(filaAEvento({ ...FILA, invite_only: null }).inviteOnly).toBe(false);
    expect(filaAEvento({ ...FILA, invite_only: true }).inviteOnly).toBe(true);
  });

  it("la fecha se conserva con su hora: un evento cuenta desde que empieza", () => {
    expect(filaAEvento(FILA).date).toBe("2027-05-15T19:00:00+02:00");
  });

  it("las columnas son las que pedían las tres consultas", () => {
    expect(COLUMNAS).toBe(
      "id, title, date, stage, grade, invite_only, counts_for_attendance"
    );
    expect(COLUMNAS_ANTIGUAS).toBe("id, title, date, stage, grade");
    expect(COLUMNAS_CON_INVITADOS).toBe(
      "id, title, date, stage, grade, invite_only, counts_for_attendance, parish_event_invitees(profile_id)"
    );
  });
});


describe("filaAEvento dice lo mismo que los tres mapeos viejos", () => {
  const FILAS = [FILA, FILA_ESPECIFICA, { ...FILA, grade: 0, stage: "all" }];

  it("igual que mapEventRow", () => {
    for (const fila of FILAS) {
      expect(sinMonitores(filaAEvento(fila))).toEqual(comoMapEventRow(fila));
    }
  });

  it("igual que addEvent cuando la fila trae sus columnas", () => {
    for (const fila of FILAS) {
      const entrada = {
        stage: fila.stage,
        grade: fila.grade,
        inviteOnly: fila.invite_only,
        countsForAttendance: fila.counts_for_attendance,
      };
      const invitados = invitadosDe(fila.invite_only === true, ["pe-1", "pe-2"]);

      expect(sinMonitores({ ...filaAEvento(fila), inviteeIds: invitados }))
        .toEqual(comoAddEvent(fila, entrada, invitados));
    }
  });

  it("igual que updateEvent cuando la fila trae sus columnas", () => {
    const current = filaAEvento(FILA_ESPECIFICA);
    const cambios = {
      stage: "all",
      grade: 0,
      countsForAttendance: false,
    };
    const invitados = ["pe-1", "pe-3"];

    expect(sinMonitores({ ...filaAEvento(FILA_ESPECIFICA), inviteeIds: invitados })).toEqual(
      sinMonitores(comoUpdateEvent(current, FILA_ESPECIFICA, cambios, invitados))
    );
  });

  /**
   * La diferencia que importaba, y la razón de unificarlo: ante una fila sin
   * etapa, el lector decía "para todo el mundo" y las dos escrituras decían
   * "lo que pidió el usuario". No se puede disparar -- `parish_events.stage`
   * es `text NOT NULL DEFAULT 'all'` (stages.sql) --, pero de una fila sin
   * etapa solo puede haber una respuesta, y ahora es la del lector.
   */
  it("ante una fila sin etapa, gana la respuesta del lector", () => {
    const sinEtapa = { ...FILA, stage: null };
    const pidioConfirmacion = { stage: "confirmation", grade: 2 };

    expect(comoAddEvent(sinEtapa, pidioConfirmacion, []).stage).toBe("confirmation");
    expect(comoMapEventRow(sinEtapa).stage).toBe("all");
    expect(filaAEvento(sinEtapa).stage).toBe("all");
  });
});


describe("deCacheAntigua", () => {
  it("rellena lo que una copia vieja no traía", () => {
    const viejo = { id: "ev-7", title: "Retiro", date: "2026-02-01" } as unknown as ParishEvent;

    expect(deCacheAntigua(viejo)).toEqual({
      id: "ev-7",
      title: "Retiro",
      date: "2026-02-01",
      stage: "all",
      grade: 0,
      inviteOnly: false,
      countsForAttendance: true,
      inviteeIds: [],
      monitorInviteeIds: [],
      targets: [],
    });
  });

  it("dice lo mismo que la rama que había en loadEvents", () => {
    const casos = [
      { id: "a", title: "A", date: "2026-01-01" },
      { id: "b", title: "B", date: "2026-01-02", stage: "confirmation", grade: 1 },
      { id: "c", title: "C", date: "2026-01-03", inviteOnly: true, inviteeIds: ["p1"] },
      { id: "d", title: "D", date: "2026-01-04", countsForAttendance: false },
    ] as unknown as ParishEvent[];

    for (const viejo of casos) {
      expect(sinMonitores(deCacheAntigua(viejo))).toEqual(comoCacheAntigua(viejo));
    }
  });
});


describe("los invitados", () => {
  it("un evento de etapa no tiene invitados, se pasen o no", () => {
    expect(invitadosDe(false, ["pe-1", "pe-2"])).toEqual([]);
  });

  it("un evento específico los conserva sin repetidos", () => {
    expect(invitadosDe(true, ["pe-1", "pe-2", "pe-1"])).toEqual(["pe-1", "pe-2"]);
  });

  it("un evento específico sin invitados no se puede guardar", () => {
    expect(faltanInvitados(true, [])).toBe(true);
    expect(faltanInvitados(true, ["pe-1"])).toBe(false);
  });

  it("un evento de etapa sin invitados es perfectamente normal", () => {
    expect(faltanInvitados(false, [])).toBe(false);
  });

  it("la fila de una invitación es la pareja", () => {
    expect(filaDeInvitado("ev-1", "pe-1")).toEqual({
      event_id: "ev-1",
      profile_id: "pe-1",
    });
  });
});


describe("cambioDeInvitados", () => {
  it("calcula lo que hay que añadir y lo que hay que quitar", () => {
    expect(cambioDeInvitados(["pe-1", "pe-2"], ["pe-2", "pe-3"])).toEqual({
      anadir: ["pe-3"],
      quitar: ["pe-1"],
    });
  });

  it("sin cambios, no hay nada que escribir", () => {
    expect(cambioDeInvitados(["pe-1"], ["pe-1"])).toEqual({
      anadir: [],
      quitar: [],
    });
  });

  it("dice lo mismo que el diferencial que había en updateEvent", () => {
    const casos: [string[], string[]][] = [
      [[], ["pe-1"]],
      [["pe-1"], ["pe-1", "pe-2"]],
      [["pe-1", "pe-2"], ["pe-2"]],
      [["pe-1", "pe-2"], ["pe-3"]],
    ];

    for (const [actuales, deseados] of casos) {
      expect(cambioDeInvitados(actuales, deseados)).toEqual(
        comoDiffDeInvitados({ inviteeIds: actuales }, deseados)
      );
    }
  });

  /**
   * La invariante del orden: añadir primero y quitar después. Si se hiciera al
   * revés, entre las dos consultas el evento se quedaría sin invitados, y un
   * evento específico sin invitados no lo ve nadie. La prueba simula las dos
   * órdenes y comprueba el estado intermedio.
   */
  it("añadiendo primero, en ningún momento se queda sin invitados", () => {
    const actuales = ["pe-1"];
    const deseados = ["pe-2"];
    const cambio = cambioDeInvitados(actuales, deseados);

    const trasAnadir = [...actuales, ...cambio.anadir];
    expect(trasAnadir.length).toBeGreaterThan(0);

    const trasQuitar = trasAnadir.filter((id) => !cambio.quitar.includes(id));
    expect(trasQuitar).toEqual(["pe-2"]);
    expect(trasQuitar.length).toBeGreaterThan(0);
  });

  it("quitando primero, sí se quedaría sin invitados: por eso no se hace así", () => {
    const actuales = ["pe-1"];
    const deseados = ["pe-2"];
    const cambio = cambioDeInvitados(actuales, deseados);

    const trasQuitar = actuales.filter((id) => !cambio.quitar.includes(id));

    expect(trasQuitar).toEqual([]);
  });
});


describe("destinatariosDelAviso", () => {
  it("de un evento de etapa, la etapa y el curso", () => {
    expect(
      destinatariosDelAviso({
        inviteOnly: false,
        stage: "confirmation",
        grade: 2,
        inviteeIds: [],
      })
    ).toEqual({ stage: "confirmation", grade: 2 });
  });

  it("de uno específico, los invitados y nadie más", () => {
    expect(
      destinatariosDelAviso({
        inviteOnly: true,
        stage: "all",
        grade: 0,
        inviteeIds: ["pe-1", "pe-2"],
      })
    ).toEqual({ userIds: ["pe-1", "pe-2"] });
  });

  it("dice lo mismo que la decisión que estaba dos veces en App", () => {
    const casos = [
      { inviteOnly: false, stage: "all" as EventStage, grade: 0 as const, inviteeIds: [] },
      { inviteOnly: true, stage: "all" as EventStage, grade: 0 as const, inviteeIds: ["pe-1"] },
      { inviteOnly: false, stage: "preconfirmation" as EventStage, grade: 1 as const, inviteeIds: [] },
    ];

    for (const ev of casos) {
      expect(destinatariosDelAviso(ev)).toEqual(comoDestinatarios(ev));
    }
  });

  it("no comparte la lista de invitados del evento", () => {
    const evento = {
      inviteOnly: true,
      stage: "all" as EventStage,
      grade: 0 as const,
      inviteeIds: ["pe-1"],
    };

    const destinatarios = destinatariosDelAviso(evento) as { userIds: string[] };
    destinatarios.userIds.push("pe-9");

    expect(evento.inviteeIds).toEqual(["pe-1"]);
  });
});


describe("lo que se escribe", () => {
  const DATOS = {
    title: "Vigilia",
    date: "2027-05-15T19:00:00+02:00",
    stage: "confirmation" as EventStage,
    grade: 2 as const,
    countsForAttendance: true,
  };

  it("la edición no manda invite_only: la clase de evento no se cambia", () => {
    expect(filaDeEvento(DATOS)).toEqual({
      title: "Vigilia",
      date: "2027-05-15T19:00:00+02:00",
      stage: "confirmation",
      grade: 2,
      counts_for_attendance: true,
    });

    expect(Object.keys(filaDeEvento(DATOS)).includes("invite_only")).toBe(false);
  });

  it("el alta es la edición más invite_only", () => {
    expect(filaDeAlta({ ...DATOS, inviteOnly: true })).toEqual({
      ...filaDeEvento(DATOS),
      invite_only: true,
    });
  });

  it("va y vuelve: lo escrito se lee igual", () => {
    const fila = filaDeAlta({ ...DATOS, inviteOnly: false });
    const evento = filaAEvento({ id: "ev-9", ...fila });

    expect(evento).toEqual({
      id: "ev-9",
      title: "Vigilia",
      date: "2027-05-15T19:00:00+02:00",
      stage: "confirmation",
      grade: 2,
      inviteOnly: false,
      countsForAttendance: true,
      inviteeIds: [],
      monitorInviteeIds: [],
      targets: [],
    });
  });
});


describe("ordenadaPorFecha", () => {
  const eventos = [
    { id: "c", date: "2027-05-15T19:00:00+02:00" },
    { id: "a", date: "2027-01-02T10:00:00+01:00" },
    { id: "b", date: "2027-01-02T18:00:00+01:00" },
  ] as unknown as ParishEvent[];

  it("ordena por fecha y hora", () => {
    expect(ordenadaPorFecha(eventos).map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("dice lo mismo que el sort que había en el alta y en la edición", () => {
    const comoApp = [...eventos].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    expect(ordenadaPorFecha(eventos)).toEqual(comoApp);
  });

  it("no toca la lista original", () => {
    const copia = [...eventos];
    ordenadaPorFecha(eventos);
    expect(eventos).toEqual(copia);
  });
});


// ---------------------------------------------------------------------------
// Los monitores invitados (event_monitor_invitees.sql)
// ---------------------------------------------------------------------------

describe("los monitores invitados", () => {
  it("se leen anidados con su propia tabla", () => {
    expect(COLUMNAS_CON_TODOS_LOS_INVITADOS).toBe(
      `${COLUMNAS_CON_INVITADOS}, parish_event_monitor_invitees(monitor_id)`
    );

    const evento = filaAEvento({
      ...FILA_ESPECIFICA,
      parish_event_monitor_invitees: [{ monitor_id: "mo-1" }, { monitor_id: "mo-2" }],
    });

    expect(evento.inviteeIds).toEqual(["pe-1", "pe-2"]);
    expect(evento.monitorInviteeIds).toEqual(["mo-1", "mo-2"]);
  });

  it("sin la tabla (la lectura de reserva) la lista sale vacía", () => {
    expect(filaAEvento(FILA_ESPECIFICA).monitorInviteeIds).toEqual([]);
  });

  it("una copia offline de antes no los trae y se quedan en ninguno", () => {
    const viejo = { id: "ev-7", title: "Retiro", date: "2026-02-01" } as unknown as ParishEvent;

    expect(deCacheAntigua(viejo).monitorInviteeIds).toEqual([]);
  });

  it("un evento con solo monitores invitados se puede guardar", () => {
    expect(faltanInvitados(true, [], ["mo-1"])).toBe(false);
    expect(faltanInvitados(true, [], [])).toBe(true);
  });

  it("la fila de una invitación de monitor es la pareja", () => {
    expect(filaDeMonitorInvitado("ev-1", "mo-1")).toEqual({
      event_id: "ev-1",
      monitor_id: "mo-1",
    });
  });

  it("los monitores no reciben aviso: solo los perfiles invitados", () => {
    expect(
      destinatariosDelAviso({
        inviteOnly: true,
        stage: "all",
        grade: 0,
        inviteeIds: [],
      })
    ).toEqual({ userIds: [] });
  });
});


describe("los destinatarios de varias etapas", () => {
  it("se leen anidados, en el orden de las etapas, y con su curso", () => {
    const evento = filaAEvento({
      ...FILA,
      stage: "all",
      grade: 0,
      parish_event_targets: [
        { stage: "postcommunion", grade: 0 },
        { stage: "preconfirmation", grade: "1" },
      ],
    });

    expect(evento.targets).toEqual([
      { stage: "preconfirmation", grade: 1 },
      { stage: "postcommunion", grade: 0 },
    ]);
  });

  it("sin filas, o con una etapa desconocida, no hay destinatarios", () => {
    expect(filaAEvento(FILA).targets).toEqual([]);
    expect(destinosDeFila([{ stage: "otra", grade: 0 }])).toEqual([]);
    expect(destinosDeFila(null)).toEqual([]);
  });

  it("una copia offline sin destinatarios se queda sin ellos", () => {
    const { targets: _, ...viejo } = filaAEvento(FILA);
    expect(deCacheAntigua(viejo as ParishEvent).targets).toEqual([]);
  });

  it("la fila que se escribe", () => {
    expect(filaDeDestino("ev-1", { stage: "confirmation", grade: 2 })).toEqual({
      event_id: "ev-1",
      stage: "confirmation",
      grade: 2,
    });
  });

  it("la agenda se lee primero con todo y cae a las lecturas de antes", () => {
    expect(COLUMNAS_COMPLETAS).toContain("parish_event_targets(stage, grade)");
    expect(LECTURAS_DE_LA_AGENDA).toEqual([
      COLUMNAS_COMPLETAS,
      COLUMNAS_CON_TODOS_LOS_INVITADOS,
      COLUMNAS_CON_INVITADOS,
      COLUMNAS_ANTIGUAS,
    ]);
  });

  it("el aviso de un evento de varias etapas lleva todas, y la primera aparte", () => {
    expect(
      destinatariosDelAviso({
        inviteOnly: false,
        stage: "all",
        grade: 0,
        inviteeIds: [],
        targets: [
          { stage: "preconfirmation", grade: 1 },
          { stage: "communion", grade: 0 },
        ],
      })
    ).toEqual({
      stage: "preconfirmation",
      grade: 1,
      targets: [
        { stage: "preconfirmation", grade: 1 },
        { stage: "communion", grade: 0 },
      ],
    });
  });

  it("el de uno específico sigue yendo solo a los invitados", () => {
    expect(
      destinatariosDelAviso({
        inviteOnly: true,
        stage: "all",
        grade: 0,
        inviteeIds: ["pe-1"],
        targets: [{ stage: "communion", grade: 0 }],
      })
    ).toEqual({ userIds: ["pe-1"] });
  });
});
