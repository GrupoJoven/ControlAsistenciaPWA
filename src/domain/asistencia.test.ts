/**
 * Prueba de caracterización del cálculo de asistencia.
 *
 * Esto NO comprueba que el cálculo sea correcto: comprueba que el módulo
 * unificado da exactamente los mismos números que las tres implementaciones que
 * sustituye. Por eso las viejas están copiadas más abajo, tal cual estaban en
 * `types.ts` y `src/utils/monitors.ts` antes de unificar, y se comparan caso por
 * caso.
 *
 * Es lo que se hizo a mano en ec932dd —extraer las dos funciones, transpilarlas
 * y comparar 12 casos— y que luego se tiró. Aquí se queda.
 *
 * Único cambio respecto al original: donde las viejas llamaban a
 * `getAcademicYearCutoff(year)` o a `isPastEvent(date, year)`, aquí se les pasa
 * `hoy` y `ahora`. Es equivalente por construcción, porque
 * `getAcademicYearCutoff(year) === corteDelCurso(year, hoy())`, y hace falta
 * para que la prueba no dependa de cuándo se ejecute.
 *
 * Cuando toque cambiar una regla de verdad (el `null` en vez de 100, por
 * ejemplo), esta prueba tiene que fallar: eso es que está haciendo su trabajo.
 * Entonces se actualiza la referencia a conciencia, no se borra.
 */

import { describe, expect, it } from "vitest";

import {
  CASILLAS_CATEQUESIS,
  CASILLAS_COMUNION,
  CASILLAS_POSTCOMUNION,
  calcularTasa,
  diasLectivosDelCurso,
  ocasionesPasadas,
  pesoDelDia,
  type Casilla,
  type ConfiguracionDeCasillas,
  type EstadoAsistencia,
} from "./asistencia";
import { buildAcademicYear, isPastEvent, type AcademicYear } from "../utils/academicYear";

// ---------------------------------------------------------------------------
// REFERENCIA — el código de antes, copiado literalmente
// ---------------------------------------------------------------------------

type Estado = EstadoAsistencia | undefined;

/** types.ts: calculateAttendanceWeight */
const refPesoDelDia = (record: { catechism?: Estado; mass?: Estado }): number => {
  let score = 0;
  // Catechism (0.6): Present = 0.6, Late = 0.3, Absent = 0
  if (record.catechism === "present") score += 0.6;
  else if (record.catechism === "late") score += 0.3;

  // Mass (0.4): Present = 0.4, Late = 0.2, Absent = 0
  if (record.mass === "present") score += 0.4;
  else if (record.mass === "late") score += 0.2;

  return score;
};

type RegistroAlumno = { date: string; catechism?: Estado; mass?: Estado };

/** types.ts: calculateStudentRate */
const refTasaAlumno = (
  attendanceHistory: RegistroAlumno[],
  classDays: string[],
  year: AcademicYear,
  hoy: string
): number => {
  const cutoff = hoy < year.end ? hoy : year.end;

  const relevantClassDays = classDays.filter((day) => day >= year.start && day <= cutoff);

  if (relevantClassDays.length === 0) return 100;

  let totalPointsEarned = 0;
  relevantClassDays.forEach((day) => {
    const record = attendanceHistory.find((h) => h.date === day);
    if (record) {
      totalPointsEarned += refPesoDelDia(record);
    }
  });

  const rate = Math.round((totalPointsEarned / relevantClassDays.length) * 100);
  return Math.min(100, Math.max(0, rate));
};

type RegistroCatequista = {
  date: string;
  type: "class" | "event";
  status?: Estado;
  catechism?: Estado;
  mass?: Estado;
  refId?: string;
};

/**
 * types.ts: calculateCatechistRate. Recibe los eventos ya filtrados por
 * audiencia, que es lo que hacía `getEventsCountingForUser` antes de entrar.
 *
 * Nótese que NO acota a 0-100, al revés que la del alumno. La prueba sirve
 * también para comprobar que ese acotado es inocuo.
 */
