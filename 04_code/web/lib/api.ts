import { translate, type DictKey } from "@/lib/i18n";
// Client API minimal. Le token Bearer est stocké en localStorage (démo MVP).
// Toutes les requêtes passent par /api/* (proxy Next → FastAPI), donc same-origin.

import type { AIPassCatalog, AIPassOrder, Account, SchoolOffer, SchoolCreditsOverview, SchoolPassCatalog, TeacherCredits, CardRoster, CardSheet, CardStudent, CreditHistory, Credits, Plan, StudentCardData } from "@/lib/types";
import type { AssistantThread, DocImport, DocImportCaps, DocImportExercise, MySequence, SequenceDetail, SequenceQuestion, SequenceSummary, StudentSequenceRecord } from "@/lib/types";
import type { ConnectorAssignment, ConnectorAssignmentDetail, ConnectorRequest, ConnectorState, SchoolConnector } from "@/lib/types";
import type { OrgDomain, OrgDomainList, SchoolSsoConnection, SchoolSsoInput, SchoolSsoState, SignInPolicy, SignInPolicyInput, JitAccount, ScimState } from "@/lib/types";
import type {
  ArCoverage,
  ArItem,
  CheckInClosed,
  ExitQuestion,
  SchoolItem,
  SchoolItemCheck,
  ItemFigure,
  GlossaryTerm,
  PilotCriterion,
  TenantPilot,
  TenantRow,
  AdminStudentRow,
  DataGovernance,
  RosterWarnings,
  SsoStatus,
  FamilySummary,
  OrganizationOverview,
  ClassesUsage,
  EvidencePack,
  SchoolEvidence,
  DepartmentReview,
  DeptDecision,
  CheckInInfo,
  CheckInProgress,
  ClassMatrix,
  ClassroomProofs,
  Lesson,
  LessonCoverage,
  LessonSummary,
  PlanAction,
  ProofCardData,
  UnlockHistory,
  WeeklyPlan,
  ClassDigest,
  ClassGap,
  CurriculumSettings,
  FrameworkCoverage,
  CurriculumDetail,
  CurriculumFrameworkRow,
  GraphNode,
  LinguistItem,
  LinguistQueue,
  Me,
  NextItem,
  RemediationPreview,
  ProofSurfaces,
  ReviewDetail,
  ReviewQueue,
  ReviewSource,
  RoleGrant,
  SchoolMailSettings,
  SchoolOverview,
  TutorExplanation,
  StudentProfile,
  StudentRow,
  Trajectory,
} from "./types";

const TOKEN_KEY = "atlas.token";

// Une session par onglet (retours test 2) : l'onglet garde le compte avec lequel il a été ouvert
// (sessionStorage), même si un autre onglet se connecte avec un autre compte. Un onglet neuf reprend
// le dernier compte connecté (localStorage). Permet l'enseignant et l'élève côte à côte.
export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  const own = window.sessionStorage.getItem(TOKEN_KEY);
  if (own) return own;
  const last = window.localStorage.getItem(TOKEN_KEY);
  if (last) window.sessionStorage.setItem(TOKEN_KEY, last);
  return last;
}

// K1 : identifiant de la session (pas un secret). Le jeton de renouvellement, lui, vit dans un
// cookie HttpOnly que ce code ne peut pas lire. Rangé comme le jeton : par onglet, puis dernier connu.
const SID_KEY = "atlas.sid";

export function getSid(): string | null {
  if (typeof window === "undefined") return null;
  const own = window.sessionStorage.getItem(SID_KEY);
  if (own) return own;
  // Un onglet neuf reprend le dernier compte : son jeton ET sa session, jamais l'un sans l'autre.
  if (window.sessionStorage.getItem(TOKEN_KEY)) return null;
  return window.localStorage.getItem(SID_KEY);
}

export function setToken(token: string, sid?: string | null) {
  window.sessionStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(TOKEN_KEY, token);
  if (sid) {
    window.sessionStorage.setItem(SID_KEY, sid);
    window.localStorage.setItem(SID_KEY, sid);
  } else {
    window.sessionStorage.removeItem(SID_KEY);
    window.localStorage.removeItem(SID_KEY);
  }
}

export function clearToken() {
  const sid = window.sessionStorage.getItem(SID_KEY);
  window.sessionStorage.removeItem(TOKEN_KEY);
  window.sessionStorage.removeItem(SID_KEY);
  // Ne retire le « dernier compte » que si c'est bien celui de cet onglet (un autre onglet a pu
  // se connecter avec un autre compte entre-temps).
  if (!sid || window.localStorage.getItem(SID_KEY) === sid) {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(SID_KEY);
  }
}

/** K1 : ferme la session côté serveur (le renouvellement devient impossible), puis oublie le jeton. */
export function endSession(): void {
  const sid = getSid();
  clearToken();                                     // tout de suite : l'écran suivant est déjà déconnecté
  if (!sid) return;
  // Le cookie de la session suffit à la fermer ; `keepalive` laisse partir l'appel même si la page change.
  fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sid }), keepalive: true }).catch(() => undefined);
}

// Un seul renouvellement à la fois dans l'onglet ; entre onglets, un verrou du navigateur quand il existe.
let refreshing: Promise<boolean> | null = null;

async function doRefresh(sid: string, stale: string | null): Promise<boolean> {
  // Un autre onglet de la même session a déjà renouvelé : on reprend son jeton, sans appel.
  const shared = window.localStorage.getItem(TOKEN_KEY);
  if (shared && shared !== stale && window.localStorage.getItem(SID_KEY) === sid) {
    window.sessionStorage.setItem(TOKEN_KEY, shared);
    return true;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch("/api/auth/refresh", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sid }) });
    if (res.ok) {
      const body = await res.json();
      setToken(body.token, body.sid);
      return true;
    }
    if (res.status !== 409) return false;            // 409 : un autre onglet renouvelle au même instant
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

/** Renouvelle le jeton d'accès de cet onglet. Faux si la session est finie : il faut se reconnecter. */
export function refreshSession(): Promise<boolean> {
  const sid = getSid();
  if (!sid) return Promise.resolve(false);
  if (!refreshing) {
    const stale = window.sessionStorage.getItem(TOKEN_KEY);
    const run = () => doRefresh(sid, stale).catch(() => false);
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    refreshing = (locks ? locks.request(`atlas-refresh-${sid}`, run) : run()).finally(() => { refreshing = null; });
  }
  return refreshing;
}

/** Appel authentifié. Sur un 401 avec le jeton de session, tente UN renouvellement puis rejoue. */
async function authFetch(path: string, init: RequestInit | undefined, headers: Record<string, string>): Promise<Response> {
  const explicit = !!headers["Authorization"];
  const send = () => {
    const token = getToken();
    const h = { ...headers };
    // Un Authorization explicite (ex. jeton d'enrôlement MFA) prime sur le token de session.
    if (token && !explicit) h["Authorization"] = `Bearer ${token}`;
    return fetch(`/api${path}`, { ...init, headers: h });
  };
  const res = await send();
  if (res.status !== 401 || explicit || path.startsWith("/auth/") || !getToken()) return res;
  return (await refreshSession()) ? send() : res;
}

/** Retours test 2 : les refus et erreurs serveur (messages techniques en français) deviennent une
 * phrase claire dans la langue de l'utilisateur. Les erreurs de validation (400, 422) gardent
 * leur détail, qui dit ce qu'il faut corriger. */
function friendlyDetail(status: number, raw: string): string {
  const key = status === 401 ? "error.signin" : status === 403 ? "error.forbidden" : status === 404 ? "error.notfound"
    : status === 409 ? "error.conflict" : status >= 500 ? "error.server" : null;
  if (!key) return raw;
  if (typeof window !== "undefined") console.warn(`API ${status}: ${raw}`);
  const lang = (typeof window !== "undefined" && window.localStorage.getItem("atlas.lang") === "ar") ? "ar" : "en";
  return translate(key as DictKey, lang);
}

export class ApiError extends Error {
  /** `reason` : motif machine d'un refus (`detail.reason`), `data` : le détail structuré entier (K3). */
  constructor(public status: number, public detail: string, public reason: string | null = null,
    public data: Record<string, unknown> | null = null) {
    super(detail);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string>),
  };
  const res = await authFetch(path, init, headers);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch {
      /* ignore */
    }
    // retours test 3 : un détail non textuel (erreur de validation 422 : identifiant mal formé)
    // affichait « [object Object] »
    let data: Record<string, unknown> | null = null;
    if (typeof detail !== "string") {
      if (detail && typeof detail === "object" && !Array.isArray(detail)) data = detail as Record<string, unknown>;
      detail = friendlyDetail(404, JSON.stringify(detail));
    }
    throw new ApiError(res.status, friendlyDetail(res.status, detail), data && typeof data.reason === "string" ? data.reason : null, data);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** Phase I : image d'une question (route authentifiée → URL locale du navigateur). */
