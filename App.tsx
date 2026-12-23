
import { supabase } from "./src/lib/supabaseClient";
import { saveOfflineData, getOfflineData } from "./src/utils/offlineStorage";
import { useOnlineStatus } from "./src/hooks/useOnlineStatus";
import { subscribeToPush, unsubscribeFromPush } from "./src/pwa/push";
import { normalizeSearchText } from "./src/utils/text";
import {
  getActiveGroupStudents,
  getCurrentGroupName,
  getFilteredUsers,
  getGroupsWithCatechists,
  getHasAnyGroupAssigned,
  getMyCatecumenos,
  getMyGroups,
  getUserGroupIdsFromLinks,
  getWarningFlags,
  getWarningMessage,
} from "./src/app/selectors";

import { loadSchoolNames } from "./src/app/loaders";

import {
  borrarUsuarioDelEquipo,
  buscarPerfilPorCorreo,
  actualizarPerfil,
  cambiarContrasena,
  crearUsuarioDelEquipo,
  enMayusculas,
  fijarCoordinadorDeEtapa,
  leerEquipo,
  leerPerfil,
  perfilParaMonitor,
} from "./src/app/equipo";

import {
  actualizarAlumno,
  borrarAlumno,
  crearAlumno,
  leerCenso,
} from "./src/app/censo";
import {
  LISTA_DE_ALUMNOS,
  LISTA_DE_CATEQUISTAS,
  LISTA_DE_MONITORES,
  guardarDiasDeAlumno,
  leerAsistenciaDeAlumnos,
  leerAsistenciaDeCatequistas,
  leerAsistenciaDeMonitores,
  leerRangoDeFechas,
  marcarCasilla,
  marcarOcasion,
} from "./src/app/libroDeAsistencia";
import {
  conGrupoMarcado,
  crearGrupoConAlumnos,
  fijarGruposDeCatequista,
  leerGruposYVinculos,
  renombrarGrupo,
  vinculosTrasElCambio,
} from "./src/app/grupos";
import {
  alternarDia,
  calendarioDe,
  leerCalendarios,
} from "./src/app/calendarios";
import {
  actualizarMonitor,
  borrarMonitor,
  crearFichaDeCoordinador,
  crearMonitor,
  guardarFotoDeMonitor,
  leerMonitores,
  marcarFichaDeCoordinador,
  quitarRolDeCoordinador,
  vincularConPerfil,
} from "./src/app/monitores";
import {
  actualizarEvento,
  borrarEvento,
  cambiarInvitados,
  crearEvento,
  destinatariosDelAviso,
  leerAgenda,
  ordenadaPorFecha,
  type Invitados,
} from "./src/app/agenda";
import { avisar } from "./src/app/avisos";
import { leerUltimaPromocion, promocionarCurso } from "./src/app/promocion";
import { subirFoto } from "./src/app/fotos";
import type { Resultado } from "./src/app/resultado";
import { quitar, reemplazar, reemplazarDonde } from "./src/app/listas";
import { crearColaDeMarcas } from "./src/app/marcasEnCurso";
import { mensajeDeAcceso, mensajeLegible } from "./src/app/mensajes";

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { 
  Plus,
  TriangleAlert,
  Bell,
  BellOff,
  Loader2,
  X
} from 'lucide-react';
import { Student, AttendanceRecord, User, Group, ParishEvent, getTodayStr, AttendanceStatus, CatechistAttendanceRecord } from './types';
import {
  ALL_STAGES,
  CATECHESIS_STAGES,
  CatechesisStage,
  EventGrade,
  EventStage,
  EventTarget,
  MONITOR_STAGES,
  MonitorStage,
  STAGE_LABELS,
  Stage,
  StageRole,
  getEventsForUser,
  getMonitorStage,
  getUserStageGrades,
  getUserStages,
  getVisibleEvents,
  isCaminoCoordinator,
  isGlobalCoordinator,
  isMonitorStage,
  toCountsForAttendance,
  toEventGrade,
} from './src/utils/stages';
import {
  CASILLAS_POR_ETAPA,
  Monitor,
  MonitorAttendanceRecord,
  MonitorSlot,
  getMeetingsForStage,
  getMonitorStageConfig,
} from './src/utils/monitors';
import { CASILLAS_CATEQUESIS } from './src/domain/asistencia';
import {
  EMPTY_STAGE_CALENDARS,
  StageCalendars,
  classDaysForGroup,
  classDaysForStages,
  classDaysForStudent,
  classDaysForUser,
} from './src/utils/calendars';
import { canSeeView, vistaInicial } from './src/app/navigation';
import Dashboard from './components/Dashboard';
import AttendanceTracker from './components/AttendanceTracker';
import Historial from './components/Historial';
import HistoricoGrupos from './components/HistoricoGrupos';
import StudentList from './components/StudentList';
import Reports from './components/Reports';
import Login from './components/Login';
import GroupManager from './components/GroupManager';
import ClassDayManager from './components/ClassDayManager';
import CatechistManager from './components/CatechistManager';
import CatechistAttendance from './components/CatechistAttendance';
import FamilyContact, { BORRADOR_VACIO, type BorradorFamilias } from './components/FamilyContact';
import FamilyInbox, { type MailDraft } from './components/FamilyInbox';
import StageCoordinatorsManager from './components/StageCoordinatorsManager';
import ServicesManagement from './components/ServicesManagement';
import SchoolCalendar from "./components/SchoolCalendar";
import BirthdayPopup from './components/BirthdayPopup';
import StudentBirthdayPopup from './components/StudentBirthdayPopup';
import IncidentsManager from './components/IncidentsManager';
import AccountSettings from './components/AccountSettings';
import MyAccount from './components/MyAccount';
import Drive from './components/Drive';
import AgendaManager from './components/AgendaManager';
import MonitorManager, { type NewMonitorInput } from './components/MonitorManager';
import MonitorAttendance from './components/MonitorAttendance';
import MonitorDashboard from './components/MonitorDashboard';
import type { NewCoordinatorInput } from './components/StageCoordinatorsManager';
import AppSidebar from "./components/layout/AppSidebar";
import AppHeader from "./components/layout/AppHeader";
import AppTabBar from "./components/layout/AppTabBar";
import EstadoDeCarga from "./components/ui/EstadoDeCarga";


import {
  View,
  GroupCatechistLink,
  SchoolName,
  BirthdayInfo,
  StudentBirthdayInfo,
} from "./src/types/app";

import { ImportedStudent } from "./src/utils/studentImport";

import {
  AcademicYear,
  datesSpanningAcademicYears,
  filterDatesByAcademicYear,
  findAcademicYearByKey,
  getAcademicYearState,
  getCurrentAcademicYear,
  getDefaultAcademicYear,
  listAcademicYears,
} from "./src/utils/academicYear";

/** Las pantallas que no enseñan datos de la carga inicial: no la esperan. */
const VISTAS_SIN_CARGA: readonly View[] = [
  "drive",
  "account",
  "my-account",
  "family-inbox",
  "super-inbox-communion",
  "super-inbox-postcommunion",
  "super-inbox-preconfirmation",
  "super-inbox-confirmation",
  "super-inbox-camino-preconfirmation",
  "super-inbox-camino-confirmation",
];

/** Pone el registro en su sitio, o lo quita si es `null`. */
const ponerRegistro = <T,>(
  historial: readonly T[] | undefined,
  esElMismo: (registro: T) => boolean,
  nuevo: T | null
): T[] =>
  nuevo === null
    ? (historial ?? []).filter(h => !esElMismo(h))
    : reemplazarDonde(historial ?? [], esElMismo, nuevo);

