/**
 * La promoción de curso, comprobada contra lo que había y contra el `.sql`.
 *
 * La prueba que importa aquí no es de lógica: es que las tres claves que se
 * leen sean las tres que la función devuelve. Son dos juegos de nombres para
 * los mismos recuentos, y equivocarse no da error, da un cero. Así que las
 * claves se buscan **en el fichero SQL**, en el bloque del `RETURN`.
 *
 * `comoLoLeiaAppTsx` es copia literal de los tres `?? 0` que había en
 * `promoteAcademicYear`.
 *
 * Mutado: si una clave cambia de nombre, si `resumenDeLaPromocion` lee la del
 * `summary` en vez de la del `RETURN`, si `fechaDeLaPromocion` acepta algo que
 * no es texto, o si `motivoDeLaPromocion` cambia el orden de sus tres casos,
 * alguna de estas falla.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CLAVES,
  anioDelCursoDestino,
  fechaDeLaPromocion,
  motivoDeLaPromocion,
  resumenDeLaPromocion,
} from "./promocionMapeo";

const SQL = readFileSync(
  join(process.cwd(), "supabase/sql/promote_academic_year.sql"),
  "utf8"
);

/** App.tsx, `promoteAcademicYear`: los tres recuentos, literal. */
const comoLoLeiaAppTsx = (data: any) => ({
  bajas: data?.alumnos_dados_de_baja ?? 0,
  renombrados: data?.grupos_renombrados ?? 0,
  eliminados: data?.grupos_eliminados ?? 0,
});


describe("las claves que devuelve la función", () => {
  /** El `jsonb_build_object` del `RETURN`, que es lo que llega al cliente. */
  const bloqueDelReturn = (): string => {
    const desde = SQL.indexOf("RETURN jsonb_build_object(");

    expect(desde, "el RETURN de promote_academic_year no está donde se esperaba").toBeGreaterThan(0);

    return SQL.slice(desde, SQL.indexOf("END;", desde));
  };

  for (const clave of Object.values(CLAVES)) {
    it(`el SQL devuelve '${clave}'`, () => {
      expect(bloqueDelReturn()).toContain(`'${clave}'`);
    });
  }

  it("y no son las del summary, que se llaman distinto", () => {
    // El resumen que se guarda en la tabla usa 'alumnos_baja'; lo que se
    // devuelve a quien llama, 'alumnos_dados_de_baja'. Si alguien unificara
    // los nombres en el SQL sin tocar esto, el contador saldría a cero.
    const resumenGuardado = SQL.slice(
      SQL.indexOf("INSERT INTO public.academic_year_promotions"),
      SQL.indexOf("RETURN jsonb_build_object(")
    );

    expect(resumenGuardado).toContain("'alumnos_baja'");
    expect(resumenGuardado).not.toContain(`'${CLAVES.alumnosDadosDeBaja}'`);
    expect(CLAVES.alumnosDadosDeBaja).not.toBe("alumnos_baja");
  });
});


