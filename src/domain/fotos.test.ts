/**
 * El bucket `media`, comprobado contra las cuatro copias que había.
 *
 * Dos cosas se comprueban aquí, y las dos por el mismo motivo: equivocarse no
 * da error, da una foto que no se ve o un fichero que no se borra.
 *
 * 1. **Las rutas.** `comoLoHaciaAppTsx`, `comoLoHaciaCatechistManager` y
 *    `comoLoHaciaStudentList` son copia literal de los dos renglones que cada
 *    pantalla tenía. Si `rutaDeSubida` deja de dar lo mismo que las tres,
 *    estas pruebas fallan: una ruta distinta deja huérfana toda foto ya
 *    subida.
 *
 * 2. **El borrado.** `comoBorrabaElComponente` es copia literal de
 *    `deleteStorageFolder`, que estaba igual en `CatechistManager` y en
 *    `StudentList`. Con una carpeta normal las dos hacen lo mismo; con más de
 *    100 objetos la vieja se deja la mitad, y eso está fijado abajo para que
 *    quede dicho qué se arregló.
 *
 * Mutado: si una carpeta o un nombre de fichero cambia, si `extensionDeFoto`
 * deja de bajar a minúsculas o pierde el fallback, si el borrado vuelve a
 * avanzar el `offset`, si pierde la salida de la página sin nombres, si una
 * de las dos edge functions se queda con su propia copia, o si una baja deja
 * de vaciar la carpeta o la vacía después de borrar la ficha, alguna de estas
 * falla.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUCKET,
  CARPETAS,
  NOMBRES_DE_FICHERO,
  POR_PAGINA,
  RETRATADOS,
  borrarCarpetaDeFotos,
  carpetaDeFotos,
  extensionDeFoto,
  rutaDeSubida,
} from "./fotos";

// ---------------------------------------------------------------------------
// Las tres copias que había, literales
// ---------------------------------------------------------------------------

/** App.tsx, `changeMonitorPhoto`. */
const comoLoHaciaAppTsx = (monitorId: string, file: { name: string }) => {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `monitors/${monitorId}/avatar.${ext}`;
  return path;
};

/** CatechistManager.tsx, `handlePhotoUpload`. */
const comoLoHaciaCatechistManager = (
  selectedUser: { id: string },
  file: { name: string }
) => {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `profiles/${selectedUser.id}/avatar.${ext}`;
  return path;
};

/** StudentList.tsx, `handlePhotoUpload`. */
const comoLoHaciaStudentList = (
  selectedStudent: { id: string },
  file: { name: string }
) => {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `students/${selectedStudent.id}/photo.${ext}`;
  return path;
};