const refTasaCatequista = (
  attendanceHistory: RegistroCatequista[],
  classDays: string[],
  applicableEvents: { id: string; date: string }[],
  year: AcademicYear,
  hoy: string,
  ahora: number
): number => {
  const cutoff = hoy < year.end ? hoy : year.end;

  const pastClassDays = classDays.filter((day) => day >= year.start && day <= cutoff);
  const pastEvents = applicableEvents.filter((e) => isPastEvent(e.date, year, ahora));

  const totalOccurrences = pastClassDays.length + pastEvents.length;
  if (totalOccurrences === 0) return 100;

  let earnedPoints = 0;
  const history = attendanceHistory || [];

  pastClassDays.forEach((day) => {
    const record = history.find((h) => h.date === day && h.type === "class");
    if (record) {
      earnedPoints += refPesoDelDia(record);
    }
  });

  pastEvents.forEach((event) => {
    const record = history.find((h) => h.refId === event.id && h.type === "event");
    if (record && record.status === "present") earnedPoints += 1;
  });

  return Math.round((earnedPoints / totalOccurrences) * 100);
};

type EtapaMonitor = "communion" | "postcommunion";
type RegistroMonitor = {
  date: string;
  type: "activity" | "event";
  activity?: Estado;
  mass?: Estado;
  status?: Estado;
  refId?: string;
};

/** src/utils/monitors.ts: MONITOR_STAGE_CONFIG, solo slots y weights */
const REF_CONFIG_MONITOR: Record<
  EtapaMonitor,
  { slots: ("mass" | "activity")[]; weights: Record<"mass" | "activity", number> }
> = {
  communion: { slots: ["activity"], weights: { activity: 1, mass: 0 } },
  postcommunion: { slots: ["mass", "activity"], weights: { mass: 0.4, activity: 0.6 } },
};

/** src/utils/monitors.ts: calculateMonitorDayWeight */
const refPesoDelDiaMonitor = (
  stage: EtapaMonitor,
  record: { activity?: Estado; mass?: Estado } | null | undefined
): number => {
  const config = REF_CONFIG_MONITOR[stage];
  let score = 0;

  for (const slot of config.slots) {
    const status = slot === "mass" ? record?.mass : record?.activity;
    const weight = config.weights[slot];

    if (status === "present") score += weight;
    else if (status === "late") score += weight / 2;
  }

  return score;
};

/** src/utils/monitors.ts: calculateMonitorRate, con las reuniones ya filtradas */
const refTasaMonitor = (
  stage: EtapaMonitor,
  attendanceHistory: RegistroMonitor[],
  activityDays: string[],
  meetings: { id: string; date: string }[],
  year: AcademicYear,
  hoy: string,
  ahora: number
): number => {
  const cutoff = hoy < year.end ? hoy : year.end;

  const pastDays = activityDays.filter((day) => day >= year.start && day <= cutoff);
  const pastMeetings = meetings.filter((event) => isPastEvent(event.date, year, ahora));

  const totalOccurrences = pastDays.length + pastMeetings.length;
  if (totalOccurrences === 0) return 100;

  const history = attendanceHistory ?? [];
  let earnedPoints = 0;

  for (const day of pastDays) {
    const record = history.find((h) => h.date === day && h.type === "activity");
    earnedPoints += refPesoDelDiaMonitor(stage, record);
  }

  for (const meeting of pastMeetings) {
    const record = history.find((h) => h.type === "event" && h.refId === meeting.id);
    if (record?.status === "present") earnedPoints += 1;
  }

  return Math.round((earnedPoints / totalOccurrences) * 100);
};

// ---------------------------------------------------------------------------
// Lo que hace ahora la app en cada sitio de llamada
// ---------------------------------------------------------------------------

const tasaAlumno = (
  historial: RegistroAlumno[],
  diasLectivos: string[],
  curso: AcademicYear,
  hoy: string
) =>
  calcularTasa({
    casillas: CASILLAS_CATEQUESIS,
    diasLectivos: diasLectivosDelCurso(diasLectivos, curso, hoy),
    registrosDeDia: historial,
  });

