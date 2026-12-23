import React from "react";
import type { LucideIcon } from "lucide-react";

export interface Cifra {
  icono: LucideIcon;
  etiqueta: React.ReactNode;
  valor: React.ReactNode;
  /** En rojo: pide atención. */
  alerta?: boolean;
  /** Clase de color del número, si dice si va bien o mal. */
  tono?: string;
}

/** Las cifras del resumen, en una tira blanca pegada a la franja azul. */
const Cifras: React.FC<{ cifras: Cifra[] }> = ({ cifras }) => (
  <ul className="-mx-4 -mt-4 grid grid-cols-2 gap-y-4 bg-white px-4 py-5 lg:-mx-10 lg:-mt-8 lg:flex lg:px-10">
    {cifras.map(({ icono: Icono, etiqueta, valor, alerta, tono }, i) => (
      <li
        key={i}
        className={`min-w-0 lg:flex-1 ${
          i % 2 ? "border-l-[3px] border-dotted border-linea pl-4 lg:pl-5" : "pr-3"
        } ${i > 0 && i % 2 === 0 ? "lg:border-l-[3px] lg:border-dotted lg:border-linea lg:pl-5" : ""}`}
      >
        <span
          className={`block text-[2.4rem] font-black leading-none lg:text-[2.75rem] ${
            alerta ? "text-baja" : tono ?? "text-black"
          }`}
        >
          {valor}
        </span>
        <span className="mt-1 flex items-center gap-2 text-sm">
          <Icono size={20} className={`shrink-0 ${alerta ? "text-baja" : ""}`} aria-hidden="true" />
          <span className="min-w-0">{etiqueta}</span>
        </span>
      </li>
    ))}
  </ul>
);

export default Cifras;
