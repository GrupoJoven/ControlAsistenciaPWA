import React, { useEffect, useRef } from "react";
import { LogOut, User as UserIcon, X } from "lucide-react";
import { getNavigationSections } from "../../src/app/navigation";
import { User } from "../../types";
import { View } from "../../src/types/app";
import { getRoleLabel } from "../../src/utils/stages";

interface AppSidebarProps {
  currentUser: User;
  currentView: View;
  isSidebarOpen: boolean;
  onCloseSidebar: () => void;
  onNavigate: (view: View) => void;
  onLogout: () => void;
}

const AppSidebar: React.FC<AppSidebarProps> = ({
  currentUser,
  currentView,
  isSidebarOpen,
  onCloseSidebar,
  onNavigate,
  onLogout,
}) => {
  const botonCerrar = useRef<HTMLButtonElement>(null);
  const cerrar = useRef(onCloseSidebar);
  cerrar.current = onCloseSidebar;

  // En el móvil el menú tapa la pantalla: el foco entra al abrirlo, Escape lo
  // cierra y el foco vuelve a donde estaba.
  useEffect(() => {
    if (!isSidebarOpen) return;

    const volverA = document.activeElement as HTMLElement | null;
    botonCerrar.current?.focus();

    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar.current();
    };
    document.addEventListener("keydown", alPulsar);

    return () => {
      document.removeEventListener("keydown", alPulsar);
      if (volverA?.isConnected) volverA.focus();
    };
  }, [isSidebarOpen]);

// Aquí había un `handleProfilePhotoChange` que llamaba a `onUpdateUser` con la
// foto nueva. **No lo llamaba nadie**: no hay ningún control de foto en esta
// pantalla, así que `onUpdateUser` era un prop muerto y se ha quitado con él.
// Cambiar la foto de un catequista se hace desde su ficha (CatechistManager),
// y hoy un usuario no puede cambiar la suya.
  return (
    <>
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/55 z-40 lg:hidden"
          onClick={onCloseSidebar}
        />
      )}

      <aside
        className={`
          fixed inset-y-0 left-0 z-50 w-72 bg-white flex flex-col duration-300 transform
          lg:visible lg:translate-x-0 lg:static lg:inset-auto
          ${
            // Cerrado es además invisible: si no, el tabulador entraría en él.
            isSidebarOpen
              ? "translate-x-0 transition-transform"
              : "-translate-x-full invisible transition-[transform,visibility]"
          }
        `}
      >
        <div className="px-5 pt-5 pb-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/marca/sello.svg"
              alt=""
              className="h-[72px] w-[72px] shrink-0 rounded-full bg-cielo"
            />
            <div>
              <p className="text-lg font-extrabold leading-tight text-black">San Pascual Baylón</p>
              <p className="text-sm text-suave">Valencia</p>
            </div>
          </div>

          <button
            ref={botonCerrar}
            onClick={onCloseSidebar}
            aria-label="Cerrar menú"
            className="lg:hidden grid h-11 w-11 shrink-0 place-items-center rounded-full text-suave hover:bg-cielo-suelo hover:text-black"
          >
            <X size={20} />
          </button>
        </div>

        <nav aria-label="Menú" className="flex-1 px-3 overflow-y-auto pb-6">
          {getNavigationSections(currentUser).map((section) => {
            const visibleItems = section.items;

            if (visibleItems.length === 0) return null;

            return (
              <div key={section.id}>
                <p className="px-2.5 pt-4 pb-1 text-xs text-suave">{section.label}</p>

                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentView === item.view;
                  return (
                    <button
                      key={item.view}
                      onClick={() => onNavigate(item.view)}
                      aria-current={isActive ? "page" : undefined}
                      className={`flex min-h-11 w-full items-center gap-3 rounded-[10px] px-2.5 py-1.5 text-left text-base leading-tight transition-colors ${
                        isActive
                          ? "bg-cielo-tenue font-extrabold text-black"
                          : "hover:bg-cielo-suelo"
                      }`}
                    >
                      <Icon size={20} className={`shrink-0 ${isActive ? "text-cielo-tinta" : ""}`} />
                      <span className="min-w-0">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="puntos-arriba px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 shrink-0 rounded-full bg-cielo-tenue flex items-center justify-center text-black overflow-hidden">
              {currentUser.photo ? (
                <img
                  src={currentUser.photo}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserIcon size={18} />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <p className="font-extrabold leading-tight text-black truncate">
                {currentUser.name}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {getRoleLabel(currentUser)}
              </p>
            </div>

            <button
              onClick={onLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-suave transition-colors hover:bg-cielo-suelo hover:text-black"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};

export default AppSidebar;
