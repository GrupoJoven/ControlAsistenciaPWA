import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

type PushRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

type RequestBody = {
  title: string;
  body: string;
  url?: string;
  /**
   * Destinatarios concretos. Si llega la lista, aunque sea vacía, el envío se
   * limita a ella: un evento específico sin invitados no debe acabar avisando
   * a todo el mundo.
   */
  userIds?: string[];
  /**
   * Limita el envío a la gente de una etapa (más los coordinadores globales).
   * 'all', vacío o ausente = todo el mundo. Se combina con userIds (AND).
   */
  stage?: "preconfirmation" | "confirmation" | "communion" | "postcommunion" | "all" | null;
  /**
   * Afina el envío a un curso de esa etapa (1 o 2). 0, vacío o ausente = los
   * dos cursos. Solo se tiene en cuenta si hay etapa.
   */
  grade?: number | null;
  /**
   * Varias etapas a la vez, cada una con su curso: un evento de varias etapas
   * (supabase/sql/event_targets.sql). Si llega, manda sobre stage y grade, y
   * cada persona recibe un solo aviso aunque encaje en varias. La app manda
   * además stage y grade de la primera, para que una versión anterior de
   * esta función avise al menos a esa y no a todo el mundo.
   */
  targets?: { stage?: string | null; grade?: number | null }[] | null;
};

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");

if (!supabaseUrl) throw new Error("Falta SUPABASE_URL");
if (!serviceRoleKey) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY");
if (!vapidPublicKey) throw new Error("Falta VAPID_PUBLIC_KEY");
if (!vapidPrivateKey) throw new Error("Falta VAPID_PRIVATE_KEY");

