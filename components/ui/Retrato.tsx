import React from "react";

const PUNTOS = 30;

/** Los cortes de siempre: más de 80 bien, más de 50 regular, el resto baja. */
export const colorDeTasa = (tasa: number): string =>
  tasa > 80 ? "#47702b" : tasa > 50 ? "#f5bd2b" : "#b3261e";

/** El mismo criterio para el texto del porcentaje. */
export const textoDeTasa = (tasa: number): string =>
  tasa > 80 ? "text-olivo-tinta" : tasa > 50 ? "text-llama-tinta" : "text-baja";

interface Props {
  nombre: string;
  foto?: string;
  /** Porcentaje de asistencia. Con él, el retrato lleva el anillo de puntos. */
  tasa?: number;
  /** Color del anillo, si no valen los cortes de `colorDeTasa`. */
  color?: string;
  /** Tamaño, como clases de Tailwind. */
  className?: string;
}

/**
 * La cara de una persona: su foto o su inicial. Con `tasa`, rodeada por el
 * círculo de puntos del logo, que se llena según lo que ha asistido.
 */
const Retrato: React.FC<Props> = ({ nombre, foto, tasa, color, className = "h-11 w-11 text-lg" }) => {
  const cara = foto ? (
    <img src={foto} alt="" className="h-full w-full object-cover" />
  ) : (
    nombre.charAt(0) || "?"
  );

  if (tasa === undefined) {
    return (
      <span
        className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-cielo-tenue font-extrabold text-black ${className}`}
      >
        {cara}
      </span>
    );
  }

  const llenos = Math.round((Math.min(100, Math.max(0, tasa)) / 100) * PUNTOS);

  return (
    <span className={`relative block shrink-0 ${className}`}>
      <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
        {Array.from({ length: PUNTOS }, (_, i) => {
          const angulo = (i / PUNTOS) * 2 * Math.PI - Math.PI / 2;
          const lleno = i < llenos;
          return (
            <circle
              key={i}
              cx={50 + 45.5 * Math.cos(angulo)}
              cy={50 + 45.5 * Math.sin(angulo)}
              r={lleno ? 3.6 : 2.1}
              fill={lleno ? color ?? colorDeTasa(tasa) : "#b9b9b6"}
            />
          );
        })}
      </svg>
      <span className="absolute inset-[14%] flex items-center justify-center overflow-hidden rounded-full bg-cielo-tenue font-extrabold text-black">
        {cara}
      </span>
    </span>
  );
};

export default Retrato;
