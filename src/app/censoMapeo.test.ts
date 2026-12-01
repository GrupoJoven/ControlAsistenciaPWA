import { describe, expect, it } from "vitest";
import { alumnoAFila, filaAAlumno, rutaDeFoto } from "./censoMapeo";
import type { FilaDeAlumno } from "./censoMapeo";
import type { Student } from "../../types";

/**
 * El mapeo del censo, que es lo que se puede probar sin base de datos y es
 * donde estaba la divergencia: `loaders.loadStudents`, `addStudent` y
 * `updateStudent` tenían cada uno su versión.
 */

const FILA: FilaDeAlumno = {
  id: "al-1",
  name: "Lucía Márquez",
  gender: "F",
  dni: "12345678Z",
  email: "lucia@example.org",
  parent_email: "madre@example.org",
  school: "Colegio San José",
  birth_date: "2015-03-12",
  group_id: "gr-7",
  photo_path: "students/al-1/foto.jpg",
  student_public_access: [{ public_id: "pub-1" }],
};

describe("de fila a alumno", () => {
  it("traduce todas las columnas", () => {
    expect(filaAAlumno(FILA)).toEqual({
      id: "al-1",
      publicId: "pub-1",
      name: "Lucía Márquez",
      gender: "F",
      dni: "12345678Z",
      email: "lucia@example.org",
      parentEmail: "madre@example.org",
      school: "Colegio San José",
      birthDate: "2015-03-12",
      groupId: "gr-7",
      photo: undefined,
      attendanceHistory: [],
    });
  });

  it("un null de la base de datos es una cadena vacía, nunca null", () => {
    const vacia = filaAAlumno({ id: "al-2" });

    expect(vacia).toEqual({
      id: "al-2",
      publicId: "",
      name: "",
      gender: "",
      dni: "",
      email: "",
      parentEmail: "",
      school: "",
      birthDate: "",
      groupId: "",
      photo: undefined,
      attendanceHistory: [],
    });
  });

  it("no trae la foto: eso pide firmar una URL", () => {
    expect(filaAAlumno(FILA).photo).toBeUndefined();
    expect(rutaDeFoto(FILA)).toBe("students/al-1/foto.jpg");
    expect(rutaDeFoto({ id: "al-2" })).toBeNull();
  });

  it("no trae el histórico de asistencia: es otra tabla", () => {
    expect(filaAAlumno(FILA).attendanceHistory).toEqual([]);
  });

  it("el acceso público vale venga como lista, como objeto o sin venir", () => {
    expect(filaAAlumno(FILA).publicId).toBe("pub-1");
    expect(
      filaAAlumno({ ...FILA, student_public_access: { public_id: "pub-2" } })
        .publicId
    ).toBe("pub-2");
    expect(
      filaAAlumno({ ...FILA, student_public_access: [] }).publicId
    ).toBe("");
    expect(
      filaAAlumno({ ...FILA, student_public_access: null }).publicId
    ).toBe("");
  });

  it("la fecha se queda en el día aunque llegue con hora", () => {
    // `birth_date` es una columna `date`, así que hoy llega "2015-03-12" y el
    // recorte no hace nada. Está por si deja de serlo: un <input type="date">
    // no sabe mostrar "2015-03-12T00:00:00+00:00".
    expect(filaAAlumno({ id: "x", birth_date: "2015-03-12" }).birthDate).toBe(
      "2015-03-12"
    );
    expect(
      filaAAlumno({ id: "x", birth_date: "2015-03-12T00:00:00+00:00" })
        .birthDate
    ).toBe("2015-03-12");
  });
});

const ALUMNO: Student = filaAAlumno(FILA);