const tasaCatequista = (
  historial: RegistroCatequista[],
  diasLectivos: string[],
  eventos: { id: string; date: string }[],
  curso: AcademicYear,
  hoy: string,
  ahora: number
) =>
  calcularTasa({
    casillas: CASILLAS_CATEQUESIS,
    diasLectivos: diasLectivosDelCurso(diasLectivos, curso, hoy),
    registrosDeDia: historial.filter((h) => h.type === "class"),
    ocasiones: ocasionesPasadas(eventos, curso, ahora),
    registrosDeOcasion: historial.filter((h) => h.type === "event"),
  });

const CASILLAS_POR_ETAPA: Record<EtapaMonitor, ConfiguracionDeCasillas> = {
  communion: CASILLAS_COMUNION,
  postcommunion: CASILLAS_POSTCOMUNION,
};

const tasaMonitor = (
  etapa: EtapaMonitor,
  historial: RegistroMonitor[],
  diasActividad: string[],
  reuniones: { id: string; date: string }[],
  curso: AcademicYear,
  hoy: string,
  ahora: number
) =>
  calcularTasa({
    casillas: CASILLAS_POR_ETAPA[etapa],
    diasLectivos: diasLectivosDelCurso(diasActividad, curso, hoy),
    registrosDeDia: historial.filter((h) => h.type === "activity"),
    ocasiones: ocasionesPasadas(reuniones, curso, ahora),
    registrosDeOcasion: historial.filter((h) => h.type === "event"),
  });

// ---------------------------------------------------------------------------
// Utilidades de la prueba
// ---------------------------------------------------------------------------

const ESTADOS: Estado[] = ["present", "absent", "late", undefined];

const CURSO = buildAcademicYear(2026);
/** A mitad de curso, para que el corte sea `hoy` y no el final. */
const HOY = "2027-02-15";
const AHORA = new Date("2027-02-15T12:00:00").getTime();

/** Días lectivos de ejemplo: siete pasados y dos futuros, que no deben contar. */
const DIAS = [
  "2026-10-04",
  "2026-10-11",
  "2026-10-18",
  "2026-11-08",
  "2026-11-15",
  "2026-12-13",
  "2027-01-17",
  "2027-03-07",
  "2027-04-11",
];
const DIAS_PASADOS = DIAS.slice(0, 7);

/** Generador determinista: la prueba tiene que fallar siempre o nunca. */
const crearAzar = (semilla: number) => {
  let estado = semilla;
  return () => {
    estado = (estado * 1103515245 + 12345) % 2147483648;
    return estado / 2147483648;
  };
};

const elige = <T,>(azar: () => number, opciones: readonly T[]): T =>
  opciones[Math.floor(azar() * opciones.length)];

// ---------------------------------------------------------------------------
// El peso de un día
// ---------------------------------------------------------------------------

