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
 * avanzar el `offset`, si pierde la salida de la página sin nombres, o si la
 * edge function se queda con su propia copia, alguna de estas falla.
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


describe("la edge function usa este módulo y no su copia", () => {
  const FUNCION = readFileSync(
    join(process.cwd(), "supabase/functions/promote-academic-year/index.ts"),
    "utf8"
  );

  it("lo importa", () => {
    // El import, no la mención: la cabecera de la función también nombra
    // el módulo, y con eso la prueba pasaría sin importarlo. Lo pilló una
    // mutación, que es para lo que están.
    expect(FUNCION).toContain('from "../_shared/fotos.ts"');
    expect(FUNCION).toContain("borrarCarpetaDeFotos(");
  });

  it("y ya no lleva el bucle que avanzaba el offset", () => {
    expect(FUNCION).not.toContain("offset += limit");
    expect(FUNCION.includes("storage.from(" + '"media"' + ")")).toBe(false);
  });
});
