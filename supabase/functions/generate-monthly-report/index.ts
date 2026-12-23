/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { CASILLAS_CATEQUESIS, calcularTasa } from "../_shared/asistencia.ts";
import type { RegistroDeDia, RegistroDeOcasion } from "../_shared/asistencia.ts";
import { getAcademicYearForDate } from "../_shared/curso.ts";
import {
  esFalloDeLaIA,
  etapaDelCoordinador,
  etapaDelInforme,
} from "../_shared/informe.ts";
import type { EtapaDeCatequesis, EtapaDelInforme } from "../_shared/informe.ts";

// --------------------
// Types
// --------------------
type ReportType = "students" | "catechists";
type Scope = "group" | "all_students" | "all_catechists";
// Las dos etapas con catequesis, y la etapa con la que se guarda un informe,
// viven en _shared/informe.ts porque la pantalla las necesita igual. Aquí solo
// se les deja el nombre que ya usaba esta función.
type Stage = EtapaDeCatequesis;
type ReportStage = EtapaDelInforme;

type ReqBody = {
  reportType: ReportType;
  scope: Scope;
  scopeId: string | null;
};

type MonthlyReportRow = {
  id: string;
  scope: Scope;
  scope_id: string | null;
  stage: ReportStage;
  month: string;
  report_type: ReportType;
  generated_by: string;
  generated_at: string;
  payload: any;
};

const STAGE_LABELS: Record<ReportStage, string> = {
  preconfirmation: "Preconfirmación",
  confirmation: "Confirmación",
  all: "Ambas etapas",
};

const ALL_STAGES: Stage[] = ["preconfirmation", "confirmation"];

/**
 * Etapas efectivas de un perfil: la de profiles.stage más las de sus grupos
 * (misma regla que profile_stages() en la BD). Un coordinador global tiene
 * las dos. Sirve para no contar como ausencia un evento de la otra etapa.
 */
function getProfileStages(
  profile: { id: string; role: string; stage: string | null },
  links: { profile_id: string; group_id: string }[],
  groupStageById: Map<string, string | null>
): Stage[] {
  if (profile.role === "coordinator" && !profile.stage) return [...ALL_STAGES];

  const stages = new Set<Stage>();
  if (profile.stage === "preconfirmation" || profile.stage === "confirmation") stages.add(profile.stage);

  for (const link of links) {
    if (link.profile_id !== profile.id) continue;
    const stage = groupStageById.get(link.group_id);
    if (stage === "preconfirmation" || stage === "confirmation") stages.add(stage);
  }

  return [...stages];
}

/*
 * Aquí estaban getProfileStageGrades, eventAppliesToStageGrades y
 * eventAppliesTo: una copia en TypeScript de la regla de audiencia que, además
 * de ser copia, era más débil que la de la app. Ahora la decide la base de
 * datos con event_audience(), que llama a profile_sees_event_row(), la misma
 * que aplica la RLS. Ver supabase/sql/event_audience.sql.
 */

// --------------------
// Helpers
// --------------------
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  });
}

function badRequest(message: string, extra?: any) {
  return json({ error: message, ...extra }, 400);
}

function forbidden(message: string) {
  return json({ error: message }, 403);
}

function serverError(message: string, extra?: any) {
  return json({ error: message, ...extra }, 500);
}