const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentView, setCurrentView] = useState<View>('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [students, setStudents] = useState<Student[]>([]);
  const [events, setEvents] = useState<ParishEvent[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  /**
   * Los días de cada etapa: los lectivos de preconfirmación y confirmación
   * (`class_days`) y los de actividad de comunión y postcomunión
   * (`monitor_activity_days`). Cada etapa lleva el suyo.
   *
   * Es UN estado. Eran dos, uno por tabla, y un `useMemo` que los juntaba en
   * esto mismo "para que el resto de la app pregunte siempre igual": ahora
   * vienen juntos del módulo de calendarios y no hay nada que juntar.
   */
  const [stageCalendars, setStageCalendars] = useState<StageCalendars>({
    ...EMPTY_STAGE_CALENDARS,
  });
  const [users, setUsers] = useState<User[]>([]);
  const [incidentUsers, setIncidentUsers] = useState<User[]>([]);

  // Monitores de comunión y postcomunión. RLS solo los devuelve a sus
  // coordinadores y al general, así que para el resto quedan vacíos.
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  /**
   * A qué equipo está mirando el coordinador general en las pantallas que
   * comparten catequistas y monitores (registro, asistencia y calendario).
   * Los coordinadores de comunión y postcomunión no lo usan: solo tienen el
   * suyo.
   */
  const [teamTab, setTeamTab] = useState<"catechists" | MonitorStage>("catechists");
  /**
   * Qué calendario se está mirando, en "Calendario escolar" y en su gestión.
   * Quien solo lleva una etapa no ve el selector.
   */
  const [calendarStage, setCalendarStage] = useState<Stage>("preconfirmation");
  const [searchQuery, setSearchQuery] = useState('');
  // Correo que "Email Padres" (Todos los Niños) deja preparado para Correo.
  const [mailDraft, setMailDraft] = useState<MailDraft | null>(null);

  const [groupCatechistLinks, setGroupCatechistLinks] = useState<GroupCatechistLink[]>([]);

  const [schoolNames, setSchoolNames] = useState<SchoolName[]>([]);

  // Para catequistas con varios grupos: cuál está “activo” en la UI
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [selectedAcademicYearKey, setSelectedAcademicYearKey] = useState<string | null>(null);
  const [lastPromotionAt, setLastPromotionAt] = useState<string | null>(null);

  // Primera y última fecha con asistencia. Es lo único que hace falta para
  // saber qué cursos ofrecer en el selector, y cuesta dos filas: la asistencia
  // se carga solo del curso que se está viendo, así que las fechas de los demás
  // cursos ya no están en memoria para deducirlos.
  const [attendanceRange, setAttendanceRange] = useState<{
    min: string | null;
    max: string | null;
  }>({ min: null, max: null });

  // Asistencia ya cargada, por clave de curso. Cambiar de curso pide a la red
  // la primera vez y vuelve instantáneo después.
  const attendanceByYearRef = useRef(new Map<string, Map<string, AttendanceRecord[]>>());
  // Curso cuya asistencia se está pidiendo, para descartar respuestas que
  // lleguen tarde si se cambia de curso mientras tanto.
  const attendanceRequestRef = useRef<string | null>(null);
  const [isLoadingAttendance, setIsLoadingAttendance] = useState(false);

  const [baseDataLoaded, setBaseDataLoaded] = useState(false);
  /**
   * `baseDataLoaded` vuelve a `false` en cada refresco; esto no. Mientras no
   * se ha cargado nada no hay cifras que enseñar, y un cero no es lo mismo que
   * "todavía no lo sé".
   */
  const [cargadoUnaVez, setCargadoUnaVez] = useState(false);
  const [falloLaCarga, setFalloLaCarga] = useState(false);
  /** Hasta saber si hay sesión guardada no se enseña el formulario de entrada. */
  const [comprobandoSesion, setComprobandoSesion] = useState(true);
  /** El correo a medias a las familias: vive aquí para que cambiar de pantalla no lo borre. */
  const [borradorFamilias, setBorradorFamilias] = useState<BorradorFamilias>(BORRADOR_VACIO);
  const mainRef = useRef<HTMLElement>(null);
  const colaDeMarcasRef = useRef(crearColaDeMarcas<unknown>());
  const [todayBirthdays, setTodayBirthdays] = useState<BirthdayInfo[]>([]);
  const [showBirthdayPopup, setShowBirthdayPopup] = useState(false);

  const [todayStudentBirthdays, setTodayStudentBirthdays] = useState<StudentBirthdayInfo[]>([]);
  const [showStudentBirthdayPopup, setShowStudentBirthdayPopup] = useState(false);
  const isOnline = useOnlineStatus();
  const wasOnlineRef = useRef(isOnline);
  const lastRefreshRef = useRef(0);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushStatusChecked, setPushStatusChecked] = useState(false);
  const [dismissedPushBanner, setDismissedPushBanner] = useState(false);



  
  const blockIfOffline = (actionLabel = "realizar esta acción") => {
    if (isOnline) return false;

    alert(`No hay conexión. No se puede ${actionLabel} hasta que vuelva internet.`);
    return true;
  };

  /**
   * Por aquí pasan las escrituras. Hace las dos cosas que los 32 manejadores
   * repetían cada uno a su manera, y solo esas dos:
   *
   * 1. la puerta de la conexión, que antes era un `blockIfOffline` suelto;
   * 2. el aviso de error, que antes era un `alert` dentro de cada manejador
   *    con su propio texto.
   *
   * Los módulos de datos no hacen ninguna de las dos: devuelven `Resultado` y
   * así se pueden probar sin navegador (ver src/app/resultado.ts).
   *
   * Devuelve `null` cuando NO se ha escrito, por falta de conexión o por
   * error. Una escritura cuyo valor bueno pueda ser `null` no pasa por aquí,
   * porque entonces no se distinguiría.
   */
  const escribir = async <T,>(
    queSeIntenta: string,
    operacion: () => Promise<Resultado<T>>
  ): Promise<T | null> => {
    if (blockIfOffline(queSeIntenta)) return null;

    const resultado = await operacion();

    if (!resultado.ok) {
      alert(mensajeLegible(resultado.error));
      return null;
    }

    return resultado.valor;
  };

  /**
   * Por aquí pasan las marcas de asistencia: se ven al tocar y se guardan en
   * su turno. Al acabar la última de esa persona y ese día se pinta lo que la
   * base de datos ha confirmado, que si algo ha fallado es la vuelta atrás.
   * El porqué está en `src/app/marcasEnCurso.ts`.
   *
   * No avisa: devuelve el motivo del fallo, o `null` si ha ido bien, para que
   * marcar a un grupo entero dé un aviso y no treinta.
   */
  const marcarAlMomento = async <R,>(marca: {
    clave: string;
    antes: R | null;
    pintarToque: () => void;
    pintar: (registro: R | null) => void;
    guardar: () => Promise<Resultado<R>>;
  }): Promise<string | null> => {
    let fallo: string | null = null;

    marca.pintarToque();

    const final = await colaDeMarcasRef.current(marca.clave, marca.antes, async () => {
      try {
        const guardado = await marca.guardar();
        if (guardado.ok) return guardado.valor;
        fallo = mensajeLegible(guardado.error);
      } catch (error) {
        fallo = mensajeLegible(error);
      }
      return null;
    });

    if (final) marca.pintar(final.valor as R | null);

    return fallo;
  };

  /** La carga inicial, con su aviso si falla en vez de una pantalla vacía. */
  const cargarTodo = async (user: User) => {
    setFalloLaCarga(false);

    try {
      setSchoolNames(await loadSchoolNames());
      await loadBaseData(user);
    } catch (error) {
      console.error("Error cargando los datos:", error);
      setFalloLaCarga(true);
    }
  };

  const refreshBaseData = async () => {
    if (!currentUser) return;
    if (!isOnline) return;

    const now = Date.now();
    if (now - lastRefreshRef.current < 3000) return;

    lastRefreshRef.current = now;

    try {
      setSchoolNames(await loadSchoolNames());
      await loadBaseData(currentUser);
    } catch (error) {
      console.error("Error refrescando datos base:", error);
      // Lo que ya había en pantalla sigue valiendo.
      setBaseDataLoaded(true);
    }
  };
  useEffect(() => {
    const boot = async () => {
      const appUser = await recuperarSesion();

      if (appUser) setCurrentUser(appUser);
      setComprobandoSesion(false);

      if (appUser) await cargarTodo(appUser);
    };

    const recuperarSesion = async (): Promise<User | null> => {
      const { data } = await supabase.auth.getSession();
      const sessionUser = data.session?.user;
      if (!sessionUser) return null;

      let appUser: User | null = null;

      try {
        const perfil = await leerPerfil(sessionUser.id, sessionUser.email);

        if (!perfil.ok) throw new Error(perfil.error);

        appUser = perfil.valor!;

        await saveOfflineData("currentUser", appUser);

      } catch (error) {
        console.warn("No se pudo cargar el perfil desde Supabase, intentando usar currentUser offline");

        const cachedUser = await getOfflineData<User>("currentUser");

        if (!cachedUser?.data) return null;

        if (cachedUser.data.id !== sessionUser.id) return null;

        appUser = {
          ...cachedUser.data,
          email: sessionUser.email ?? cachedUser.data.email ?? "",
        };
      }

      return appUser;
    };

    void boot().catch((error) => {
      console.error("Error recuperando la sesión:", error);
      setComprobandoSesion(false);
    });
  }, []);

  useEffect(() => {
    const run = async () => {
      if (!currentUser) return;
      if (!baseDataLoaded) return;

      const today = getTodayStr(); // ya lo tienes importado de ./types
      const seenKey = `birthday_popup_seen_${today}`;

      // si ya se ha mostrado hoy en este navegador, no repetir
      if (localStorage.getItem(seenKey) === "1") return;

      const { data, error } = await supabase.rpc("get_today_birthdays");

      if (error) {
        console.error("Error cargando cumpleaños de hoy:", error.message);
        return;
      }

      const list = (data ?? []) as { id: string; name: string; age: number }[];

      setTodayBirthdays(list);

      if (list.length > 0) {
        setShowBirthdayPopup(true);
      } else {
        // si no hay cumpleañeros, marcamos como visto para no reintentar en cada render
        localStorage.setItem(seenKey, "1");
      }
    };

    void run();
  }, [currentUser, baseDataLoaded]);

  useEffect(() => {
    const run = async () => {
      if (!currentUser) return;
      if (!baseDataLoaded) return;

      const today = getTodayStr();
      const seenKey = `student_birthday_popup_seen_${today}_${currentUser.id}`;

      if (localStorage.getItem(seenKey) === "1") return;

      const { data, error } = await supabase.rpc("get_today_student_birthdays_for_user");

      if (error) {
        console.error("Error cargando cumpleaños de niños de hoy:", error.message);
        return;
      }

      const list = (data ?? []) as { student_id: string; student_name: string; age: number; group_id: string }[];

      setTodayStudentBirthdays(list);

      if (list.length > 0) {
        setShowStudentBirthdayPopup(true);
      } else {
        localStorage.setItem(seenKey, "1");
      }
    };

    void run();
  }, [currentUser, baseDataLoaded]);

  useEffect(() => {
    const cameBackOnline = !wasOnlineRef.current && isOnline;

    if (cameBackOnline) {
      void refreshBaseData();
    }

    wasOnlineRef.current = isOnline;
  }, [isOnline, currentUser]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refreshBaseData();
      }
    };

    const handleWindowFocus = () => {
      void refreshBaseData();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [currentUser, isOnline]);

  useEffect(() => {
    const checkPushStatus = async () => {
      if (!currentUser) {
        setPushSupported(false);
        setPushEnabled(false);
        setPushStatusChecked(false);
        return;
      }

      const supported =
        typeof window !== "undefined" &&
        "serviceWorker" in navigator &&
        "PushManager" in window;

      setPushSupported(supported);

      if (!supported) {
        setPushEnabled(false);
        setPushStatusChecked(true);
        return;
      }

      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        setPushEnabled(!!subscription);
      } catch (error) {
        console.error("Error comprobando estado global de notificaciones push:", error);
        setPushEnabled(false);
      } finally {
        setPushStatusChecked(true);
      }
    };

    void checkPushStatus();
  }, [currentUser]);

  /** Devuelve por qué no se ha podido entrar, o `null` si se ha entrado. */
  const handleLogin = async (email: string, password: string): Promise<string | null> => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) return mensajeDeAcceso(error);

    const userId = data.user?.id;

    if (!userId) return mensajeDeAcceso({});

    const perfil = await leerPerfil(userId, data.user?.email ?? email);

    if (!perfil.ok) {
      console.error("No se pudo cargar el perfil:", perfil.error);
      return "Tu email y tu contraseña son correctos, pero no se ha podido cargar tu perfil. Vuelve a intentarlo y, si sigue fallando, avisa a tu coordinador.";
    }

    const appUser: User = perfil.valor!;

    // La copia es para abrir la app sin conexión: que falle no impide entrar.
    await saveOfflineData("currentUser", appUser).catch((e) => console.warn(e));

    setCurrentUser(appUser);
    setCurrentView(vistaInicial(appUser));

    // Sin esperarla: la pantalla de entrada ya no está, y si falla lo dice
    // dentro, con un botón para reintentar.
    void cargarTodo(appUser);

    return null;
  };


  const loadBaseData = async (user: User) => {
    setBaseDataLoaded(false);

    // La caché por curso es de la sesión anterior: lo que se podía ver depende
    // del usuario, así que se empieza de cero en cada carga.
    attendanceByYearRef.current.clear();
    attendanceRequestRef.current = null;

    // Ninguna de estas cargas necesita el resultado de otra: lo que venía
    // después solo combinaba los datos ya en memoria. Antes se encadenaban con
    // un `await` cada una y salían 20 llamadas en serie que sumaban casi 6 s
    // antes de pintar nada, así que se lanzan todas a la vez y se esperan donde
    // hacen falta.
    //
    // Las que pueden lanzar excepción se marcan como ya gestionadas: si fallan
    // antes de que el código llegue a su try/catch, el fallo saldría como
    // rechazo sin gestionar. El await posterior sigue lanzando con normalidad.
    const sinRechazoSuelto = <T,>(promesa: Promise<T>): Promise<T> => {
      promesa.catch(() => {});
      return promesa;
    };

    // La asistencia se pide ya acotada al curso en marcha sin esperar a saber
    // qué cursos hay: getCurrentAcademicYear() sale del calendario, no de los
    // datos, y es el curso que queda seleccionado por defecto salvo que no
    // tenga ni un registro. Si resultara ser otro, el efecto que vigila el
    // curso seleccionado se encarga de pedir el que toque.
    const cursoInicial = getCurrentAcademicYear();

    const pGruposYEnlaces = sinRechazoSuelto(leerGruposYVinculos());
    const pPerfiles = leerEquipo();
    const pAlumnos = sinRechazoSuelto(leerCenso());
    const pAsistenciaAlumnos = sinRechazoSuelto(leerAsistenciaDeAlumnos(cursoInicial));
    const pRangoAsistencia = leerRangoDeFechas();
    // Esta no necesita `sinRechazoSuelto`: el módulo devuelve `Resultado` y
    // no lanza, que es justo lo que ese envoltorio estaba evitando.
    const pPromocion = leerUltimaPromocion();
    const pEventos = leerAgenda();
    const pCalendarios = sinRechazoSuelto(leerCalendarios());
    const pMonitores = leerMonitores();
    const pAsistenciaMonitores = sinRechazoSuelto(leerAsistenciaDeMonitores());
    // Se carga el histórico ENTERO, no solo el de hoy: el pase de lista de un
    // evento de la agenda (y el % de asistencia) necesita los de cualquier
    // fecha, o al refrescar parecería que nadie asistió.
    const pAsistenciaCatequistas = sinRechazoSuelto(leerAsistenciaDeCatequistas());

    const { groups: groupsMapped, links } = await pGruposYEnlaces;

    setGroupCatechistLinks(links);
    setGroups(groupsMapped);

    const myGroupIds = links
      .filter(l => l.profile_id === user.id)
      .map(l => l.group_id);

    setActiveGroupId(prev => (prev && myGroupIds.includes(prev) ? prev : (myGroupIds[0] ?? null)));
    const usersMapped = await pPerfiles;


    // --- lista mínima de usuarios para filtros de incidencias ---
    // coordinator: puede filtrar por cualquiera
    // catechist: solo por catequistas/coordinadores vinculados a SUS grupos (luego el gestor ya limitará por activeGroupId)
    const myGroupIdsForUser = links
      .filter(l => l.profile_id === user.id)
      .map(l => l.group_id);

    const allowedProfileIdsForIncidents =
      user.role === "coordinator"
        ? new Set(usersMapped.map(u => u.id))
        : new Set(
            links
              .filter(l => myGroupIdsForUser.includes(l.group_id))
              .map(l => l.profile_id)
          );

    // Si quieres incluir coordinadores aunque no estén en group_catechist:
    for (const u of usersMapped) {
      if (u.role === "coordinator") allowedProfileIdsForIncidents.add(u.id);
    }

    // Lista final (puedes dejar email vacío para catequistas, por privacidad)
    const incidentUsersList =
      user.role === "coordinator"
        ? usersMapped
        : usersMapped
            .filter(u => allowedProfileIdsForIncidents.has(u.id))
            .map(u => ({ ...u, email: "" })); // opcional

    setIncidentUsers(incidentUsersList);


    // Si no coordinas nada, quédate solo con tu perfil (evita exponer datos innecesarios)
    const usersScoped = user.role === "coordinator" || isCaminoCoordinator(user)
      ? usersMapped
      : usersMapped.filter(u => u.id === user.id);

    // --- students + student_attendance ---
    const studentsMapped = await pAlumnos;
    const attendanceByStudent = await pAsistenciaAlumnos;

    // Queda en la caché para que el efecto del curso seleccionado no vuelva a
    // pedir lo que ya acabamos de traer.
    attendanceByYearRef.current.set(cursoInicial.key, attendanceByStudent);
    attendanceRequestRef.current = cursoInicial.key;

    // Combinar asistencia con estudiantes
    const studentsWithAttendance = studentsMapped.map((student) => ({
      ...student,
      attendanceHistory: attendanceByStudent.get(student.id) ?? [],
    }));

    setStudents(studentsWithAttendance);

    // El rango de fechas solo alimenta la lista de cursos del selector, así que
    // NO se espera: medido en producción, esas dos consultas de una fila tardan
    // entre 2,2 y 3,9 s (la tabla no tiene índice por fecha), y esperarlas
    // retrasaba otro tanto el "ya está cargado" de toda la app. Mientras no
    // llega, el selector se apaña con los días de calendario.
    void pRangoAsistencia.then(setAttendanceRange).catch(() => {});

    // --- promoción de curso ya realizada ---
    // Cuál es el curso de destino lo sabe el módulo, con la misma regla que
    // promote_academic_year().
    const promocion = await pPromocion;

    // Si no se puede leer, se deja bloqueado el botón: es el lado seguro. El
    // botón dirá entonces que se promocionó hoy, que no es verdad; queda
    // apuntado en el ADR-0002 entre lo que no se arregla.
    setLastPromotionAt(promocion.ok ? promocion.valor! : new Date().toISOString());

    // --- parish_events ---
    const eventsMapped = await pEventos;

    setEvents(eventsMapped);

    // --- los cuatro calendarios, de sus dos tablas ---
    setStageCalendars(await pCalendarios);

    // --- monitores de comunión y postcomunión ---
    const monitorsMapped = await pMonitores;

    try {
      const monitorAttendance = await pAsistenciaMonitores;

      setMonitors(
        monitorsMapped.map((monitor) => ({
          ...monitor,
          attendanceHistory: monitorAttendance.get(monitor.id) ?? [],
        }))
      );
    } catch (error) {
      console.warn("No se pudo cargar la asistencia de los monitores", error);
      setMonitors(monitorsMapped);
    }

    // --- catechist_attendance + users final ---
    let usersWithAttendance: User[] = [];

    try {
      const catAttendanceByProfile = await pAsistenciaCatequistas;

      usersWithAttendance = usersScoped.map(u => ({
        ...u,
        attendanceHistory: catAttendanceByProfile.get(u.id) ?? [],
      }));

      await saveOfflineData("users", usersWithAttendance);

    } catch (error) {
      console.warn("No se pudo cargar la asistencia de catequistas desde Supabase, intentando offline", error);

      const cachedUsers = await getOfflineData<User[]>("users");

      if (cachedUsers?.data?.length) {
        usersWithAttendance = cachedUsers.data;
      } else {
        usersWithAttendance = usersScoped;
      }
    }

    setUsers(usersWithAttendance);
    setBaseDataLoaded(true);
    setCargadoUnaVez(true);
    setFalloLaCarga(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setCurrentUser(null);
    setStudents([]);
    setGroups([]);
    setUsers([]);
    setIncidentUsers([]);
    setEvents([]);
    setStageCalendars({ ...EMPTY_STAGE_CALENDARS });
    setMonitors([]);
    setBaseDataLoaded(false);
    setCargadoUnaVez(false);
    setFalloLaCarga(false);
    setBorradorFamilias(BORRADOR_VACIO);
    setTodayBirthdays([]);
    setShowBirthdayPopup(false);
    setTodayStudentBirthdays([]);
    setShowStudentBirthdayPopup(false);
    setPushEnabled(false);
    setPushSupported(false);
    setPushStatusChecked(false);
    setDismissedPushBanner(false);
  };


  const navigateTo = (view: View) => {
    setCurrentView(view);
    setIsSidebarOpen(false);
    setSearchQuery(''); // Reset search when switching views
  };

  // Cada pantalla se abre por arriba, se llegue por el menú o por un botón.
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [currentView]);

  const isSearchView = ['students', 'coordinator-groups', 'catechists'].includes(currentView);

  // Si el usuario cambia de papel (o entra uno de comunión/postcomunión con
  // una pantalla guardada que ya no le corresponde), se vuelve al resumen en
  // vez de dejar la pantalla en blanco.
  useEffect(() => {
    if (!currentUser) return;
    if (!canSeeView(currentUser, currentView))
      setCurrentView(vistaInicial(currentUser));
  }, [currentUser, currentView]);

  // --- Curso académico -------------------------------------------------------
  // El curso va del 1 de septiembre al 31 de agosto. Se ofrecen en el selector
  // los cursos que tengan algún registro, más el actual aunque esté vacío.
  // Antes salían de students[].attendanceHistory, pero ahí ya solo está el
  // curso que se está viendo: deducir de ahí los cursos disponibles dejaría el
  // selector con uno solo. Se deducen del rango de fechas, que son dos filas.
  const attendanceDates = useMemo(
    () => datesSpanningAcademicYears(attendanceRange.min, attendanceRange.max),
    [attendanceRange]
  );

  // --- Calendarios por etapa -------------------------------------------------
  // Aquí había un useMemo que juntaba los dos estados de calendarios en un
  // `StageCalendars`. Ya no hace falta: `stageCalendars` es el estado.

  const allStageDays = useMemo(
    () => ALL_STAGES.flatMap((stage) => stageCalendars[stage] ?? []),
    [stageCalendars]
  );

  // Van con useCallback porque son dependencias de los useMemo que calculan
  // porcentajes y gráficas: si cambiaran de identidad en cada render, esos
  // cálculos se repetirían sin que nada hubiera cambiado.

  /** Los días lectivos de un grupo: los de su etapa. */
  const classDaysOfGroup = useCallback(
    (group: Group | null | undefined) => classDaysForGroup(stageCalendars, group),
    [stageCalendars]
  );

  /** Los de un alumno: los del grupo en el que está. */
  const classDaysOfStudent = useCallback(
    (student: Student) => classDaysForStudent(stageCalendars, groups, student),
    [stageCalendars, groups]
  );

  /** Los de un catequista: los de todas sus etapas. */
  const classDaysOfUser = useCallback(
    (user: User) => classDaysForUser(stageCalendars, user),
    [stageCalendars]
  );

  // Solo cuentan días lectivos y asistencia. Los eventos de la agenda quedan
  // fuera a propósito: una entrada con fecha lejana haría aparecer un curso
  // entero en el selector sin que exista un solo registro de asistencia.
  const availableAcademicYears = useMemo(
    () =>
      listAcademicYears(
        attendanceDates,
        // Los días de TODAS las etapas: los de monitores son, para su
        // coordinador, los únicos registros que hay, así que sin ellos el
        // selector de curso se quedaría solo con el actual.
        allStageDays
      ),
    [attendanceDates, allStageDays]
  );

  const selectedAcademicYear = useMemo(
    () =>
      findAcademicYearByKey(availableAcademicYears, selectedAcademicYearKey) ??
      getDefaultAcademicYear(availableAcademicYears),
    [availableAcademicYears, selectedAcademicYearKey]
  );

  const academicYearState = getAcademicYearState(selectedAcademicYear);
  const isCurrentAcademicYear = academicYearState === 'current';

  // La asistencia de los alumnos se carga curso a curso, así que al cambiar de
  // curso en el selector hay que pedir la de ese curso. La primera vez va a la
  // red; después sale de la caché y el cambio es inmediato.
  //
  // No se arranca hasta que loadBaseData ha terminado: esa carga ya trae la del
  // curso en marcha y la deja en la caché, y así no se pide dos veces.
  useEffect(() => {
    if (!currentUser || !baseDataLoaded) return;

    const clave = selectedAcademicYear.key;

    if (attendanceRequestRef.current === clave) return;

    attendanceRequestRef.current = clave;

    const aplicar = (porAlumno: Map<string, AttendanceRecord[]>) => {
      setStudents((previos) =>
        previos.map((student) => ({
          ...student,
          attendanceHistory: porAlumno.get(student.id) ?? [],
        }))
      );
    };

    const yaCargado = attendanceByYearRef.current.get(clave);

    if (yaCargado) {
      aplicar(yaCargado);
      return;
    }

    let cancelado = false;

    setIsLoadingAttendance(true);

    void leerAsistenciaDeAlumnos(selectedAcademicYear)
      .then((porAlumno) => {
        attendanceByYearRef.current.set(clave, porAlumno);

        // Si mientras llegaba se ha cambiado de curso otra vez, esta respuesta
        // ya no es la que toca pintar.
        if (cancelado || attendanceRequestRef.current !== clave) return;

        aplicar(porAlumno);
      })
      .catch((error) => {
        console.error("Error cargando la asistencia del curso:", error);

        if (cancelado || attendanceRequestRef.current !== clave) return;

        attendanceRequestRef.current = null;
        // Se vuelve al curso por defecto: el que ha fallado saldría sin nadie.
        setSelectedAcademicYearKey(null);
        alert(
          `No se ha podido cargar la asistencia del ${selectedAcademicYear.label}. Comprueba la conexión y vuelve a elegirlo.`
        );
      })
      .finally(() => {
        if (!cancelado) setIsLoadingAttendance(false);
      });

    return () => {
      cancelado = true;
    };
  }, [currentUser, baseDataLoaded, selectedAcademicYear]);

  /**
   * La caché por curso deja de valer en cuanto se escribe asistencia: el estado
   * ya se actualiza al guardar, pero lo cacheado sería de antes del cambio y al
   * volver a ese curso pisaría lo editado con la versión vieja.
   */
  const olvidarAsistenciaCacheada = useCallback(() => {
    attendanceByYearRef.current.clear();
  }, []);

  /**
   * El histórico COMPLETO de asistencia, todos los cursos, pedido a demanda.
   *
   * Lo necesita la copia de seguridad que se descarga antes de promocionar
   * curso: es el historial entero de los que se dan de baja, y leerlo de
   * `students` daría solo el curso que se esté viendo. No se guarda en la
   * caché por curso porque no es de un curso.
   */
  const loadFullAttendance = useCallback(
    () => leerAsistenciaDeAlumnos(),
    []
  );

  /**
   * La asistencia de los cursos que se van a exportar a CSV.
   *
   * Se pide en el momento de descargar en vez de leerla de `students`, donde
   * solo está el curso que se está viendo: el diálogo de descarga permite
   * elegir otro curso, o todos, y entonces el fichero saldría a medias sin que
   * nada avisara. Un curso se pide acotado; varios, el histórico completo, que
   * `buildAttendanceCsv` ya recorta por curso.
   */
  const loadAttendanceForExport = useCallback(
    async (years: AcademicYear[]) => {
      if (years.length === 1) {
        const yaCargado = attendanceByYearRef.current.get(years[0].key);

        if (yaCargado) return yaCargado;

        const porAlumno = await leerAsistenciaDeAlumnos(years[0]);
        attendanceByYearRef.current.set(years[0].key, porAlumno);

        return porAlumno;
      }

      return leerAsistenciaDeAlumnos();
    },
    []
  );

  // Un curso cerrado solo lo corrige el coordinator. En uno que todavía no ha
  // empezado no hay nada que editar, así que no se habilita para nadie.
  const canEditSelectedYear =
    academicYearState === 'current' ||
    (academicYearState === 'past' && currentUser?.role === 'coordinator');

  /** El calendario del grupo que el usuario tiene abierto en "Mi Grupo". */
  const activeGroupClassDays = useMemo(
    () => classDaysOfGroup(groups.find((group) => group.id === activeGroupId)),
    [stageCalendars, groups, activeGroupId]
  );

  const academicYearActiveGroupClassDays = useMemo(
    () => filterDatesByAcademicYear(activeGroupClassDays, selectedAcademicYear),
    [activeGroupClassDays, selectedAcademicYear]
  );


  // Eventos dirigidos al usuario: los de su etapa y su curso, los de 'all' y
  // los específicos a los que está invitado. RLS ya los filtra en el servidor,
  // pero se vuelve a filtrar aquí para que la caché offline y los eventos
  // recién creados sigan exactamente la misma regla.
  const myStageGrades = useMemo(
    () => (currentUser ? getUserStageGrades(currentUser, groups, groupCatechistLinks) : []),
    [currentUser, groups, groupCatechistLinks]
  );

  const meWithStageGrades = useMemo<User | null>(
    () => (currentUser ? { ...currentUser, stageGrades: myStageGrades } : null),
    [currentUser, myStageGrades]
  );

  // Su agenda: solo lo que va dirigido a él. Un evento específico no sale aquí
  // aunque lo haya creado él, aunque sí en la pantalla de gestión.
  const myEvents = useMemo(
    () => (meWithStageGrades ? getEventsForUser(events, meWithStageGrades) : []),
    [events, meWithStageGrades]
  );

  // Lo que puede ver: su agenda más los eventos que gestiona como coordinador.
  // Para pasar lista o borrar un evento específico hay que verlo, aunque quien
  // lo gestiona no esté invitado.
  const visibleEvents = useMemo(
    () => (meWithStageGrades ? getVisibleEvents(events, meWithStageGrades) : []),
    [events, meWithStageGrades]
  );

  // parish_events.date es un timestamp ("2026-09-11T18:00:00"), así que hay que
  // comparar solo la parte YYYY-MM-DD: si no, un evento del último día del curso
  // ("2026-08-31T18:00:00" > "2026-08-31") se quedaría fuera.
  const academicYearEvents = useMemo(
    () =>
      visibleEvents.filter((event) => {
        const day = String(event.date).slice(0, 10);
        return day >= selectedAcademicYear.start && day <= selectedAcademicYear.end;
      }),
    [visibleEvents, selectedAcademicYear]
  );

  // Los "Próximos Eventos" del Resumen son todos los eventos futuros dirigidos
  // al usuario, pertenezcan al curso académico que pertenezcan. Por eso reciben
  // `myEvents` y NO se filtran por `selectedAcademicYear`: el Dashboard ya se
  // queda solo con los que aún no han pasado.
  /** Marca una casilla de un alumno. Devuelve el motivo si no se ha guardado. */
  const guardarMarcaDeAlumno = async (
    date: string,
    studentId: string,
    type: "catechism" | "mass",
    status: AttendanceStatus
  ): Promise<string | null> => {
    const esEseDia = (h: AttendanceRecord) => h.date === date;

    const cambiar = (
      nuevo: (actual: AttendanceRecord | undefined) => AttendanceRecord | null
    ) =>
      setStudents(prev =>
        prev.map(st =>
          st.id !== studentId
            ? st
            : {
                ...st,
                attendanceHistory: ponerRegistro(
                  st.attendanceHistory,
                  esEseDia,
                  nuevo(st.attendanceHistory?.find(esEseDia))
                ),
              }
        )
      );

    const fallo = await marcarAlMomento<AttendanceRecord>({
      clave: `alumno|${studentId}|${date}`,
      antes:
        students.find(st => st.id === studentId)?.attendanceHistory?.find(esEseDia) ?? null,
      pintarToque: () =>
        cambiar(actual => ({
          date,
          catechism: actual?.catechism ?? "absent",
          mass: actual?.mass ?? "absent",
          [type]: status,
        })),
      pintar: registro => cambiar(() => registro),
      guardar: async () => {
        const escritas = await marcarCasilla(
          LISTA_DE_ALUMNOS,
          CASILLAS_CATEQUESIS,
          studentId,
          date,
          type,
          status
        );

        if (!escritas.ok) return escritas as Resultado<never>;

        return {
          ok: true,
          valor: {
            date,
            catechism: escritas.valor!.catechism as AttendanceStatus,
            mass: escritas.valor!.mass as AttendanceStatus,
          },
        };
      },
    });

    olvidarAsistenciaCacheada();

    return fallo;
  };

  const persistStudentAttendance = async (
    date: string,
    studentId: string,
    type: "catechism" | "mass",
    status: AttendanceStatus
  ) => {
    if (blockIfOffline("guardar la asistencia")) return;

    const fallo = await guardarMarcaDeAlumno(date, studentId, type, status);

    if (fallo) alert(fallo);
  };

  /** La misma marca de hoy a varios niños, con un solo aviso si algo falla. */
  const updateManyStudentsAttendance = async (
    studentIds: string[],
    type: "catechism" | "mass",
    status: AttendanceStatus
  ) => {
    if (blockIfOffline("guardar la asistencia")) return;

    const hoy = getTodayStr();
    const fallos = (
      await Promise.all(studentIds.map(id => guardarMarcaDeAlumno(hoy, id, type, status)))
    ).filter(Boolean);

    if (fallos.length > 0) {
      alert(
        `No se ha podido guardar la marca de ${fallos.length} de ${studentIds.length} niños. ` +
          `Se han quedado como estaban: vuelve a marcarlos.\n\n${fallos[0]}`
      );
    }
  };

  const updateStudentAttendance = async (
    studentId: string,
    type: "catechism" | "mass",
    status: AttendanceStatus
  ) => {
    await persistStudentAttendance(getTodayStr(), studentId, type, status);
  };

  const updateHistoricalStudentAttendance = async (
    date: string,
    studentId: string,
    type: "catechism" | "mass",
    status: AttendanceStatus
  ) => {
    await persistStudentAttendance(date, studentId, type, status);
  };



  const marcarCatequista = async (
    profileId: string,
    que: string,
    esElMismo: (h: CatechistAttendanceRecord) => boolean,
    toque: (actual: CatechistAttendanceRecord | undefined) => CatechistAttendanceRecord,
    guardar: () => Promise<Resultado<CatechistAttendanceRecord>>
  ) => {
    if (blockIfOffline("guardar la asistencia del catequista")) return;

    const cambiar = (
      nuevo: (actual: CatechistAttendanceRecord | undefined) => CatechistAttendanceRecord | null
    ) =>
      setUsers(prev =>
        prev.map(x =>
          x.id !== profileId
            ? x
            : {
                ...x,
                attendanceHistory: ponerRegistro(
                  x.attendanceHistory,
                  esElMismo,
                  nuevo(x.attendanceHistory?.find(esElMismo))
                ),
              }
        )
      );

    const fallo = await marcarAlMomento<CatechistAttendanceRecord>({
      clave: `catequista|${profileId}|${que}`,
      antes: users.find(u => u.id === profileId)?.attendanceHistory?.find(esElMismo) ?? null,
      pintarToque: () => cambiar(toque),
      pintar: registro => cambiar(() => registro),
      guardar,
    });

    if (fallo) alert(fallo);
  };

  const updateCatechistAttendance = async (
    profileId: string,
    type: "class" | "event",
    status: AttendanceStatus,
    refId?: string,
    subType?: "catechism" | "mass",
    date?: string
  ) => {
    const today = getTodayStr();

    if (type === "class") {
      if (!subType) return;

      // Día lectivo al que se pasa lista: hoy, salvo que se esté corrigiendo
      // otro día desde el selector de fecha.
      const classDate = date ?? today;

      const esEseDia = (h: CatechistAttendanceRecord) =>
        h.type === "class" && h.date === classDate;

      await marcarCatequista(
        profileId,
        `dia|${classDate}`,
        esEseDia,
        actual => ({
          type: "class",
          date: classDate,
          catechism: actual?.catechism ?? "absent",
          mass: actual?.mass ?? "absent",
          [subType]: status,
        }),
        async () => {
          const escritas = await marcarCasilla(
            LISTA_DE_CATEQUISTAS,
            CASILLAS_CATEQUESIS,
            profileId,
            classDate,
            subType,
            status
          );

          if (!escritas.ok) return escritas as Resultado<never>;

          return {
            ok: true,
            valor: {
              type: "class",
              date: classDate,
              catechism: escritas.valor!.catechism as AttendanceStatus,
              mass: escritas.valor!.mass as AttendanceStatus,
            },
          };
        }
      );

      return;
    }

    if (!refId) return;

    // La fecha de una ocasión es la del evento, no "hoy": forma parte de la
    // clave de catechist_attendance_events.
    const eventDate = events.find(e => e.id === refId)?.date ?? today;

    const registro: CatechistAttendanceRecord = {
      type: "event",
      refId,
      date: eventDate,
      status,
    };

    await marcarCatequista(
      profileId,
      `ocasion|${refId}`,
      h => h.type === "event" && h.refId === refId,
      () => registro,
      async () => {
        const guardada = await marcarOcasion(
          LISTA_DE_CATEQUISTAS,
          profileId,
          refId,
          eventDate,
          status
        );

        return guardada.ok
          ? { ok: true, valor: registro }
          : (guardada as Resultado<never>);
      }
    );
  };


  /**
   * Los grupos de un catequista. Es el único camino: marcar un grupo suelto
   * desde la pantalla de grupos también pasa por aquí (ver
   * `setCatechistInGroup`), así que la tabla tiene un solo escritor y una sola
   * manera de ponerse al día.
   */
  const setUserGroups = async (userId: string, groupIds: string[]) => {
    const actuales = getUserGroupIdsFromLinks(userId, groupCatechistLinks);

    const cambio = await escribir("actualizar los grupos del catequista", () =>
      fijarGruposDeCatequista(userId, actuales, groupIds)
    );

    if (!cambio) return;

    setGroupCatechistLinks(prev => vinculosTrasElCambio(prev, userId, cambio));

    // Si al editado le han quitado el grupo que tenía abierto, se le cambia.
    if (currentUser?.id === userId) {
      setActiveGroupId(prev =>
        prev && cambio.destino.includes(prev) ? prev : (cambio.destino[0] ?? null)
      );
    }
  };


  // Las altas y los cambios devuelven si se han guardado: el formulario solo
  // se cierra si es que sí, para no perder lo escrito.
  const updateStudent = async (updatedStudent: Student): Promise<boolean> => {
    // 1) El alumno. El módulo del censo es el único que conoce la tabla.
    const guardado = await escribir("actualizar el catecúmeno", () =>
      actualizarAlumno(updatedStudent)
    );

    if (!guardado) return false;

    // 2) La asistencia, que es otra tabla y por tanto otra llamada, ahora al
    //    libro.
    //
    //    Si falla, el alumno YA está guardado: no hay transacción, y deshacer
    //    con un segundo update puede fallar también y dejarlo peor. Así que se
    //    avisa -- y lo que no se ha guardado NO entra en el estado local.
    //    Antes sí entraba, así que la pantalla enseñaba como guardada una
    //    asistencia que al recargar no estaba.
    const historial = updatedStudent.attendanceHistory ?? [];

    const guardadas = await guardarDiasDeAlumno(updatedStudent.id, historial);
    const historialGuardado = guardadas.ok;

    if (!guardadas.ok) alert(guardadas.error);

    olvidarAsistenciaCacheada();

    // 3) El estado local, que es lo único que le queda a App de esto.
    setStudents((prev) => {
      const anterior = prev.find((st) => st.id === guardado.id);

      return reemplazar(prev, {
        ...guardado,
        // El DNI no se actualiza, a propósito (ver src/app/censo.ts).
        dni: guardado.dni || anterior?.dni || "",
        // La foto tiene su propia escritura y esta respuesta no la trae firmada.
        photo: updatedStudent.photo,
        attendanceHistory: historialGuardado
          ? historial
          : anterior?.attendanceHistory ?? [],
      });
    });

    return historialGuardado;
  };

  const addStudent = async (newStudent: Student): Promise<boolean> => {
    const creado = await escribir("crear el catecúmeno", () =>
      crearAlumno(newStudent)
    );

    if (!creado) return false;

    setStudents((prev) => [...prev, creado]);
    return true;
  };

  const removeStudent = async (id: string) => {
    const borrado = await escribir("eliminar el catecúmeno", () =>
      borrarAlumno(id)
    );

    if (!borrado) return;

    setStudents((prev) => quitar(prev, id));
  };

  const updateUser = async (updatedUser: User): Promise<boolean> => {
    const guardado = await escribir("actualizar el perfil", () =>
      actualizarPerfil(updatedUser)
    );

    if (!guardado) return false;

    // Se recarga todo en vez de tocar el estado local, y no por comodidad: el
    // `select` de vuelta puede venir vacío aunque la escritura haya ido bien,
    // porque la RLS de leer y la de escribir no son la misma política.
    await loadBaseData(currentUser!);
    return true;
  };


  // Supercoordinación → Coordinadores. Quién puede cambiar el papel y la
  // etapa lo decide la base de datos, no esto: ver la cabecera de
  // src/app/equipo.ts.
  const setStageCoordinator = async (
    userId: string,
    stage: Stage,
    assign: boolean,
    papel: StageRole
  ): Promise<boolean> => {
    // Al quitar, quien tiene grupos vuelve a ser catequista de ellos y pierde
    // la etapa que coordinaba (ver `etapaAlQuitarCoordinacion`).
    const tieneGrupos = getUserGroupIdsFromLinks(userId, groupCatechistLinks).length > 0;

    const updated = await escribir(
      assign ? "asignar el coordinador" : "quitar el coordinador",
      () => fijarCoordinadorDeEtapa(userId, stage, assign, tieneGrupos, papel)
    );

    if (!updated) return false;

    const apply = (list: User[]) =>
      list.map(u =>
        u.id === updated.id
          ? { ...u, role: updated.role, stage: (updated.stage as Stage | null) ?? null }
          : u
      );
    setUsers(apply);
    setIncidentUsers(apply);

    // En comunión y postcomunión al coordinador se le pasa lista como a un
    // monitor más, así que necesita su ficha. Al quitarlo la ficha se queda
    // (con su historial), pero ya solo como monitor; y si se ha quedado sin la
    // etapa porque vuelve a sus grupos de catequesis, además de baja, para que
    // no salga entre los monitores de una etapa que ya no es la suya.
    if (isMonitorStage(stage)) {
      const profile = users.find(u => u.id === userId);

      if (assign) {
        await ensureCoordinatorMonitorRow(
          {
            id: userId,
            name: profile?.name ?? "",
            email: profile?.email ?? "",
            birthDate: profile?.birthDate ?? "",
          },
          stage
        );
      } else {
        const own = monitors.find(m => m.profileId === userId);

        if (own) {
          // También con `console.warn`: pasa de refilón al quitarle la
          // coordinación a alguien y no debe interrumpir.
          const desactivar = updated.stage !== stage;
          const quitado = await quitarRolDeCoordinador(own.id, desactivar);

          if (!quitado.ok) {
            console.warn(quitado.error);
          } else {
            setMonitors(prev =>
              prev.map(m =>
                m.id === own.id
                  ? { ...m, role: "monitor", ...(desactivar ? { active: false } : {}) }
                  : m
              )
            );
          }
        }
      }
    }

    return true;
  };

  const addUser = async (input: { name: string; email: string; password: string; birthDate?: string; groupIds: string[] }): Promise<boolean> => {
    const alta = await escribir("crear el catequista", () =>
      crearUsuarioDelEquipo("Error creando catequista", {
        email: input.email,
        password: input.password,
        name: input.name,
        birthDate: input.birthDate,
        groupIds: input.groupIds,
      })
    );

    if (!alta) return false;

    // Los vínculos con los grupos los escribe la edge function, no esto.
    //
    // Si falta el id o viene un aviso, el usuario existe igual: lo uno y lo
    // otro pasan DESPUÉS de crearlo, así que en los dos casos se recarga.
    if (!alta.userId) {
      alert("El usuario se ha creado, pero la app no ha recibido su ficha. Recarga la app y comprueba que sale en la lista.");
    } else if (alta.aviso) {
      alert("Usuario creado con aviso: " + alta.aviso);
    }

    await loadBaseData(currentUser!);
    return true;
  };




  const removeUser = async (id: string) => {
    const borrado = await escribir("eliminar el catequista", () =>
      borrarUsuarioDelEquipo(id)
    );

    if (!borrado) return;

    await loadBaseData(currentUser!);
  };

  const updateGroup = async (updatedGroup: Group) => {
    const guardado = await escribir("actualizar el grupo", () =>
      renombrarGrupo(updatedGroup)
    );

    if (!guardado) return;

    // Los catequistas no vienen en la fila: los rellena `selectors` a partir
    // de los vínculos, así que se conservan los que ya tenía el grupo.
    setGroups(prev =>
      prev.map(g =>
        g.id === guardado.id
          ? { ...guardado, catechistIds: g.catechistIds }
          : g
      )
    );
  };

  // Aquí había un `addGroup` que insertaba un grupo vacío, y más abajo un
  // `removeGroup`. **No se le pasaban a nadie**: el botón "Nuevo grupo" de
  // GroupManager abre el diálogo de importación, que va por la RPC
  // create_group_with_students, y no hay botón de borrar. Se han quitado al
  // dar a los grupos su módulo; con ellos se fue `contarAlumnosDeGrupo`, que
  // era lo que preguntaba `removeGroup` y no lo preguntaba nadie más.

  const resetPassword = async (userId: string, newPassword: string) => {
    const cambiada = await escribir("resetear la contraseña", () =>
      cambiarContrasena(userId, newPassword)
    );

    if (!cambiada) return;

    alert("Contraseña reseteada correctamente.");
  };


  const myGroups = useMemo(
    () => getMyGroups(currentUser, groups, groupCatechistLinks),
    [currentUser, groups, groupCatechistLinks]
  );

  const groupsWithCatechists = useMemo(
    () => getGroupsWithCatechists(groups, groupCatechistLinks),
    [groups, groupCatechistLinks]
  );

  // --- Etapas y cursos --------------------------------------------------------
  // Las etapas y cursos efectivos de cada usuario salen de sus grupos (y de
  // profiles.stage), así que se recalculan aquí cada vez que cambian los
  // vínculos en vez de guardarse en el estado: setUserGroups actualiza los
  // vínculos en local sin recargar los perfiles.
  const withStages = (list: User[]): User[] =>
    list.map((u) => ({
      ...u,
      stages: getUserStages(u, groups, groupCatechistLinks),
      stageGrades: getUserStageGrades(u, groups, groupCatechistLinks),
    }));

  const usersWithStages = useMemo(
    () => withStages(users),
    [users, groups, groupCatechistLinks]
  );

  const incidentUsersWithStages = useMemo(
    () => withStages(incidentUsers),
    [incidentUsers, groups, groupCatechistLinks]
  );

  const currentUserWithStages = useMemo<User | null>(
    () => (currentUser ? withStages([currentUser])[0] : null),
    [currentUser, groups, groupCatechistLinks]
  );

  const isGlobal = isGlobalCoordinator(currentUser);

  // El coordinador de camino ve toda su etapa, pero a los niños, el histórico
  // y el registro de catequistas solo los consulta. Lo impone la base de datos
  // (supabase/sql/camino.sql); aquí se evita ofrecerle lo que le va a negar.
  const isCamino = isCaminoCoordinator(currentUser);

  // --- Monitores -------------------------------------------------------------
  // Etapa de monitores del usuario, si es coordinador de comunión o de
  // postcomunión. El general no tiene una suya: elige con las pestañas.
  const myMonitorStage = getMonitorStage(currentUser);
  const isMonitorUser = myMonitorStage !== null;
  const activeMonitorStage: MonitorStage =
    myMonitorStage ?? (teamTab === "catechists" ? "communion" : teamTab);

  /**
   * ¿Las pantallas compartidas muestran monitores? Para un coordinador de
   * comunión o postcomunión, siempre; para el general, cuando ha elegido una
   * de esas pestañas.
   */
  const showMonitorTeam = isMonitorUser || (isGlobal && teamTab !== "catechists");

  // --- Selector de calendario ------------------------------------------------
  // Qué calendarios puede MODIFICAR: el general los cuatro, un coordinador de
  // etapa solo el suyo. Y qué calendarios puede VER: los de sus etapas, que en
  // un catequista con grupos en las dos son los dos.
  const manageableCalendarStages = useMemo<Stage[]>(
    () => (isGlobal ? [...ALL_STAGES] : currentUser?.stage ? [currentUser.stage] : []),
    [isGlobal, currentUser]
  );

  const visibleCalendarStages = useMemo<Stage[]>(() => {
    if (isGlobal) return [...ALL_STAGES];

    const mine = currentUserWithStages?.stages ?? [];
    if (mine.length > 0) return mine;

    return currentUser?.stage ? [currentUser.stage] : [...CATECHESIS_STAGES];
  }, [isGlobal, currentUserWithStages, currentUser]);

  /** La etapa elegida, o la primera que valga si la elegida no está en la lista. */
  const pickCalendarStage = (allowed: Stage[]): Stage =>
    allowed.includes(calendarStage) ? calendarStage : allowed[0] ?? "preconfirmation";

  /** Pestañas de etapa. No se dibujan si solo hay una: no hay nada que elegir. */
  const calendarStageTabs = (allowed: Stage[], selected: Stage) =>
    allowed.length <= 1 ? null : (
      <div className="flex flex-wrap gap-2 mb-6">
        {allowed.map((stage) => (
          <button
            key={stage}
            type="button"
            onClick={() => setCalendarStage(stage)}
            className={`min-h-11 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all ${
              selected === stage
                ? "bg-indigo-600 text-white"
                : "bg-white border border-slate-200 text-slate-500 hover:bg-slate-50"
            }`}
          >
            {STAGE_LABELS[stage]}
          </button>
        ))}
      </div>
    );

  /**
   * Pestañas para el coordinador general: el equipo de catequesis y los dos de
   * monitores comparten pantalla (registro, asistencia y calendario).
   */
  const teamTabs = isGlobal ? (
    <div className="flex flex-wrap gap-2 mb-6">
      {(
        [
          { key: "catechists" as const, label: "Catequistas" },
          ...MONITOR_STAGES.map((stage) => ({
            key: stage,
            label: `Monitores de ${STAGE_LABELS[stage].toLowerCase()}`,
          })),
        ]
      ).map(({ key, label }) => (
        <button
          key={key}
          type="button"
          onClick={() => setTeamTab(key)}
          className={`min-h-11 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all ${
            teamTab === key
              ? "bg-violet-600 text-white"
              : "bg-white border border-slate-200 text-slate-500 hover:bg-slate-50"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  ) : null;

  const monitorsOfActiveStage = useMemo(
    () => monitors.filter((monitor) => monitor.stage === activeMonitorStage),
    [monitors, activeMonitorStage]
  );

  // A quien ya ha dejado el equipo no se le pasa lista ni cuenta en el resumen,
  // pero sigue en el registro con su historial.
  const activeMonitorsOfStage = useMemo(
    () => monitorsOfActiveStage.filter((monitor) => monitor.active),
    [monitorsOfActiveStage]
  );

  const activeMonitorActivityDays = useMemo(
    () => stageCalendars[activeMonitorStage] ?? [],
    [stageCalendars, activeMonitorStage]
  );

  const academicYearMonitorActivityDays = useMemo(
    () => filterDatesByAcademicYear(activeMonitorActivityDays, selectedAcademicYear),
    [activeMonitorActivityDays, selectedAcademicYear]
  );

  /** Las reuniones de la etapa activa, del curso seleccionado. */
  const academicYearMeetings = useMemo(
    () =>
      getMeetingsForStage(academicYearEvents, activeMonitorStage, monitorsOfActiveStage),
    [academicYearEvents, activeMonitorStage, monitorsOfActiveStage]
  );


  /**
   * El aviso de que un evento se ha creado o se ha borrado.
   *
   * Estaba escrito dos veces, en el alta y en la baja, con la misma decisión
   * de destinatarios y dos formatos de fecha que se diferenciaban en los
   * segundos. Se queda el del alta, sin segundos: es una fecha de agenda y
   * los segundos no dicen nada.
   *
   * Mandar el push no es cosa del módulo de la agenda -- es una edge
   * function, no la tabla --, pero a quién va sí, y eso lo dice
   * `destinatariosDelAviso`.
   *
   * De mandarlo es dueño `avisos.ts`, que es también por donde pasan los de
   * las incidencias. Aquí estaba a mano el baile de leer el cuerpo de la
   * respuesta para saber por qué había fallado; eso ahora es
   * `erroresDeFuncion.ts` y sale ya en el motivo.
   */
  const avisarDelEvento = async (title: string, evento: ParishEvent) => {
    try {
      const cuando = new Date(evento.date).toLocaleString("es-ES", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

      const mandado = await avisar([
        {
          title,
          body: `${evento.title} · ${cuando}`,
          url: "/",
          ...destinatariosDelAviso(evento),
        },
      ]);

      if (!mandado.ok) {
        console.error("Error enviando notificación push:", mandado.error);
      }
    } catch (e) {
      console.error("Error inesperado enviando push:", e);
    }
  };

  const addEvent = async (event: {
    title: string;
    date: string;
    stage: EventStage;
    grade: EventGrade;
    inviteOnly: boolean;
    countsForAttendance: boolean;
    inviteeIds: string[];
    monitorInviteeIds: string[];
    targets?: EventTarget[];
  }): Promise<boolean> => {
    const creado = await escribir("añadir evento a la agenda", () =>
      crearEvento(event)
    );

    if (!creado) return false;

    setEvents(prev => ordenadaPorFecha([...prev, creado]));

    await avisarDelEvento("Nuevo evento en la agenda", creado);

    // El evento ya está creado: que falle el aviso no lo deshace.
    return true;
  };

  /**
   * Editar un evento ya creado: título, fecha y a quién va dirigido. No se
   * puede cambiar la CLASE de evento (de etapa a solo invitados o al revés):
   * eso cambiaría a quién le cuenta la asistencia ya pasada.
   */
  const updateEvent = async (
    id: string,
    changes: {
      title: string;
      date: string;
      stage: EventStage;
      grade: EventGrade;
      countsForAttendance: boolean;
      inviteeIds: string[];
      monitorInviteeIds: string[];
      targets?: EventTarget[];
    }
  ): Promise<boolean> => {
    const current = events.find(e => e.id === id);

    if (!current) {
      alert("No se ha encontrado el evento.");
      return false;
    }

    // Primero la fila y después los invitados, que es el orden que había. Los
    // dos pasos son dos tablas y no hay transacción, así que si el segundo
    // falla el primero se queda hecho; el estado local no se parchea, para
    // que la pantalla no enseñe como guardado algo a medias.
    const guardado = await escribir("editar el evento", () =>
      actualizarEvento(id, changes, current.targets ?? [])
    );

    if (!guardado) return false;

    // La lista de invitados es otra tabla, así que es otra llamada. Solo la
    // tienen los eventos específicos; en los de etapa no hay nada que cambiar.
    let invitados: Invitados | null = null;

    if (current.inviteOnly) {
      invitados = await escribir("editar el evento", () =>
        cambiarInvitados(
          id,
          { perfiles: current.inviteeIds, monitores: current.monitorInviteeIds ?? [] },
          { perfiles: changes.inviteeIds, monitores: changes.monitorInviteeIds }
        )
      );

      if (!invitados) return false;
    }

    setEvents(prev =>
      ordenadaPorFecha(
        prev.map(e =>
          e.id === id
            ? {
                ...guardado,
                // `invite_only` no se escribe nunca, así que la clase de
                // evento es la que ya tenía.
                inviteOnly: current.inviteOnly,
                inviteeIds: invitados ? [...invitados.perfiles] : [],
                monitorInviteeIds: invitados ? [...invitados.monitores] : [],
              }
            : e
        )
      )
    );

    return true;
  };

  /**
   * Marcar o desmarcar un grupo de un catequista, desde la pantalla de grupos.
   *
   * Es el mismo camino que cambiarle la lista entera: el conjunto que tiene,
   * más o menos este grupo. Antes era un insert o un delete propios y después
   * `loadBaseData(currentUser!)`, o sea volver a traerse perfiles, alumnos,
   * eventos, calendarios, monitores y los miles de filas de asistencia para
   * enterarse de una fila. Lo que cambia aquí lo sabe `setUserGroups`.
   */
  const setCatechistInGroup = async (profileId: string, groupId: string, assign: boolean) => {
    const actuales = getUserGroupIdsFromLinks(profileId, groupCatechistLinks);

    await setUserGroups(profileId, conGrupoMarcado(actuales, groupId, assign));
  };

  const removeEvent = async (id: string) => {
    // El módulo lee el evento y sus invitados ANTES de borrar y los devuelve:
    // la tabla de invitados va en cascada, así que después no habría a quién
    // avisar.
    const borrado = await escribir("eliminar el evento", () =>
      borrarEvento(id)
    );

    if (!borrado) return;

    setEvents(prev => quitar(prev, id));

    await avisarDelEvento("Evento eliminado de la agenda", borrado);
  };

  /**
   * Promoción de curso. El módulo cuenta lo que hace; aquí solo se recargan
   * los datos al terminar, porque han cambiado grupos, alumnos y asistencia a
   * la vez, y se cuenta el resumen.
   *
   * Este no pasa por `escribir`: lanza en vez de avisar, porque el diálogo de
   * promoción enseña el error dentro, debajo de lo que iba a borrar.
   */
  const promoteAcademicYear = async () => {
    if (!currentUser) throw new Error("Sesión no válida.");
    if (blockIfOffline("promocionar el curso")) {
      throw new Error("Sin conexión.");
    }

    const hecha = await promocionarCurso();

    if (!hecha.ok) throw new Error(hecha.error);

    await loadBaseData(currentUser);

    const resumen = hecha.valor!;

    alert(
      `Curso promocionado.\n\n` +
        `Grupos renombrados: ${resumen.gruposRenombrados}\n` +
        `Alumnos dados de baja: ${resumen.alumnosDadosDeBaja}\n` +
        `Grupos eliminados: ${resumen.gruposEliminados}`
    );
  };

  /**
   * Alta de un grupo completo desde un fichero. La RPC valida nombre, columnas
   * y DNIs, y crea grupo, asignaciones y alumnos en una sola transacción: si
   * una fila falla no queda un grupo vacío a medio poblar.
   */
  const createGroupWithStudents = async (
    name: string,
    catechistIds: string[],
    importedStudents: ImportedStudent[]
  ) => {
    if (!currentUser) throw new Error("Sesión no válida.");
    if (blockIfOffline("crear el grupo")) throw new Error("Sin conexión.");

    // Este no pasa por `escribir`: lanza en vez de avisar, porque el diálogo
    // de importación enseña el error dentro, junto al fichero.
    const alta = await crearGrupoConAlumnos(name, catechistIds, importedStudents);

    if (!alta.ok) throw new Error(alta.error);

    // Aquí sí se recarga: la RPC ha creado grupo, vínculos y alumnos de golpe,
    // y reconstruir eso a mano sería otra copia de la carga inicial.
    await loadBaseData(currentUser);

    alert(
      `Grupo "${alta.valor?.group_name ?? name}" creado.\n\n` +
        `Alumnos dados de alta: ${alta.valor?.alumnos_creados ?? 0}\n` +
        `Catequistas asignados: ${alta.valor?.catequistas_asignados ?? 0}`
    );
  };

  /**
   * Marcar o desmarcar un día en el calendario de una etapa. Las cuatro lo
   * llevan por separado, solo que en dos tablas distintas: class_days para la
   * catequesis y monitor_activity_days para los monitores. RLS comprueba en
   * las dos que quien escribe coordina esa etapa (can_access_stage).
   */
  const toggleCalendarDay = async (stage: Stage, date: string) => {
    const dias = await escribir(calendarioDe(stage).queSeIntenta, () =>
      alternarDia(stage, date, stageCalendars[stage] ?? [])
    );

    if (!dias) return;

    setStageCalendars(prev => ({ ...prev, [stage]: dias }));
  };

  const marcarMonitor = async (
    monitorId: string,
    que: string,
    esElMismo: (h: MonitorAttendanceRecord) => boolean,
    toque: (actual: MonitorAttendanceRecord | undefined) => MonitorAttendanceRecord,
    guardar: () => Promise<Resultado<MonitorAttendanceRecord>>
  ) => {
    if (blockIfOffline("guardar la asistencia del monitor")) return;

    const cambiar = (
      nuevo: (actual: MonitorAttendanceRecord | undefined) => MonitorAttendanceRecord | null
    ) =>
      setMonitors(prev =>
        prev.map(m =>
          m.id !== monitorId
            ? m
            : {
                ...m,
                attendanceHistory: ponerRegistro(
                  m.attendanceHistory,
                  esElMismo,
                  nuevo(m.attendanceHistory?.find(esElMismo))
                ),
              }
        )
      );

    const fallo = await marcarAlMomento<MonitorAttendanceRecord>({
      clave: `monitor|${monitorId}|${que}`,
      antes: monitors.find(m => m.id === monitorId)?.attendanceHistory?.find(esElMismo) ?? null,
      pintarToque: () => cambiar(toque),
      pintar: registro => cambiar(() => registro),
      guardar,
    });

    if (fallo) alert(fallo);
  };

  /**
   * Pasar lista a un monitor. Mismo planteamiento que
   * updateCatechistAttendance: las casillas del día se guardan sin pisar la
   * otra, y las reuniones van con la fecha del evento.
   */
  const updateMonitorAttendance = async (
    monitorId: string,
    type: "activity" | "event",
    status: AttendanceStatus,
    refId?: string,
    slot?: MonitorSlot,
    date?: string
  ) => {
    const today = getTodayStr();

    if (type === "activity") {
      if (!slot) return;

      const activityDate = date ?? today;

      // Comunión no tiene misa, y de eso se entera el libro por la
      // configuración de casillas de la etapa: la misma que decide lo que vale
      // un día de esta persona.
      const monitorStage = monitors.find(m => m.id === monitorId)?.stage ?? activeMonitorStage;

      await marcarMonitor(
        monitorId,
        `dia|${activityDate}`,
        h => h.type === "activity" && h.date === activityDate,
        actual => ({
          type: "activity",
          date: activityDate,
          activity: actual?.activity ?? "absent",
          mass: actual?.mass ?? "absent",
          [slot]: status,
        }),
        async () => {
          const escritas = await marcarCasilla(
            LISTA_DE_MONITORES,
            CASILLAS_POR_ETAPA[monitorStage],
            monitorId,
            activityDate,
            slot,
            status
          );

          if (!escritas.ok) return escritas as Resultado<never>;

          return {
            ok: true,
            valor: {
              type: "activity",
              date: activityDate,
              activity: escritas.valor!.activity as AttendanceStatus,
              mass: (escritas.valor!.mass ?? "absent") as AttendanceStatus,
            },
          };
        }
      );

      return;
    }

    if (!refId) return;

    const eventDate = String(events.find(e => e.id === refId)?.date ?? today).slice(0, 10);

    const registro: MonitorAttendanceRecord = {
      type: "event",
      refId,
      date: eventDate,
      status,
    };

    await marcarMonitor(
      monitorId,
      `ocasion|${refId}`,
      h => h.type === "event" && h.refId === refId,
      () => registro,
      async () => {
        const guardada = await marcarOcasion(
          LISTA_DE_MONITORES,
          monitorId,
          refId,
          eventDate,
          status
        );

        return guardada.ok
          ? { ok: true, valor: registro }
          : (guardada as Resultado<never>);
      }
    );
  };

  const addMonitor = async (input: NewMonitorInput): Promise<boolean> => {
    const creado = await escribir("añadir el monitor", () => crearMonitor(input));

    if (!creado) return false;

    setMonitors(prev => [...prev, creado]);

    return true;
  };

  const updateMonitor = async (monitor: Monitor): Promise<boolean> => {
    // Se parchea con el nombre que ha escrito el módulo, no recalculándolo:
    // aquí no se relee la fila (ver monitoresMapeo.ts).
    const guardado = await escribir("guardar el monitor", () =>
      actualizarMonitor(monitor)
    );

    if (!guardado) return false;

    setMonitors(prev =>
      prev.map(m => (m.id === monitor.id ? { ...m, ...monitor, name: guardado.name } : m))
    );

    return true;
  };

  const removeMonitor = async (monitorId: string): Promise<boolean> => {
    const borrado = await escribir("eliminar el monitor", () =>
      borrarMonitor(monitorId)
    );

    if (!borrado) return false;

    setMonitors(prev => quitar(prev, monitorId));

    return true;
  };

  const changeMonitorPhoto = async (monitorId: string, file: File | null) => {
    if (blockIfOffline("cambiar la foto del monitor")) return;

    if (!file) {
      const quitada = await escribir("cambiar la foto del monitor", () =>
        guardarFotoDeMonitor(monitorId, null)
      );

      if (quitada === null) return;

      setMonitors(prev =>
        prev.map(m => (m.id === monitorId ? { ...m, photo: "", photoPath: null } : m))
      );
      return;
    }

    // El fichero, la ruta y el bucket son de `fotos.ts`, que es el único que
    // toca el Storage; la ruta que devuelve es la que se guarda en la tabla.
    const subida = await subirFoto("monitor", monitorId, file);

    if (!subida.ok) {
      alert(subida.error);
      return;
    }

    const path = subida.valor!;

    const guardada = await escribir("cambiar la foto del monitor", () =>
      guardarFotoDeMonitor(monitorId, path)
    );

    if (!guardada) return;

    const preview = URL.createObjectURL(file);

    setMonitors(prev =>
      prev.map(m => (m.id === monitorId ? { ...m, photo: preview, photoPath: path } : m))
    );
  };

  /** Apunta la ficha de monitor al perfil que acaba de tener acceso. */
  const linkMonitorProfile = async (
    monitorId: string,
    profileId: string,
    email: string
  ): Promise<boolean> => {
    // Sin `escribir`: esto va dentro de `promoteMonitorToUser`, que ya ha
    // pasado por la puerta de la conexión y ya ha creado el usuario. Avisa
    // igual, porque el aviso explica cómo reintentarlo.
    const vinculado = await vincularConPerfil(monitorId, profileId, email);

    if (!vinculado.ok) {
      alert(vinculado.error);
      return false;
    }

    setMonitors(prev =>
      prev.map(m => (m.id === monitorId ? { ...m, profileId, email } : m))
    );

    return true;
  };

  /**
   * Darle acceso a la app a un monitor: le crea el usuario con los datos que
   * ya tiene su ficha y los vincula por monitors.profile_id, así que no pierde
   * su historial de asistencia.
   *
   * El perfil nuevo es un 'catechist' de su etapa de monitores, que es lo que
   * la app entiende por "monitor con acceso": ve el resumen, el calendario de
   * actividades y sus reuniones, pero no coordina nada.
   */
  const promoteMonitorToUser = async (
    monitorId: string,
    input: { email: string; password: string }
  ): Promise<boolean> => {
    if (blockIfOffline("dar acceso al monitor")) return false;

    const monitor = monitors.find(m => m.id === monitorId);

    if (!monitor) {
      alert("No se ha encontrado el monitor.");
      return false;
    }

    if (monitor.profileId) {
      alert("Este monitor ya tiene usuario de la app.");
      return false;
    }

    const email = input.email.trim().toLowerCase();

    if (!email || input.password.length < 6) {
      alert("Hace falta un correo y una contraseña de al menos 6 caracteres.");
      return false;
    }

    // ¿Hay ya un perfil con ese correo? Pasa si un intento anterior creó el
    // usuario y se quedó sin vincular. Qué hacer con él lo decide
    // `perfilParaMonitor`, que es puro y tiene sus cuatro casos probados.
    const encontrado = await buscarPerfilPorCorreo(email);

    if (!encontrado.ok) {
      alert(encontrado.error);
      return false;
    }

    const queHacer = perfilParaMonitor(
      encontrado.valor ?? null,
      monitor.stage,
      monitors.map(m => m.profileId),
      email
    );

    if (queHacer.clase === "de-otro-monitor") {
      alert("Ese correo ya es el de otro monitor con acceso a la app.");
      return false;
    }

    if (queHacer.clase === "de-otra-etapa") {
      alert(
        `Ese correo ya lo usa otro usuario de la app (${queHacer.nombre}). Usa otro correo.`
      );
      return false;
    }

    if (queHacer.clase === "reutilizable") {
      const linked = await linkMonitorProfile(monitorId, queHacer.id, email);

      if (linked) {
        alert(
          `${monitor.name} ya tenía el usuario creado: se ha vinculado con su ficha. La contraseña es la que se puso entonces; puedes cambiarla con "Restablecer contraseña".`
        );
      }

      return linked;
    }

    // Sin `escribir`: la puerta de offline ya está arriba, y este manejador
    // devuelve `boolean` en vez de avisar y callarse.
    const alta = await crearUsuarioDelEquipo(
      "Error creando el usuario del monitor",
      {
        email,
        password: input.password,
        name: monitor.name,
        birthDate: monitor.birthDate,
        // El coordinador general tiene que decir la etapa; al de la etapa se
        // le aplica la suya, que es la del monitor.
        stage: monitor.stage,
      }
    );

    if (!alta.ok) {
      alert(alta.error);
      return false;
    }

    if (!alta.valor!.userId) {
      alert("Usuario creado, pero no se ha recibido su id. Vuelve a intentarlo con el mismo correo.");
      return false;
    }

    const newUserId = alta.valor!.userId;

    const created: User = {
      id: newUserId,
      name: enMayusculas(monitor.name),
      email,
      role: "catechist",
      stage: monitor.stage,
      birthDate: monitor.birthDate || "",
      attendanceHistory: [],
    };

    setUsers(prev => [...prev, created]);
    setIncidentUsers(prev => [...prev, created]);

    return await linkMonitorProfile(monitorId, newUserId, email);
  };

  /**
   * Ficha de monitor del coordinador de una etapa de monitores: se le pasa
   * lista como a los demás, así que necesita la suya. Si ya la tiene (porque
   * antes era monitor), se reutiliza y conserva su historial.
   */
  const ensureCoordinatorMonitorRow = async (user: Pick<User, "id" | "name" | "email" | "birthDate">, stage: MonitorStage) => {
    const existing = monitors.find(m => m.profileId === user.id);

    // Las dos escrituras avisan con `console.warn` y no con `alert`, y por eso
    // no pasan por `escribir`: esto ocurre de refilón al nombrar o quitar un
    // coordinador, y no debe interrumpir esa operación. Es lo que había, y es
    // la razón de que el módulo devuelva `Resultado` en vez de avisar él.
    if (existing) {
      const marcada = await marcarFichaDeCoordinador(existing.id, stage);

      if (!marcada.ok) {
        console.warn(marcada.error);
        return;
      }

      setMonitors(prev =>
        prev.map(m =>
          m.id === existing.id ? { ...m, role: "coordinator", stage, active: true } : m
        )
      );
      return;
    }

    const creada = await crearFichaDeCoordinador(user, stage);

    if (!creada.ok) {
      console.warn(creada.error);
      return;
    }

    setMonitors(prev => [...prev, creada.valor!]);
  };

  /**
   * Alta de un coordinador nuevo desde Supercoordinación. Hace falta en
   * comunión y postcomunión, donde no hay perfiles entre los que elegir.
   */
  const createStageCoordinator = async (input: NewCoordinatorInput): Promise<boolean> => {
    if (blockIfOffline("crear el coordinador")) return false;

    // Sin `escribir`: la puerta de offline ya está arriba, y este manejador
    // devuelve `boolean` en vez de avisar y callarse.
    const alta = await crearUsuarioDelEquipo("Error al crear el coordinador", {
      email: input.email,
      password: input.password,
      name: input.name,
      birthDate: input.birthDate,
      role: "coordinator",
      stage: input.stage,
      groupIds: [],
    });

    if (!alta.ok) {
      alert(alta.error);
      return false;
    }

    const newUserId = alta.valor!.userId;

    if (newUserId) {
      const created: User = {
        id: newUserId,
        // La base de datos lo va a poner en mayúsculas (trigger
        // `trg_profiles_uppercase`), así que el estado local ya lo dice.
        name: enMayusculas(input.name),
        email: input.email,
        role: "coordinator",
        stage: input.stage,
        birthDate: input.birthDate || "",
        attendanceHistory: [],
      };

      setUsers(prev => [...prev, created]);
      setIncidentUsers(prev => [...prev, created]);

      if (isMonitorStage(input.stage)) {
        await ensureCoordinatorMonitorRow(created, input.stage);
      }
    }

    return true;
  };


  const myCatecumenos = useMemo(
    () => getMyCatecumenos(students, activeGroupId, searchQuery).sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" })),
    [students, activeGroupId, searchQuery]
  );


  const filteredUsers = useMemo(
    () => getFilteredUsers(usersWithStages, searchQuery),
    [usersWithStages, searchQuery]
  );


  const currentGroupName = useMemo(
    () => getCurrentGroupName(groups, activeGroupId),
    [groups, activeGroupId]
  );


  const hasAnyGroupAssigned = useMemo(
    () => getHasAnyGroupAssigned(currentUser, groupCatechistLinks),
    [currentUser, groupCatechistLinks]
  );


  const activeGroupStudents = useMemo(
    () => getActiveGroupStudents(students, activeGroupId),
    [students, activeGroupId]
  );

  const { showNoGroupWarning, showNoStudentsWarning } = useMemo(
    () =>
      getWarningFlags({
        currentUser,
        hasAnyGroupAssigned,
        activeGroupId,
        activeGroupStudents,
      }),
    [currentUser, hasAnyGroupAssigned, activeGroupId, activeGroupStudents]
  );

  const warningMessage = useMemo(
    () =>
      getWarningMessage({
        showNoGroupWarning,
        showNoStudentsWarning,
        currentGroupName,
      }),
    [showNoGroupWarning, showNoStudentsWarning, currentGroupName]
  );


  const handleEnablePushFromBanner = async () => {
    if (!currentUser) return;

    if (!isOnline) {
      alert("No hay conexión. No se pueden activar las notificaciones hasta que vuelva internet.");
      return;
    }

    try {
      const subscription = await subscribeToPush(currentUser.id);

      if (!subscription) {
        alert("No se concedió permiso para las notificaciones.");
        setPushEnabled(false);
        return;
      }

      setPushEnabled(true);
      setDismissedPushBanner(true);
      alert("Notificaciones activadas correctamente.");
    } catch (error: any) {
      console.error(error);
      alert(error?.message ?? "No se pudieron activar las notificaciones.");
      setPushEnabled(false);
    }
  };

  if (comprobandoSesion) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-cielo px-5 text-center">
        <EstadoDeCarga texto="Comprobando tu sesión..." />
      </div>
    );
  }

  if (!currentUser) return <Login onLogin={handleLogin} />;

  const faltaLaCarga = !cargadoUnaVez && !VISTAS_SIN_CARGA.includes(currentView);

  const showPushBanner =
    !!currentUser &&
    isOnline &&
    pushSupported &&
    pushStatusChecked &&
    !pushEnabled &&
    !dismissedPushBanner;

  return (
    <div className="flex h-dvh bg-cielo-suelo overflow-hidden relative">
      {showBirthdayPopup && (
        <BirthdayPopup
          currentUser={currentUser}
          birthdays={todayBirthdays}
          onClose={() => {
            const today = getTodayStr();
            localStorage.setItem(`birthday_popup_seen_${today}`, "1");
            setShowBirthdayPopup(false);
          }}
        />
      )}
      {/* De uno en uno: si hay de los dos, el segundo sale al cerrar el primero. */}
      {showStudentBirthdayPopup && !showBirthdayPopup && (
        <StudentBirthdayPopup
          currentUser={currentUser}
          birthdays={todayStudentBirthdays}
          onClose={() => {
            const today = getTodayStr();
            localStorage.setItem(`student_birthday_popup_seen_${today}_${currentUser.id}`, "1");
            setShowStudentBirthdayPopup(false);
          }}
        />
      )}
      <AppSidebar
        currentUser={currentUserWithStages ?? currentUser}
        currentView={currentView}
        isSidebarOpen={isSidebarOpen}
        onCloseSidebar={() => setIsSidebarOpen(false)}
        onNavigate={navigateTo}
        onLogout={() => {
          void handleLogout();
        }}
      />
      <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto pb-24 lg:pb-8">
        {/* Los avisos van por encima de la cabecera, sobre su mismo azul: así la
            franja no se corta y cada pantalla puede prolongarla con sus botones. */}
        <div className="flow-root bg-cielo">
        {showPushBanner && (
          <div className="mx-4 mt-4 lg:mx-10 rounded-2xl bg-white px-4 py-3 text-indigo-900">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <BellOff size={18} className="mt-0.5 shrink-0" />
                <div className="text-sm">
                  <p className="font-semibold">Activa las notificaciones</p>
                  <p>
                    Ahora mismo están desactivadas. Actívalas para recibir avisos cuando haya novedades relevantes, como nuevos eventos en la agenda.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void handleEnablePushFromBanner();
                  }}
                  className="min-h-11 px-4 py-2 rounded-full bg-indigo-600 text-white text-sm font-bold hover:bg-neutral-800 transition-colors"
                >
                  Activar
                </button>

                <button
                  type="button"
                  onClick={() => setDismissedPushBanner(true)}
                  className="grid h-11 w-11 place-items-center rounded-full text-black hover:bg-cielo-tenue transition-colors"
                  aria-label="Cerrar aviso de notificaciones"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
          </div>
        )}


        {!isOnline && (
          <div className="mx-4 mt-4 lg:mx-10 rounded-2xl bg-amber-50 px-4 py-3 text-amber-900">
            <div className="flex items-start gap-3">
              <TriangleAlert size={18} className="mt-0.5 shrink-0" />
              <div className="text-sm">
                <p className="font-semibold">Modo sin conexión</p>
                <p>
                  Estás viendo los últimos datos guardados en este dispositivo. Algunos cambios no podrán guardarse hasta que vuelva la conexión.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* La asistencia de cada curso se pide al cambiar de curso, así que
            hay un momento en que lo que se ve es del curso anterior. */}
        {isLoadingAttendance && (
          <div className="mx-4 mt-4 lg:mx-10 rounded-2xl bg-white px-4 py-3 text-indigo-900 flex items-center gap-3">
            <Loader2 size={18} className="animate-spin shrink-0" />
            <p className="text-sm font-semibold">
              Cargando la asistencia del {selectedAcademicYear.label}...
            </p>
          </div>
        )}

        {!isCurrentAcademicYear && (
          <div className="mx-4 mt-4 lg:mx-10 rounded-2xl bg-amber-50 px-4 py-3 text-amber-900">
            <div className="flex items-start gap-3">
              <TriangleAlert size={18} className="mt-0.5 shrink-0" />
              <div className="text-sm">
                <p className="font-semibold">
                  Estás viendo el {selectedAcademicYear.label}
                </p>
                <p>
                  {academicYearState === 'future'
                    ? 'Es un curso que todavía no ha comenzado, así que aún no hay asistencia que mostrar. Empezará el 1 de septiembre.'
                    : canEditSelectedYear
                    ? 'Es un curso ya cerrado. Como coordinador puedes corregir su asistencia, pero hazlo con cuidado.'
                    : 'Es un curso ya cerrado, por lo que solo se puede consultar. Vuelve al curso actual para pasar lista o editar.'}
                </p>
              </div>
            </div>
          </div>
        )}
        </div>

        <AppHeader
          currentView={currentView}
          currentGroupName={currentGroupName}
          myGroups={myGroups}
          activeGroupId={activeGroupId}
          onChangeActiveGroup={setActiveGroupId}
          isSearchView={isSearchView}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          academicYears={availableAcademicYears}
          selectedAcademicYear={selectedAcademicYear}
          onChangeAcademicYear={setSelectedAcademicYearKey}
          isCurrentAcademicYear={isCurrentAcademicYear}
          currentUser={currentUserWithStages ?? currentUser}
        />

        {/* La puerta de los permisos de pantalla.

            Quien ve qué lo decide src/app/navigation.ts, y canSeeView lo
            responde: aquí no se repite la regla. Antes cada bloque la
            reescribía a mano -- 12 veces -- y en 9 vistas no la comprobaba
            nadie, entre ellas coordinator-groups, que monta el censo entero y
            editable.

            El useEffect de más arriba ya redirige a la pantalla de entrada,
            pero los efectos corren DESPUÉS de pintar. Esta puerta es la que
            evita que el bloque se monte en ese fotograma, que es el que se da
            cuando a alguien le cambian el papel o la etapa mientras está
            dentro. */}
        {canSeeView(currentUser, currentView) && faltaLaCarga && (
          <EstadoDeCarga
            texto="Cargando los datos..."
            error={
              falloLaCarga
                ? "No se han podido cargar los datos. Comprueba la conexión y vuelve a intentarlo."
                : undefined
            }
            onReintentar={() => void cargarTodo(currentUser)}
          />
        )}

        {canSeeView(currentUser, currentView) && !faltaLaCarga && (
          <div className="p-4 lg:px-10 lg:py-8">
          {currentView === 'dashboard' && (
            isMonitorUser ? (
              <MonitorDashboard
                stage={activeMonitorStage}
                monitors={activeMonitorsOfStage}
                activityDays={academicYearMonitorActivityDays}
                // Los visibles y no solo los suyos: las reuniones específicas
                // invitan a monitores, no al coordinador, y aquí se cuentan
                // para el equipo. A quien no coordina no le cambia nada: no
                // gestiona ningún evento, así que ve los mismos.
                events={visibleEvents}
                academicYear={selectedAcademicYear}
                onManageAgenda={currentUser.role === 'coordinator' ? () => setCurrentView('agenda') : undefined}
                // Un monitor con usuario de la app no coordina: RLS solo le
                // devuelve su ficha, así que el panel habla de él.
                personal={currentUser.role !== 'coordinator'}
              />
            ) : (
              <Dashboard
                students={students}
                events={myEvents}
                onManageAgenda={canSeeView(currentUser, 'agenda') ? () => setCurrentView('agenda') : undefined}
                // Cada alumno se mide con el calendario de su etapa.
                classDaysOf={classDaysOfStudent}
                academicYear={selectedAcademicYear}
              />
            )
          )}
          {currentView === 'attendance' && (
            <AttendanceTracker
              students={myCatecumenos}
              onUpdate={updateStudentAttendance}
              onUpdateMany={updateManyStudentsAttendance}
              classDays={activeGroupClassDays}
              warningMessage={warningMessage}
              warningType={showNoGroupWarning ? "no-group" : showNoStudentsWarning ? "no-students" : undefined}
              isOnline={isOnline}
            />
          )}
          {currentView === 'history' && (
            <Historial
              students={myCatecumenos}
              onUpdate={updateHistoricalStudentAttendance}
              classDays={academicYearActiveGroupClassDays}
              allClassDays={activeGroupClassDays}
              groups={groups}
              academicYear={selectedAcademicYear}
              availableAcademicYears={availableAcademicYears}
              loadAttendanceForExport={loadAttendanceForExport}
              canEdit={canEditSelectedYear}
              scopeLabel={currentGroupName || 'Mi grupo'}
              warningMessage={warningMessage}
              warningType={showNoGroupWarning ? "no-group" : showNoStudentsWarning ? "no-students" : undefined}
              isOnline={isOnline}
            />
          )}
          {currentView === 'group-history' && (
            <HistoricoGrupos
              groups={groups}
              students={students}
              classDaysOfGroup={classDaysOfGroup}
              academicYear={selectedAcademicYear}
              availableAcademicYears={availableAcademicYears}
              loadAttendanceForExport={loadAttendanceForExport}
              canEdit={canEditSelectedYear && !isCamino}
              readOnly={isCamino}
              onUpdate={updateHistoricalStudentAttendance}
              isOnline={isOnline}
            />
          )}
          {currentView === 'school-calendar' && (() => {
            // Cada etapa tiene su calendario, así que quien lleva más de una
            // (un catequista con grupos en las dos, o el coordinador general)
            // elige cuál mira.
            const stage = pickCalendarStage(visibleCalendarStages);

            return (
              <>
                {calendarStageTabs(visibleCalendarStages, stage)}
                <SchoolCalendar classDays={stageCalendars[stage] ?? []} />
              </>
            );
          })()}
          {currentView === 'drive' && (
            <Drive
              isOnline={isOnline}
            />
          )}

          {currentView === 'incidents' && (
            <IncidentsManager
              currentUser={currentUserWithStages ?? currentUser}
              groups={groups}
              students={students}
              users={incidentUsersWithStages}
              activeGroupId={activeGroupId}
              groupCatechistLinks={groupCatechistLinks}
              isOnline={isOnline}
            />
          )}

          {currentView === 'students' && (
            <StudentList
              students={myCatecumenos.sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }))}
              onUpdateStudent={updateStudent}
              groups={groups}
              canEditCenso={false}
              classDaysOf={classDaysOfStudent}
              academicYear={selectedAcademicYear}
              availableAcademicYears={availableAcademicYears}
              loadAttendanceForExport={loadAttendanceForExport}
              canEditAttendance={canEditSelectedYear}
              downloadScopeLabel={currentGroupName || 'Mi grupo'}
              warningMessage={warningMessage}
              warningType={showNoGroupWarning ? "no-group" : showNoStudentsWarning ? "no-students" : undefined}
              schoolNames={schoolNames}
              isOnline={isOnline}
            />
          )}
          {currentView === 'services' && (
            <ServicesManagement
              currentUser={currentUser}
              students={myCatecumenos.sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }))}
              warningMessage={warningMessage}
              warningType={showNoGroupWarning ? "no-group" : showNoStudentsWarning ? "no-students" : undefined}
              isOnline={isOnline}
            />
          )}

          {currentView === 'coordinator-groups' && (
            <StudentList
              students={students.filter(s => normalizeSearchText(s.name).includes(normalizeSearchText(searchQuery)))}
              onUpdateStudent={updateStudent}
              canEditCenso={!isCamino}
              readOnly={isCamino}
              onAddStudent={addStudent}
              onRemoveStudent={removeStudent}
              groups={groups}
              classDaysOf={classDaysOfStudent}
              academicYear={selectedAcademicYear}
              availableAcademicYears={availableAcademicYears}
              loadAttendanceForExport={loadAttendanceForExport}
              canEditAttendance={canEditSelectedYear && !isCamino}
              downloadScopeLabel="Todos los niños"
              enableMassServices={true}
              schoolNames={schoolNames}
              isOnline={isOnline}
              onEmailParents={
                canSeeView(currentUser, 'family-inbox')
                  ? (draft) => {
                      setMailDraft(draft);
                      navigateTo('family-inbox');
                    }
                  : undefined
              }
            />
          )}

          {currentView === 'catechists' && (
            <>
              {teamTabs}
              {showMonitorTeam ? (
                <MonitorManager
                  stage={activeMonitorStage}
                  monitors={monitorsOfActiveStage}
                  activityDays={academicYearMonitorActivityDays}
                  events={academicYearEvents}
                  academicYear={selectedAcademicYear}
                  searchQuery={searchQuery}
                  canMoveStage={isGlobal}
                  isOnline={isOnline}
                  onAdd={addMonitor}
                  onUpdate={updateMonitor}
                  onRemove={removeMonitor}
                  onPhotoChange={changeMonitorPhoto}
                  onPromote={promoteMonitorToUser}
                  onResetPassword={resetPassword}
                />
              ) : (
                <CatechistManager
                  users={usersWithStages}
                  filteredUsers={filteredUsers}
                  onAddUser={(u) => addUser(u)}
                  onRemoveUser={removeUser}
                  onUpdateUser={updateUser}
                  onSetUserGroups={(uid, gids) => setUserGroups(uid, gids)}
                  getUserGroupIds={(uid) => getUserGroupIdsFromLinks(uid, groupCatechistLinks)}
                  groups={groups}
                  classDaysOf={classDaysOfUser}
                  events={visibleEvents}
                  academicYear={selectedAcademicYear}
                  onResetPassword={(uid, pw) => resetPassword(uid, pw)}
                  isOnline={isOnline}
                  readOnly={isCamino}
                />
              )}
            </>
          )}

          {currentView === 'catechist-attendance' && (
            <>
              {teamTabs}
              {showMonitorTeam ? (
                <MonitorAttendance
                  stage={activeMonitorStage}
                  monitors={activeMonitorsOfStage}
                  activityDays={academicYearMonitorActivityDays}
                  meetings={academicYearMeetings}
                  onUpdate={updateMonitorAttendance}
                  isOnline={isOnline}
                />
              ) : (
                <CatechistAttendance
                  // Los perfiles de comunión y postcomunión quedan fuera: se
                  // les pasa lista como monitores, en su propia pestaña, y aquí
                  // se les apuntarían faltas de días lectivos que no son suyos.
                  users={usersWithStages.filter(
                    u => (u.role === 'catechist' || u.role === 'coordinator' || u.role === 'camino') && !isMonitorStage(u.stage)
                  )}
                  // Un evento específico que solo invita a monitores no tiene
                  // a nadie a quien pasar lista aquí: se pasa en la pestaña de
                  // monitores.
                  events={academicYearEvents.filter(
                    e => !(e.inviteOnly && e.inviteeIds.length === 0)
                  )}
                  // La lista de días es la unión de las dos etapas; dentro, cada
                  // día solo le sale a quien es de la etapa que lo tiene.
                  classDays={filterDatesByAcademicYear(
                    classDaysForStages(stageCalendars, CATECHESIS_STAGES),
                    selectedAcademicYear
                  )}
                  classDaysOf={classDaysOfUser}
                  onUpdate={updateCatechistAttendance}
                  isOnline={isOnline}
                  canEditClassDays={!isCamino}
                />
              )}
            </>
          )}
          {currentView === 'family-contact' && (
            <FamilyContact
              currentUser={currentUser}
              groups={groups}
              students={students}
              isOnline={isOnline}
              draft={borradorFamilias}
              onDraftChange={setBorradorFamilias}
            />
          )}
          {currentView === 'family-inbox' && (
            <FamilyInbox
              currentUser={currentUser}
              isOnline={isOnline}
              initialDraft={mailDraft}
              onDraftUsed={() => setMailDraft(null)}
            />
          )}
          {currentView === 'super-inbox-communion' && (
            <FamilyInbox
              key="super-inbox-communion"
              currentUser={currentUser}
              isOnline={isOnline}
              mailbox="communion"
            />
          )}
          {currentView === 'super-inbox-postcommunion' && (
            <FamilyInbox
              key="super-inbox-postcommunion"
              currentUser={currentUser}
              isOnline={isOnline}
              mailbox="postcommunion"
            />
          )}
          {currentView === 'super-inbox-preconfirmation' && (
            <FamilyInbox
              key="super-inbox-preconfirmation"
              currentUser={currentUser}
              isOnline={isOnline}
              mailbox="preconfirmation"
            />
          )}
          {currentView === 'super-inbox-confirmation' && (
            <FamilyInbox
              key="super-inbox-confirmation"
              currentUser={currentUser}
              isOnline={isOnline}
              mailbox="confirmation"
            />
          )}
          {currentView === 'super-inbox-camino-preconfirmation' && (
            <FamilyInbox
              key="super-inbox-camino-preconfirmation"
              currentUser={currentUser}
              isOnline={isOnline}
              mailbox="camino_preconfirmation"
            />
          )}
          {currentView === 'super-inbox-camino-confirmation' && (
            <FamilyInbox
              key="super-inbox-camino-confirmation"
              currentUser={currentUser}
              isOnline={isOnline}
              mailbox="camino_confirmation"
            />
          )}
          {currentView === 'super-coordinators' && (
            <StageCoordinatorsManager
              users={usersWithStages}
              groups={groups}
              getUserGroupIds={(uid) => getUserGroupIdsFromLinks(uid, groupCatechistLinks)}
              isOnline={isOnline}
              onSetCoordinator={setStageCoordinator}
              onCreateCoordinator={createStageCoordinator}
            />
          )}
          {currentView === 'coordinator-edit-groups' && (
            <GroupManager
              groups={groupsWithCatechists}
              students={students}
              users={usersWithStages}
              classDays={allStageDays}
              classDaysOf={classDaysOfStudent}
              isOnline={isOnline}
              lastPromotionAt={lastPromotionAt}
              canPromote={isGlobal}
              importStage={currentUser.stage ?? null}
              onUpdateGroup={(g) => void updateGroup(g)}
              onUpdateStudent={(s) => void updateStudent(s)}
              onAssignCatechist={(uid, gid, assign) => void setCatechistInGroup(uid, gid, assign)}
              onPromoteYear={promoteAcademicYear}
              onCreateGroupWithStudents={createGroupWithStudents}
              loadFullAttendance={loadFullAttendance}
            />
          )}

          {currentView === 'class-days' && (() => {
            // Las cuatro etapas llevan su calendario: el coordinador de cada
            // una modifica el suyo y el general, cualquiera de los cuatro.
            const stage = pickCalendarStage(manageableCalendarStages);
            const monitorStage = isMonitorStage(stage);
            const config = monitorStage ? getMonitorStageConfig(stage) : null;

            if (manageableCalendarStages.length === 0) {
              return (
                <div className="py-20 text-center text-slate-400 bg-white rounded-2xl border-2 border-dashed border-slate-100">
                  <p className="font-bold">No tienes ningún calendario que gestionar</p>
                </div>
              );
            }

            return (
              <>
                {calendarStageTabs(manageableCalendarStages, stage)}
                <ClassDayManager
                  classDays={stageCalendars[stage] ?? []}
                  academicYear={selectedAcademicYear}
                  onToggle={(d) => void toggleCalendarDay(stage, d)}
                  labels={
                    config
                      ? {
                          title: `Calendario de ${config.label.toLowerCase()}`,
                          subtitle: `Marca los ${config.dayLabelPlural} del curso.`,
                          badge: 'ACTIVIDAD',
                          day: config.dayLabel,
                          days: config.dayLabelPlural,
                        }
                      : {
                          title: `Calendario de ${STAGE_LABELS[stage].toLowerCase()}`,
                          subtitle: `Marca los días lectivos de ${STAGE_LABELS[
                            stage
                          ].toLowerCase()}.`,
                        }
                  }
                />
              </>
            );
          })()}
          {currentView === 'agenda' && (
            <AgendaManager
              currentUser={currentUser}
              events={visibleEvents}
              users={usersWithStages}
              monitors={monitors}
              onAdd={addEvent}
              onUpdate={updateEvent}
              onRemove={(id) => void removeEvent(id)}
            />
          )}
          {currentView === 'reports' && (
            <Reports
              students={students}
              currentUser={currentUserWithStages ?? currentUser}
              groups={groups}
              // Las columnas del CSV son los días de las dos etapas; cada fila
              // se mide con el calendario que le toca.
              classDays={classDaysForStages(stageCalendars, CATECHESIS_STAGES)}
              classDaysOfStudent={classDaysOfStudent}
              classDaysOfUser={classDaysOfUser}
              users={usersWithStages}
              events={visibleEvents}
              academicYear={selectedAcademicYear}
              activeGroupId={activeGroupId}
              myGroups={myGroups}
              isOnline={isOnline}
            />
          )}
          {currentView === 'account' && (
            <AccountSettings
              isOnline={isOnline}
            />
          )}
          {currentView === 'my-account' && (
            <MyAccount
              user={currentUserWithStages ?? currentUser}
              groups={groups}
              activeGroupId={activeGroupId}
              isOnline={isOnline}
              pushEnabled={pushEnabled}
              setPushEnabled={setPushEnabled}
            />
          )}
          </div>
        )}
      </main>
      <AppTabBar
        currentUser={currentUserWithStages ?? currentUser}
        currentView={currentView}
        hasGroup={myGroups.length > 0}
        onNavigate={navigateTo}
        onOpenSidebar={() => setIsSidebarOpen(true)}
      />
    </div>
  );
};


export default App;
