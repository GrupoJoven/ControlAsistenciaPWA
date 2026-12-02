/**
 * Las comprobaciones de la foto, contra las tres copias que había.
 *
 * `comoValidabaAppTsx`, `comoValidabaCatechistManager` y
 * `comoValidabaStudentList` son copia literal de los dos `if` de cada
 * pantalla, con el `alert` convertido en un `return` para poder compararlos.
 * Los tres eran idénticos, textos incluidos; lo que NO coincidía era la frase
 * del error de subida, y eso está fijado abajo.
 *
 * Mutado: si el orden de las dos comprobaciones se invierte, si el límite pasa
 * a `>=`, si un texto cambia una letra, o si `motivoDelBorrado` deja de caer
 * en su frase de reserva, alguna de estas falla.
 */

import { describe, expect, it } from "vitest";
import {
  DEMASIADO_GRANDE,
  MAXIMO_BYTES,
  MOTIVO_BORRADO,
  MOTIVO_SUBIDA,
  NO_ES_IMAGEN,
  motivoDelBorrado,
  motivoDeLaSubida,
  problemaDelFichero,
} from "./fotosMapeo";

/** App.tsx, `changeMonitorPhoto`: los dos `if`, literales. */
const comoValidabaAppTsx = (file: { type: string; size: number }): string | null => {
  if (!file.type.startsWith("image/")) {
    return "El archivo debe ser una imagen.";
  }

  if (file.size > 2 * 1024 * 1024) {
    return "La imagen no puede superar 2MB.";
  }

  return null;
};

/** CatechistManager.tsx, `handlePhotoUpload`. */
const comoValidabaCatechistManager = (
  file: { type: string; size: number }
): string | null => {
  if (!file.type.startsWith("image/")) {
    return "El archivo debe ser una imagen.";
  }

  // (opcional) límite de tamaño
  if (file.size > 2 * 1024 * 1024) {
    return "La imagen no puede superar 2MB.";
  }

  return null;
};

/** StudentList.tsx, `handlePhotoUpload`. */
const comoValidabaStudentList = (
  file: { type: string; size: number }
): string | null => {
  if (!file.type.startsWith("image/")) {
    return "El archivo debe ser una imagen.";
  }

  if (file.size > 2 * 1024 * 1024) {
    return "La imagen no puede superar 2MB.";
  }

  return null;
};

/** El `catch` de los dos `handlePhotoDelete`, literal. */
const comoLoLeiaElCatch = (e: any): string => e?.message ?? "Error eliminando foto";

const fichero = (type: string, size: number) => ({ name: "x.jpg", type, size });


describe("si el fichero vale", () => {
  const casos = [
    fichero("image/jpeg", 1000),
    fichero("image/png", MAXIMO_BYTES),
    fichero("image/png", MAXIMO_BYTES + 1),
    fichero("video/mp4", 1000),
    fichero("video/mp4", 10 * 1024 * 1024),
    fichero("", 0),
    fichero("application/pdf", 500),
    fichero("image/svg+xml", 1),
  ];

  it("dice lo mismo que decían las tres pantallas", () => {
    for (const f of casos) {
      const nuestro = problemaDelFichero(f);

      expect(nuestro).toBe(comoValidabaAppTsx(f));
      expect(nuestro).toBe(comoValidabaCatechistManager(f));
      expect(nuestro).toBe(comoValidabaStudentList(f));
    }
  });

  it("una imagen pequeña no tiene nada que decir", () => {
    expect(problemaDelFichero(fichero("image/jpeg", 1000))).toBeNull();
  });

  it("y los dos textos son estos", () => {
    expect(NO_ES_IMAGEN).toBe("El archivo debe ser una imagen.");
    expect(DEMASIADO_GRANDE).toBe("La imagen no puede superar 2MB.");
  });

  it("2MB justos pasan; uno más, no", () => {
    // Era `>`, no `>=`.
    expect(MAXIMO_BYTES).toBe(2 * 1024 * 1024);
    expect(problemaDelFichero(fichero("image/png", MAXIMO_BYTES))).toBeNull();
    expect(problemaDelFichero(fichero("image/png", MAXIMO_BYTES + 1))).toBe(
      DEMASIADO_GRANDE
    );
  });

  it("un vídeo enorme se queja de no ser una imagen, no de ser grande", () => {
    // El orden de los dos `if`, que es el que había.
    expect(problemaDelFichero(fichero("video/mp4", 10 * 1024 * 1024))).toBe(
      NO_ES_IMAGEN
    );
  });
});


describe("por qué no se ha subido", () => {
  it("se queda la redacción de App.tsx, que era la buena", () => {
    // Los dos componentes decían "Error subiendo imagen: ", sin el artículo.
    // Es el único texto que cambia de esta tanda.
    expect(MOTIVO_SUBIDA).toBe("Error subiendo la imagen: ");
    expect(MOTIVO_SUBIDA).not.toBe("Error subiendo imagen: ");
  });

  it("lleva detrás el mensaje del Storage", () => {
    expect(motivoDeLaSubida("The resource already exists")).toBe(
      "Error subiendo la imagen: The resource already exists"
    );
  });

  it("y ya no dice 'undefined' cuando no hay mensaje", () => {
    expect(motivoDeLaSubida(null)).toBe(
      "Error subiendo la imagen: no se ha podido subir."
    );
    expect(motivoDeLaSubida("")).not.toContain("undefined");
    expect(motivoDeLaSubida(undefined)).not.toContain("undefined");
  });
});


describe("por qué no se ha borrado", () => {
  it("el mensaje de lo que haya fallado, como en el catch", () => {
    const fallo = new Error("Object not found");

    expect(motivoDelBorrado(fallo)).toBe("Object not found");
    expect(motivoDelBorrado(fallo)).toBe(comoLoLeiaElCatch(fallo));
  });

  it("y la frase de siempre si no hay mensaje", () => {
    expect(motivoDelBorrado(null)).toBe(MOTIVO_BORRADO);
    expect(motivoDelBorrado(undefined)).toBe(MOTIVO_BORRADO);
    expect(motivoDelBorrado({})).toBe(MOTIVO_BORRADO);
    expect(MOTIVO_BORRADO).toBe("Error eliminando foto");

    expect(motivoDelBorrado(null)).toBe(comoLoLeiaElCatch(null));
  });

  it("también con un mensaje vacío, que antes dejaba el aviso en blanco", () => {
    // La única diferencia con el `catch`: `?? ` no entra con "".
    expect(motivoDelBorrado({ message: "" })).toBe(MOTIVO_BORRADO);
    expect(comoLoLeiaElCatch({ message: "" })).toBe("");
  });

  it("ni cuela algo que no sea texto", () => {
    expect(motivoDelBorrado({ message: 404 })).toBe(MOTIVO_BORRADO);
  });
});