function getMonthMadridISO(now = new Date()): string {
  // YYYY-MM en zona Europe/Madrid (evita problemas UTC en cambio de mes)
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

function clampText(s: string, max = 12000) {
  if (!s) return "";
  return s.length <= max ? s : s.slice(0, max) + "\n[...recortado...]";
}

/*
 * Aquí estaban statusPoints, attendanceWeight y rateStudent, que eran una
 * segunda implementación de los pesos y del denominador, sincronizada a mano
 * con la de la app mediante un comentario. En noviembre de 2026 se
 * desincronizaron y este informe dio un 86 % donde la app daba un 43 %.
 *
 * Ahora las dos llaman a _shared/asistencia.ts. Está contado en docs/adr/0001.
 */

// --------------------
// Gemini (REST) helper
// Endpoint oficial: https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=...
// Docs: ai.google.dev (Generate content)
// --------------------
type ReportPayload = { summary: string; recommendations: string[] };

/**
 * Fallo al generar el informe con Gemini.
 *
 * Antes estos fallos se devolvían como si fueran el informe ({ summary: "Error
 * Gemini (503)..." }), se guardaban en monthly_reports y bloqueaban el mes.
 * Ahora se lanzan: se reintentan y, si no hay manera, la función responde con
 * error y NO guarda nada, para que se pueda volver a pedir.
 */
class GeminiError extends Error {
  readonly status: number | null;
  readonly detail: string;
  readonly model: string;
  /** Si repetir la misma llamada tiene sentido (503 saturado, 5xx, red). */
  readonly retryable: boolean;
  /** Si merece la pena probar un modelo de reserva (404 retirado, 429 sin cuota). */
  readonly tryNextModel: boolean;

  constructor(args: {
    message: string;
    status: number | null;
    detail?: string;
    model: string;
    retryable: boolean;
    tryNextModel?: boolean;
  }) {
    super(args.message);
    this.name = "GeminiError";
    this.status = args.status;
    this.detail = args.detail ?? "";
    this.model = args.model;
    this.retryable = args.retryable;
    this.tryNextModel = args.tryNextModel ?? args.retryable;
  }
}

/**
 * Estados pasajeros: el mismo modelo puede responder bien al cabo de unos
 * segundos. El 503 "This model is currently experiencing high demand" de
 * Google es, de largo, el más frecuente.
 */
const GEMINI_RETRYABLE_STATUS = new Set([408, 425, 500, 502, 503, 504, 529]);

// Lo que un informe guardado NO puede ser --un error disfrazado de informe--
// lo dice `esFalloDeLaIA`, en _shared/informe.ts. Estaba escrito aquí y otra
// vez igual en Reports.tsx, cada copia con un comentario que decía que tenían
// que coincidir.

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function asGeminiError(e: unknown, model: string): GeminiError {
  if (e instanceof GeminiError) return e;
  return new GeminiError({
    message: `Fallo inesperado llamando a Gemini con el modelo "${model}".`,
    status: null,
    detail: String((e as any)?.message ?? e),
    model,
    retryable: true,
  });
}

/** Una sola llamada a Gemini. Lanza GeminiError en cuanto algo no cuadra. */
async function geminiGenerateJSONOnce(args: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  userText: string;
  temperature?: number;
  timeoutMs?: number;
}): Promise<ReportPayload> {
  const {
    apiKey,
    model,
    systemInstruction,
    userText,
    temperature = 0.7,
    timeoutMs = 60_000,
  } = args;

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const body = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: [
      {
        role: "user",
        parts: [{ text: userText }],
      },
    ],
    generationConfig: {
      temperature,
      responseMimeType: "application/json",
      // Nota: en REST, responseSchema también existe en la API,
      // pero para evitar incompatibilidades, forzamos JSON mode y validamos al parsear.
    },
  };

  // Sin timeout, una llamada colgada se come todo el presupuesto de la función.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let resp: Response;
  try {
    resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    const aborted = (e as any)?.name === "AbortError";
    throw new GeminiError({
      message: `No se pudo contactar con Gemini (modelo "${model}").`,
      status: null,
      detail: aborted
        ? `La llamada pasó de ${Math.round(timeoutMs / 1000)} s y se canceló.`
        : String((e as any)?.message ?? e),
      model,
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }

  const raw = await resp.text();

  if (!resp.ok) {
    // 1500 caracteres: con 400 se cortaba justo antes del límite de cuota, que es
    // el dato que dice si el modelo se ha quedado sin cupo gratuito.
    const retryable = GEMINI_RETRYABLE_STATUS.has(resp.status);
    throw new GeminiError({
      message: `Error Gemini (${resp.status}) con el modelo "${model}".`,
      status: resp.status,
      detail: raw?.slice(0, 1500) ?? "Sin detalle",
      model,
      retryable,
      // El 429 (sin cuota) y el 404 (modelo retirado para esta clave) no se
      // arreglan repitiendo, pero otro modelo sí puede funcionar.
      tryNextModel: retryable || resp.status === 404 || resp.status === 429,
    });
  }

  // La respuesta de Gemini suele venir en candidates[0].content.parts[0].text
  let textOut = "";
  let envelope: any = null;
  try {
    envelope = JSON.parse(raw);
    textOut =
      envelope?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text ?? "").join("") ??
      "";
  } catch {
    textOut = raw;
  }

  // Un candidato cortado (MAX_TOKENS, SAFETY, RECITATION...) llega con 200 y
  // sin texto aprovechable: es un fallo, no un informe vacío.
  if (!textOut.trim()) {
    throw new GeminiError({
      message: `Gemini respondió sin contenido con el modelo "${model}".`,
      status: resp.status,
      detail: `finishReason: ${envelope?.candidates?.[0]?.finishReason ?? "desconocido"}`,
      model,
      retryable: true,
    });
  }

  // JSON mode: debería ser JSON en texto
  let parsed: any;
  try {
    parsed = JSON.parse(textOut);
  } catch {
    throw new GeminiError({
      message: `La respuesta de Gemini (modelo "${model}") no era JSON válido.`,
      status: resp.status,
      detail: textOut.slice(0, 500),
      model,
      retryable: true,
    });
  }

  const summary = String(parsed?.summary ?? "").trim();
  if (!summary) {
    throw new GeminiError({
      message: `Gemini (modelo "${model}") devolvió un informe sin resumen.`,
      status: resp.status,
      detail: textOut.slice(0, 500),
      model,
      retryable: true,
    });
  }

  return {
    summary,
    recommendations: Array.isArray(parsed?.recommendations)
      ? parsed.recommendations.map((x: any) => String(x))
      : [],
  };
}

/**
 * Genera el informe reintentando los fallos pasajeros y, si un modelo no da
 * servicio, pasando a los de reserva. Si no sale con ninguno, lanza el último
 * GeminiError: quien llama responde con error y no guarda nada.
 */
