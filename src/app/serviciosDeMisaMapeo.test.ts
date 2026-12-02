/**
 * El mapeo de los servicios de misa, comprobado contra lo que había.
 *
 * `comoRejilla` y `comoFicha` son copias literales de lo que hacía cada
 * pantalla. La prueba es que el mapeo nuevo da lo mismo que las dos, que es
 * la parte que importa: eran el mismo código escrito dos veces y nadie
 * garantizaba que siguieran de acuerdo.
 *
 * Mutado para comprobar que no pasan por vacío: si `serviciosPorAlumno` deja
 * de sembrar los conjuntos vacíos, si se olvida de una fila, si
 * `conjuntoTrasAlternar` toca el conjunto que recibe o deja de quitar, o si
 * `TIPOS` cambia de orden, alguna de estas falla.
 */

import { describe, expect, it } from "vitest";
import {
  COLUMNAS,
  NOMBRES,
  TIPOS,
  conjuntoTrasAlternar,
  filaDeServicio,
  serviciosDe,
  serviciosPorAlumno,
  type FilaDeServicio,
  type TipoDeServicio,
} from "./serviciosDeMisaMapeo";


// ---------------------------------------------------------------------------
// Lo que había
// ---------------------------------------------------------------------------

/** ServicesManagement: la rejilla del grupo. Sembraba los vacíos. */
const comoRejilla = (
  data: any[],
  students: { id: string }[]
): Map<string, Set<TipoDeServicio>> => {
  const map = new Map<string, Set<TipoDeServicio>>();

  for (const s of students) map.set(s.id, new Set<TipoDeServicio>());

  for (const r of data ?? []) {
    const set = map.get(r.student_id) ?? new Set<TipoDeServicio>();
    set.add(r.service_type);
    map.set(r.student_id, set);
  }

  return map;
};

/** StudentList: la ficha del alumno. Un conjunto, sin sembrar nada. */
const comoFicha = (data: any[]): Set<TipoDeServicio> => {
  const set = new Set<TipoDeServicio>();

  for (const r of data ?? []) set.add(r.service_type as TipoDeServicio);

  return set;
};

/** El alternar optimista, igual en las dos. */
const comoAlternarViejo = (
  prev: Set<TipoDeServicio>,
  serviceType: TipoDeServicio
): Set<TipoDeServicio> => {
  const next = new Set(prev);
  const isOn = next.has(serviceType);

  if (isOn) next.delete(serviceType);
  else next.add(serviceType);

  return next;
};


// ---------------------------------------------------------------------------
// Datos
// ---------------------------------------------------------------------------

const FILAS: FilaDeServicio[] = [
  { student_id: "al-1", service_type: "B" },
  { student_id: "al-1", service_type: "P" },
  { student_id: "al-3", service_type: "L" },
];

const IDS = ["al-1", "al-2", "al-3"];

/** Un Map de Sets no se compara con toEqual de forma legible: se aplana. */
const plano = (mapa: Map<string, Set<TipoDeServicio>>) =>
  [...mapa.entries()]
    .map(([id, set]) => [id, [...set].sort()] as const)
    .sort((a, b) => a[0].localeCompare(b[0]));


