import React from "react";
import { Menu } from "lucide-react";
import { getQuickAccess } from "../../src/app/navigation";
import { User } from "../../types";
import { View } from "../../src/types/app";

interface AppTabBarProps {
  currentUser: User;
  currentView: View;
  /** Si no lleva ningún grupo, los accesos son los de coordinación. */
  hasGroup: boolean;
  onNavigate: (view: View) => void;
  onOpenSidebar: () => void;
}

/** Los accesos del móvil, al alcance del pulgar. En escritorio está el menú. */
const AppTabBar: React.FC<AppTabBarProps> = ({
  currentUser,
  currentView,
  hasGroup,
  onNavigate,
  onOpenSidebar,
}) => {
  const clase = "flex min-h-[52px] flex-1 min-w-0 flex-col items-center justify-center gap-0.5 text-[0.875rem] font-bold leading-tight";

  return (
    <nav
      aria-label="Accesos rápidos"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-linea bg-white px-1 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] lg:hidden"
    >
      {getQuickAccess(currentUser, hasGroup).map(({ view, label, icon: Icon }) => {
        const activa = view === currentView;

        return (
          <button
            key={view}
            type="button"
            onClick={() => onNavigate(view)}
            aria-current={activa ? "page" : undefined}
            className={`${clase} ${activa ? "text-black" : "text-suave"}`}
          >
            <span className={`rounded-full px-3.5 py-1 ${activa ? "bg-cielo" : ""}`}>
              <Icon size={20} aria-hidden="true" />
            </span>
            <span className="max-w-full truncate">{label}</span>
          </button>
        );
      })}

      <button type="button" onClick={onOpenSidebar} className={`${clase} text-suave`}>
        <span className="px-3.5 py-1">
          <Menu size={20} aria-hidden="true" />
        </span>
        Menú
      </button>
    </nav>
  );
};

export default AppTabBar;