async function geminiGenerateJSON(args: {
  apiKey: string;
  models: string[];
  systemInstruction: string;
  userText: string;
  temperature?: number;
  attemptsPerModel?: number;
  /** Tope de tiempo total, para no agotar el límite de la Edge Function. */
  budgetMs?: number;
}): Promise<{ payload: ReportPayload; model: string; attempts: number }> {
  const {
    apiKey,
    models,
    systemInstruction,
    userText,
    temperature = 0.7,
    attemptsPerModel = 3,
    budgetMs = 75_000,
  } = args;

  const deadlineAt = Date.now() + budgetMs;
  let lastError: GeminiError | null = null;
  let attempts = 0;

  outer:
  for (const model of models) {
    for (let attempt = 1; attempt <= attemptsPerModel; attempt++) {
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs <= 5_000) break outer;

      attempts++;
      try {
        const payload = await geminiGenerateJSONOnce({
          apiKey,
          model,
          systemInstruction,
          userText,
          temperature,
          timeoutMs: Math.min(60_000, remainingMs),
        });
        if (attempts > 1) {
          console.log(`[gemini] informe generado con "${model}" en el intento ${attempts}.`);
        }
        return { payload, model, attempts };
      } catch (e) {
        const err = asGeminiError(e, model);
        lastError = err;
        console.error(
          `[gemini] intento ${attempts} con "${model}" fallido: ${err.message} ${err.detail}`
        );

        // Clave o petición mal (400/401/403): ni repetir ni cambiar de modelo.
        if (!err.retryable && !err.tryNextModel) break outer;
        // Este modelo no va a funcionar ahora: al siguiente de la lista.
        if (!err.retryable) break;
        if (attempt === attemptsPerModel) break;

        // Espera creciente con algo de aleatorio, para no reintentar todos a la
        // vez contra un modelo que ya está saturado.
        const waitMs = Math.round(1200 * Math.pow(2, attempt - 1) * (0.75 + Math.random() * 0.5));
        if (Date.now() + waitMs >= deadlineAt) break outer;
        await sleep(waitMs);
      }
    }
  }

  throw (
    lastError ??
    new GeminiError({
      message: "No se pudo generar el informe con IA.",
      status: null,
      model: models[0] ?? "(sin modelo)",
      retryable: true,
    })
  );
}

/** Respuesta cuando la IA no ha podido generar el informe. No se guarda nada. */
function aiUnavailable(err: GeminiError) {
  const transient = err.retryable || err.status === 429;
  return json(
    {
      error: transient
        ? "La IA de Google no está disponible en este momento. El informe no se ha guardado, " +
          "así que puedes volver a intentarlo en unos minutos."
        : "No se ha podido generar el informe con IA. El informe no se ha guardado.",
      code: "AI_UNAVAILABLE",
      detail: `${err.message} ${err.detail}`.trim(),
      geminiStatus: err.status,
      model: err.model,
      retryable: transient,
    },
    // 503 si es cuestión de esperar; 500 si es configuración (clave, modelo).
    transient ? 503 : 500
  );
}

