// supabase/functions/_shared/family-mail-accounts.ts
//
// Cuenta de Gmail de cada coordinador: desde ella envía "Contactar familias" y
// es el buzón que se ve y se responde en "Correo". El coordinador de etapa usa
// la de su etapa (también los de comunión y postcomunión); el general (sin
// etapa), la del Grupo Joven, y desde Supercoordinación puede abrir cualquiera.
// El coordinador de camino tiene la suya, distinta de la de su etapa.
//
// Debe coincidir con FAMILY_EMAIL_SENDERS en components/FamilyContact.tsx.
// La contraseña de aplicación de cada cuenta va en su secret y sirve tanto para
// enviar (SMTP) como para leer (IMAP). Ver docs/contactar-familias.md.

export type Stage = "preconfirmation" | "confirmation" | "communion" | "postcommunion";

const STAGES: readonly Stage[] = ["preconfirmation", "confirmation", "communion", "postcommunion"];

/** Los buzones que el general abre desde Supercoordinación: los de etapa y los de camino. */
export type Mailbox = Stage | "camino_preconfirmation" | "camino_confirmation";

export const MAILBOXES: readonly Mailbox[] = [...STAGES, "camino_preconfirmation", "camino_confirmation"];

/** Las cuentas: esos buzones y la del general, que es la del Grupo Joven. */
export type FamilyMailAccountKey = Mailbox | "global";

export type FamilyMailAccount = { email: string; name: string; passwordSecret: string };

export const FAMILY_MAIL_ACCOUNTS: Record<FamilyMailAccountKey, FamilyMailAccount> = {
  preconfirmation: {
    email: "preconfirmacion@sanpas.es",
    name: "Preconfirmación San Pascual Baylón",
    passwordSecret: "SMTP_PASS_PRECONFIRMACION",
  },
  confirmation: {
    email: "confirmacion@sanpas.es",
    name: "Confirmación San Pascual Baylón",
    passwordSecret: "SMTP_PASS_CONFIRMACION",
  },
  communion: {
    email: "comunion@sanpas.es",
    name: "Comunión San Pascual Baylón",
    passwordSecret: "SMTP_PASS_COMUNION",
  },
  postcommunion: {
    email: "postcomunion@sanpas.es",
    name: "Postcomunión San Pascual Baylón",
    passwordSecret: "SMTP_PASS_POSTCOMUNION",
  },
  global: {
    email: "grupojoven@sanpas.es",
    name: "Grupo Joven San Pascual Baylón",
    passwordSecret: "SMTP_PASS_GRUPOJOVEN",
  },
  camino_preconfirmation: {
    email: "camino_preconfirmacion@sanpas.es",
    name: "Camino Preconfirmación San Pascual Baylón",
    passwordSecret: "SMTP_PASS_CAMINO_PRECONFIRMACION",
  },
  camino_confirmation: {
    email: "camino_confirmacion@sanpas.es",
    name: "Camino Confirmación San Pascual Baylón",
    passwordSecret: "SMTP_PASS_CAMINO_CONFIRMACION",
  },
};

/**
 * El correo al que una familia puede escribir, según la etapa del grupo de su
 * hijo/a. Va al pie del aviso de ausencia, que sale de una cuenta que nadie
 * lee. Sin etapa reconocida, el de preconfirmación.
 */
export const contactoDeLasFamilias = (stage: string | null | undefined): string =>
  (stage === "confirmation"
    ? FAMILY_MAIL_ACCOUNTS.confirmation
    : FAMILY_MAIL_ACCOUNTS.preconfirmation
  ).email;

/** ¿Tiene este papel acceso al correo? Un catequista no. */
export const canUseFamilyMail = (role: string | null | undefined): boolean =>
  role === "coordinator" || role === "camino";

/**
 * La cuenta de quien llama, según su papel y su etapa. Null si no le toca
 * ninguna: un papel sin correo o una etapa que no se reconoce. Un coordinador
 * de camino sin etapa también da null, y nunca la del general.
 */
export const ownAccountKey = (
  profile: { role?: string | null; stage?: string | null }
): FamilyMailAccountKey | null => {
  const stage = profile.stage || null;

  if (profile.role === "camino") {
    if (stage === "preconfirmation") return "camino_preconfirmation";
    if (stage === "confirmation") return "camino_confirmation";
    return null;
  }

  if (profile.role !== "coordinator") return null;
  if (!stage) return "global";
  return STAGES.includes(stage as Stage) ? (stage as Stage) : null;
};

/**
 * Google muestra la contraseña de aplicación en bloques ("abcd efgh ijkl
 * mnop"), pero los espacios no forman parte de ella: así da igual cómo se pegue.
 */
export const getAppPassword = (account: FamilyMailAccount): string =>
  (Deno.env.get(account.passwordSecret) ?? "").replace(/\s+/g, "");
