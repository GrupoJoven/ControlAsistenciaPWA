import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/** Los diálogos abiertos, del primero al último. Las teclas son del último. */
const abiertos: HTMLElement[] = [];

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

interface DialogoProps {
  /** Cómo se llama, para quien usa lector de pantalla. */
  etiqueta: string;
  onCerrar: () => void;
  /** Mientras se guarda o se envía no se puede cerrar con Escape ni fuera. */
  ocupado?: boolean;
  /** "panel" ocupa el lateral derecho de arriba abajo: es el de las fichas. */
  forma?: "centro" | "panel";
  /** Solo donde cerrar no pierde nada: en un formulario se perdería lo escrito. */
  cerrarFuera?: boolean;
  /** Clases de la caja: ancho y relleno. */
  className?: string;
  children: React.ReactNode;
}

/**
 * La base de todas las ventanas de la app: el fondo oscuro, la caja y lo que
 * hace falta para manejarla con teclado. El foco entra al abrir, no se escapa
 * a la pantalla de detrás y vuelve al botón que la abrió; Escape cierra.
 */
const Dialogo: React.FC<DialogoProps> = ({
  etiqueta,
  onCerrar,
  ocupado = false,
  forma = "centro",
  cerrarFuera = false,
  className = "max-w-lg p-6",
  children,
}) => {
  const caja = useRef<HTMLDivElement>(null);
  // Se mira al crear el diálogo: después el foco ya puede estar dentro.
  const [volverA] = useState(() => document.activeElement as HTMLElement | null);

  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  const estaOcupado = useRef(ocupado);
  estaOcupado.current = ocupado;

  useEffect(() => {
    const el = caja.current!;
    abiertos.push(el);

    if (!el.contains(document.activeElement)) el.focus();

    const alPulsar = (e: KeyboardEvent) => {
      if (abiertos[abiertos.length - 1] !== el) return;

      if (e.key === "Escape") {
        e.preventDefault();
        if (!estaOcupado.current) cerrar.current();
        return;
      }

      if (e.key !== "Tab") return;

      const dentro = [...el.querySelectorAll<HTMLElement>(ENFOCABLES)].filter(
        (x) => x.getClientRects().length > 0
      );
      const primero = dentro[0];
      const ultimo = dentro[dentro.length - 1];
      const actual = document.activeElement;

      if (!primero) {
        e.preventDefault();
        el.focus();
      } else if (!el.contains(actual)) {
        e.preventDefault();
        primero.focus();
      } else if (e.shiftKey && (actual === primero || actual === el)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && actual === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };

    document.addEventListener("keydown", alPulsar);

    return () => {
      document.removeEventListener("keydown", alPulsar);
      abiertos.splice(abiertos.indexOf(el), 1);
      if (volverA?.isConnected) volverA.focus();
    };
  }, [volverA]);

  const panel = forma === "panel";

  return createPortal(
    <div
      className={`fixed inset-0 z-[100] flex bg-black/55 ${
        panel ? "justify-end" : "items-center justify-center p-4"
      }`}
      // Los toques de dentro no llegan a la pantalla que lo ha abierto.
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        if (cerrarFuera && !ocupado && e.target === e.currentTarget) onCerrar();
      }}
    >
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-label={etiqueta}
        aria-busy={ocupado}
        tabIndex={-1}
        className={`w-full overflow-y-auto overscroll-contain bg-white outline-none ${
          panel ? "h-full" : "max-h-full rounded-2xl"
        } ${className}`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};

export default Dialogo;

/** El título de una ventana con su aspa. */
export const CabeceraDeDialogo: React.FC<{
  titulo: React.ReactNode;
  subtitulo?: React.ReactNode;
  onCerrar: () => void;
  ocupado?: boolean;
}> = ({ titulo, subtitulo, onCerrar, ocupado }) => (
  <div className="flex items-start justify-between gap-4">
    <div className="min-w-0 pt-1.5">
      <h2 className="text-xl font-extrabold leading-tight">{titulo}</h2>
      {subtitulo && <p className="mt-1 text-sm text-suave">{subtitulo}</p>}
    </div>
    <button
      type="button"
      onClick={onCerrar}
      disabled={ocupado}
      aria-label="Cerrar"
      className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-black hover:bg-cielo-tenue disabled:opacity-50"
    >
      <X size={22} aria-hidden="true" />
    </button>
  </div>
);

interface ConfirmarProps {
  titulo: string;
  /** Lo que dice el botón que lo hace: el verbo, no "Aceptar". */
  accion: string;
  accionEnCurso?: string;
  onConfirmar: () => void;
  onCerrar: () => void;
  ocupado?: boolean;
  desactivado?: boolean;
  /** En rojo: borra algo. */
  peligro?: boolean;
  children: React.ReactNode;
}

/** Pregunta antes de hacer algo. Un solo diálogo para todas las bajas y envíos. */
export const DialogoDeConfirmacion: React.FC<ConfirmarProps> = ({
  titulo,
  accion,
  accionEnCurso,
  onConfirmar,
  onCerrar,
  ocupado = false,
  desactivado = false,
  peligro = false,
  children,
}) => (
  <Dialogo etiqueta={titulo} onCerrar={onCerrar} ocupado={ocupado} className="max-w-lg p-6 space-y-5">
    <h2 className="text-xl font-extrabold leading-tight">{titulo}</h2>
    <div className="space-y-3">{children}</div>
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <button type="button" onClick={onCerrar} disabled={ocupado} className="boton">
        Cancelar
      </button>
      <button
        type="button"
        onClick={onConfirmar}
        disabled={ocupado || desactivado}
        className={peligro ? "boton-peligro" : "boton-principal"}
      >
        {ocupado ? accionEnCurso ?? accion : accion}
      </button>
    </div>
  </Dialogo>
);
