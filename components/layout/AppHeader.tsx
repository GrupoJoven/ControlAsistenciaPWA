import React from "react";
import { Search } from "lucide-react";
import { usaGrupoActivo } from "../../src/app/navigation";
import { getViewTitle } from "../../src/app/viewTitles";
import { Group, User } from "../../types";
import { View } from "../../src/types/app";
import { AcademicYear } from "../../src/utils/academicYear";

interface AppHeaderProps {
  currentUser: User;
  currentView: View;
  currentGroupName: string;
  myGroups: Group[];
  activeGroupId: string | null;
  onChangeActiveGroup: (groupId: string | null) => void;
  isSearchView: boolean;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  academicYears: AcademicYear[];
  selectedAcademicYear: AcademicYear;
  onChangeAcademicYear: (key: string) => void;
  isCurrentAcademicYear: boolean;
}

const AppHeader: React.FC<AppHeaderProps> = ({
  currentUser,
  currentView,
  currentGroupName,
  myGroups,
  activeGroupId,
  onChangeActiveGroup,
  isSearchView,
  searchQuery,
  onSearchChange,
  academicYears,
  selectedAcademicYear,
  onChangeAcademicYear,
  isCurrentAcademicYear,
}) => {
  const viewTitle = getViewTitle(currentView, currentUser);

  const title =
    currentView === "students" ? currentGroupName || viewTitle : viewTitle;

  const esResumen = currentView === "dashboard";
  const selector =
    "h-11 max-w-full rounded-full border-0 px-4 text-sm font-bold text-black cursor-pointer";

  return (
    <header
      className={`bg-cielo px-4 pt-5 lg:px-10 ${
        esResumen
          ? "sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,410px)] sm:gap-x-6"
          : "pb-5"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2.5 sm:col-span-2">
        {myGroups.length > 1 && usaGrupoActivo(currentView) && (
          <select
            aria-label="Grupo"
            className={`${selector} bg-white`}
            value={activeGroupId ?? ""}
            onChange={(e) => onChangeActiveGroup(e.target.value || null)}
          >
            {myGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Curso académico"
          className={`${selector} ${isCurrentAcademicYear ? "bg-white" : "bg-llama"}`}
          value={selectedAcademicYear.key}
          onChange={(e) => onChangeAcademicYear(e.target.value)}
          title={
            isCurrentAcademicYear
              ? "Curso académico en curso"
              : "Estás consultando un curso académico pasado"
          }
        >
          {academicYears.map((year) => (
            <option key={year.key} value={year.key}>
              {year.label}
            </option>
          ))}
        </select>

        {isSearchView && (
          <label className="flex h-11 w-full items-center gap-2 rounded-full bg-white px-4 text-black focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-black sm:ml-auto sm:w-64">
            <Search size={18} className="shrink-0" aria-hidden="true" />
            <input
              type="text"
              placeholder="Buscar..."
              aria-label="Buscar"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none focus-visible:outline-none placeholder:text-suave"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </label>
        )}
      </div>

      {esResumen ? (
        <>
          <h1 className="self-end pt-5 text-[2.1rem] font-black leading-none tracking-[-0.01em] sm:pb-9 lg:text-[3.3rem]">
            {title}
          </h1>
          <img
            src="/marca/dibujo.svg"
            alt=""
            width={430}
            height={215}
            className="mx-auto mt-3 block w-full max-w-[340px] sm:mt-[-30px] sm:max-w-none"
          />
        </>
      ) : (
        <h1 className="pt-4 text-[1.9rem] font-black leading-[1.05] tracking-[-0.01em] lg:text-[2.5rem]">
          {title}
        </h1>
      )}
    </header>
  );
};

export default AppHeader;