describe("el resumen de una promoción", () => {
  const comoLaDevuelveLaFuncion = {
    ok: true,
    alumnos_dados_de_baja: 14,
    ids_alumnos: ["a", "b"],
    grupos_eliminados: 2,
    grupos_renombrados: 9,
    filas_borradas: { students: 14, incidents: 3 },
    fotos_eliminadas: 11,
  };

  it("son los tres recuentos, y dice lo mismo que la pantalla", () => {
    expect(resumenDeLaPromocion(comoLaDevuelveLaFuncion)).toEqual({
      alumnosDadosDeBaja: 14,
      gruposEliminados: 2,
      gruposRenombrados: 9,
    });

    const viejo = comoLoLeiaAppTsx(comoLaDevuelveLaFuncion);
    const nuevo = resumenDeLaPromocion(comoLaDevuelveLaFuncion);

    expect(nuevo.alumnosDadosDeBaja).toBe(viejo.bajas);
    expect(nuevo.gruposRenombrados).toBe(viejo.renombrados);
    expect(nuevo.gruposEliminados).toBe(viejo.eliminados);
  });

  it("lo que falte cuenta cero, como los tres `?? 0`", () => {
    expect(resumenDeLaPromocion({ grupos_renombrados: 4 })).toEqual({
      alumnosDadosDeBaja: 0,
      gruposEliminados: 0,
      gruposRenombrados: 4,
    });

    expect(resumenDeLaPromocion(null)).toEqual({
      alumnosDadosDeBaja: 0,
      gruposEliminados: 0,
      gruposRenombrados: 0,
    });

    expect(resumenDeLaPromocion(undefined).gruposEliminados).toBe(0);
  });

  it("y lo que no sea un número también", () => {
    expect(resumenDeLaPromocion({ alumnos_dados_de_baja: "14" }).alumnosDadosDeBaja).toBe(0);
    expect(resumenDeLaPromocion({ alumnos_dados_de_baja: null }).alumnosDadosDeBaja).toBe(0);
  });

  it("no enseña nada del desglose ni de las fotos", () => {
    // La función devuelve bastante más de lo que el aviso cuenta.
    expect(Object.keys(resumenDeLaPromocion(comoLaDevuelveLaFuncion))).toEqual([
      "alumnosDadosDeBaja",
      "gruposEliminados",
      "gruposRenombrados",
    ]);
  });
});


describe("la fecha de la última promoción", () => {
  it("sale de promoted_at", () => {
    expect(fechaDeLaPromocion({ promoted_at: "2026-09-01T10:00:00Z" })).toBe(
      "2026-09-01T10:00:00Z"
    );
  });

  it("y es nula si no hay fila, que es lo normal", () => {
    expect(fechaDeLaPromocion(null)).toBeNull();
    expect(fechaDeLaPromocion(undefined)).toBeNull();
    expect(fechaDeLaPromocion({})).toBeNull();
  });

  it("ni cuela algo que no sea texto", () => {
    expect(fechaDeLaPromocion({ promoted_at: "" })).toBeNull();
    expect(fechaDeLaPromocion({ promoted_at: 2026 })).toBeNull();
  });
});


describe("el año del curso de destino", () => {
  it("es el año natural en el que se está", () => {
    expect(anioDelCursoDestino(new Date("2026-08-15T12:00:00"))).toBe(2026);
    expect(anioDelCursoDestino(new Date("2026-10-31T12:00:00"))).toBe(2026);
  });

  it("tal y como lo calcula la función de Postgres", () => {
    // EXTRACT(YEAR FROM now()): el año natural, no el curso.
    expect(SQL).toContain("v_target_year := EXTRACT(YEAR FROM (now() AT TIME ZONE 'Europe/Madrid'))::int;");
  });
});


describe("por qué no se ha promocionado el curso", () => {
  it("la razón que da la función, que es la que no se veía", () => {
    expect(
      motivoDeLaPromocion({
        texto: '{"error":"Solo el coordinador global puede promocionar el curso."}',
        razon: "Solo el coordinador global puede promocionar el curso.",
        detalle: null,
        fallo: null,
      })
    ).toBe("Solo el coordinador global puede promocionar el curso.");
  });

  it("el cuerpo entero si no era JSON", () => {
    expect(
      motivoDeLaPromocion({
        texto: "504 Gateway Timeout",
        razon: null,
        detalle: null,
        fallo: null,
      })
    ).toBe("504 Gateway Timeout");
  });

  it("y la frase que había si no hay cuerpo que leer", () => {
    expect(
      motivoDeLaPromocion({ texto: null, razon: null, detalle: null, fallo: null })
    ).toBe("Error al promocionar el curso.");

    expect(
      motivoDeLaPromocion({
        texto: null,
        razon: null,
        detalle: null,
        fallo: "Error: conexión cortada",
      })
    ).toBe("Error al promocionar el curso.");
  });
});
