import React from "react";
import { Loader2, TriangleAlert } from "lucide-react";

interface Props {
  texto: string;
  /** Si llega, la carga ha fallado: se dice y se ofrece repetirla. */
  error?: string;
  onReintentar?: () => void;
}

/** Lo que se ve mientras todavía no hay datos. Nunca ceros: no se sabe aún. */
const EstadoDeCarga: React.FC<Props> = ({ texto, error, onReintentar }) => (
  <div className="flex flex-col items-center gap-4 px-6 py-20 text-center" role="status">
    {error ? (
      <>
        <TriangleAlert size={32} aria-hidden="true" />
        <p className="max-w-[45ch] font-bold text-black">{error}</p>
        {onReintentar && (
          <button type="button" onClick={onReintentar} className="boton-principal">
            Reintentar
          </button>
        )}
      </>
    ) : (
      <>
        <Loader2 size={32} className="animate-spin" aria-hidden="true" />
        <p className="font-bold text-black">{texto}</p>
      </>
    )}
  </div>
);

export default EstadoDeCarga;