// --------------------
// Main
// --------------------
serve(async (req) => {
  if (req.method === "OPTIONS") return json({ ok: true }, 200);
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
  const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? Deno.env.get("GEMINI_API_KEY".toLowerCase()) ?? "";

  // Configurable por secret: Google retira los modelos antiguos por dos vías,
  // dejándolos sin cuota gratuita (gemini-2.0-flash, 429 con limit 0) o cerrándolos
  // a claves nuevas (gemini-2.5-flash, 404). Por eso el defecto es el alias móvil,
  // que Google mantiene apuntando al flash vigente.
  const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-flash-latest";

  // Modelos de reserva, en orden, para cuando el principal no da servicio: el
  // 503 "high demand" es de capacidad y suele afectar a un modelo concreto, así
  // que el lite (otra reserva de capacidad) sale adelante cuando el flash no.
  // Configurable por secret: lista separada por comas.
  // supabase secrets set GEMINI_FALLBACK_MODELS=<modelo1,modelo2>
  const GEMINI_FALLBACK_MODELS = (
    Deno.env.get("GEMINI_FALLBACK_MODELS") ?? "gemini-flash-lite-latest,gemini-2.5-flash"
  )
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  const GEMINI_MODELS = [GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS].filter(
    (m, i, arr) => arr.indexOf(m) === i
  );

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    return serverError("Faltan variables de entorno de Supabase (URL/ANON/SERVICE_ROLE).");
  }
  if (!GEMINI_API_KEY) {
    return serverError("Falta GEMINI_API_KEY en variables de entorno (secrets).");
  }

  // Cliente "user" para validar JWT
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData?.user) {
    return forbidden("No autorizado (token inválido o expirado).");
  }
  const userId = authData.user.id;

  // Cliente admin para leer/escribir sin RLS (solo server-side)
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // Parse body
  let body: ReqBody;
  try {
    body = (await req.json()) as ReqBody;
  } catch {
    return badRequest("Body inválido (JSON requerido).");
  }

  const reportType = body?.reportType;
  const scope = body?.scope;
  const scopeId = body?.scopeId ?? null;

  const validReportType = reportType === "students" || reportType === "catechists";
  const validScope = scope === "group" || scope === "all_students" || scope === "all_catechists";
  if (!validReportType) return badRequest("reportType inválido.");
  if (!validScope) return badRequest("scope inválido.");

  if (scope === "group" && (!scopeId || typeof scopeId !== "string")) {
    return badRequest("scopeId es obligatorio cuando scope='group'.");
  }
  if (scope !== "group" && scopeId !== null) {
    // Para evitar llamadas raras desde el cliente
    return badRequest("scopeId debe ser null cuando scope != 'group'.");
  }

  // Carga rol del usuario
  const { data: prof, error: profErr } = await admin
    .from("profiles")
    .select("id, role, stage, name")
    .eq("id", userId)
    .maybeSingle();

  if (profErr || !prof) return forbidden("No se pudo cargar el perfil del usuario.");
  const role = String(prof.role ?? "");

  const isCoordinator = role === "coordinator";
  // Para los informes, un coordinador de camino es un catequista: los de sus grupos.
  const isCatechist = role === "catechist" || role === "camino";

  // Comunión y postcomunión no generan informes: no tienen niños ni
  // catequistas, y dejarles stage nula les daría el alcance del coordinador
  // general. Esta guarda se queda aquí porque es un permiso, y los permisos
  // viven donde se aplican (docs/adr/0001).
  if (isCoordinator && (prof.stage === "communion" || prof.stage === "postcommunion")) {
    return forbidden("Los informes son de la catequesis: comunión y postcomunión no los generan.");
  }

  // La etapa con la que se guarda --y con la que la pantalla busca-- es la
  // misma regla para los dos, y vive en _shared/informe.ts. Antes estaba aquí
  // y, con otra fórmula, en Reports.tsx.
  const callerStage: Stage | null = etapaDelCoordinador(prof);
  const reportStage: ReportStage = etapaDelInforme(scope, callerStage);

  // Permisos por scope:
  // - catechists report: solo coordinator (scope all_catechists)
  // - all_students: solo coordinator
  // - group: coordinator si el grupo es de su etapa (el global, cualquiera);
  //   catechist solo si está vinculado en group_catechist
  if (reportType === "catechists") {
    if (!isCoordinator || scope !== "all_catechists") {
      return forbidden("Solo el coordinador puede generar/ver el informe del equipo.");
    }
  }

  if (scope === "all_students" || scope === "all_catechists") {
    if (!isCoordinator) {
      return forbidden("Solo el coordinador puede acceder a este tipo de informe.");
    }
  }

  if (scope === "group" && isCatechist && !isCoordinator) {
    // verificar vínculo group_catechist
    const { data: link, error: linkErr } = await admin
      .from("group_catechist")
      .select("group_id")
      .eq("profile_id", userId)
      .eq("group_id", scopeId!)
      .maybeSingle();

    if (linkErr || !link) return forbidden("No tienes permiso para generar/ver informes de ese grupo.");
  }

  if (scope === "group" && isCoordinator && callerStage) {
    const { data: grp, error: grpErr } = await admin
      .from("groups")
      .select("id, stage")
      .eq("id", scopeId!)
      .maybeSingle();

    if (grpErr || !grp || grp.stage !== callerStage) {
      return forbidden("Ese grupo no es de tu etapa.");
    }
  }

  // Month lock
  const month = getMonthMadridISO(new Date());

  // ¿Existe ya el informe de este mes?
  let existingQ = admin
    .from("monthly_reports")
    .select("*")
    .eq("month", month)
    .eq("scope", scope)
    .eq("stage", reportStage)
    .eq("report_type", reportType);

  if (scope === "group") existingQ = existingQ.eq("scope_id", scopeId);
  else existingQ = existingQ.is("scope_id", null);

  const { data: existing, error: existingErr } = await existingQ.maybeSingle();
  if (existingErr) {
    return serverError("Error consultando informes existentes.", { detail: existingErr.message });
  }
  // Una fila cuyo payload es en realidad un error de la IA no cuenta como
  // informe del mes: bloqueaba la generación sin que hubiera informe. Se vuelve
  // a generar y, si esta vez sale, se sobreescribe esa fila.
  let failedRowId: string | null = null;

  if (existing) {
    const row = existing as MonthlyReportRow;
    if (!esFalloDeLaIA(row.payload)) {
      // Devuelve el existente (el cliente ya lo trata como bloqueado)
      return json({ existing: true, ...row }, 200);
    }
    failedRowId = row.id;
    console.log(
      `[informe] la fila ${row.id} (${scope}/${reportStage}/${month}) guardaba un fallo de la IA: se regenera.`
    );
  }

  // ----------------------------------------------------------------------
  // Construir dataset (resumen) para Gemini
  // ----------------------------------------------------------------------
  const todayISO = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date()); // "YYYY-MM-DD" en formato en-CA

  // Hora local de Madrid, "YYYY-MM-DD HH:mm:ss". parish_events.date es un
  // timestamp sin zona (hora local), así que para saber qué eventos han pasado
  // ya hay que compararlo con la hora de aquí y no con la UTC del servidor.
  // Un evento cuenta para la asistencia desde su fecha Y su hora: misma regla
  // que isPastEvent() en src/utils/academicYear.ts.
  const nowMadrid = (() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Madrid",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());

    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";

    return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}:${part("second")}`;
  })();

  const { start, end } = getAcademicYearForDate(todayISO);

  // Los días lectivos del curso ya pasados, por etapa (class_days_by_stage.sql).
  // Son el denominador de TODOS los porcentajes, igual que en la app: un día
  // lectivo sin registro de asistencia cuenta como ausencia, no se descarta.
  const { data: classDayRows, error: cdErr } = await admin
    .from("class_days")
    .select("stage, date")
    .gte("date", start)
    .lte("date", todayISO);

  if (cdErr) return serverError("Error cargando class_days.", { detail: cdErr.message });

  const classDaysByStage = new Map<string, Set<string>>();

  for (const row of classDayRows ?? []) {
    const stage = String((row as any).stage);
    const set = classDaysByStage.get(stage) ?? new Set<string>();
    set.add(String((row as any).date).slice(0, 10));
    classDaysByStage.set(stage, set);
  }

  /**
   * Los días lectivos de unas etapas. Sin etapa conocida se piden los de
   * todas, que es lo que hacen classDaysForStages y classDaysForGroup en
   * src/utils/calendars.ts.
   */
  const classDaysForStages = (stages: Stage[]): Set<string> => {
    const wanted = stages.length > 0 ? stages : ALL_STAGES;
    const days = new Set<string>();

    for (const stage of wanted) {
      for (const day of classDaysByStage.get(stage) ?? []) days.add(day);
    }

    return days;
  };

  let payload: any = null;

  if (reportType === "students") {
    // Determinar alumnos target. Para un coordinador de etapa, "todos" son
    // los de los grupos de su etapa (groups.stage sale del nombre del grupo).
    let studQuery = admin
      .from("students")
      .select("id, name, school, group_id, groups!inner(stage)");

    if (scope === "group") studQuery = studQuery.eq("group_id", scopeId!);
    else if (callerStage) studQuery = studQuery.eq("groups.stage", callerStage);

    const { data: studs, error: studsErr } = await studQuery;
    if (studsErr) return serverError("Error cargando alumnos.", { detail: studsErr.message });

    const studentIds = (studs ?? []).map((s: any) => s.id);
    if (studentIds.length === 0) {
      payload = {
        summary: "No hay alumnos en este ámbito, no se puede generar un informe útil.",
        recommendations: ["Asigna alumnos a un grupo antes de generar informes."],
      };
    } else {
      // Attendance del curso para esos alumnos
      const { data: att, error: attErr } = await admin
        .from("student_attendance")
        .select("student_id, date, catechism, mass")
        .in("student_id", studentIds)
        .gte("date", start)
        .lte("date", todayISO);

      if (attErr) return serverError("Error cargando asistencia de alumnos.", { detail: attErr.message });

      // La etapa de cada grupo, que es la que dice qué calendario lectivo se le
      // exige a cada niño (classDaysForStudent en src/utils/calendars.ts).
      const { data: studGroupRows, error: studGroupsErr } = await admin
        .from("groups")
        .select("id, stage");

      if (studGroupsErr) {
        return serverError("Error cargando grupos.", { detail: studGroupsErr.message });
      }

      const stageByGroupId = new Map<string, Stage | null>(
        (studGroupRows ?? []).map((g: any) => [String(g.id), (g.stage ?? null) as Stage | null])
      );

      // Los registros de cada alumno. student_attendance tiene clave
      // (student_id, date), así que hay uno como máximo por día.
      const registrosPorAlumno = new Map<string, RegistroDeDia[]>();

      for (const r of att ?? []) {
        const sid = String((r as any).student_id);
        const registros = registrosPorAlumno.get(sid) ?? [];
        registros.push({
          date: String((r as any).date).slice(0, 10),
          catechism: (r as any).catechism ?? undefined,
          mass: (r as any).mass ?? undefined,
        });
        registrosPorAlumno.set(sid, registros);
      }

      const rows = (studs ?? []).map((s: any) => {
        const stage = stageByGroupId.get(String(s.group_id)) ?? null;
        const days = classDaysForStages(stage ? [stage] : []);

        // Los días ya vienen acotados al curso y a hoy por la consulta de
        // class_days, así que no hace falta volver a pasarlos por
        // diasLectivosDelCurso.
        return {
          id: s.id,
          name: s.name,
          school: s.school ?? "",
          ...calcularTasa({
            casillas: CASILLAS_CATEQUESIS,
            diasLectivos: [...days],
            registrosDeDia: registrosPorAlumno.get(String(s.id)) ?? [],
          }),
        };
      });

      // Reducir tokens: top/bottom.
      //
      // Antes se descartaba a quien tuviera menos de 3 registros de asistencia,
      // que son justo los casos peores: un niño que solo ha venido 3 días de 7
      // se quedaba fuera del ranking o salía con un 100%. Ahora el denominador
      // son los días lectivos del curso, el mismo para todos los de la etapa,
      // así que entran todos.
      const sorted = [...rows].sort((a, b) => a.media - b.media);
      const worst = sorted.slice(0, 12);
      const best = sorted.slice(-8).reverse();

      const stagesInScope = ALL_STAGES.filter((stage) =>
        (studs ?? []).some((s: any) => stageByGroupId.get(String(s.group_id)) === stage)
      );

      const studClassDaysLine = (stagesInScope.length > 0 ? stagesInScope : ALL_STAGES)
        .map((stage) => `${STAGE_LABELS[stage]}: ${(classDaysByStage.get(stage) ?? new Set()).size}`)
        .join(" · ");

      const scopeTitle =
        scope === "all_students"
          ? callerStage
            ? `Todos los niños de ${STAGE_LABELS[callerStage]}`
            : "Todos los niños (parroquia)"
          : "Grupo específico";

      const userText = clampText(
        [
          `ÁMBITO: ${scopeTitle}`,
          `PERIODO DE DATOS: ${start} a ${todayISO}`,
          `DÍAS LECTIVOS DEL CURSO YA PASADOS, POR ETAPA: ${studClassDaysLine}`,
          ``,
          `CÓMO ESTÁN CALCULADOS LOS PORCENTAJES (no los recalcules ni los`,
          `reinterpretes, son los mismos que el catequista ve en la app):`,
          `- El denominador son los días lectivos del curso ya pasados de la etapa`,
          `  del niño, NO los días en los que vino. Un día lectivo sin registro de`,
          `  asistencia cuenta como ausencia.`,
          `- "asistió X de Y días" dice los días con registro sobre los días`,
          `  lectivos. Venir 3 de 7 días es una media del 43%, no del 100%.`,
          `- La media pondera catequesis 0,6 y misa 0,4, y un retraso cuenta la`,
          `  mitad. Todos los niños de una etapa tienen el mismo denominador.`,
          ``,
          `NIÑOS CON MENOR COMPROMISO (ordenados por media, de peor a mejor):`,
          ...worst.map(
            (r) =>
              `- ${r.name} (${r.school}): media=${r.media}%, catequesis=${r.porCasilla.catechism}%, misa=${r.porCasilla.mass}%, asistió ${r.diasConRegistro} de ${r.diasLectivos} días lectivos`
          ),
          ``,
          `NIÑOS CON MAYOR COMPROMISO:`,
          ...best.map(
            (r) =>
              `- ${r.name} (${r.school}): media=${r.media}%, catequesis=${r.porCasilla.catechism}%, misa=${r.porCasilla.mass}%, asistió ${r.diasConRegistro} de ${r.diasLectivos} días lectivos`
          ),
          ``,
          `INSTRUCCIONES:`,
          `- Menciona nombres propios y patrones concretos.`,
          `- Evita consejos genéricos.`,
          `- Si faltan datos, dilo explícitamente.`,
          `- Los casos preocupantes son los de media baja, que son los primeros de`,
          `  la lista de menor compromiso. No digas que una media se basa en pocos`,
          `  días evaluados: el denominador ya es el curso completo hasta hoy.`,
          `- Devuelve JSON con { "summary": string, "recommendations": string[] }`,
        ].join("\n"),
        14000
      );

      const systemInstruction =
        "Eres el Coordinador de Catequesis de la Parroquia San Pascual Baylón. " +
        "Redacta un informe pastoral profesional, concreto y útil para tomar decisiones.";

      // Si la IA no responde, no se guarda nada: se devuelve error y el
      // coordinador puede volver a pedir el informe.
      try {
        const result = await geminiGenerateJSON({
          apiKey: GEMINI_API_KEY,
          models: GEMINI_MODELS,
          systemInstruction,
          userText,
          temperature: 0.7,
        });
        payload = { ...result.payload, model: result.model };
      } catch (e) {
        if (e instanceof GeminiError) return aiUnavailable(e);
        throw e;
      }
    }
  } else {
    // reportType === "catechists" (solo coordinator y scope all_catechists)
    // Cargar catequistas con sus etapas (grupos + profiles.stage). Para un
    // coordinador de etapa solo entran los de la suya.
    const { data: allCats, error: catsErr } = await admin
      .from("profiles")
      .select("id, name, role, stage")
      .in("role", ["catechist", "camino"])
      .order("name", { ascending: true });

    if (catsErr) return serverError("Error cargando catequistas.", { detail: catsErr.message });

    const { data: groupRows, error: groupsErr } = await admin
      .from("groups")
      .select("id, stage");
    if (groupsErr) return serverError("Error cargando grupos.", { detail: groupsErr.message });

    const { data: linkRows, error: linksErr } = await admin
      .from("group_catechist")
      .select("profile_id, group_id");
    if (linksErr) return serverError("Error cargando group_catechist.", { detail: linksErr.message });

    const groupStageById = new Map<string, string | null>(
      (groupRows ?? []).map((g: any) => [String(g.id), g.stage ?? null])
    );
    const links = (linkRows ?? []) as { profile_id: string; group_id: string }[];

    // Las etapas de cada perfil, que son las de SUS días lectivos. Esto no es
    // la audiencia de los eventos: esa la da event_audience() más abajo.
    const stagesById = new Map<string, Stage[]>();
    for (const c of allCats ?? []) {
      stagesById.set(String(c.id), getProfileStages(c as any, links, groupStageById));
    }

    const cats = (allCats ?? []).filter(
      (c: any) => !callerStage || (stagesById.get(String(c.id)) ?? []).includes(callerStage)
    );

    // Los events del curso: un coordinador de etapa solo ve los suyos y los de
    // 'all', y a cada catequista solo se le exigen los dirigidos a él (sus
    // etapas y cursos, o su invitación). Los días lectivos salen de
    // classDaysForStages, que a cada catequista le pide los de SUS etapas: a
    // uno de preconfirmación no se le apunta falta en un día que solo es de
    // confirmación.
    let evQuery = admin
      .from("parish_events")
      .select("id, title, date, stage, grade, invite_only, counts_for_attendance")
      .gte("date", start)
      .lte("date", nowMadrid);

    if (callerStage) evQuery = evQuery.in("stage", ["all", callerStage]);

    const { data: evs, error: evErr } = await evQuery;

    if (evErr) return serverError("Error cargando parish_events.", { detail: evErr.message });

    const eventIds = (evs ?? []).map((e: any) => String(e.id));

    // Para el texto del informe: los días lectivos de cada etapa del ámbito.
    const scopeStages: Stage[] = callerStage ? [callerStage] : ALL_STAGES;
    const classDaysLine = scopeStages
      .map((stage) => `${STAGE_LABELS[stage]}: ${(classDaysByStage.get(stage) ?? new Set()).size}`)
      .join(" · ");
    const nEvents = (evs ?? []).length;

    // attendance catequistas: días lectivos (catechist_attendance) y eventos
    // (catechist_attendance_events) van en tablas distintas.
    const catechistIds = (cats ?? []).map((c: any) => c.id);

    // A quién va dirigido cada evento lo decide la base de datos, con
    // event_audience() -> profile_sees_event_row(): la misma regla que aplica
    // la RLS y que usa la app. Antes esto era una copia en TypeScript que solo
    // miraba counts_for_attendance, de modo que a un catequista de
    // preconfirmación se le podía descontar un evento de confirmación, o uno
    // específico al que no estaba invitado.
    //
    // Una sola llamada para todas las parejas: preguntarlo evento a evento
    // serían cientos de viajes.
    const { data: audienceRows, error: audienceErr } = await admin.rpc("event_audience", {
      p_event_ids: eventIds,
      p_profile_ids: catechistIds,
    });

    if (audienceErr) {
      return serverError("Error cargando la audiencia de los eventos.", {
        detail: audienceErr.message,
      });
    }

    const eventosDirigidosA = new Map<string, Set<string>>();

    for (const r of audienceRows ?? []) {
      const pid = String((r as any).profile_id);
      const suyos = eventosDirigidosA.get(pid) ?? new Set<string>();
      suyos.add(String((r as any).event_id));
      eventosDirigidosA.set(pid, suyos);
    }

    /**
     * Los eventos que cuentan para un catequista: los dirigidos a él Y que
     * además cuenten para la asistencia. Son dos cosas distintas: un evento
     * puede contar para la asistencia y no ir dirigido a ti.
     */
    const eventsCountingFor = (profileId: string) => {
      const suyos = eventosDirigidosA.get(profileId) ?? new Set<string>();

      return (evs ?? []).filter(
        (e: any) => e.counts_for_attendance !== false && suyos.has(String(e.id))
      );
    };

    const { data: ca, error: caErr } = await admin
      .from("catechist_attendance")
      .select("profile_id, date, catechism, mass")
      .in("profile_id", catechistIds)
      .gte("date", start)
      .lte("date", todayISO);

    if (caErr) return serverError("Error cargando catechist_attendance.", { detail: caErr.message });

    const { data: cae, error: caeErr } = await admin
      .from("catechist_attendance_events")
      .select("profile_id, event_id, status")
      .in("profile_id", catechistIds)
      .gte("date", start)
      .lte("date", todayISO);

    if (caeErr) return serverError("Error cargando catechist_attendance_events.", { detail: caeErr.message });

    // Los registros de cada catequista, separados por tipo: los días lectivos
    // están en catechist_attendance y los eventos en
    // catechist_attendance_events. El reparto del día (catequesis 0,6, misa
    // 0,4, retraso la mitad) y el denominador los pone calcularTasa, que es el
    // mismo que usa la app.
    const registrosDeClase = new Map<string, RegistroDeDia[]>();

    for (const r of ca ?? []) {
      const pid = String((r as any).profile_id);
      const registros = registrosDeClase.get(pid) ?? [];
      registros.push({
        date: String((r as any).date).slice(0, 10),
        catechism: (r as any).catechism ?? undefined,
        mass: (r as any).mass ?? undefined,
      });
      registrosDeClase.set(pid, registros);
    }

    const registrosDeEvento = new Map<string, RegistroDeOcasion[]>();

    for (const r of cae ?? []) {
      const pid = String((r as any).profile_id);
      const registros = registrosDeEvento.get(pid) ?? [];
      registros.push({
        refId: String((r as any).event_id),
        status: (r as any).status ?? undefined,
      });
      registrosDeEvento.set(pid, registros);
    }

    const rows = (cats ?? []).map((c: any) => {
      const pid = String(c.id);

      // A cada catequista solo se le exigen los días lectivos de SUS etapas y
      // los eventos dirigidos a él. La audiencia la decide la base de datos,
      // fuera del módulo de asistencia: los eventos entran ya filtrados.
      //
      // Y ya vienen acotados a los que han empezado, porque la consulta de
      // parish_events los corta por la hora local de Madrid. Volver a
      // filtrarlos aquí con la hora del servidor daría otro resultado.
      const aplicables = eventsCountingFor(pid);
      const susDias = classDaysForStages(stagesById.get(pid) ?? []);

      const tasa = calcularTasa({
        casillas: CASILLAS_CATEQUESIS,
        diasLectivos: [...susDias],
        registrosDeDia: registrosDeClase.get(pid) ?? [],
        ocasiones: aplicables.map((e: any) => ({ id: String(e.id) })),
        registrosDeOcasion: registrosDeEvento.get(pid) ?? [],
      });

      return {
        name: c.name,
        ...tasa,
        /** Para el prompt: 5,2 se lee mejor que 5,200000000000001. */
        puntosRedondeados: Math.round(tasa.puntos * 10) / 10,
      };
    });

    const sorted = [...rows].sort((a, b) => a.media - b.media);
    const low = sorted.slice(0, 10);
    const high = sorted.slice(-8).reverse();

    const userText = clampText(
      [
        `ÁMBITO: Equipo de catequistas${callerStage ? ` de ${STAGE_LABELS[callerStage]}` : ""}`,
        `PERIODO: ${start} a ${todayISO}`,
        `DÍAS LECTIVOS POR ETAPA: ${classDaysLine} (a cada catequista solo se le exigen los de sus etapas)`,
        `EVENTOS: ${nEvents} (a cada catequista solo se le cuentan los que van dirigidos a él y cuentan para la asistencia)`,
        ``,
        `CÓMO ESTÁ CALCULADO (no lo recalcules: es el mismo porcentaje que se`,
        `ve en la app): cada día lectivo de sus etapas vale 1 punto, con la`,
        `catequesis valiendo 0,6 y la misa 0,4, y un retraso la mitad. Cada`,
        `evento dirigido a él vale 1 punto, y solo se gana estando presente. Un`,
        `día o un evento sin registro cuenta como ausencia.`,
        ``,
        `PARTICIPACIÓN MÁS BAJA:`,
        ...low.map((r) => `- ${r.name}: ${r.media}% (${r.puntosRedondeados} puntos de ${r.ocasiones}: ${r.diasLectivos} días lectivos y ${r.ocasionesBinarias} eventos suyos)`),
        ``,
        `PARTICIPACIÓN MÁS ALTA:`,
        ...high.map((r) => `- ${r.name}: ${r.media}% (${r.puntosRedondeados} puntos de ${r.ocasiones}: ${r.diasLectivos} días lectivos y ${r.ocasionesBinarias} eventos suyos)`),
        ``,
        `INSTRUCCIONES:`,
        `- Valora el compromiso del equipo con tono pastoral.`,
        `- Menciona nombres concretos.`,
        `- Propón acciones específicas para apoyar a quienes tienen menor participación.`,
        `- Devuelve JSON con { "summary": string, "recommendations": string[] }`,
      ].join("\n"),
      14000
    );

    const systemInstruction =
      "Eres el Coordinador de Catequesis de la Parroquia San Pascual Baylón. " +
      "Redacta un informe pastoral profesional, concreto y respetuoso.";

    try {
      const result = await geminiGenerateJSON({
        apiKey: GEMINI_API_KEY,
        models: GEMINI_MODELS,
        systemInstruction,
        userText,
        temperature: 0.7,
      });
      payload = { ...result.payload, model: result.model };
    } catch (e) {
      if (e instanceof GeminiError) return aiUnavailable(e);
      throw e;
    }
  }

  // Guardar en monthly_reports (service role, bypass RLS)
  const insertRow = {
    scope,
    scope_id: scope === "group" ? scopeId : null,
    stage: reportStage,
    month,
    report_type: reportType,
    generated_by: userId,
    payload,
  };

  // Si lo que había era un fallo de la IA, se reemplaza esa fila en vez de
  // insertar otra: el unique (scope, scope_id, stage, month) solo admite una.
  const { data: inserted, error: insErr } = failedRowId
    ? await admin
        .from("monthly_reports")
        .update({ ...insertRow, generated_at: new Date().toISOString() })
        .eq("id", failedRowId)
        .select("*")
        .single()
    : await admin
        .from("monthly_reports")
        .insert(insertRow)
        .select("*")
        .single();

  if (insErr) {
    // Si hay carrera (dos clicks), el unique index puede disparar.
    // En ese caso, devolvemos el existente, salvo que también sea un fallo.
    if (String(insErr.message || "").toLowerCase().includes("duplicate")) {
      const { data: ex2 } = await existingQ.maybeSingle();
      if (ex2 && !esFalloDeLaIA((ex2 as MonthlyReportRow).payload)) {
        return json({ existing: true, ...ex2 }, 200);
      }
    }
    return serverError("Error guardando el informe.", { detail: insErr.message });
  }

  return json({ existing: false, ...(inserted as MonthlyReportRow) }, 200);
});