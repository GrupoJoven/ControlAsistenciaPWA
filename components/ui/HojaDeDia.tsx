import React from "react";

/** Si es hoy, mañana o ya ha pasado. Lo demás no necesita señal. */
const cercania = (fecha: Date): "Hoy" | "Mañana" | "Pasado" | null => {
  const dia = new Date(fecha).setHours(0, 0, 0, 0);
  const hoy = new Date();
  const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1).getTime();

  if (dia === hoy.setHours(0, 0, 0, 0)) return "Hoy";
  if (dia === manana) return "Mañana";
  return dia < manana ? "Pasado" : null;
};

/** Lo dice con palabras, al lado de la hoja, para que no dependa del color. */
export const EtiquetaDeCercania: React.FC<{ fecha: Date }> = ({ fecha }) => {
  const cuando = cercania(fecha);
  if (!cuando) return null;

  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold text-black ${
        cuando === "Pasado" ? "bg-linea" : "bg-llama"
      }`}
    >
      {cuando}
    </span>
  );
};

/**
 * Una fecha como hoja de calendario: el mes arriba y el día en grande. En
 * amarillo si es hoy o mañana, y en gris si ya ha pasado.
 */
const HojaDeDia: React.FC<{ fecha: Date }> = ({ fecha }) => {
  if (Number.isNaN(fecha.getTime())) return null;

  const cuando = cercania(fecha);
  const [hoja, mes] =
    cuando === "Pasado"
      ? ["bg-slate-50", "bg-linea"]
      : cuando
        ? ["bg-llama-tenue", "bg-llama"]
        : ["bg-cielo-tenue", "bg-cielo"];

  return (
    <span
      className={`block w-[54px] shrink-0 overflow-hidden rounded-[10px] text-center text-2xl font-black leading-tight text-black ${hoja}`}
      aria-hidden="true"
    >
      <span className={`block text-sm font-bold leading-normal ${mes}`}>
        {fecha.toLocaleDateString("es-ES", { month: "short" })}
      </span>
      {fecha.getDate()}
    </span>
  );
};

export default HojaDeDia;
