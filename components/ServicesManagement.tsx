import React, { useEffect, useState } from "react";
import Retrato from "./ui/Retrato";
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
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null); // `${studentId}-${serviceType}`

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
  }, [students]);

  const isOn = (studentId: string, serviceType: TipoDeServicio) =>
    serviciosDe(doneByStudent, studentId).has(serviceType);

  const toggleService = async (studentId: string, serviceType: TipoDeServicio) => {
    if (!isOnline) {
      alert("No hay conexión. No se pueden modificar los servicios hasta que vuelva internet.");
      return;
    }
    if (!currentUser) return;

    const key = `${studentId}-${serviceType}`;
    if (togglingKey) return; // evita dobles clicks
    setTogglingKey(key);

    const prev: ServiciosPorAlumno = new Map(doneByStudent);
    const prevSet = serviciosDe(prev, studentId);
    const nextSet = conjuntoTrasAlternar(prevSet, serviceType);

    // Optimista: se pinta antes de guardar y se devuelve si falla.
    const optimistic = new Map(prev);
    optimistic.set(studentId, nextSet);
    setDoneByStudent(optimistic);

    try {
      const guardado = await fijarServicio(
        studentId,
        serviceType,
        nextSet.has(serviceType)
      );

      if (!guardado.ok) throw new Error(guardado.error);
    } catch (e: any) {
      console.error(e);
      // Rollback
      setDoneByStudent(prev);
      alert(e?.message ?? "Error guardando servicio");
    } finally {
      setTogglingKey(null);
    }
  };

  const canInteract = (studentId: string) => expandedStudentId === studentId;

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
      <div className="bg-white p-6 rounded-3xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Servicios de misa</h2>
            <p className="text-sm text-slate-500">
              Marca lo que ha hecho cada niño/a en la misa: Bandejas (B), Lecturas (L) o Peticiones (P).
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {students.length === 0 && !warningMessage && (
          <div className="bg-white p-6 rounded-3xl text-slate-600">
            No hay catecúmenos para mostrar.
          </div>
        )}

        {students.map((st) => {
          const expanded = expandedStudentId === st.id;

          return (
            <div
              key={st.id}
              className={`bg-white rounded-3xl transition-all ${
                expanded ? "p-6" : "p-4 hover:bg-slate-50 cursor-pointer"
              }`}
              onClick={() => setExpandedStudentId(prev => (prev === st.id ? null : st.id))}
            >
              <div className="flex items-center gap-4">
                <Retrato nombre={(st.name ?? "").toUpperCase()} foto={st.photo} />

                <div className="flex-1 min-w-0">
                  <p className="font-extrabold leading-tight text-black">{st.name}</p>
                  <p className="text-xs text-slate-500">
                    {expanded ? "Pulsa los círculos para marcar o desmarcar" : "Pulsa para gestionar"}
                  </p>
                </div>

                {loading && (
                  <div className="text-xs text-slate-400 bg-slate-100 px-3 py-2 rounded-xl">
                    Cargando...
                  </div>
                )}
              </div>

              <div className={`mt-4 flex gap-3 ${expanded ? "" : ""}`}>
                {SERVICES.map((svc) => {
                  const on = isOn(st.id, svc.key);
                  const clickable = canInteract(st.id);
                  const busy = togglingKey === `${st.id}-${svc.key}`;

                  return (
                    <button
                      key={svc.key}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!clickable) return;
                        void toggleService(st.id, svc.key);
                      }}
                      disabled={!isOnline || !clickable || !!togglingKey}
                      className={[
                        "w-[52px] h-[52px] rounded-full text-lg font-extrabold flex items-center justify-center transition-transform select-none",
                        on ? svc.onClasses : offClasses(),
                        isOnline && clickable ? "active:scale-90" : "cursor-default",
                        !isOnline ? "opacity-60" : "",
                        busy ? "opacity-60" : "",
                      ].join(" ")}
                      title={
                        !isOnline
                          ? "Sin conexión"
                          : clickable
                            ? on
                              ? `Quitar ${svc.nombre}`
                              : `Marcar ${svc.nombre}`
                            : "Abre la tarjeta para editar"
                      }
                    >
                      {svc.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ServicesManagement;