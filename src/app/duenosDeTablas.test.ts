/**
 * Una tabla, un dueño.
 *
 * El censo (`381d983`) y el libro de asistencia dejaron cada uno su tabla con
 * un solo módulo que la toca. Eso lo comprobé a mano con `grep`, y una
 * comprobación a mano no se repite sola: al siguiente que añada un
 * `supabase.from("students")` en un componente no se lo va a decir nadie.
 *
 * Un chequeo de tipos no sirve de puerta en este proyecto: `tsc --noEmit` no
 * está en el build y arrastra 169 errores previos, así que un error más no lo
 * vería nadie. `npm test` sí corre.
 *
 * **Las seis entidades que faltan van añadiendo su línea aquí** a medida que
 * les toque (asistencia, equipo, grupos, agenda, calendario, monitores; ver
 * docs/adr/0002). Mientras no estén, sus tablas no figuran en el mapa y esta
 * prueba no dice nada de ellas: no es una lista de todo, es una lista de lo
 * que ya tiene dueño.
 *
 * Esto mira el CLIENTE. Las edge functions (`supabase/functions/`) corren en
 * otro runtime con la clave de servicio y no pueden importar estos módulos,
 * así que tienen sus propias consultas y quedan fuera a propósito.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = process.cwd();

/** Tabla -> el único fichero del cliente que puede llamar a `.from()` sobre ella. */
const DUENOS: Record<string, string> = {
  students: "src/app/censo.ts",
  student_attendance: "src/app/libroDeAsistencia.ts",
  catechist_attendance: "src/app/libroDeAsistencia.ts",
  catechist_attendance_events: "src/app/libroDeAsistencia.ts",
  monitor_attendance: "src/app/libroDeAsistencia.ts",
  monitor_attendance_events: "src/app/libroDeAsistencia.ts",
};

/**
 * Las tablas cuyo nombre, además, no debe aparecer ni escrito en ningún otro
 * sitio del cliente. No están todas: "students" es también el nombre de una
 * vista de la app, de un tipo de informe y de una clave de la caché offline,
 * así que su nombre entrecomillado aparece por todas partes sin tocar la tabla.
 */
const NOMBRES_RESERVADOS = [
  "student_attendance",
  "catechist_attendance",
  "catechist_attendance_events",
  "monitor_attendance",
  "monitor_attendance_events",
];

/** Donde el nombre de una tabla puede estar escrito aunque no sea el dueño. */
const DESCRIPTORES = ["src/app/libroDeAsistenciaMapeo.ts"];

const ficherosDelCliente = (): string[] => {
  const encontrados: string[] = [];

  const recorrer = (directorio: string) => {
    for (const entrada of readdirSync(directorio)) {
      if (entrada === "node_modules" || entrada === "dist") continue;

      const completa = join(directorio, entrada);

      if (statSync(completa).isDirectory()) {
        recorrer(completa);
        continue;
      }

      if (!/\.tsx?$/.test(entrada)) continue;
      if (/\.test\.tsx?$/.test(entrada)) continue;

      encontrados.push(relative(RAIZ, completa).split(sep).join("/"));
    }
  };

  recorrer(join(RAIZ, "src"));
  recorrer(join(RAIZ, "components"));
  encontrados.push("App.tsx");

  return encontrados;
};

const FICHEROS = ficherosDelCliente();

const leer = (ruta: string): string =>
  readFileSync(join(RAIZ, ruta), "utf8");


describe("una tabla, un dueño", () => {
  it("encuentra los ficheros del cliente", () => {
    // Si el recorrido se rompiera, todo lo de abajo pasaría por vacío.
    expect(FICHEROS.length).toBeGreaterThan(30);
    expect(FICHEROS).toContain("App.tsx");
    expect(FICHEROS).toContain("src/app/libroDeAsistencia.ts");
    expect(FICHEROS).toContain("components/CatechistManager.tsx");
  });

  it("solo el dueño llama a .from() sobre su tabla", () => {
    const intrusos: string[] = [];

    for (const fichero of FICHEROS) {
      const codigo = leer(fichero);

      for (const [tabla, dueno] of Object.entries(DUENOS)) {
        if (fichero === dueno) continue;
        if (codigo.includes(`.from("${tabla}")`)) {
          intrusos.push(`${fichero} toca ${tabla} (es de ${dueno})`);
        }
      }
    }

    expect(intrusos).toEqual([]);
  });

  it("cada dueño toca de verdad su tabla", () => {
    for (const [tabla, dueno] of Object.entries(DUENOS)) {
      const codigo = leer(dueno);

      // Directamente, o a través del descriptor que lleva el nombre.
      const laNombra =
        codigo.includes(`"${tabla}"`) ||
        DESCRIPTORES.some((d) => leer(d).includes(`"${tabla}"`));

      expect(laNombra, `${dueno} ya no nombra ${tabla}`).toBe(true);
    }
  });

  it("el nombre de las tablas de asistencia solo está en el libro", () => {
    const permitidos = new Set([
      "src/app/libroDeAsistencia.ts",
      ...DESCRIPTORES,
    ]);

    const intrusos: string[] = [];

    for (const fichero of FICHEROS) {
      if (permitidos.has(fichero)) continue;

      const codigo = leer(fichero);

      for (const tabla of NOMBRES_RESERVADOS) {
        if (codigo.includes(`"${tabla}"`) || codigo.includes(`'${tabla}'`)) {
          intrusos.push(`${fichero} nombra ${tabla}`);
        }
      }
    }

    expect(intrusos).toEqual([]);
  });

  it("las vistas *_norm no las lee nadie", () => {
    // v_catechist_attendance_norm era el COALESCE en SQL que ahora hace el
    // mapeo, y v_catechist_attendance_events_norm no selecciona event_id, así
    // que nunca sirvió para emparejar una ocasión. Siguen en la base de datos;
    // la app no las lee.
    //
    // Se busca el nombre ENTRECOMILLADO, que es como se consulta: los dos
    // ficheros del libro las nombran en sus comentarios, precisamente para
    // contar esto.
    const VISTAS = [
      "v_catechist_attendance_norm",
      "v_catechist_attendance_events_norm",
    ];

    const intrusos: string[] = [];

    for (const fichero of FICHEROS) {
      const codigo = leer(fichero);

      for (const vista of VISTAS) {
        if (codigo.includes(`"${vista}"`) || codigo.includes(`'${vista}'`)) {
          intrusos.push(`${fichero} lee ${vista}`);
        }
      }
    }

    expect(intrusos).toEqual([]);
  });
});