describe("de alumno a fila", () => {
  it("guarda lo que hay", () => {
    expect(alumnoAFila(ALUMNO)).toEqual({
      name: "Lucía Márquez",
      dni: "12345678Z",
      gender: "F",
      email: "lucia@example.org",
      parent_email: "madre@example.org",
      school: "Colegio San José",
      birth_date: "2015-03-12",
      group_id: "gr-7",
    });
  });

  it("lo vacío se guarda como null, no como cadena vacía", () => {
    const fila = alumnoAFila({ ...ALUMNO, gender: "", email: "", groupId: "" });

    expect(fila.gender).toBeNull();
    expect(fila.email).toBeNull();
    expect(fila.group_id).toBeNull();
  });

  it("un colegio que son solo espacios es ningún colegio", () => {
    expect(alumnoAFila({ ...ALUMNO, school: "   " }).school).toBeNull();
    expect(alumnoAFila({ ...ALUMNO, school: "  San José  " }).school).toBe(
      "San José"
    );
  });

  it("ni la foto ni el identificador público se escriben aquí", () => {
    const fila = alumnoAFila(ALUMNO);

    expect(fila).not.toHaveProperty("photo_path");
    expect(fila).not.toHaveProperty("public_id");
  });

  it("ida y vuelta no pierde nada", () => {
    const vuelta = filaAAlumno({
      ...alumnoAFila(ALUMNO),
      id: ALUMNO.id,
      student_public_access: [{ public_id: ALUMNO.publicId }],
    });

    expect(vuelta).toEqual(ALUMNO);
  });
});

/**
 * Los tres mapeos que esto sustituye, copiados tal cual estaban, para
 * demostrar que el nuevo da lo mismo. Es la misma técnica que
 * src/domain/asistencia.test.ts.
 */
describe("los tres mapeos viejos daban esto", () => {
  const comoLoaders = (student: any) => ({
    id: student.id,
    name: student.name,
    gender: student.gender,
    dni: student.dni ?? "",
    email: student.email ?? "",
    parentEmail: student.parent_email ?? "",
    school: student.school ?? null,
    birthDate: student.birth_date ? String(student.birth_date).slice(0, 10) : "",
    groupId: student.group_id ?? "",
    publicId: student.student_public_access?.[0]?.public_id ?? "",
  });

  const comoAddStudent = (data: any) => ({
    id: data.id,
    publicId: "",
    name: data.name,
    gender: data.gender ?? "",
    dni: data.dni ?? "",
    email: data.email ?? "",
    parentEmail: data.parent_email ?? "",
    school: data.school ?? "",
    birthDate: data.birth_date ? String(data.birth_date) : "",
    groupId: data.group_id ?? "",
  });

  it("con una fila completa, el nuevo coincide campo por campo", () => {
    const nuevo = filaAAlumno(FILA);
    const viejoLoaders = comoLoaders(FILA);
    const viejoAdd = comoAddStudent(FILA);

    for (const campo of [
      "id",
      "name",
      "gender",
      "dni",
      "email",
      "parentEmail",
      "birthDate",
      "groupId",
    ] as const) {
      expect(nuevo[campo], campo).toBe((viejoLoaders as any)[campo]);
      expect(nuevo[campo], campo).toBe((viejoAdd as any)[campo]);
    }

    expect(nuevo.publicId).toBe(viejoLoaders.publicId);
    expect(nuevo.school).toBe(viejoAdd.school);
  });

  it("las dos diferencias que había, dichas en voz alta", () => {
    // 1. El colegio ausente: loaders devolvía null; add y update, "". Gana "",
    //    que es lo que dice el tipo Student.
    expect(comoLoaders({ id: "x" }).school).toBeNull();
    expect(comoAddStudent({ id: "x" }).school).toBe("");
    expect(filaAAlumno({ id: "x" }).school).toBe("");

    // 2. La fecha con hora: loaders la recortaba; add y update, no. Gana el
    //    recorte. Con una columna `date` las dos dan lo mismo, que es por lo
    //    que nunca se notó.
    const conHora = { id: "x", birth_date: "2015-03-12T00:00:00+00:00" };
    expect(comoLoaders(conHora).birthDate).toBe("2015-03-12");
    expect(comoAddStudent(conHora).birthDate).toBe("2015-03-12T00:00:00+00:00");
    expect(filaAAlumno(conHora).birthDate).toBe("2015-03-12");

    const soloDia = { id: "x", birth_date: "2015-03-12" };
    expect(comoLoaders(soloDia).birthDate).toBe(
      comoAddStudent(soloDia).birthDate
    );
    expect(filaAAlumno(soloDia).birthDate).toBe("2015-03-12");
  });
});