describe("pesoDelDia", () => {
  it("coincide con calculateAttendanceWeight en las 16 combinaciones", () => {
    const comprobadas: string[] = [];

    for (const catechism of ESTADOS) {
      for (const mass of ESTADOS) {
        const registro = { date: "2026-10-04", catechism, mass };

        expect(pesoDelDia(CASILLAS_CATEQUESIS, registro)).toBe(refPesoDelDia(registro));
        comprobadas.push(`${catechism}/${mass}`);
      }
    }

    expect(comprobadas).toHaveLength(16);
  });

  it("mantiene los pesos exactos que ve la gente", () => {
    const peso = (catechism: Estado, mass: Estado) =>
      pesoDelDia(CASILLAS_CATEQUESIS, { date: "2026-10-04", catechism, mass });

    expect(peso("present", "present")).toBe(1);
    expect(peso("present", "absent")).toBe(0.6);
    expect(peso("absent", "present")).toBe(0.4);
    expect(peso("late", "late")).toBe(0.5);
    expect(peso("late", "absent")).toBe(0.3);
    expect(peso("absent", "late")).toBe(0.2);
    expect(peso("absent", "absent")).toBe(0);
    expect(peso(undefined, undefined)).toBe(0);
  });

  it("coincide con calculateMonitorDayWeight en las dos etapas", () => {
    for (const etapa of ["communion", "postcommunion"] as EtapaMonitor[]) {
      for (const activity of ESTADOS) {
        for (const mass of ESTADOS) {
          const registro = { date: "2026-10-04", activity, mass };

          expect(pesoDelDia(CASILLAS_POR_ETAPA[etapa], registro)).toBe(
            refPesoDelDiaMonitor(etapa, registro)
          );
        }
      }
    }
  });

  it("un día sin registro vale 0", () => {
    expect(pesoDelDia(CASILLAS_CATEQUESIS, undefined)).toBe(0);
    expect(pesoDelDia(CASILLAS_CATEQUESIS, null)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// La tasa de un alumno
// ---------------------------------------------------------------------------

describe("calcularTasa, alumnos", () => {
  const casos: { nombre: string; historial: RegistroAlumno[]; dias?: string[] }[] = [
    { nombre: "sin ningún registro", historial: [] },
    {
      nombre: "el caso de ec932dd: 3 días de 7",
      historial: DIAS_PASADOS.slice(0, 3).map((date) => ({
        date,
        catechism: "present" as const,
        mass: "present" as const,
      })),
    },
    {
      nombre: "solo catequesis, nunca misa",
      historial: DIAS_PASADOS.map((date) => ({
        date,
        catechism: "present" as const,
        mass: "absent" as const,
      })),
    },
    {
      nombre: "solo misa, nunca catequesis",
      historial: DIAS_PASADOS.map((date) => ({
        date,
        catechism: "absent" as const,
        mass: "present" as const,
      })),
    },
    {
      nombre: "siempre tarde a todo",
      historial: DIAS_PASADOS.map((date) => ({
        date,
        catechism: "late" as const,
        mass: "late" as const,
      })),
    },
    {
      nombre: "asistencia perfecta",
      historial: DIAS_PASADOS.map((date) => ({
        date,
        catechism: "present" as const,
        mass: "present" as const,
      })),
    },
    {
      nombre: "registros de días que no son lectivos",
      historial: [
        { date: "2026-10-05", catechism: "present", mass: "present" },
        { date: "2026-10-06", catechism: "present", mass: "present" },
      ],
    },
    {
      nombre: "registros de días lectivos futuros, que aún no cuentan",
      historial: [
        { date: "2027-03-07", catechism: "present", mass: "present" },
        { date: "2027-04-11", catechism: "present", mass: "present" },
      ],
    },
    {
      nombre: "registros de otro curso",
      historial: [
        { date: "2025-10-04", catechism: "present", mass: "present" },
        { date: "2026-05-10", catechism: "present", mass: "present" },
      ],
    },
    { nombre: "curso sin días lectivos todavía", historial: [], dias: [] },
    {
      nombre: "fecha repetida: manda el primer registro",
      historial: [
        { date: "2026-10-04", catechism: "present", mass: "present" },
        { date: "2026-10-04", catechism: "absent", mass: "absent" },
      ],
    },
  ];

  for (const caso of casos) {
    it(`coincide con calculateStudentRate: ${caso.nombre}`, () => {
      const dias = caso.dias ?? DIAS;

      expect(tasaAlumno(caso.historial, dias, CURSO, HOY).media).toBe(
        refTasaAlumno(caso.historial, dias, CURSO, HOY)
      );
    });
  }

  it("da los porcentajes que ve el catequista en Mis catecúmenos", () => {
    const conTodo = (estado: Estado) =>
      DIAS_PASADOS.map((date) => ({ date, catechism: estado, mass: estado }));

    expect(tasaAlumno(conTodo("present").slice(0, 3), DIAS, CURSO, HOY).media).toBe(43);
    expect(tasaAlumno(conTodo("late"), DIAS, CURSO, HOY).media).toBe(50);
    expect(tasaAlumno([], DIAS, CURSO, HOY).media).toBe(0);
    expect(tasaAlumno([], [], CURSO, HOY).media).toBe(100);
  });

  it("separa la media del número de días con registro", () => {
    const tres = DIAS_PASADOS.slice(0, 3).map((date) => ({
      date,
      catechism: "present" as const,
      mass: "present" as const,
    }));

    const tasa = tasaAlumno(tres, DIAS, CURSO, HOY);

    expect(tasa.media).toBe(43);
    expect(tasa.diasConRegistro).toBe(3);
    expect(tasa.diasLectivos).toBe(7);
  });

  it("desglosa catequesis y misa por separado", () => {
    const historial = DIAS_PASADOS.map((date) => ({
      date,
      catechism: "present" as const,
      mass: "absent" as const,
    }));

    const tasa = tasaAlumno(historial, DIAS, CURSO, HOY);

    expect(tasa.porCasilla.catechism).toBe(100);
    expect(tasa.porCasilla.mass).toBe(0);
    expect(tasa.media).toBe(60);
  });

  it("coincide en 500 historiales generados", () => {
    const azar = crearAzar(20261201);

    for (let i = 0; i < 500; i++) {
      const historial: RegistroAlumno[] = DIAS.filter(() => azar() > 0.35).map((date) => ({
        date,
        catechism: elige(azar, ESTADOS),
        mass: elige(azar, ESTADOS),
      }));

      expect(tasaAlumno(historial, DIAS, CURSO, HOY).media).toBe(
        refTasaAlumno(historial, DIAS, CURSO, HOY)
      );
    }
  });
});

// ---------------------------------------------------------------------------
// La tasa de un catequista
// ---------------------------------------------------------------------------

describe("calcularTasa, equipo", () => {
  const EVENTOS = [
    { id: "ev-1", date: "2026-10-25T18:00:00" },
    { id: "ev-2", date: "2026-12-20T11:00:00" },
    { id: "ev-3", date: "2027-05-30T18:00:00" },
  ];

  it("coincide con calculateCatechistRate sin eventos", () => {
    const historial: RegistroCatequista[] = DIAS_PASADOS.map((date) => ({
      date,
      type: "class" as const,
      catechism: "present" as const,
      mass: "late" as const,
    }));

    expect(tasaCatequista(historial, DIAS, [], CURSO, HOY, AHORA).media).toBe(
      refTasaCatequista(historial, DIAS, [], CURSO, HOY, AHORA)
    );
  });

  it("coincide con el caso del commit: 5,1 puntos de 9", () => {
    const historial: RegistroCatequista[] = [
      ...DIAS_PASADOS.map((date) => ({
        date,
        type: "class" as const,
        catechism: "present" as const,
        mass: "absent" as const,
      })),
      { date: "2026-10-25", type: "event", refId: "ev-1", status: "present" },
      { date: "2026-12-20", type: "event", refId: "ev-2", status: "late" },
    ];

    const tasa = tasaCatequista(historial, DIAS, EVENTOS, CURSO, HOY, AHORA);

    // 7 días × 0,6 = 4,2, más una reunión presente = 5,2 sobre 9 ocasiones.
    // Un retraso en un evento no puntúa, que es la regla que el informe no
    // aplicaba.
    expect(tasa.puntos).toBeCloseTo(5.2, 10);
    expect(tasa.ocasiones).toBe(9);
    expect(tasa.media).toBe(refTasaCatequista(historial, DIAS, EVENTOS, CURSO, HOY, AHORA));
  });

  it("no cuenta un evento que todavía no ha empezado", () => {
    const tasa = tasaCatequista([], DIAS, EVENTOS, CURSO, HOY, AHORA);

    // ev-3 es de mayo: fuera. Quedan 7 días y 2 eventos.
    expect(tasa.ocasionesBinarias).toBe(2);
    expect(tasa.ocasiones).toBe(9);
  });

  it("coincide en 500 historiales generados", () => {
    const azar = crearAzar(975310);

    for (let i = 0; i < 500; i++) {
      const historial: RegistroCatequista[] = [
        ...DIAS.filter(() => azar() > 0.3).map((date) => ({
          date,
          type: "class" as const,
          catechism: elige(azar, ESTADOS),
          mass: elige(azar, ESTADOS),
        })),
        ...EVENTOS.filter(() => azar() > 0.3).map((evento) => ({
          date: evento.date.slice(0, 10),
          type: "event" as const,
          refId: evento.id,
          status: elige(azar, ESTADOS),
        })),
      ];

      const eventos = EVENTOS.filter(() => azar() > 0.2);

      expect(tasaCatequista(historial, DIAS, eventos, CURSO, HOY, AHORA).media).toBe(
        refTasaCatequista(historial, DIAS, eventos, CURSO, HOY, AHORA)
      );
    }
  });
});

// ---------------------------------------------------------------------------
// La tasa de un monitor
// ---------------------------------------------------------------------------

describe("calcularTasa, monitores", () => {
  const REUNIONES = [
    { id: "re-1", date: "2026-11-22T17:00:00" },
    { id: "re-2", date: "2027-06-05T17:00:00" },
  ];

  it("en comunión el día entero vale por la actividad", () => {
    const historial: RegistroMonitor[] = DIAS_PASADOS.map((date) => ({
      date,
      type: "activity" as const,
      activity: "present" as const,
    }));

    const tasa = tasaMonitor("communion", historial, DIAS, [], CURSO, HOY, AHORA);

    expect(tasa.media).toBe(100);
    expect(tasa.porCasilla.activity).toBe(100);
    expect(tasa.porCasilla.mass).toBeUndefined();
  });

  it("en postcomunión reparte 0,6 actividad y 0,4 misa", () => {
    const historial: RegistroMonitor[] = DIAS_PASADOS.map((date) => ({
      date,
      type: "activity" as const,
      activity: "present" as const,
      mass: "absent" as const,
    }));

    expect(tasaMonitor("postcommunion", historial, DIAS, [], CURSO, HOY, AHORA).media).toBe(60);
  });

  for (const etapa of ["communion", "postcommunion"] as EtapaMonitor[]) {
    it(`coincide con calculateMonitorRate en 500 historiales generados: ${etapa}`, () => {
      const azar = crearAzar(etapa === "communion" ? 4242 : 8484);

      for (let i = 0; i < 500; i++) {
        const historial: RegistroMonitor[] = [
          ...DIAS.filter(() => azar() > 0.3).map((date) => ({
            date,
            type: "activity" as const,
            activity: elige(azar, ESTADOS),
            mass: elige(azar, ESTADOS),
          })),
          ...REUNIONES.filter(() => azar() > 0.3).map((reunion) => ({
            date: reunion.date.slice(0, 10),
            type: "event" as const,
            refId: reunion.id,
            status: elige(azar, ESTADOS),
          })),
        ];

        const reuniones = REUNIONES.filter(() => azar() > 0.2);

        expect(
          tasaMonitor(etapa, historial, DIAS, reuniones, CURSO, HOY, AHORA).media
        ).toBe(refTasaMonitor(etapa, historial, DIAS, reuniones, CURSO, HOY, AHORA));
      }
    });
  }
});

// ---------------------------------------------------------------------------
// El acotado al curso
// ---------------------------------------------------------------------------

describe("diasLectivosDelCurso", () => {
  it("deja fuera los días de otros cursos y los futuros", () => {
    const dias = ["2025-10-04", "2026-08-31", "2026-09-01", ...DIAS, "2027-08-31"];

    expect(diasLectivosDelCurso(dias, CURSO, HOY)).toEqual(["2026-09-01", ...DIAS_PASADOS]);
  });

  it("con el curso cerrado llega hasta su último día", () => {
    expect(diasLectivosDelCurso(DIAS, CURSO, "2030-01-01")).toEqual(DIAS);
  });

  it("no depende del reloj", () => {
    expect(diasLectivosDelCurso(DIAS, CURSO, "2026-10-12")).toEqual(DIAS.slice(0, 2));
  });
});

describe("ocasionesPasadas", () => {
  it("un evento cuenta desde su hora, no desde el día siguiente", () => {
    const eventos = [{ id: "a", date: "2027-02-15T19:00:00" }];

    expect(ocasionesPasadas(eventos, CURSO, new Date("2027-02-15T18:00:00").getTime())).toEqual(
      []
    );
    expect(
      ocasionesPasadas(eventos, CURSO, new Date("2027-02-15T19:30:00").getTime())
    ).toHaveLength(1);
  });

  it("deja fuera los eventos de otro curso", () => {
    const eventos = [{ id: "a", date: "2025-11-01T18:00:00" }];

    expect(ocasionesPasadas(eventos, CURSO, AHORA)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// El acotado a 0-100
// ---------------------------------------------------------------------------

describe("el acotado a 0-100", () => {
  it("es inocuo: un día no puede sumar más de 1", () => {
    // La del alumno acotaba y las del equipo y los monitores no. Si el acotado
    // cambiara algún resultado, las comparaciones de arriba fallarían; esto lo
    // dice explícitamente para que se vea de dónde sale.
    for (const catechism of ESTADOS) {
      for (const mass of ESTADOS) {
        expect(pesoDelDia(CASILLAS_CATEQUESIS, { date: "x", catechism, mass })).toBeLessThanOrEqual(1);
        expect(pesoDelDia(CASILLAS_COMUNION, { date: "x", activity: catechism })).toBeLessThanOrEqual(1);
        expect(
          pesoDelDia(CASILLAS_POSTCOMUNION, { date: "x", activity: catechism, mass })
        ).toBeLessThanOrEqual(1);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// El informe mensual
// ---------------------------------------------------------------------------

/**
 * La edge function tenía su propia aritmética, con otra forma de los datos: un
 * Set de días y un Map por día, en vez de arrays. Aquí está copiada igual que
 * las otras, porque lo que falló en noviembre de 2026 fue justo esto: que el
 * informe y la app no daban el mismo número.
 */

/** generate-monthly-report: statusPoints */
const refPuntosDeEstado = (status: string | null | undefined): number => {
  if (status === "present") return 1;
  if (status === "late") return 0.5;
  return 0;
};

/** generate-monthly-report: attendanceWeight */
const refPesoInforme = (record: { catechism?: string | null; mass?: string | null }): number =>
  0.6 * refPuntosDeEstado(record.catechism) + 0.4 * refPuntosDeEstado(record.mass);

/** generate-monthly-report: rateStudent */
const refRateStudent = (
  classDays: Set<string>,
  byDay: Map<string, { catechism?: string | null; mass?: string | null }>
) => {
  let catPoints = 0;
  let massPoints = 0;
  let weight = 0;
  let recordedDays = 0;

  for (const day of classDays) {
    const record = byDay.get(day);
    if (!record) continue;

    recordedDays += 1;
    catPoints += refPuntosDeEstado(record.catechism);
    massPoints += refPuntosDeEstado(record.mass);
    weight += refPesoInforme(record);
  }

  const nDays = classDays.size;
  const pct = (value: number) =>
    nDays === 0 ? 100 : Math.min(100, Math.max(0, Math.round((value / nDays) * 100)));

  return {
    class_days: nDays,
    recorded_days: recordedDays,
    cat_rate: pct(catPoints),
    mass_rate: pct(massPoints),
    avg_rate: pct(weight),
  };
};

/** generate-monthly-report: la acumulación del equipo, antes de unificar */
const refTasaEquipoInforme = (
  diasDeSusEtapas: Set<string>,
  eventosAplicables: { id: string }[],
  registrosDeClase: { date: string; catechism?: string | null; mass?: string | null }[],
  registrosDeEvento: { event_id: string; status?: string | null }[]
) => {
  const eventIds = new Set(eventosAplicables.map((e) => e.id));
  let classPoints = 0;
  let eventPoints = 0;

  for (const r of registrosDeClase) {
    if (!diasDeSusEtapas.has(r.date)) continue;
    classPoints += refPesoInforme(r);
  }

  for (const r of registrosDeEvento) {
    if (!eventIds.has(r.event_id)) continue;
    if (r.status === "present") eventPoints += 1;
  }

  const possible = diasDeSusEtapas.size + eventosAplicables.length;
  const points = classPoints + eventPoints;

  return {
    rate: possible > 0 ? Math.round((points / possible) * 100) : 100,
    points,
    possible,
  };
};

/** Lo que hace ahora la edge function con los alumnos. */
const tasaAlumnoInforme = (
  dias: Set<string>,
  registros: { date: string; catechism?: Estado; mass?: Estado }[]
) =>
  calcularTasa({
    casillas: CASILLAS_CATEQUESIS,
    diasLectivos: [...dias],
    registrosDeDia: registros,
  });

describe("el informe mensual da los mismos números que la app", () => {
  const DIAS_SET = new Set(DIAS_PASADOS);

  it("coincide con rateStudent en las cinco cifras, en 500 historiales", () => {
    const azar = crearAzar(31415926);

    for (let i = 0; i < 500; i++) {
      const registros = DIAS_PASADOS.filter(() => azar() > 0.35).map((date) => ({
        date,
        catechism: elige(azar, ESTADOS),
        mass: elige(azar, ESTADOS),
      }));

      const byDay = new Map(registros.map((r) => [r.date, r]));
      const vieja = refRateStudent(DIAS_SET, byDay);
      const nueva = tasaAlumnoInforme(DIAS_SET, registros);

      expect(nueva.media).toBe(vieja.avg_rate);
      expect(nueva.porCasilla.catechism).toBe(vieja.cat_rate);
      expect(nueva.porCasilla.mass).toBe(vieja.mass_rate);
      expect(nueva.diasConRegistro).toBe(vieja.recorded_days);
      expect(nueva.diasLectivos).toBe(vieja.class_days);
    }
  });

  it("el informe y Mis catecúmenos dan la MISMA media al mismo niño", () => {
    // Esto es lo que falló en ec932dd. El informe recibe los días ya acotados
    // por SQL y la app los acota con diasLectivosDelCurso, así que se compara
    // la ruta completa de cada uno, no solo la función de dentro.
    const azar = crearAzar(27182818);

    for (let i = 0; i < 500; i++) {
      const historial: RegistroAlumno[] = DIAS.filter(() => azar() > 0.35).map((date) => ({
        date,
        catechism: elige(azar, ESTADOS),
        mass: elige(azar, ESTADOS),
      }));

      const enLaApp = tasaAlumno(historial, DIAS, CURSO, HOY).media;
      const enElInforme = tasaAlumnoInforme(DIAS_SET, historial).media;

      expect(enElInforme).toBe(enLaApp);
    }
  });

  it("el caso exacto de ec932dd: 3 días de 7 son un 43 % en los dos sitios", () => {
    const historial = DIAS_PASADOS.slice(0, 3).map((date) => ({
      date,
      catechism: "present" as const,
      mass: "present" as const,
    }));

    expect(tasaAlumno(historial, DIAS, CURSO, HOY).media).toBe(43);
    expect(tasaAlumnoInforme(DIAS_SET, historial).media).toBe(43);

    const informe = tasaAlumnoInforme(DIAS_SET, historial);
    expect(informe.diasConRegistro).toBe(3);
    expect(informe.diasLectivos).toBe(7);
  });

  it("coincide con la cuenta del equipo en 500 historiales", () => {
    const azar = crearAzar(16180339);
    const EVENTOS = [{ id: "ev-1" }, { id: "ev-2" }, { id: "ev-3" }];

    for (let i = 0; i < 500; i++) {
      const registrosDeClase = DIAS_PASADOS.filter(() => azar() > 0.3).map((date) => ({
        date,
        catechism: elige(azar, ESTADOS),
        mass: elige(azar, ESTADOS),
      }));

      const registrosDeEvento = EVENTOS.filter(() => azar() > 0.3).map((e) => ({
        event_id: e.id,
        status: elige(azar, ESTADOS),
      }));

      const aplicables = EVENTOS.filter(() => azar() > 0.2);

      const vieja = refTasaEquipoInforme(
        DIAS_SET,
        aplicables,
        registrosDeClase,
        registrosDeEvento
      );

      const nueva = calcularTasa({
        casillas: CASILLAS_CATEQUESIS,
        diasLectivos: [...DIAS_SET],
        registrosDeDia: registrosDeClase,
        ocasiones: aplicables,
        registrosDeOcasion: registrosDeEvento.map((r) => ({
          refId: r.event_id,
          status: r.status,
        })),
      });

      expect(nueva.media).toBe(vieja.rate);
      expect(nueva.puntos).toBeCloseTo(vieja.points, 10);
      expect(nueva.ocasiones).toBe(vieja.possible);
    }
  });
});
