import React from "react";
import { BookOpen, Check, Church, Clock, Sparkles, X } from "lucide-react";
import { AttendanceStatus } from "../../types";

/** Qué se está apuntando: catequesis, misa, actividad de monitores o un evento. */
export type TipoDeMarca = "catequesis" | "misa" | "actividad" | "evento";

interface Props {
  estado: AttendanceStatus;
  tipo: TipoDeMarca;
  /** De quién es la marca, para los lectores de pantalla. */
  nombre?: string;
  /** De qué día es, donde hay varias seguidas de la misma persona. */
  dia?: string;
  /** Textos de cada estado. Si faltan: Sí, T y No. */
  textos?: Record<AttendanceStatus, string>;
  title?: string;
  disabled?: boolean;
  /** Pequeña y con el texto al lado, para los historiales. */
  compacta?: boolean;
  onClick?: () => void;
}

const ICONOS = {
  catequesis: BookOpen,
  misa: Church,
  actividad: Sparkles,
  evento: Check,
};

const NOMBRES: Record<TipoDeMarca, string> = {
  catequesis: "Catequesis",
  misa: "Misa",
  actividad: "Actividad",
  evento: "Asistencia",
};

const TEXTOS: Record<AttendanceStatus, string> = { present: "Sí", late: "T", absent: "No" };

const DESCRIPCION: Record<AttendanceStatus, string> = {
  present: "ha asistido",
  late: "ha llegado tarde",
  absent: "no ha asistido",
};

const CIRCULO: Record<AttendanceStatus, string> = {
  present: "bg-olivo text-white",
  late: "bg-llama text-black",
  absent: "border-[3px] border-dotted border-punto bg-white",
};

const TEXTO: Record<AttendanceStatus, string> = {
  present: "text-olivo-tinta",
  late: "text-black",
  absent: "text-suave",
};

/**
 * La marca de asistencia: el círculo de puntos del logo, vacío si falta y
 * relleno si ha venido. No decide nada: pinta un estado y avisa del toque.
 */
const MarcaAsistencia: React.FC<Props> = ({
  estado,
  tipo,
  nombre,
  dia,
  textos = TEXTOS,
  title,
  disabled,
  compacta,
  onClick,
}) => {
  const Icono =
    estado === "late" ? Clock : tipo === "evento" && estado === "absent" ? X : ICONOS[tipo];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={`${title ?? NOMBRES[tipo]}${nombre ? ` de ${nombre}` : ""}${dia ? ` del ${dia}` : ""}: ${DESCRIPCION[estado]}`}
      className={`group/marca inline-flex items-center gap-1 text-xs font-extrabold leading-none disabled:cursor-default ${
        compacta ? "" : "min-w-[56px] flex-col"
      } ${TEXTO[estado]}`}
    >
      <span
        className={`grid shrink-0 place-items-center rounded-full transition-transform duration-150 group-active/marca:scale-90 group-disabled/marca:scale-100 ${
          compacta ? "h-11 w-11" : "h-[52px] w-[52px]"
        } ${CIRCULO[estado]}`}
      >
        <Icono size={compacta ? 17 : 20} aria-hidden="true" />
      </span>
      {textos[estado]}
    </button>
  );
};

export default MarcaAsistencia;
