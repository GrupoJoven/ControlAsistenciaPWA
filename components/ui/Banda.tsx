import React from "react";

interface Props {
  titulo?: React.ReactNode;
  subtitulo?: React.ReactNode;
  /** Botones de la pantalla. */
  children?: React.ReactNode;
}

/**
 * Prolonga la franja azul de la cabecera con el título y los botones de una
 * pantalla. Tiene que ser lo primero que pinte: se come el margen de arriba.
 */
const Banda: React.FC<Props> = ({ titulo, subtitulo, children }) => (
  <div className="-mx-4 -mt-[17px] flex flex-col gap-4 bg-cielo px-4 pb-6 pt-px sm:flex-row sm:flex-wrap sm:items-end sm:justify-between lg:-mx-10 lg:-mt-[33px] lg:px-10">
    {(titulo || subtitulo) && (
      <div className="min-w-0">
        {titulo && <h2 className="text-xl font-extrabold lg:text-2xl">{titulo}</h2>}
        {subtitulo && (
          <p className="mt-1 max-w-[65ch] text-base text-black first-letter:uppercase">{subtitulo}</p>
        )}
      </div>
    )}
    {children && (
      <div className="flex flex-col gap-2 sm:ml-auto sm:flex-row sm:flex-wrap sm:items-center">
        {children}
      </div>
    )}
  </div>
);

export default Banda;