/** `deleteStorageFolder`, copia literal de los dos componentes. */
const comoBorrabaElComponente = async (bucket: any, prefix: string) => {
  let offset = 0;
  const limit = 100;
  while (true) {
    const { data, error } = await bucket.list(prefix, {
      limit,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw error;

    const items = data ?? [];
    if (items.length === 0) break;

    const paths = items
      .filter((it: any) => !!it?.name)
      .map((it: any) => `${prefix}/${it.name}`);

    if (paths.length > 0) {
      const { error: rmErr } = await bucket.remove(paths);
      if (rmErr) throw rmErr;
    }

    if (items.length < limit) break;
    offset += limit;
  }
};

// ---------------------------------------------------------------------------
// Un bucket de pega
// ---------------------------------------------------------------------------

/**
 * Un almacén que respeta `offset` y va perdiendo lo que se le borra, que es
 * lo que hace el Storage de verdad y lo que convierte el `offset += limit` en
 * un fallo.
 */
const almacenDePega = (losNombres: string[]) => {
  const quedan = new Set(losNombres);
  const listados: number[] = [];

  return {
    quedan,
    listados,
    list: async (_prefijo: string, opciones: { limit: number; offset: number }) => {
      listados.push(opciones.offset);

      const todos = [...quedan].sort();

      return {
        data: todos
          .slice(opciones.offset, opciones.offset + opciones.limit)
          .map((name) => ({ name })),
        error: null,
      };
    },
    remove: async (rutas: string[]) => {
      for (const ruta of rutas) quedan.delete(ruta.split("/").pop() as string);
      return { error: null };
    },
  };
};

const unosCuantos = (cuantos: number): string[] =>
  Array.from({ length: cuantos }, (_, i) => `f${String(i).padStart(4, "0")}.jpg`);


// ---------------------------------------------------------------------------

describe("dónde va la foto de cada uno", () => {
  it("la ruta es la misma que calculaba cada pantalla", () => {
    for (const nombre of ["foto.jpg", "Foto.JPEG", "a.b.PNG", "sinpunto", "x.webp"]) {
      expect(rutaDeSubida("monitor", "m1", nombre)).toBe(
        comoLoHaciaAppTsx("m1", { name: nombre })
      );
      expect(rutaDeSubida("catequista", "c1", nombre)).toBe(
        comoLoHaciaCatechistManager({ id: "c1" }, { name: nombre })
      );
      expect(rutaDeSubida("alumno", "a1", nombre)).toBe(
        comoLoHaciaStudentList({ id: "a1" }, { name: nombre })
      );
    }
  });

  it("y es exactamente esta, carácter por carácter", () => {
    // Fijado a propósito: cambiar una letra de aquí deja huérfana toda foto
    // que ya esté subida, porque la ruta guardada en photo_path dejaría de
    // corresponder con el objeto del bucket.
    expect(rutaDeSubida("alumno", "a1", "x.jpg")).toBe("students/a1/photo.jpg");
    expect(rutaDeSubida("catequista", "c1", "x.jpg")).toBe("profiles/c1/avatar.jpg");
    expect(rutaDeSubida("monitor", "m1", "x.jpg")).toBe("monitors/m1/avatar.jpg");
  });

  it("el alumno guarda photo y los otros dos avatar", () => {
    // No hay razón para que sean distintos; están así y se quedan así.
    expect(NOMBRES_DE_FICHERO.alumno).toBe("photo");
    expect(NOMBRES_DE_FICHERO.catequista).toBe("avatar");
    expect(NOMBRES_DE_FICHERO.monitor).toBe("avatar");
    expect(NOMBRES_DE_FICHERO.alumno).not.toBe(NOMBRES_DE_FICHERO.catequista);
  });

  it("la carpeta es la que se borraba, también literal", () => {
    expect(carpetaDeFotos("alumno", "a1")).toBe("students/a1");
    expect(carpetaDeFotos("catequista", "c1")).toBe("profiles/c1");
    expect(carpetaDeFotos("monitor", "m1")).toBe("monitors/m1");
  });

  it("los tres están en las dos tablas, y no hay un cuarto", () => {
    expect([...RETRATADOS].sort()).toEqual(["alumno", "catequista", "monitor"]);
    expect(Object.keys(CARPETAS).sort()).toEqual([...RETRATADOS].sort());
    expect(Object.keys(NOMBRES_DE_FICHERO).sort()).toEqual([...RETRATADOS].sort());
    expect(new Set(Object.values(CARPETAS)).size).toBe(3);
  });

  it("y el bucket es uno", () => {
    expect(BUCKET).toBe("media");
  });
});


describe("la extensión", () => {
  it("baja a minúsculas", () => {
    expect(extensionDeFoto("Foto.JPEG")).toBe("jpeg");
    expect(extensionDeFoto("x.PNG")).toBe("png");
  });

  it("se queda con la última", () => {
    expect(extensionDeFoto("una.foto.de.2026.webp")).toBe("webp");
  });

  it("y es jpg cuando no hay nada que leer", () => {
    expect(extensionDeFoto("")).toBe("jpg");
  });

  it("un nombre sin punto acaba siendo su propia extensión, como antes", () => {
    // `"foto".split(".").pop()` es "foto", no vacío, así que el fallback no
    // entra. Estaba así en las tres copias y nadie lee esa extensión después.
    expect(extensionDeFoto("foto")).toBe("foto");
    expect(extensionDeFoto("foto")).toBe(
      comoLoHaciaAppTsx("m1", { name: "foto" }).split(".").pop()
    );
  });
});


describe("borrar la carpeta de alguien", () => {
  it("con una carpeta normal hace lo mismo que hacía el componente", async () => {
    const nuevo = almacenDePega(["photo.jpg", "photo.png"]);
    const viejo = almacenDePega(["photo.jpg", "photo.png"]);

    const borrados = await borrarCarpetaDeFotos(nuevo as any, "students/a1");
    await comoBorrabaElComponente(viejo, "students/a1");

    expect(borrados).toBe(2);
    expect([...nuevo.quedan]).toEqual([]);
    expect([...viejo.quedan]).toEqual([]);
  });

  it("de una vacía no borra nada y solo pregunta una vez", async () => {
    const almacen = almacenDePega([]);

    expect(await borrarCarpetaDeFotos(almacen as any, "profiles/c1")).toBe(0);
    expect(almacen.listados).toEqual([0]);
  });

  it("con más de una página las borra todas, que es lo que se ha arreglado", async () => {
    const nuevo = almacenDePega(unosCuantos(250));
    const viejo = almacenDePega(unosCuantos(250));

    const borrados = await borrarCarpetaDeFotos(nuevo as any, "students/a1");
    await comoBorrabaElComponente(viejo, "students/a1");

    expect(borrados).toBe(250);
    expect(nuevo.quedan.size).toBe(0);

    // Lo que hacía la copia vieja: avanzaba el offset mientras borraba, así
    // que lo que subía al principio se lo saltaba. Se dejaba 100 sin borrar.
    expect(viejo.quedan.size).toBe(100);

    // Y siempre se lista desde el principio, porque lo de antes ya no está.
    expect(new Set(nuevo.listados)).toEqual(new Set([0]));
  });

  it("y una página sin nombres no la deja dando vueltas", async () => {
    // Al quitar el `offset += limit` aparece una salida nueva que hay que
    // tener: si una página entera viniera sin nombre no habría nada que
    // borrar y la lista volvería igual para siempre. Este almacén se queja a
    // la quinta pregunta en vez de colgar la prueba.
    let preguntas = 0;

    const terco = {
      list: async (_p: string, o: { offset: number }) => {
        preguntas += 1;
        if (preguntas > 5) throw new Error("se ha quedado en bucle");
        return {
          data: o.offset === 0 ? Array.from({ length: POR_PAGINA }, () => ({})) : [],
          error: null,
        };
      },
      remove: async () => ({ error: null }),
    };

    expect(await borrarCarpetaDeFotos(terco as any, "students/a1")).toBe(0);
    expect(preguntas).toBe(1);
  });

  it("si el Storage falla, lanza", async () => {
    const roto = {
      list: async () => ({ data: null, error: new Error("bucket not found") }),
      remove: async () => ({ error: null }),
    };

    await expect(borrarCarpetaDeFotos(roto as any, "students/a1")).rejects.toThrow(
      "bucket not found"
    );
  });
});


const leerFuncion = (nombre: string): string =>
  readFileSync(
    join(process.cwd(), `supabase/functions/${nombre}/index.ts`),
    "utf8"
  );

describe("las dos edge functions usan este módulo y no su copia", () => {
  // Una fila por función, y un `it` por fila a propósito: mirando las dos
  // juntas, perder el import en una sola se colaba.
  const FUNCIONES = [
    { nombre: "promote-academic-year", retratado: "alumno" },
    { nombre: "delete-user", retratado: "catequista" },
  ] as const;

  for (const { nombre, retratado } of FUNCIONES) {
    describe(nombre, () => {
      const FUNCION = leerFuncion(nombre);

      it("lo importa", () => {
        // El import, no la mención: la cabecera de la función también nombra
        // el módulo, y con eso la prueba pasaría sin importarlo. Lo pilló una
        // mutación, que es para lo que están.
        expect(FUNCION).toContain('from "../_shared/fotos.ts"');
        expect(FUNCION).toContain("borrarCarpetaDeFotos(");
        expect(FUNCION).toContain(`carpetaDeFotos("${retratado}"`);
      });

      it("y no se monta el bucket ni el bucle por su cuenta", () => {
        expect(FUNCION).not.toContain("offset += limit");
        expect(FUNCION.includes("storage.from(" + '"media"' + ")")).toBe(false);
      });
    });
  }

  it("y `delete-user` borra la carpeta, no la ruta que tenía apuntada", () => {
    // Era el último sitio que borraba un objeto suelto: leía la columna de la
    // ficha y quitaba ese fichero, así que una foto cambiada de extensión
    // dejaba la vieja. La carpeta sale del id, de modo que la columna ya no
    // hace falta ni para esto.
    const FUNCION = leerFuncion("delete-user");

    expect(FUNCION).not.toContain("photo_path");
    expect(FUNCION).not.toContain(".remove([");
  });
});


describe("las políticas del bucket dicen lo mismo que este módulo", () => {
  const SQL = readFileSync(
    join(process.cwd(), "supabase/sql/media_photo_policies.sql"),
    "utf8"
  );

  /**
   * El cuerpo de una función del `.sql`, sin su cabecera ni los comentarios
   * de alrededor.
   *
   * Hace falta porque la cabecera del fichero habla de `SECURITY DEFINER`
   * --para decir que estas dos NO lo son-- y una prueba que buscara ese texto
   * en el fichero entero no afirmaría nada. Es el mismo error que una
   * mutación encontró en la prueba del import de más arriba.
   */
  const cuerpoDe = (funcion: string): string => {
    const desde = SQL.indexOf(`CREATE OR REPLACE FUNCTION public.${funcion}(`);

    expect(desde, `${funcion} no está en el .sql`).toBeGreaterThan(0);

    const hasta = SQL.indexOf("$$;", desde);

    expect(hasta, `${funcion} no se cierra`).toBeGreaterThan(desde);

    return SQL.slice(desde, hasta);
  };

  it("las tres carpetas son las de CARPETAS, en las dos funciones", () => {
    // Si alguien cambia una carpeta aquí y no en la política, las fotos de
    // esa carpeta dejan de verse: no la cubriría ninguna política.
    //
    // Las dos funciones se miran por separado a propósito. Mirando las dos
    // juntas, cambiar la carpeta en una sola se colaba: lo pilló una
    // mutación, y es el mismo error que ya apareció en la prueba del import.
    for (const funcion of ["can_see_photo", "can_manage_photo"]) {
      const cuerpo = cuerpoDe(funcion);

      for (const carpeta of Object.values(CARPETAS)) {
        expect(cuerpo, `${funcion} no decide nada de ${carpeta}`).toContain(
          `WHEN '${carpeta}' THEN`
        );
      }
    }
  });

  it("y el bucket es el mismo en todas las condiciones", () => {
    // No vale con que el nombre salga en alguna parte: la cabecera lo
    // nombra, y entonces la prueba no afirmaría nada. Lo que se afirma es
    // que no hay NI UNA condición de bucket que diga otra cosa.
    const condiciones = SQL.match(/bucket_id = '[a-z_-]+'/g) ?? [];

    expect(condiciones.length).toBeGreaterThanOrEqual(5);
    expect([...new Set(condiciones)]).toEqual([`bucket_id = '${BUCKET}'`]);
  });

  it("ninguna de las dos es SECURITY DEFINER", () => {
    // Esto es lo único de todo el fichero que, puesto del revés, vuelve a
    // abrir el agujero entero sin que nada falle: con DEFINER el EXISTS vería
    // todas las filas y la política diría sí a todo. Todas las demás
    // funciones de apoyo del proyecto SÍ son DEFINER, así que la tentación de
    // "unificar" está servida.
    expect(cuerpoDe("can_see_photo")).not.toContain("SECURITY DEFINER");
    expect(cuerpoDe("can_manage_photo")).not.toContain("SECURITY DEFINER");
  });

  it("quien cambia una foto es quien cambia la ficha", () => {
    const cambiar = cuerpoDe("can_manage_photo");

    // Las tres funciones que ya usan las políticas de cada tabla. Si alguna se
    // sustituyera por algo más flojo, el fichero y la fila contestarían cosas
    // distintas.
    expect(cambiar).toContain("public.can_access_student(");
    expect(cambiar).toContain("public.can_manage_profile(");
    expect(cambiar).toContain("public.can_manage_monitor(");
  });

  it("ver una foto se hereda de la ficha, con un EXISTS por tabla", () => {
    const ver = cuerpoDe("can_see_photo");

    for (const tabla of ["students", "profiles", "monitors"]) {
      expect(ver).toContain(`FROM public.${tabla} `);
    }
  });

  it("estan las cuatro politicas nuevas, y la subida necesita dos", () => {
    // Un `upsert` es un PUT: INSERT y UPDATE. Con una sola, subir la segunda
    // foto de alguien fallaría.
    for (const orden of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      expect(SQL).toContain(`  FOR ${orden}\n`);
    }
  });

  it("y se quitan las cuatro de antes", () => {
    for (const i of [0, 1, 2, 3]) {
      expect(SQL).toContain(
        `DROP POLICY IF EXISTS "media_auth_all 1ps738_${i}" ON storage.objects;`
      );
    }
  });
});


describe("dar de baja vacía antes la carpeta", () => {
  /**
   * El cuerpo de una función exportada, sin su cabecera.
   *
   * Sin la cabecera a propósito: ahí está contado el orden con palabras, y una
   * prueba que leyera el comentario no afirmaría nada sobre el código. Es la
   * precaución que hace falta en todas las pruebas de este fichero que leen
   * código como texto.
   */
  const cuerpoDe = (fichero: string, funcion: string): string => {
    const codigo = readFileSync(join(process.cwd(), fichero), "utf8");
    const desde = codigo.indexOf(`export const ${funcion} =`);

    expect(desde, `${funcion} no está donde se esperaba`).toBeGreaterThan(0);

    const hasta = codigo.indexOf("\n};", desde);

    expect(hasta, `${funcion} no se cierra`).toBeGreaterThan(desde);

    return codigo.slice(desde, hasta);
  };

  // Las dos bajas del cliente. Una fila cada una, y sus `it` por separado:
  // mirando las dos juntas, perder el borrado en una sola se colaría.
  const BAJAS = [
    { fichero: "src/app/censo.ts", funcion: "borrarAlumno", de: "alumno" },
    { fichero: "src/app/monitores.ts", funcion: "borrarMonitor", de: "monitor" },
  ] as const;

  for (const { fichero, funcion, de } of BAJAS) {
    describe(funcion, () => {
      it("pide el borrado de la carpeta", () => {
        expect(cuerpoDe(fichero, funcion)).toContain(`borrarFotos("${de}", id)`);
      });

      it("y lo pide ANTES de borrar la ficha", () => {
        // Lo único de la función que no se ve mirándola. Con las políticas del
        // bucket puestas, borrar la fila primero deja un fichero que ya no
        // alcanza nadie salvo la clave de servicio, porque la política
        // pregunta por la ficha con un EXISTS y la ficha ya no está.
        const codigo = cuerpoDe(fichero, funcion);

        const fotos = codigo.indexOf("borrarFotos(");
        const fila = codigo.indexOf(".delete()");

        expect(fotos).toBeGreaterThan(-1);
        expect(fila).toBeGreaterThan(-1);
        expect(fotos).toBeLessThan(fila);
      });

      it("y un fallo con las fotos no la aborta", () => {
        // Si alguien pusiera un `return` en el fallo de las fotos, la baja
        // pasaría a depender de que la foto se deje borrar. Hay un solo `mal(`
        // en la función, y es el de la ficha.
        expect((cuerpoDe(fichero, funcion).match(/return mal\(/g) ?? []).length).toBe(1);
      });
    });
  }

  it("y los tres retratados tienen quien les vacíe la carpeta", () => {
    // Lo que cierra la tanda. El alumno la tenía vaciada desde el commit
    // anterior; el monitor y el catequista dejaban su foto en el bucket para
    // siempre. Si apareciera un cuarto retratado, esta prueba diría que nadie
    // borra la suya.
    const BORRADORES = [
      "src/app/censo.ts",
      "src/app/monitores.ts",
      "supabase/functions/delete-user/index.ts",
      "supabase/functions/promote-academic-year/index.ts",
    ];

    const vaciados = new Set<string>();

    for (const fichero of BORRADORES) {
      const codigo = readFileSync(join(process.cwd(), fichero), "utf8");

      for (const de of RETRATADOS) {
        if (
          codigo.includes(`borrarFotos("${de}"`) ||
          codigo.includes(`carpetaDeFotos("${de}"`)
        ) {
          vaciados.add(de);
        }
      }
    }

    expect([...vaciados].sort()).toEqual([...RETRATADOS].sort());
  });
});
