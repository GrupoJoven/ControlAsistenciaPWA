import React from "react";
import { Camera, Trash2 } from "lucide-react";

interface Props {
  /** De quién es la foto, para los lectores de pantalla. */
  nombre: string;
  tieneFoto: boolean;
  disabled?: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onElegir: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onEliminar: () => void;
}

/**
 * Cambiar y quitar la foto, sobre el borde de abajo del retrato. Siempre a la
 * vista: en un móvil no hay ratón que pasar por encima para descubrirlos.
 */
const BotonesDeFoto: React.FC<Props> = ({
  nombre,
  tieneFoto,
  disabled,
  inputRef,
  onElegir,
  onEliminar,
}) => (
  <div className="absolute inset-x-0 -bottom-3 flex justify-center gap-2">
    <button
      type="button"
      disabled={disabled}
      onClick={() => inputRef.current?.click()}
      aria-label={`${tieneFoto ? "Cambiar" : "Subir"} la foto de ${nombre}`}
      className="grid h-11 w-11 place-items-center rounded-full bg-black text-white hover:bg-neutral-800 disabled:opacity-50"
    >
      <Camera size={20} aria-hidden="true" />
    </button>
    {tieneFoto && (
      <button
        type="button"
        disabled={disabled}
        onClick={onEliminar}
        aria-label={`Eliminar la foto de ${nombre}`}
        className="grid h-11 w-11 place-items-center rounded-full border-2 border-black bg-white text-baja hover:bg-baja-tenue disabled:opacity-50"
      >
        <Trash2 size={20} aria-hidden="true" />
      </button>
    )}
    <input ref={inputRef} type="file" accept="image/*" onChange={onElegir} className="hidden" />
  </div>
);

export default BotonesDeFoto;