webpush.setVapidDetails(
  "mailto:no-reply@sanpas.es",
  vapidPublicKey,
  vapidPrivateKey
);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const supabase = createClient(supabaseUrl, serviceRoleKey);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Method not allowed" }),
      { status: 405, headers: corsHeaders }
    );
  }

  try {
    const body = (await req.json()) as RequestBody;

    if (!body?.title || !body?.body) {
      return new Response(
        JSON.stringify({ error: "Faltan title o body" }),
        { status: 400, headers: corsHeaders }
      );
    }

    const hasUserIdFilter = Array.isArray(body.userIds);

    let targetUserIds = hasUserIdFilter
      ? [...new Set(body.userIds!.filter((v) => typeof v === "string" && v.trim().length > 0))]
      : [];

    // Filtro por etapa y curso: la BD resuelve a quién le toca (grupos,
    // profiles.stage y coordinadores globales) para no duplicar la regla aquí.
    // Las etapas de monitores entran aquí igual que las de catequesis: si no
    // se filtrara, una reunión de comunión le llegaría a toda la parroquia.
    const STAGES_WITH_FILTER = ["preconfirmation", "confirmation", "communion", "postcommunion"];
    const toStage = (value: unknown) =>
      typeof value === "string" && STAGES_WITH_FILTER.includes(value) ? value : null;
    const toGrade = (value: unknown) =>
      Number(value) === 1 || Number(value) === 2 ? Number(value) : 0;

    // Las etapas a las que se avisa: las de `targets` si llegan, si no la de
    // `stage`. Una etapa que no se reconoce se descarta; si con `targets`
    // no queda ninguna, no se avisa a nadie (nunca a todo el mundo).
    const hasTargets = Array.isArray(body.targets) && body.targets.length > 0;
    const stageTargets = hasTargets
      ? body.targets!
          .map((t) => ({ stage: toStage(t?.stage), grade: toGrade(t?.grade) }))
          .filter((t): t is { stage: string; grade: number } => t.stage !== null)
      : toStage(body.stage)
        ? [{ stage: toStage(body.stage)!, grade: toGrade(body.grade) }]
        : [];

    const stage = stageTargets[0]?.stage ?? null;
    const grade = stageTargets[0]?.grade ?? 0;

    if (stageTargets.length > 0 || hasTargets) {
      const allowed = new Set<string>();

      for (const target of stageTargets) {
        const { data: stageIds, error: stageErr } = await supabase.rpc("profile_ids_for_stage", {
          p_stage: target.stage,
          p_grade: target.grade,
        });

        if (stageErr) {
          throw new Error(`Error resolviendo destinatarios de la etapa: ${stageErr.message}`);
        }

        for (const row of (stageIds ?? []) as { profile_id: string }[]) {
          allowed.add(String(row.profile_id));
        }
      }

      targetUserIds =
        targetUserIds.length > 0
          ? targetUserIds.filter((id) => allowed.has(id))
          : [...allowed];

      // Nadie a quien avisar: no hay que mandar nada (y sin filtro se enviaría a todos).
      if (targetUserIds.length === 0) {
        return new Response(
          JSON.stringify({ ok: true, sent: 0, removed: 0, total: 0, stage, grade }),
          { status: 200, headers: corsHeaders }
        );
      }
    }

    // Lista de destinatarios pedida pero vacía: no hay a quién avisar. Sin
    // esta salida el envío se quedaría sin filtro y le llegaría a todos.
    if (hasUserIdFilter && targetUserIds.length === 0) {
      return new Response(
        JSON.stringify({
          ok: true,
          sent: 0,
          removed: 0,
          total: 0,
          filtered_by_user_ids: true,
          requested_user_ids: [],
        }),
        { status: 200, headers: corsHeaders }
      );
    }

    let subsQuery = supabase
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth");

    if (targetUserIds.length > 0) {
      subsQuery = subsQuery.in("user_id", targetUserIds);
    }

    const { data: subscriptions, error: subsError } = await subsQuery;

    if (subsError) {
      throw new Error(`Error cargando suscripciones: ${subsError.message}`);
    }

    const rows = (subscriptions ?? []) as PushRow[];

    if (rows.length === 0) {
      return new Response(
        JSON.stringify({
          ok: true,
          sent: 0,
          removed: 0,
          total: 0,
          filtered_by_user_ids: targetUserIds.length > 0,
          requested_user_ids: targetUserIds,
        }),
        { status: 200, headers: corsHeaders }
      );
    }

    const payload = JSON.stringify({
      title: body.title,
      body: body.body,
      url: body.url ?? "/",
      icon: "/icons/icon-192.png",
    });

    const invalidSubscriptionIds: string[] = [];
    const successfulSubscriptionIds: string[] = [];
    let sent = 0;

    for (const row of rows) {
      try {
        await webpush.sendNotification(
          {
            endpoint: row.endpoint,
            keys: {
              p256dh: row.p256dh,
              auth: row.auth,
            },
          },
          payload
        );

        sent += 1;
        successfulSubscriptionIds.push(row.id);
      } catch (err: any) {
        const statusCode = err?.statusCode ?? err?.status ?? null;

        console.error("Error enviando push:", {
          subscription_id: row.id,
          user_id: row.user_id,
          statusCode,
          message: err?.message ?? String(err),
        });

        if (statusCode === 404 || statusCode === 410) {
          invalidSubscriptionIds.push(row.id);
        }
      }
    }

    if (invalidSubscriptionIds.length > 0) {
      const { error: deleteError } = await supabase
        .from("push_subscriptions")
        .delete()
        .in("id", invalidSubscriptionIds);

      if (deleteError) {
        console.error("Error eliminando suscripciones inválidas:", deleteError);
      }
    }

    if (successfulSubscriptionIds.length > 0) {
      const { error: touchError } = await supabase
        .from("push_subscriptions")
        .update({ last_used_at: new Date().toISOString() })
        .in("id", successfulSubscriptionIds);

      if (touchError) {
        console.error("Error actualizando last_used_at:", touchError);
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        sent,
        removed: invalidSubscriptionIds.length,
        total: rows.length,
        filtered_by_user_ids: targetUserIds.length > 0,
        requested_user_ids: targetUserIds,
      }),
      { status: 200, headers: corsHeaders }
    );
  } catch (error: any) {
    console.error("send-push-notifications fatal error:", {
      message: error?.message ?? String(error),
      stack: error?.stack ?? null,
    });

    return new Response(
      JSON.stringify({
        error: error?.message ?? "Error interno",
      }),
      { status: 500, headers: corsHeaders }
    );
  }
});