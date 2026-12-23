import { View } from "../types/app";
import type { User } from "../../types";
import { getNavigationSections } from "./navigation";

/**
 * El título de una pantalla es el nombre con el que sale en el menú: quien
 * pulsa "Todos los Niños" tiene que llegar a "Todos los Niños".
 */
export const getViewTitle = (view: View, user: User): string =>
  getNavigationSections(user)
    .flatMap((section) => section.items)
    .find((item) => item.view === view)?.label ?? "";