describe("quién tiene qué servicio", () => {
  it("da lo mismo que la rejilla del grupo", () => {
    expect(plano(serviciosPorAlumno(FILAS, IDS))).toEqual(
      plano(comoRejilla(FILAS as any[], IDS.map((id) => ({ id }))))
    );
  });

  it("da lo mismo que la ficha del alumno, que preguntaba por uno", () => {
    const deUno = FILAS.filter((f) => f.student_id === "al-1");

    expect([...serviciosDe(serviciosPorAlumno(deUno, ["al-1"]), "al-1")].sort())
      .toEqual([...comoFicha(deUno as any[])].sort());
  });

  it("un alumno sin servicios sale con el conjunto vacío, no ausente", () => {
    const mapa = serviciosPorAlumno(FILAS, IDS);

    expect(mapa.has("al-2")).toBe(true);
    expect(mapa.get("al-2")!.size).toBe(0);
  });

  it("no se pierde ninguna fila", () => {
    const mapa = serviciosPorAlumno(FILAS, IDS);

    expect([...mapa.get("al-1")!].sort()).toEqual(["B", "P"]);
    expect([...mapa.get("al-3")!]).toEqual(["L"]);
  });

  it("una fila de un alumno por el que no se preguntó también entra", () => {
    // La consulta filtra por ids, así que no debería pasar; si pasa, se
    // queda, que es lo que hacía la rejilla.
    const mapa = serviciosPorAlumno(
      [{ student_id: "al-9", service_type: "B" }],
      IDS
    );

    expect([...mapa.get("al-9")!]).toEqual(["B"]);
  });

  it("una fila sin alumno se descarta en vez de romper", () => {
    const mapa = serviciosPorAlumno(
      [{ service_type: "B" }, { student_id: null, service_type: "L" }],
      IDS
    );

    expect(plano(mapa)).toEqual([
      ["al-1", []],
      ["al-2", []],
      ["al-3", []],
    ]);
  });

  it("de un alumno que no se preguntó, un conjunto vacío", () => {
    expect(serviciosDe(serviciosPorAlumno(FILAS, IDS), "al-404").size).toBe(0);
  });

  it("sin filas, todos vacíos", () => {
    expect(plano(serviciosPorAlumno([], IDS))).toEqual([
      ["al-1", []],
      ["al-2", []],
      ["al-3", []],
    ]);
  });
});


describe("alternar un servicio", () => {
  it("da lo mismo que las dos pantallas, al poner", () => {
    const actual = new Set<TipoDeServicio>(["B"]);

    expect([...conjuntoTrasAlternar(actual, "L")].sort()).toEqual(
      [...comoAlternarViejo(actual, "L")].sort()
    );
    expect([...conjuntoTrasAlternar(actual, "L")].sort()).toEqual(["B", "L"]);
  });

  it("y al quitar", () => {
    const actual = new Set<TipoDeServicio>(["B", "L"]);

    expect([...conjuntoTrasAlternar(actual, "B")].sort()).toEqual(
      [...comoAlternarViejo(actual, "B")].sort()
    );
    expect([...conjuntoTrasAlternar(actual, "B")]).toEqual(["L"]);
  });

  it("no toca el conjunto que recibe", () => {
    // Las dos pantallas se guardan el anterior para devolverlo si falla la
    // escritura. Si esto mutara, la vuelta atrás no volvería a nada.
    const actual = new Set<TipoDeServicio>(["B"]);

    conjuntoTrasAlternar(actual, "P");

    expect([...actual]).toEqual(["B"]);
  });

  it("dos veces seguidas deja lo que había", () => {
    const actual = new Set<TipoDeServicio>(["B", "P"]);
    const ida = conjuntoTrasAlternar(actual, "L");

    expect([...conjuntoTrasAlternar(ida, "L")].sort()).toEqual([...actual].sort());
  });
});


describe("la fila que se inserta", () => {
  it("es el alumno y el tipo, y nada más", () => {
    expect(filaDeServicio("al-1", "B")).toEqual({
      student_id: "al-1",
      service_type: "B",
    });
  });

  it("no lleva fecha: la tabla no guarda cuándo", () => {
    expect(Object.keys(filaDeServicio("al-1", "B")).sort()).toEqual([
      "service_type",
      "student_id",
    ]);
  });
});


describe("los tres tipos", () => {
  it("son B, L y P, en ese orden", () => {
    // El orden es el que se pinta, y estaba copiado en las dos pantallas.
    expect(TIPOS).toEqual(["B", "L", "P"]);
  });

  it("las columnas son las que lee el mapeo", () => {
    expect(COLUMNAS.split(",").map((c) => c.trim())).toEqual([
      "student_id",
      "service_type",
    ]);
  });

  it("los tres tienen nombre entero, y es el que dice la cabecera", () => {
    // Lo usan los `title` de los botones, que antes decían «Marcar B». Si
    // apareciera un cuarto tipo sin nombre, el botón diría «Marcar undefined»:
    // `tsc` lo vería, pero `tsc` no está en el build.
    expect(NOMBRES).toEqual({ B: "Bandejas", L: "Lecturas", P: "Peticiones" });

    for (const tipo of TIPOS) {
      expect(NOMBRES[tipo], `${tipo} no tiene nombre`).toBeTruthy();
    }

    expect(Object.keys(NOMBRES).sort()).toEqual([...TIPOS].sort());
  });
});
