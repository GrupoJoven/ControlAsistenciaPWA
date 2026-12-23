import React, { useEffect, useState } from "react";
import Retrato from "./ui/Retrato";
import { mensajeLegible } from "../src/app/mensajes";
import { Student } from "../types";
import {
  NOMBRES,
  TIPOS,
  conjuntoTrasAlternar,
  fijarServicio,
  leerServicios,
  serviciosDe,
  type ServiciosPorAlumno,
  type TipoDeServicio,
} from "../src/app/serviciosDeMisa";

type Props = {
  currentUser: { id: string; role: string; name?: string } | null;
  students: Student[];
  warningMessage?: string;
  warningType?: "no-group" | "no-students";
  isOnline: boolean;
};

/**
 * El color de cada tipo. Los tipos y su orden son del dominio y viven en
 * `serviciosDeMisaMapeo`; esto es solo cómo se pintan, que es de la pantalla.
 */
const COLOR: Record<TipoDeServicio, string> = {
  B: "bg-olivo text-white",
  L: "bg-olivo text-white",
  P: "bg-olivo text-white",
};

// `label` es lo que se pinta, la inicial. `nombre` es lo que se lee al pasar
// por encima: el `title` decía «Marcar B», que no es ni una cosa ni la otra.
const SERVICES = TIPOS.map((key) => ({
  key,
  label: key,
  nombre: NOMBRES[key],
  onClasses: COLOR[key],
}));

function offClasses() {
  return "border-[3px] border-dotted border-punto bg-white text-suave";
}

const ServicesManagement: React.FC<Props> = ({ currentUser, students, warningMessage, warningType, isOnline }) => {

  // Lo que tiene cada alumno; los tipos, en serviciosDeMisaMapeo.
  const [doneByStudent, setDoneByStudent] = useState<ServiciosPorAlumno>(new Map());

  const [loading, setLoading] = useState(false);
  // Las que se están guardando, como `${studentId}-${serviceType}`.
  const [guardando, setGuardando] = useState<ReadonlySet<string>>(new Set());

  // Carga servicios (para HOY) de los students visibles
  useEffect(() => {
    const run = async () => {
      // Si no hay students (o hay warning), no hace falta pegar a supabase
      if (!students || students.length === 0) {
        setDoneByStudent(new Map());
        return;
      }

      if (!isOnline) {
        setDoneByStudent(new Map());
        return;
      }
      setLoading(true);
      try {
        const leidos = await leerServicios(students.map(s => s.id));

        if (!leidos.ok) throw new Error(leidos.error);

        setDoneByStudent(leidos.valor!);
      } catch (e: any) {
        console.error(e);
        alert(e?.message ?? "Error cargando servicios");
        setDoneByStudent(new Map());
      } finally {
        setLoading(false);
      }
    };

    void run();
  }, [students, isOnline]);

  const isOn = (studentId: string, serviceType: TipoDeServicio) =>
    serviciosDe(doneByStudent, studentId).has(serviceType);

  const toggleService = async (studentId: string, serviceType: TipoDeServicio) => {
    if (!isOnline) {
      alert("No hay conexión. No se pueden modificar los servicios hasta que vuelva internet.");
      return;
    }
    if (!currentUser) return;

    const key = `${studentId}-${serviceType}`;
    if (guardando.has(key)) return; // evita dobles clicks
    setGuardando((prev) => new Set(prev).add(key));

    const poner = !isOn(studentId, serviceType);
    // Cambia solo esa casilla: puede haber otras guardándose a la vez.
    const alternar = () =>
      setDoneByStudent((prev) =>
        new Map(prev).set(studentId, conjuntoTrasAlternar(serviciosDe(prev, studentId), serviceType))
      );

    // Optimista: se pinta antes de guardar y se devuelve si falla.
    alternar();

    try {
      const guardado = await fijarServicio(studentId, serviceType, poner);

      if (!guardado.ok) throw new Error(guardado.error);
    } catch (e: any) {
      console.error(e);
      alternar();
      alert(mensajeLegible(e) || "Error guardando servicio");
    } finally {
      setGuardando((prev) => new Set([...prev].filter((k) => k !== key)));
    }
  };

  const WarningBox = () => {
    if (!warningMessage) return null;

    const cls =
      warningType === "no-group"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : warningType === "no-students"
        ? "border-indigo-200 bg-indigo-50 text-indigo-900"
        : "border-slate-200 bg-slate-50 text-slate-800";

    return (
      <div className={`p-4 rounded-2xl border ${cls} text-sm`}>
        <span className="font-bold">Aviso:</span> {warningMessage}
      </div>
    );
  };

  return (
    <div className="max-w-3xl space-y-6">
      <WarningBox />
      {!isOnline && (
        <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50 text-amber-900 text-sm">
          <span className="font-bold">Modo sin conexión:</span> puedes consultar los alumnos, pero no modificar los servicios de misa hasta que vuelva internet.
        </div>
      )}
      <p className="max-w-[68ch] text-base text-black">
        Marca lo que ha hecho cada niño/a en la misa: Bandejas (B), Lecturas (L) o Peticiones (P).
        Pulsa los círculos para marcar o desmarcar.
      </p>

      <div className="space-y-3">
        {students.length === 0 && !warningMessage && (
          <div className="bg-white p-6 rounded-3xl text-slate-600">
            No hay catecúmenos para mostrar.
          </div>
        )}

        {loading && (
          <p role="status" className="text-sm font-bold text-black">
            Cargando...
          </p>
        )}

        {students.length > 0 && (
          <ul className="puntos-entre rounded-2xl bg-white px-4 sm:px-6">
            {students.map((st) => (
              <li key={st.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
                <Retrato nombre={(st.name ?? "").toUpperCase()} foto={st.photo} />
                <p className="min-w-0 flex-1 basis-40 font-extrabold leading-tight text-black">
                  {st.name}
                </p>

                <div className="flex gap-3">
                  {SERVICES.map((svc) => {
                    const on = isOn(st.id, svc.key);

                    return (
                      <button
                        key={svc.key}
                        type="button"
                        onClick={() => void toggleService(st.id, svc.key)}
                        disabled={!isOnline || loading}
                        aria-pressed={on}
                        aria-label={`${svc.nombre} de ${st.name}`}
                        title={
                          !isOnline ? "Sin conexión" : `${on ? "Quitar" : "Marcar"} ${svc.nombre}`
                        }
                        className={`grid h-[52px] w-[52px] select-none place-items-center rounded-full text-lg font-extrabold transition-transform enabled:active:scale-90 disabled:cursor-default disabled:opacity-60 ${
                          on ? svc.onClasses : offClasses()
                        }`}
                      >
                        {svc.label}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export default ServicesManagement;