export async function fetchAssetUrlPath(path: string): Promise<string> {
  const res = await authFetch(path, undefined, {});
  if (!res.ok) throw new ApiError(res.status, res.statusText);
  return URL.createObjectURL(await res.blob());
}

export async function fetchAssetUrl(assetId: string): Promise<string> {
  return fetchAssetUrlPath(`/assets/${assetId}`);
}

export interface SchoolClass {
  id: string; school_id: string; name: string; grade: number | null; subject: string;
  source: "manual" | "roster"; editable: boolean;
  teachers: { user_id: string; email: string; first_name: string | null }[];
  students: { student_id: string; first_name: string | null; email: string | null }[];
}

export interface ClassImportReport {
  rows: number; classes_created: string[]; teachers: number; students: number;
  errors: { line: number; error: string; detail: string }[]; dry_run: boolean; applied: boolean;
}

export interface Integration {
  organization: {
    id: string; name: string; domain: string | null;
    seats: number | null; seats_used: number; over_capacity?: boolean;
  };
  integration: {
    provider: string; status: string; admin_email: string | null;
    last_sync_at: string | null; last_error: string | null;
  } | null;
}

export interface RosterRun {
  id: string; status: string; summary: string | null;
  created: number; updated: number; deactivated: number; errors: number;
  pending_deactivations: number;
  started_at: string | null; finished_at: string | null;
}

export interface AuditEntry {
  id: string; action: string; user_id: string | null; school_id: string | null;
  resource_type: string | null; resource_id: string | null; created_at: string | null;
}

export interface SetupState {
  steps: { key: string; done: boolean }[];
  done: number;
  total: number;
}

export interface Guardian {
  user_id: string;
  email: string;
  source: string;
}

