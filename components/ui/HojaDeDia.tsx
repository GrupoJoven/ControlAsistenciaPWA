import React from "react";

/** Una fecha como hoja de calendario: el mes arriba y el día en grande. */
const HojaDeDia: React.FC<{ fecha: Date }> = ({ fecha }) => {
  if (Number.isNaN(fecha.getTime())) return null;

  return (
    <span
      className="block w-[54px] shrink-0 overflow-hidden rounded-[10px] bg-cielo-tenue text-center text-2xl font-black leading-tight text-black"
      aria-hidden="true"
    >
      <span className="block bg-cielo text-sm font-bold leading-normal">
        {fecha.toLocaleDateString("es-ES", { month: "short" })}
      </span>
      {fecha.getDate()}
    </span>
  );
};

export default HojaDeDia;