export const api = {
  // Providers SSO activés côté serveur (pour afficher les bons boutons).
  authProviders: () => request<{ providers: string[]; dev_login?: boolean }>("/auth/providers"),
  // K2 : inscription libre d'un enseignant individuel.
  signupConfig: () => request<SignupConfig>("/signup/config"),
  devSignup: (body: { email: string; first_name?: string; lang?: string; accepted_version: string }) =>
    request<{ token: string; sid?: string; user_id: string }>("/dev/signup", { method: "POST", body: JSON.stringify(body) }),
  // K3 : lien et code par e-mail (enseignant individuel).
  emailStart: (body: { email: string; intent: "signup" | "login"; accepted_version?: string; lang?: string }) =>
    request<{ challenge_id: string; ttl_s: number }>("/auth/email/start", { method: "POST", body: JSON.stringify(body) }),
  emailPeek: (c: string, t: string) => request<{ email: string }>(`/auth/email/peek?c=${encodeURIComponent(c)}&t=${encodeURIComponent(t)}`),
  emailConfirm: (body: { challenge_id: string; token?: string; code?: string }) =>
    request<EmailProof>("/auth/email/confirm", { method: "POST", body: JSON.stringify(body) }),
  emailFinish: (body: { ticket: string; accepted_version: string; lang?: string }) =>
    request<{ token: string; sid?: string; created: boolean }>("/auth/email/finish", { method: "POST", body: JSON.stringify(body) }),
  // K4 : élèves à carte (enseignant individuel) et entrée de l'élève par sa carte.
  myStudents: () => request<CardRoster>("/me/students"),
  addStudents: (names: string[], group_name?: string) =>
    request<CardRoster & { created: number }>("/me/students", { method: "POST", body: JSON.stringify({ names, group_name }) }),
  studentCards: (studentId?: string) =>
    request<CardSheet>(`/me/students/cards${studentId ? `?student_id=${studentId}` : ""}`),
  newStudentCard: (id: string) => request<StudentCardData>(`/me/students/${id}/card`, { method: "POST" }),
  renameStudent: (id: string, name: string) =>
    request<CardStudent>(`/me/students/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  removeStudent: (id: string) => request<{ erased_student: string }>(`/me/students/${id}`, { method: "DELETE" }),
  exportStudent: (id: string) => request<Record<string, unknown>>(`/me/students/${id}/export`),
  cardSignIn: (body: { token?: string; login_id?: string; code?: string }) =>
    request<{ token: string; sid?: string; name: string; group: string | null; grade: number | null }>(
      "/auth/card", { method: "POST", body: JSON.stringify(body) }),
  openCheckins: () => request<{ checkins: { id: string; subject: string; kind: string }[] }>("/me/checkins/open"),
  enterCheckin: (id: string, locale: string) =>
    request<{ session_id: string; checkin_id: string }>(`/checkins/${id}/enter`, { method: "POST", body: JSON.stringify({ locale }) }),
  // K11 : rattachement de la classe à l'école devenue cliente.
  schoolOffer: () => request<SchoolOffer>("/me/school-offer"),
  schoolOfferLater: () => request<{ seen: boolean }>("/me/school-offer/later", { method: "POST" }),
  schoolLink: (school_id: string) =>
    request<{ linked: boolean; school: string; classes: number; students: number }>("/me/school-link", { method: "POST", body: JSON.stringify({ school_id, confirm: true }) }),
  // K9 : crédits IA d'une école (admin IT et direction).
  // J1 · connecteur d'assistants
  connector: () => request<ConnectorState>("/me/connector"),
  setConnector: (enabled: boolean) => request<ConnectorState>("/me/connector", { method: "PUT", body: JSON.stringify({ enabled }) }),
  disconnectAssistant: (id: string) => request<ConnectorState>(`/me/connector/connections/${id}`, { method: "DELETE" }),
  connectorRequest: (handle: string) => request<ConnectorRequest>(`/me/connector/requests/${encodeURIComponent(handle)}`),
  decideConnectorRequest: (handle: string, approve: boolean) =>
    request<{ redirect: string }>(`/me/connector/requests/${encodeURIComponent(handle)}`, { method: "POST", body: JSON.stringify({ approve }) }),
  setConnectorApproval: (enabled: boolean) => request<ConnectorState>("/me/connector/approval", { method: "PUT", body: JSON.stringify({ enabled }) }),
  connectorAssignment: (id: string) => request<ConnectorAssignmentDetail>(`/me/connector/assignments/${id}`),
  decideConnectorAssignment: (id: string, approve: boolean) =>
    request<ConnectorAssignment>(`/me/connector/assignments/${id}`, { method: "POST", body: JSON.stringify({ approve }) }),
  cancelConnectorAssignment: (id: string) => request<ConnectorAssignment>(`/me/connector/assignments/${id}`, { method: "DELETE" }),
  setSchoolConnectorApproval: (schoolId: string, requires_approval: boolean) =>
    request<SchoolConnector>(`/schools/${schoolId}/connector`, { method: "PUT", body: JSON.stringify({ requires_approval }) }),
  setSchoolConnectorResults: (schoolId: string, results: boolean) =>
    request<SchoolConnector>(`/schools/${schoolId}/connector`, { method: "PUT", body: JSON.stringify({ results }) }),
  schoolConnector: (schoolId: string) => request<SchoolConnector>(`/schools/${schoolId}/connector`),
  setSchoolConnector: (schoolId: string, enabled: boolean) =>
    request<SchoolConnector>(`/schools/${schoolId}/connector`, { method: "PUT", body: JSON.stringify({ enabled }) }),
  disconnectTeacherAssistant: (schoolId: string, id: string) =>
    request<SchoolConnector>(`/schools/${schoolId}/connector/connections/${id}`, { method: "DELETE" }),
  schoolCredits: (schoolId: string) => request<SchoolCreditsOverview>(`/schools/${schoolId}/ai-credits`),
  schoolCreditsTeachers: (schoolId: string) => request<{ teachers: TeacherCredits[]; per_teacher: number }>(`/schools/${schoolId}/ai-credits/teachers`),
  schoolCreditsMove: (schoolId: string, body: { from_user: string; to_user: string; credits: number }) =>
    request<{ credits: number }>(`/schools/${schoolId}/ai-credits/move`, { method: "POST", body: JSON.stringify(body) }),
  schoolCreditsGive: (schoolId: string, body: { to_user: string; credits: number }) =>
    request<{ credits: number; pass_left: number }>(`/schools/${schoolId}/ai-credits/give`, { method: "POST", body: JSON.stringify(body) }),
  schoolPass: (schoolId: string) => request<SchoolPassCatalog>(`/schools/${schoolId}/ai-pass`),
  schoolPassCheckout: (schoolId: string, body: { quantity: number; method: "card" | "invoice"; invoice_to: string; tax_no?: string; lang: string }) =>
    request<{ order_id: string; url: string | null; invoice_no: string | null }>(`/schools/${schoolId}/ai-pass/checkout`, { method: "POST", body: JSON.stringify(body) }),
  schoolPassOrders: (schoolId: string) => request<{ orders: AIPassOrder[] }>(`/schools/${schoolId}/ai-pass/orders`),
  schoolPassOrder: (schoolId: string, orderId: string, left = false) =>
    request<AIPassOrder>(`/schools/${schoolId}/ai-pass/orders/${orderId}${left ? "?left=1" : ""}`),
  passTransfers: () => request<{ orders: AIPassOrder[] }>("/console/ai-pass/transfers"),
  passTransferReceived: (orderId: string) => request<AIPassOrder>(`/console/ai-pass/orders/${orderId}/received`, { method: "POST" }),
  // K8 : compte d'un enseignant individuel.
  account: () => request<Account>("/me/account"),
  accountLang: (lang: string) => request<Account>("/me/account", { method: "PATCH", body: JSON.stringify({ lang }) }),
  accountExport: () => request<Record<string, unknown>>("/me/export"),
  accountDelete: (confirm: string) =>
    request<{ deleted: boolean; students: number; receipts_kept: number }>("/me/account/delete", { method: "POST", body: JSON.stringify({ confirm }) }),
  clearStudents: (confirm: string) => request<{ removed: number }>("/me/students/clear", { method: "POST", body: JSON.stringify({ confirm }) }),
  schoolInterest: (body: { school_name: string; role: string; email: string; note?: string }) =>
    request<{ sent: boolean }>("/me/school-interest", { method: "POST", body: JSON.stringify(body) }),
  inviteColleague: (email: string) => request<{ sent: boolean }>("/me/invite", { method: "POST", body: JSON.stringify({ email }) }),
  // K7 : AI Pass (achat hébergé chez le prestataire ; Atlas ne voit jamais de carte).
  aiPass: () => request<AIPassCatalog>("/me/ai-pass"),
  aiPassCheckout: (body: { product: string; country: string; waiver: boolean; lang: string }) =>
    request<{ order_id: string; url: string }>("/me/ai-pass/checkout", { method: "POST", body: JSON.stringify(body) }),
  aiPassOrder: (id: string, left = false) => request<AIPassOrder>(`/me/ai-pass/orders/${id}${left ? "?left=1" : ""}`),
  simulatePayment: (ref: string, outcome: "paid" | "failed" | "canceled" | "pending") =>
    request<{ status: string }>("/dev/payments/simulate", { method: "POST", body: JSON.stringify({ ref, outcome }) }),
  // K6 : crédits IA (solde, historique).
  credits: () => request<Credits>("/me/credits"),
  creditHistory: (month?: string) => request<CreditHistory>(`/me/credits/history${month ? `?month=${month}` : ""}`),
  // K5 : première semaine (B5) et matières du groupe (B6).
  meStart: () => request<{ group: string; students: number; cards_handed: boolean; first_checkin: boolean }>("/me/start"),
  cardsHanded: () => request<{ group: string; students: number; cards_handed: boolean; first_checkin: boolean }>("/me/start/cards-handed", { method: "POST" }),
  moreSubjects: () => request<{ subjects: { code: string; name_en: string; name_ar: string; measurable: boolean }[] }>("/me/subjects/options"),
  addSubjects: (subjects: string[]) =>
    request<{ classrooms: { id: string; name: string; grade: number; subject: string }[] }>("/me/subjects", { method: "POST", body: JSON.stringify({ subjects }) }),
  signupOptions: (grade: number) =>
    request<{ grade: number; subjects: { code: string; name_en: string; name_ar: string; measurable: boolean }[] }>(`/signup/options?grade=${grade}`),
  meSetup: (body: { country: string | null; grade: number; subjects: string[]; name: string; lang: string }) =>
    request<{ classrooms: { id: string; name: string; grade: number; subject: string }[] }>("/me/setup", { method: "POST", body: JSON.stringify(body) }),
  // Démo uniquement (simulateur SSO ouvert) : comptes groupés par persona, connexion en un clic.
  devPersonas: () =>
    request<{ personas: { role: string; accounts: { email: string; school: string | null }[] }[] }>("/dev/personas"),
  devLogin: (email: string) =>
    request<{ token: string; sid?: string; user_id: string }>("/dev/login", { method: "POST", body: JSON.stringify({ email }) }),

  // — Console IT admin : rostering —
  adminIntegration: () => request<Integration>("/admin/integration"),
  rosteringSync: (force = false) =>
    request<RosterRun>(`/admin/rostering/sync${force ? "?force=true" : ""}`, { method: "POST" }),
  rosteringRuns: () => request<{ runs: RosterRun[] }>("/admin/rostering/runs"),

  // — Console curriculum (B3) : framework d'affichage du tenant —
  adminCurriculum: () => request<CurriculumSettings>("/admin/curriculum"),
  adminSetCurriculum: (curriculum_view: string) =>
    request<{ curriculum_view: string }>("/admin/curriculum", {
      method: "POST",
      body: JSON.stringify({ curriculum_view }),
    }),

  // — Conformité PDPL —
  adminAudit: (limit = 8) => request<{ entries: AuditEntry[]; total?: number }>(`/admin/audit?limit=${limit}`),
  adminExport: () => request<unknown>("/admin/export"),

  // — Onboarding guidé + accès parent —
  adminSetup: () => request<SetupState>("/admin/setup"),
  parentsInvite: () => request<{ invited: number }>("/admin/parents/invite", { method: "POST" }),
  // Lien magique staff « sans SSO » (super_admin, group_admin, dept_lead) — même flux que
  // l'accès éditeur : /admin/request-link → /admin/login → /admin/login/confirm.
  staffRequestLink: (email: string) =>
    request<{ ok: boolean }>("/admin/request-link", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  parentRequestLink: (email: string) =>
    request<{ ok: boolean }>("/parent/request-link", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  // Consommation du lien magique (single-use) : POST déclenché par un clic HUMAIN —
  // le GET du lien email ne consomme rien (anti-préchargement des scanners d'emails).
  parentLoginConfirm: (token: string) =>
    request<{ token: string; sid?: string }>("/parent/login/confirm", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  adminLoginConfirm: (token: string) =>
    request<{ token: string; sid?: string }>("/admin/login/confirm", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  // Lien magique du back-office linguiste (même contrat single-use / anti-préchargement).
  linguistRequestLink: (email: string) =>
    request<{ ok: boolean }>("/linguist/request-link", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  linguistLoginConfirm: (token: string) =>
    request<{ token: string; sid?: string }>("/linguist/login/confirm", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  parentChildren: () => request<{ children: { student_id: string; label: string }[] }>("/parent/children"),

  // — Tuteurs gérés par le staff —
  listGuardians: (studentId: string) =>
    request<{ guardians: Guardian[] }>(`/students/${studentId}/guardians`),
  addGuardian: (studentId: string, email: string) =>
    request<unknown>(`/students/${studentId}/guardians`, {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  removeGuardian: (studentId: string, userId: string) =>
    request<unknown>(`/students/${studentId}/guardians/${userId}`, { method: "DELETE" }),

  me: () => request<Me>("/me"),
  // Phase M (M4) : le domaine relève-t-il d'une école avec SSO ? (oui ou non, rien d'autre)
  schoolSso: (email: string) => request<{ sso: boolean }>(`/auth/school-sso?email=${encodeURIComponent(email)}`),

  // Rôles attribués hors roster (refonte A1) — admin IT de l'organisation ou super admin.
  adminRoles: (organizationId: string) =>
    request<{ organization_id: string; grants: RoleGrant[] }>(`/admin/roles?organization_id=${organizationId}`),
  adminGrantRole: (body: {
    email: string;
    role: "dept_lead" | "group_admin";
    organization_id?: string;
    school_id?: string;
    grades?: number[];
  }) => request<RoleGrant & { created_user: boolean; created_membership: boolean }>("/admin/roles", {
    method: "POST",
    body: JSON.stringify(body),
  }),
  adminRevokeRole: (membershipId: string) =>
    request<{ revoked: RoleGrant }>(`/admin/roles/${membershipId}`, { method: "DELETE" }),

  classGaps: (classroomId: string) =>
    request<{ classroom_id: string; gaps: ClassGap[] }>(`/classrooms/${classroomId}/gaps`),

  classStudents: (classroomId: string) =>
    request<{ classroom_id: string; name: string; students: StudentRow[] }>(
      `/classrooms/${classroomId}/students`,
    ),

  classDigest: (classroomId: string) =>
    request<ClassDigest>(`/classrooms/${classroomId}/digest`),

  studentProfile: (studentId: string, subject?: string) =>
    request<StudentProfile>(`/students/${studentId}/profile${subject ? `?subject=${subject}` : ""}`),

  studentTrajectory: (studentId: string, subject?: string) =>
    request<Trajectory>(`/students/${studentId}/trajectory${subject ? `?subject=${subject}` : ""}`),

  tutorExplain: (studentId: string, competencyCode: string) =>
    request<TutorExplanation>(
      `/students/${studentId}/tutor?competency_code=${encodeURIComponent(competencyCode)}`,
    ),

  remediation: (competency_code: string, lang: string) =>
    request<RemediationPreview>("/remediation/preview", {
      method: "POST",
      body: JSON.stringify({ competency_code, lang }),
    }),

  // Refonte D1 — revue de département (coordinateur) et décisions.
  departmentReview: (schoolId: string, grade: number, month?: string, subject?: string) =>
    request<DepartmentReview>(
      `/schools/${schoolId}/department-review?grade=${grade}${month ? `&month=${month}` : ""}${subject ? `&subject=${subject}` : ""}`,
    ),
  departmentDecisions: (schoolId: string, grade?: number) =>
    request<{ decisions: DeptDecision[] }>(
      `/schools/${schoolId}/department-decisions${grade != null ? `?grade=${grade}` : ""}`,
    ),
  recordDecision: (
    schoolId: string,
    body: { grade: number; month?: string; text: string; root_cause_competency_id?: string | null; subject?: string },
  ) =>
    request<DeptDecision>(`/schools/${schoolId}/department-decisions`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  // Refonte D2 — direction : preuves par niveau, pack exportable, usage par classe.
  schoolEvidence: (schoolId: string, windowDays = 90, subject?: string) =>
    request<SchoolEvidence>(`/schools/${schoolId}/evidence?window_days=${windowDays}${subject ? `&subject=${subject}` : ""}`),
  schoolEvidencePack: (schoolId: string, windowDays = 90, subject?: string) =>
    request<EvidencePack>(`/schools/${schoolId}/evidence-pack?window_days=${windowDays}${subject ? `&subject=${subject}` : ""}`),
  classesUsage: (schoolId: string) => request<ClassesUsage>(`/schools/${schoolId}/classes-usage`),
  // Refonte D3 — vue multi-écoles.
  organizationOverview: (organizationId: string, windowDays = 90, subject?: string) =>
    request<OrganizationOverview>(`/organizations/${organizationId}/overview?window_days=${windowDays}${subject ? `&subject=${subject}` : ""}`),
  // Refonte D4 — résumé famille (parent, aperçu enseignant).
  familySummary: (studentId: string, month?: string, subject?: string) =>
    request<FamilySummary>(`/students/${studentId}/family-summary?${month ? `month=${month}&` : ""}${subject ? `subject=${subject}` : ""}`),
  // Refonte D5 — console IT.
  adminSso: () => request<SsoStatus>("/admin/sso"),
  rosterWarnings: () => request<RosterWarnings>("/admin/roster/warnings"),
  dataGovernance: () => request<DataGovernance>("/admin/data-governance"),
  adminStudents: (q?: string) =>
    request<{ students: AdminStudentRow[] }>(`/admin/students${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  adminStudentExport: (studentId: string) => request<unknown>(`/admin/students/${studentId}/export`),
  adminStudentErase: (studentId: string) =>
    request<{ erased_student: string }>(`/admin/students/${studentId}/erase`, { method: "POST" }),
  // Refonte D6 — écoles et pilotes (super admin).
  opsTenants: () => request<{ tenants: TenantRow[]; individuals?: { teachers: number; by_domain: { domain: string; teachers: number }[] }; stages: string[]; criterion_statuses: string[] }>("/ops/tenants"),
  opsTenantPilot: (organizationId: string) => request<TenantPilot>(`/ops/tenants/${organizationId}/pilot`),
  opsTenantPilotPatch: (
    organizationId: string,
    body: {
      stage?: string | null;
      plan_label?: string | null;
      pilot_start?: string | null;
      pilot_end?: string | null;
      pilot_criteria?: PilotCriterion[];
    },
  ) => request<TenantPilot>(`/ops/tenants/${organizationId}/pilot`, { method: "PATCH", body: JSON.stringify(body) }),
  // Refonte phase E — items d'école, builder, question de sortie.
  subjectNames: () => request<{ subjects: { code: string; name_en: string; name_ar: string }[] }>("/subjects"),
  schoolItemCheck: (body: { answer_format: string; stem_en: string; answer: string; options?: string[]; stem_ar?: string; competency_id?: string }) =>
    request<{ checks: SchoolItemCheck[]; blocking: boolean }>("/school-items/check", { method: "POST", body: JSON.stringify(body) }),
  schoolItemCreate: (body: {
    school_id: string;
    competency_id: string;
    answer_format: string;
    stem_en: string;
    answer: string;
    options?: string[];
    stem_ar?: string;
    share_scope: "private" | "department" | "organization";
    figure?: ItemFigure;
    figure_alt_ar?: string;
  }) => request<SchoolItem>("/school-items", { method: "POST", body: JSON.stringify(body) }),
  schoolItems: (competencyId?: string) =>
    request<{ items: SchoolItem[]; min_responses: number }>(`/school-items${competencyId ? `?competency_id=${competencyId}` : ""}`),
  assetUpload: (body: { school_id?: string; filename?: string; mime: string; data_base64: string }) =>
    request<{ asset_id: string; mime: string; size: number }>("/assets", { method: "POST", body: JSON.stringify(body) }),
  // Phase I, I4 : séquences de l'enseignant (hors mesures Atlas)
  sequences: (classroomId: string) =>
    request<{ sequences: SequenceSummary[]; can_assign: boolean }>(`/classrooms/${classroomId}/sequences`),
  sequenceCreate: (classroomId: string, body: { title: string; item_ids: string[]; student_ids?: string[]; due_on?: string; note?: string }) =>
    request<SequenceSummary>(`/classrooms/${classroomId}/sequences`, { method: "POST", body: JSON.stringify(body) }),
  sequenceBank: (classroomId: string, competencyId: string) =>
    request<{ items: { id: string; stem: string; answer_format: string; has_figure: boolean; source: "atlas" }[] }>(
      `/classrooms/${classroomId}/sequence-bank?competency_id=${competencyId}`),
  sequence: (id: string) => request<SequenceDetail>(`/sequences/${id}`),
  sequenceClose: (id: string) => request<SequenceSummary>(`/sequences/${id}/close`, { method: "POST" }),
  sequenceCancel: (id: string) => request<{ ok: boolean }>(`/sequences/${id}`, { method: "DELETE" }),
  mySequences: () => request<{ sequences: MySequence[] }>("/me/sequences"),
  sequenceNext: (id: string, lang: string) => request<SequenceQuestion>(`/sequences/${id}/next?lang=${lang}`),
  sequenceAnswer: (id: string, body: { item_id: string; answer: string; lang: string }) =>
    request<SequenceQuestion>(`/sequences/${id}/answers`, { method: "POST", body: JSON.stringify(body) }),
  studentSequences: (studentId: string) => request<{ sequences: StudentSequenceRecord[] }>(`/students/${studentId}/sequences`),
  // Phase I, I6 : assistant d'exercices
  assistantStart: (body: { school_id: string; subject: string; classroom_id?: string }) =>
    request<AssistantThread>("/assistant/threads", { method: "POST", body: JSON.stringify(body) }),
  assistantThreads: () => request<{ threads: { id: string; subject: string; n_turns: number; updated_at: string | null; first: string }[] }>("/assistant/threads"),
  assistantThread: (id: string) => request<AssistantThread>(`/assistant/threads/${id}`),
  assistantSend: (id: string, body: { text: string; via: string; attachment_name?: string; attachment_base64?: string; handwriting_png_base64?: string }) =>
    request<AssistantThread>(`/assistant/threads/${id}/messages`, { method: "POST", body: JSON.stringify(body) }),
  // Phase I, I3 : chaîne de dépôt
  docImportCaps: (schoolId: string) => request<DocImportCaps>(`/doc-imports/capabilities?school_id=${schoolId}`),
  // J5 · mode sans connecteur : la consigne à copier, la réponse à coller, le bilan à copier
  assistantBrief: (schoolId: string, subject: string) =>
    request<{ brief: string; subject: string }>(`/doc-imports/assistant-brief?school_id=${schoolId}&subject=${encodeURIComponent(subject)}`),
  docImportPaste: (body: { school_id: string; subject: string; title: string; text: string }) =>
    request<DocImport>("/doc-imports/paste", { method: "POST", body: JSON.stringify(body) }),
  sequenceAssistantSummary: (id: string) => request<{ text: string }>(`/sequences/${id}/assistant-summary`),
  docImportCreate: (body: { school_id: string; subject: string; filename: string; data_base64: string }) =>
    request<DocImport>("/doc-imports", { method: "POST", body: JSON.stringify(body) }),
  docImports: () => request<{ imports: DocImport[] }>("/doc-imports"),
  docImport: (id: string) => request<DocImport>(`/doc-imports/${id}`),
  docImportPatch: (id: string, exercises: Partial<DocImportExercise & { remove_figure: boolean }>[]) =>
    request<DocImport>(`/doc-imports/${id}`, { method: "PATCH", body: JSON.stringify({ exercises }) }),
  docImportPublish: (id: string, share_scope: "private" | "department" | "organization") =>
    request<{ created: string[]; skipped: { key: number; reason: string }[] }>(`/doc-imports/${id}/publish`, {
      method: "POST", body: JSON.stringify({ share_scope }) }),
  docImportDiscard: (id: string) => request<void>(`/doc-imports/${id}`, { method: "DELETE" }),
  docImportSourceUrl: (id: string, page = 1) => fetchAssetUrlPath(`/doc-imports/${id}/source?page=${page}`),
  schoolItemDuplicate: (id: string) => request<SchoolItem>(`/school-items/${id}/duplicate`, { method: "POST" }),
  schoolItemGet: (id: string) => request<SchoolItem>(`/school-items/${id}`),
  schoolItemVariants: (id: string, n: number) =>
    request<DocImport>(`/school-items/${id}/variants`, { method: "POST", body: JSON.stringify({ n }) }),
  schoolItemSuspectOk: (id: string) => request<SchoolItem>(`/school-items/${id}/suspect-ok`, { method: "POST" }),
  itemFlag: (itemId: string, body: { reason: ItemFlagReason; comment?: string }) =>
    request<unknown>(`/items/${itemId}/flags`, { method: "POST", body: JSON.stringify(body) }),
  lessonRequest: (classroomId: string, competencyId: string) =>
    request<{ competency_id: string; requested_at: string }>(`/classrooms/${classroomId}/lesson-requests`, {
      method: "POST", body: JSON.stringify({ competency_id: competencyId }),
    }),
  lessonRequests: (classroomId: string) =>
    request<{ requested: Record<string, string> }>(`/classrooms/${classroomId}/lesson-requests`),
  opsLessonRequests: () =>
    request<{ requests: Record<string, { n_classes: number; n_schools: number; last_at: string | null;
      code: string | null; label_en: string | null; label_ar: string | null; grade: number | null }> }>("/lesson-requests"),
  supportRequests: (schoolId: string) => request<{ requests: SupportRequest[] }>(`/schools/${schoolId}/support-requests`),
  supportRequestCreate: (schoolId: string, body: { kind: SupportKind; message: string }) =>
    request<SupportRequest>(`/schools/${schoolId}/support-requests`, { method: "POST", body: JSON.stringify(body) }),
  consoleSupportRequests: (status: "open" | "all" = "open", organizationId?: string) =>
    request<{ requests: SupportRequest[] }>(
      `/console/support-requests?status=${status}${organizationId ? `&organization_id=${organizationId}` : ""}`),
  consoleSupportResolve: (id: string, note?: string) =>
    request<SupportRequest>(`/console/support-requests/${id}/resolve`, { method: "POST", body: JSON.stringify({ note: note || null }) }),
  banks: () => request<{ banks: BankRow[]; ai_available: boolean; can_seed: boolean }>("/ops/banks"),
  bank: (code: string) => request<BankDetail>(`/ops/banks/${code}`),
  bankSeed: (code: string) => request<Record<string, number>>(`/ops/banks/${code}/seed`, { method: "POST" }),
  bankAiReview: (code: string) =>
    request<{ reviewed: number; ok: number; fix: number }>(`/ops/banks/${code}/ai-review`, { method: "POST", body: JSON.stringify({}) }),
  bankApprove: (code: string, includeUnchecked: boolean) =>
    request<{ approved: number; skipped: number }>(`/ops/banks/${code}/approve`, {
      method: "POST", body: JSON.stringify({ include_unchecked: includeUnchecked }),
    }),
  bankActivate: (code: string) =>
    request<{ activated: number }>(`/ops/banks/${code}/activate`, { method: "POST", body: JSON.stringify({}) }),
  itPeople: (schoolId: string) => request<ItPeople>(`/it/schools/${schoolId}/people`),
  familyStatus: (classroomId: string) =>
    request<{ enabled: boolean; next_send_on: string | null; families_linked?: number; students?: number }>(`/classrooms/${classroomId}/family-status`),
  homeworkUpdate: (id: string, body: { due_on?: string; note?: string }) =>
    request<HomeworkDetail>(`/homework/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  homeworkRemind: (id: string) =>
    request<{ reminded: number; reminded_at: string }>(`/homework/${id}/remind`, { method: "POST" }),
  schoolItemPatch: (id: string, body: { share_scope?: "private" | "department" | "organization"; stem_en?: string; answer?: string; options?: string[]; stem_ar?: string;
    figure?: ItemFigure | null; clear_figure?: boolean }) =>
    request<SchoolItem>(`/school-items/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  schoolItemDelete: (id: string) => request<{ deleted: string }>(`/school-items/${id}`, { method: "DELETE" }),
  exitQuestion: (sessionId: string, lang: string) =>
    request<{ question: ExitQuestion | null }>(`/sessions/${sessionId}/exit-question?lang=${lang}`),
  exitAnswer: (sessionId: string, itemId: string, answer: string) =>
    request<{ is_correct: boolean; counts_in_mastery: false }>(`/sessions/${sessionId}/exit-answer`, {
      method: "POST",
      body: JSON.stringify({ item_id: itemId, answer }),
    }),
  schoolOverview: (schoolId: string, subject?: string) =>
    request<SchoolOverview>(`/schools/${schoolId}/overview${subject ? `?subject=${subject}` : ""}`),

  schoolProof: (schoolId: string, subject?: string) =>
    request<ProofSurfaces>(`/schools/${schoolId}/proof${subject ? `?subject=${subject}` : ""}`),

  // — Console linguiste : descente de l'arabe (Mouvement 02) —
  arCoverage: () => request<ArCoverage>("/admin/arabic/coverage"),
  arPending: () =>
    request<{ items: ArItem[]; coverage: ArCoverage }>("/admin/arabic/pending"),
  arPropose: (itemId: string) =>
    request<ArItem>(`/admin/arabic/${itemId}/propose`, { method: "POST" }),
  arValidate: (itemId: string) =>
    request<ArItem>(`/admin/arabic/${itemId}/validate`, { method: "POST" }),

  // — Back-office linguiste (persona dédié) : file de validation AR —
  linguistQueue: (limit = 30, q?: string) =>
    request<LinguistQueue>(`/linguist/queue?limit=${limit}${q ? `&q=${encodeURIComponent(q)}` : ""}`),
  linguistGlossary: () => request<{ terms: GlossaryTerm[] }>("/linguist/glossary"),
  linguistItem: (itemId: string) => request<LinguistItem>(`/linguist/items/${itemId}`),
  linguistEditArabic: (itemId: string, content_ar: Record<string, unknown>) =>
    request<LinguistItem>(`/linguist/items/${itemId}/arabic`, {
      method: "POST",
      body: JSON.stringify({ content_ar }),
    }),
  linguistValidate: (itemId: string) =>
    request<LinguistItem>(`/linguist/items/${itemId}/validate`, { method: "POST" }),
  linguistFlag: (itemId: string, reason: string) =>
    request<LinguistItem>(`/linguist/items/${itemId}/flag`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  // — File de revue de la banque (refonte A4) : relecteur de contenu, super admin —
  // — Curriculums dynamiques (refonte C2/C3, écran O3) : super admin —
  competencies: (opts?: { classroomId?: string; subject?: string; all?: boolean }) =>
    request<{ nodes: GraphNode[] }>(`/competencies${opts?.classroomId ? `?classroom_id=${opts.classroomId}${opts.all ? "&all_grades=true" : ""}` : opts?.subject ? `?subject=${opts.subject}` : ""}`),
  opsCurricula: () => request<{ frameworks: CurriculumFrameworkRow[] }>("/ops/curricula"),
  opsCurriculaImport: (body: Record<string, unknown>) =>
    request<CurriculumFrameworkRow & { import: Record<string, number | boolean> }>("/ops/curricula", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  opsCurriculum: (id: string) => request<CurriculumDetail>(`/ops/curricula/${id}`),
  opsCurriculumSetMapping: (id: string, body: Record<string, unknown>) =>
    request<FrameworkCoverage>(`/ops/curricula/${id}/mappings`, { method: "PUT", body: JSON.stringify(body) }),
  opsCurriculumDeleteMapping: (id: string, standard_id: string, competency_id: string) =>
    request<FrameworkCoverage>(`/ops/curricula/${id}/mappings`, {
      method: "DELETE",
      body: JSON.stringify({ standard_id, competency_id }),
    }),
  opsCurriculumNoMatch: (id: string, standard_id: string, no_match: boolean) =>
    request<FrameworkCoverage>(`/ops/curricula/${id}/no-match`, {
      method: "POST",
      body: JSON.stringify({ standard_id, no_match }),
    }),
  opsCurriculumPreview: (id: string, q: { standard_id: string; alignment_type: string; confidence: string; enrich_kind?: string | null }) => {
    const params = new URLSearchParams({ standard_id: q.standard_id, alignment_type: q.alignment_type, confidence: q.confidence });
    if (q.enrich_kind) params.set("enrich_kind", q.enrich_kind);
    return request<{ preview_en: string; preview_ar: string }>(`/ops/curricula/${id}/preview?${params}`);
  },
  opsCurriculumSuggest: (id: string) => request<{ suggested: number }>(`/ops/curricula/${id}/suggest`, { method: "POST" }),
  opsCurriculumPublish: (id: string) => request<CurriculumFrameworkRow>(`/ops/curricula/${id}/publish`, { method: "POST" }),
  opsCurriculumUnpublish: (id: string) => request<CurriculumFrameworkRow>(`/ops/curricula/${id}/unpublish`, { method: "POST" }),
  opsCurriculumDelete: (id: string) => request<{ deleted: string }>(`/ops/curricula/${id}`, { method: "DELETE" }),

  opsReview: (source?: ReviewSource, limit = 500) =>
    request<ReviewQueue>(`/ops/review?limit=${limit}${source ? `&source=${source}` : ""}`),
  opsReviewItem: (itemId: string) => request<ReviewDetail>(`/ops/review/items/${itemId}`),
  itemTransition: (itemId: string, target: "human_reviewed" | "quarantined" | "active", reason?: string) =>
    request<ReviewDetail>(`/items/${itemId}/transition`, {
      method: "POST",
      body: JSON.stringify({ target, reason }),
    }),
  itemReject: (itemId: string, reason: string) =>
    request<{ item_id: string; rejected: boolean }>(`/items/${itemId}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  itemFlagResolve: (flagId: string, accept: boolean) =>
    request<unknown>(`/items/flags/${flagId}/resolve`, {
      method: "POST",
      body: JSON.stringify({ accept }),
    }),
  opsTemplateQuarantine: (key: string, reason?: string) =>
    request<{ key: string; quarantined: string[] }>(`/ops/templates/${encodeURIComponent(key)}/quarantine`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  opsTemplateRegenerate: (key: string, dryRun: boolean) =>
    request<{ regenerated: { template_key: string; from_version: number; to_version: number }[]; created: string[]; unchanged: string[]; dry_run: boolean }>(
      `/ops/templates/${encodeURIComponent(key)}/regenerate?dry_run=${dryRun ? "true" : "false"}`,
      { method: "POST" },
    ),

  // — Refonte phase B : plan, check-ins, preuves, leçons —
  planAddAction: (classroomId: string, root_cause: string) =>
    request<PlanAction>(`/classrooms/${classroomId}/plan/actions`, { method: "POST", body: JSON.stringify({ root_cause }) }),
  classroomPlan: (classroomId: string, week?: string) =>
    request<WeeklyPlan>(`/classrooms/${classroomId}/plan${week ? `?week=${week}` : ""}`),
  planAction: (actionId: string) => request<PlanAction>(`/plan-actions/${actionId}`),
  planActionMembers: (actionId: string, add: string[], remove: string[]) =>
    request<PlanAction>(`/plan-actions/${actionId}/members`, { method: "PATCH", body: JSON.stringify({ add, remove }) }),
  planActionDismiss: (actionId: string) => request<PlanAction>(`/plan-actions/${actionId}/dismiss`, { method: "POST" }),
  planActionUndoDone: (actionId: string) =>
    request<PlanAction>(`/plan-actions/${actionId}/undo-done`, { method: "POST" }),
  planActionDone: (actionId: string) =>
    request<{ action: PlanAction; recheck: CheckInInfo }>(`/plan-actions/${actionId}/done`, { method: "POST" }),
  planActionProof: (actionId: string) => request<ProofCardData>(`/plan-actions/${actionId}/proof`),
  classroomProofs: (classroomId: string, since?: string) =>
    request<ClassroomProofs>(`/classrooms/${classroomId}/proofs${since ? `?since=${since}` : ""}`),
  classroomMatrix: (classroomId: string) => request<ClassMatrix>(`/classrooms/${classroomId}/matrix`),
  openCheckin: (classroomId: string, body: { kind: "full" | "targeted"; competency_ids?: string[]; student_ids?: string[]; action_id?: string }) =>
    request<CheckInInfo>(`/classrooms/${classroomId}/checkins`, { method: "POST", body: JSON.stringify(body) }),
  classroomCheckins: (classroomId: string) =>
    request<{ classroom_id: string; checkins: CheckInInfo[] }>(`/classrooms/${classroomId}/checkins`),
  checkin: (checkinId: string) => request<CheckInInfo>(`/checkins/${checkinId}`),
  checkinProgress: (checkinId: string) => request<CheckInProgress>(`/checkins/${checkinId}/progress`),
  closeCheckin: (checkinId: string) => request<CheckInClosed>(`/checkins/${checkinId}/close`, { method: "POST" }),
  startCheckin: (checkinId: string) => request<CheckInInfo>(`/checkins/${checkinId}/start`, { method: "POST" }),
  joinCheckin: (code: string, locale: string) =>
    request<{ session_id: string; checkin_id: string; status: string; locale: string }>("/checkins/join", {
      method: "POST",
      body: JSON.stringify({ code, locale }),
    }),
  lesson: (lessonId: string) => request<Lesson>(`/lessons/${lessonId}`),
  studentUnlocks: (studentId: string) => request<UnlockHistory>(`/students/${studentId}/unlocks`),
  opsLessons: () => request<{ lessons: LessonSummary[]; coverage: LessonCoverage[] }>("/ops/lessons"),
  opsLessonCreate: (body: Record<string, unknown>) =>
    request<Lesson>("/ops/lessons", { method: "POST", body: JSON.stringify(body) }),
  opsLessonUpdate: (lessonId: string, body: Record<string, unknown>) =>
    request<Lesson>(`/ops/lessons/${lessonId}`, { method: "PUT", body: JSON.stringify(body) }),
  lessonActivate: (lessonId: string) => request<Lesson>(`/lessons/${lessonId}/activate`, { method: "POST" }),

  // — Réglages d'école : message hebdomadaire (B6 / I1) —
  adminSchools: () => request<{ schools: SchoolMailSettings[] }>("/admin/schools"),
  schoolSettingsPatch: (schoolId: string, body: { country?: string | null; plan_mail_weekday?: number | null; plan_mail_hour?: number | null; timezone?: string | null; family_mail_enabled?: boolean; ai_import_enabled?: boolean }) =>
    request<SchoolMailSettings & { school_id: string }>(`/schools/${schoolId}/settings`, { method: "PATCH", body: JSON.stringify(body) }),

  // — F3 · Devoirs maison —
  classroomHomework: (classroomId: string) =>
    request<{ homework: HomeworkSummary[]; can_assign: boolean }>(`/classrooms/${classroomId}/homework`),
  homeworkCreate: (classroomId: string, body: { competency_ids: string[]; n_questions: number; due_on: string; student_ids?: string[] | null; note?: string | null }) =>
    request<HomeworkSummary>(`/classrooms/${classroomId}/homework`, { method: "POST", body: JSON.stringify(body) }),
  homeworkDetail: (id: string) => request<HomeworkDetail>(`/homework/${id}`),
  homeworkCancel: (id: string) => request<{ ok: boolean }>(`/homework/${id}`, { method: "DELETE" }),
  myHomework: () => request<{ homework: MyHomework[] }>("/me/homework"),
  homeworkStart: (id: string, locale: string) =>
    request<{ session_id: string; status: string }>(`/homework/${id}/start`, { method: "POST", body: JSON.stringify({ locale }) }),

  // — F2b · Console d'administration des comptes —
  consoleSearch: (q: string) => request<ConsoleSearch>(`/console/search?q=${encodeURIComponent(q)}`),
  consoleOrg: (id: string) => request<ConsoleOrg>(`/console/organizations/${id}`),
  // Phase M (M1) : domaines d'une organisation. `base` : "/admin/domains" (IT) ou
  // `/console/organizations/<id>/domains` (super admin).
  orgDomains: (base: string) => request<OrgDomainList>(base),
  // Phase M (M3) : SSO propre à l'école. `base` : "/admin/school-sso" (IT) ou `/console/organizations/<id>/school-sso`
  schoolSsoState: (base: string) => request<SchoolSsoState>(base),
  schoolSsoSave: (base: string, body: SchoolSsoInput) => request<SchoolSsoConnection>(base, { method: "POST", body: JSON.stringify(body) }),
  schoolSsoTest: (base: string, id: string) => request<{ url: string; domain: string }>(`${base}/${id}/test`, { method: "POST" }),
  schoolSsoActivate: (base: string, id: string, on: boolean) =>
    request<SchoolSsoConnection>(`${base}/${id}/${on ? "activate" : "deactivate"}`, { method: "POST" }),
  schoolSsoRemove: (base: string, id: string) => request<SchoolSsoState>(`${base}/${id}`, { method: "DELETE" }),
  // Phase M (M5) : réglages de connexion de l'organisation
  signInPolicy: (base: string) => request<SignInPolicy>(base),
  signInPolicySave: (base: string, body: SignInPolicyInput) => request<SignInPolicy>(base, { method: "PUT", body: JSON.stringify(body) }),
  // Phase M (M6) : SCIM
  scimState: (base: string) => request<ScimState>(base),
  // Classes d'une école sans annuaire (écran IT et console)
  classSchools: (organizationId?: string) =>
    request<{ schools: { id: string; name: string }[]; subjects: { code: string; name_en: string; name_ar: string }[] }>(
      `/admin/class-schools${organizationId ? `?organization_id=${organizationId}` : ""}`),
  schoolClasses: (schoolId: string) => request<SchoolClass[]>(`/admin/schools/${schoolId}/classes`),
  createSchoolClass: (schoolId: string, body: { name: string; grade: number; subject: string }) =>
    request<SchoolClass>(`/admin/schools/${schoolId}/classes`, { method: "POST", body: JSON.stringify(body) }),
  importSchoolClasses: (schoolId: string, csv: string, dryRun: boolean) =>
    request<ClassImportReport>(`/admin/schools/${schoolId}/classes/import`, { method: "POST", body: JSON.stringify({ csv, dry_run: dryRun }) }),
  updateSchoolClass: (id: string, body: { name?: string; grade?: number }) =>
    request<SchoolClass>(`/admin/classes/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  archiveSchoolClass: (id: string) => request<{ ok: boolean }>(`/admin/classes/${id}`, { method: "DELETE" }),
  addClassTeacher: (id: string, email: string) =>
    request<SchoolClass>(`/admin/classes/${id}/teachers`, { method: "POST", body: JSON.stringify({ email }) }),
  removeClassTeacher: (id: string, userId: string) =>
    request<SchoolClass>(`/admin/classes/${id}/teachers/${userId}`, { method: "DELETE" }),
  addClassStudents: (id: string, students: { email: string; first_name: string }[]) =>
    request<SchoolClass>(`/admin/classes/${id}/students`, { method: "POST", body: JSON.stringify({ students }) }),
  removeClassStudent: (id: string, studentId: string) =>
    request<SchoolClass>(`/admin/classes/${id}/students/${studentId}`, { method: "DELETE" }),
  scimToken: (base: string, name: string) => request<ScimState & { new_token: string }>(`${base}/tokens`, { method: "POST", body: JSON.stringify({ name }) }),
  scimRevoke: (base: string, id: string) => request<ScimState>(`${base}/tokens/${id}`, { method: "DELETE" }),
  scimSettings: (base: string, body: { school_id: string | null; staff_groups: string[] }) =>
    request<ScimState>(`${base}/settings`, { method: "PUT", body: JSON.stringify(body) }),
  scimPending: (base: string, action: "confirm" | "discard") => request<ScimState>(`${base}/pending/${action}`, { method: "POST" }),
  jitAccounts: (base: string) => request<{ accounts: JitAccount[] }>(`${base}/jit-accounts`),
  jitAccountActive: (base: string, id: string, active: boolean) =>
    request<{ accounts: JitAccount[] }>(`${base}/jit-accounts/${id}/active`, { method: "POST", body: JSON.stringify({ active }) }),
  orgDomainAdd: (base: string, body: { domain: string; trusted?: boolean }) =>
    request<OrgDomain>(base, { method: "POST", body: JSON.stringify(body) }),
  orgDomainVerify: (base: string, id: string) => request<OrgDomain>(`${base}/${id}/verify`, { method: "POST" }),
  orgDomainRemove: (base: string, id: string) => request<OrgDomainList>(`${base}/${id}`, { method: "DELETE" }),
  consoleOrgCreate: (body: { name: string; org_type?: string | null; domain?: string | null; schools?: string[] }) =>
    request<ConsoleOrg>("/console/organizations", { method: "POST", body: JSON.stringify(body) }),
  consoleOrgPatch: (id: string, body: Record<string, unknown>) =>
    request<ConsoleOrg>(`/console/organizations/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  consoleOrgSchools: (id: string, names: string[]) =>
    request<ConsoleOrg>(`/console/organizations/${id}/schools`, { method: "POST", body: JSON.stringify({ names }) }),
  consoleSchool: (id: string) => request<ConsoleSchool>(`/console/schools/${id}`),
  consoleSchoolPatch: (id: string, body: { name?: string; country?: string | null }) =>
    request<ConsoleSchool>(`/console/schools/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  consolePerson: (id: string) => request<ConsolePerson>(`/console/people/${id}`),
  consoleResetSignIn: (id: string) =>
    request<ConsolePerson>(`/console/people/${id}/reset-sign-in`, { method: "POST" }),
  consoleLock: (id: string, locked: boolean) =>
    request<ConsolePerson>(`/console/people/${id}/lock`, { method: "POST", body: JSON.stringify({ locked }) }),
  consoleGrant: (body: { email: string; role: string; organization_id?: string; school_id?: string; grades?: number[] }) =>
    request<{ membership_id: string; user_id: string }>("/console/roles", { method: "POST", body: JSON.stringify(body) }),
  consoleRevoke: (membershipId: string) => request<{ ok: boolean }>(`/console/roles/${membershipId}`, { method: "DELETE" }),

  // — F2 · Espace super admin —
  superSubjects: () => request<{ subjects: SuperSubject[] }>("/super/subjects"),
  superSubjectVisibility: (code: string, hidden: boolean) =>
    request<{ code: string; hidden: boolean }>(`/super/subjects/${code}/visibility`, { method: "POST", body: JSON.stringify({ hidden }) }),
  superSchools: (subject = "MATH") => request<{ subject: string; schools: SuperSchool[] }>(`/super/schools?subject=${subject}`),
  superClassrooms: (schoolId: string, subject?: string) =>
    request<{ school: { id: string; name: string }; classrooms: SuperClassroom[] }>(`/super/schools/${schoolId}/classrooms${subject ? `?subject=${subject}` : ""}`),
  superAddSubject: (body: { code: string; name_en: string; name_ar: string }) =>
    request<SuperSubject>("/super/subjects", { method: "POST", body: JSON.stringify(body) }),
  questionSubjects: () => request<{ subjects: SuperSubject[]; ai_available: boolean }>("/atlas/questions/subjects"),
  questionCoverage: (subject: string) => request<QuestionCoverage>(`/atlas/questions?subject=${subject}`),
  questionCreate: (body: QuestionDraft & { competency_id: string }) =>
    request<{ item_id: string; status: string }>("/atlas/questions", { method: "POST", body: JSON.stringify(body) }),
  questionPropose: (competency_id: string, n = 3) =>
    request<{ item_ids: string[]; n: number }>("/atlas/questions/propose", { method: "POST", body: JSON.stringify({ competency_id, n }) }),
  aiState: () => request<AIState>("/super/ai"),
  aiSetKey: (body: { provider: string; api_key: string; model?: string }) =>
    request<AIState>("/super/ai", { method: "PUT", body: JSON.stringify(body) }),
  aiCheck: () => request<AIState>("/super/ai/check", { method: "POST" }),
  aiDelete: () => request<AIState>("/super/ai", { method: "DELETE" }),
  aiUsage: (days = 30) => request<AIUsage>(`/super/ai/usage?days=${days}`),
  importCaps: () => request<ImportCaps>("/super/imports/capabilities"),
  imports: () => request<{ imports: CurriculumImportRow[] }>("/super/imports"),
  importFile: (body: { subject: string; filename: string; content_b64: string }) =>
    request<CurriculumImportView>("/super/imports", { method: "POST", body: JSON.stringify(body) }),
  importDocument: (body: { subject: string; filename: string; content_b64: string }) =>
    request<CurriculumImportView>("/super/imports/ai", { method: "POST", body: JSON.stringify(body) }),
  importGet: (id: string) => request<CurriculumImportView>(`/super/imports/${id}`),
  importSave: (id: string, payload: ImportPayload) =>
    request<CurriculumImportView>(`/super/imports/${id}`, { method: "PUT", body: JSON.stringify({ payload }) }),
  importPublish: (id: string) => request<CurriculumImportView>(`/super/imports/${id}/publish`, { method: "POST" }),
  importDiscard: (id: string) => request<CurriculumImportView>(`/super/imports/${id}/discard`, { method: "POST" }),
  consoleClassroomSubject: (id: string, subject: string) =>
    request<ConsoleSchool>(`/console/classrooms/${id}`, { method: "PATCH", body: JSON.stringify({ subject }) }),
  superContext: (classroomId: string, studentId?: string) =>
    request<SuperContext>(`/super/context?classroom_id=${classroomId}${studentId ? `&student_id=${studentId}` : ""}`),

  // — Session élève —
  startSession: (student_id: string, subject?: string) =>
    request<{ session_id: string; status: string }>("/sessions", {
      method: "POST",
      body: JSON.stringify(subject ? { student_id, subject } : { student_id }),
    }),

  sessionStatus: (sessionId: string) => request<{ completed: boolean; stop_reason: string | null }>(`/sessions/${sessionId}/status`),
  nextItem: (sessionId: string) => request<NextItem>(`/sessions/${sessionId}/next-item`),

  submitResponse: (sessionId: string, item_id: string, selected: string, lang: string) =>
    request<NextItem>(`/sessions/${sessionId}/responses`, {
      method: "POST",
      body: JSON.stringify({ item_id, selected, lang }),
    }),
};

// F2 · Espace super admin
export interface SuperSubject { code: string; name_en: string; name_ar: string; n_skills: number; hidden?: boolean }
export interface SuperSchool {
  id: string; name: string; country: string | null;
  organization: { id: string; name: string } | null;
  n_classes: number; n_students: number; grades: number[];
}
export interface SuperClassroom { id: string; name: string; grade: number | null; subject: string; n_students: number; last_checkin_at: string | null }
export interface SuperContext {
  classroom: { id: string; name: string; grade: number | null };
  school: { id: string; name: string };
  organization: { id: string; name: string } | null;
  subject: { code: string; name_en: string; name_ar: string };
  student: { id: string; display_name: string | null } | null;
}

// F2b · Console d'administration des comptes
export interface ConsolePersonRef { id: string; short_id: string; email: string; is_active: boolean; managed_by_directory: boolean }
export interface ConsoleMembership {
  id: string; role: string; grades: number[]; revocable: boolean;
  school: { id: string; name: string } | null; organization: { id: string; name: string } | null;
  person: ConsolePersonRef | null;
}
export interface ConsoleHistory { id: string; action: string; created_at: string | null }
export interface ConsoleSearch {
  organizations: { id: string; short_id: string; name: string; domain: string | null; stage: string | null; n_schools: number }[];
  schools: { id: string; short_id: string; name: string; organization: string | null }[];
  people: { id: string; short_id: string; email: string; is_active: boolean; roles: string[] }[];
}
export interface ConsoleOrg {
  id: string; short_id: string; name: string; org_type: string | null; structure: "single" | "multi";
  domain: string | null; sso_providers: string[]; seats: number | null; seats_used: number; over_capacity: boolean;
  stage: string | null; plan_label: string | null; pilot_start: string | null; pilot_end: string | null;
  support_contact: string | null; notes: string | null; admins: ConsoleMembership[];
  schools: { id: string; short_id: string; name: string; country: string | null; n_students: number }[];
  history: ConsoleHistory[];
}
export interface ConsoleSchool {
  id: string; short_id: string; name: string; country: string | null;
  organization: { id: string; short_id: string; name: string; individual?: boolean } | null;
  n_students: number; n_teachers: number; classes: { id: string; name: string; grade: number | null; subject: string }[];
  subjects: { code: string; name_en: string; name_ar: string }[];
  staff: ConsoleMembership[]; teachers: ConsolePersonRef[];
  family_mail_enabled: boolean; ai_import_enabled: boolean; history: ConsoleHistory[];
}
export interface ConsolePerson extends ConsolePersonRef {
  deleted: boolean; created_at: string | null; memberships: ConsoleMembership[];
  classes: { id: string; name: string; grade: number | null; school: string | null }[];
  student: { id: string; school: string | null } | null; history: ConsoleHistory[];
  // K1 : identités de connexion rattachées et sessions ouvertes.
  identities: { id: string; provider: string; email: string | null; created_at: string | null; last_login_at: string | null }[];
  active_sessions: number;
}

export type EmailProof =
  | { token: string; sid?: string; created: boolean; needs_signup?: undefined }
  | { needs_signup: true; ticket: string; email: string };

/** Motif machine d'un refus (`detail.reason`) : lu par les écrans du lien par e-mail. */
export function reasonOf(e: unknown): string | null {
  return e instanceof ApiError ? e.reason : null;
}

export interface SignupConfig {
  open: boolean; terms_version: string; providers: string[]; email_link: boolean; dev: boolean; plan: Plan;
}

// K0 : mesure des appels à l'IA (super admin). Coûts estimés en dollars, jamais de contenu.
export type AIUsageBucket = {
  calls: number; ok: number; failed: number; input_tokens: number; output_tokens: number;
  cache_read_tokens: number; cache_write_tokens: number; with_attachment: number;
  cost_usd: number | null; unpriced_calls: number; counted_calls: number; avg_duration_ms: number | null;
  avg_cost_usd: number | null; avg_input_tokens: number | null; avg_output_tokens: number | null;
};
export type AIUsage = {
  days: number; since: string; first_call_at: string | null; total: AIUsageBucket;
  by_status: Record<string, number>; teachers: number; priced_models: string[];
  by_action: (AIUsageBucket & { action: string })[];
  by_model: (AIUsageBucket & { model: string })[];
  by_school: (AIUsageBucket & { id: string | null; label: string | null })[];
  by_user: (AIUsageBucket & { id: string | null; label: string | null })[];
};

// Clé d'IA saisie par le super admin
export interface AIState {
  providers: string[]; default_model: string; env_key_present: boolean; active_source: "ui" | "env" | null;
  key: null | {
    provider: string; hint: string; status: "unverified" | "valid" | "invalid"; model: string | null;
    last_error: string | null; readable: boolean; last_checked_at: string | null; updated_at: string | null;
  };
}

// F6 · Questions hors maths
export interface QuestionSkill {
  id: string; code: string; label_en: string; label_ar: string; grade: number;
  active: number; in_review: number; quarantined: number;
}
export interface QuestionCoverage { subject: { code: string; name_en: string; name_ar: string }; ai_available: boolean; skills: QuestionSkill[] }
export interface QuestionDraft {
  answer_format: "MCQ" | "NUMERIC" | "SHORT"; stem_en: string; stem_ar: string | null;
  options: string[]; options_ar: string[]; answer: string;
}

// F5 · Import de programmes
export interface ImportCaps { ai_available: boolean; ai_model: string | null; file_types: string[]; document_types: string[] }
export interface ImportSkill { code: string; label_en: string; label_ar: string; grade: number | null; description: string | null; difficulty_prior: number | null }
export interface ImportEdge { source: string; target: string; type: string; strength: number | null }
export interface ImportItem {
  competency: string; answer_format: string; stem_en: string; stem_ar: string | null;
  options: string[]; options_ar: string[]; answer: string;
}
export interface ImportPayload { competencies: ImportSkill[]; prerequisites: ImportEdge[]; items: ImportItem[] }
export interface ImportIssue { level: "error" | "warning"; where: string; code: string; params: Record<string, string | number>; message: string }
export interface CurriculumImportRow {
  id: string; subject: { code: string; name_en: string; name_ar: string }; source: "file" | "ai"; filename: string;
  status: "draft" | "published" | "discarded"; ai_model: string | null; created_at: string | null; published_at: string | null;
  counts: { competencies: number; prerequisites: number; items: number };
  summary: { competencies: number; prerequisites: number; items: number } | null;
  n_errors: number; n_warnings: number; can_publish: boolean;
}
export interface CurriculumImportView extends CurriculumImportRow { payload: ImportPayload; issues: ImportIssue[] }

// F3 · Devoirs maison
export interface HomeworkSkill { id: string; code: string; label_en: string; label_ar: string }
export interface HomeworkSummary {
  id: string; classroom_id: string; competencies: HomeworkSkill[]; n_questions: number; due_on: string;
  note: string | null; targeted: boolean; created_at: string | null; cancelled: boolean;
  reminded_at?: string | null;
  n_assigned: number; n_done: number; n_started: number; answered: number; correct: number;
}
export type HomeworkStatus = "not_started" | "in_progress" | "done";
export interface HomeworkDetail extends HomeworkSummary {
  students: { student_id: string; display_name: string | null; status: HomeworkStatus; answered: number; correct: number }[];
}
export interface MyHomework {
  id: string; classroom: string | null; competencies: HomeworkSkill[]; n_questions: number; due_on: string;
  note: string | null; status: HomeworkStatus; answered: number; session_id: string | null;
  reminded?: boolean;
}

// Banques de matières (2026-12-13)
export interface BankSummary {
  total: number; by_status: Record<string, number>; ai_ok: number; ai_fix: number; ai_pending: number;
  arabic_provisional: number; arabic_validated: number;
}
export interface BankRow extends BankSummary { code: string; name_en: string; name_ar: string; n_competencies: number; n_questions: number }
export interface BankCurriculumRef { grade: number; term: number | null; title: string | null; origin: string; ref: string; kind: string }
export interface BankCompetency extends BankSummary {
  code: string; grade: number; domain: string; term: number | null; label_en: string; label_ar: string; loaded: boolean;
  curriculum: Record<string, BankCurriculumRef[]>;
}
export interface BankDetail {
  code: string; subject: { code: string; name_en: string; name_ar: string }; competencies: BankCompetency[];
  to_fix: { id: string; key: string; status: string; stem_en: string; answer_en: string; stem_ar: string | null; issues: string[] }[];
  summary: BankSummary; ai_available: boolean; can_seed: boolean; expert_review?: boolean; hidden?: boolean;
}

// Retours de test · lot E
export type SupportKind = "add_class" | "seats" | "document" | "contact" | "school";
export interface SupportRequest {
  id: string; kind: SupportKind; message: string; status: "open" | "done"; created_at: string | null;
  created_by: string | null; resolved_at: string | null; resolution_note: string | null; school_id: string | null;
  organization_id?: string; organization_name?: string | null; school_name?: string | null;
}
export interface ItPeople {
  school_id: string; school_name: string;
  students: { student_id: string; display_name: string | null; code: string | null; classes: string[]; last_active: string | null; has_account: boolean }[];
  teachers: { user_id: string; email: string; classes: string[]; last_active: string | null }[];
}
export type ItemFlagReason = "wrong_answer_key" | "several_correct" | "unclear_wording" | "arabic" | "other";
