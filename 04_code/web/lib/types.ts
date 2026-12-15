// Types alignés sur les payloads FastAPI (src/api/app.py + views_service.py).

export interface Me {
  user_id: string;
  email: string | null;
  display_name?: string | null;
  roles: string[];
  schools: { id: string; name: string }[];
  classrooms: { id: string; name: string; school_id: string; grade?: number | null; subject?: string; measurable?: boolean }[];
  // Refonte A1 : organisations lues (group_admin) ou administrées (it_admin) ;
  // couples (école, niveau) d'un dept_lead.
  organizations: { id: string; name: string }[];
  department_scopes: { school_id: string; grade: number }[];
  child_student_ids: string[];
  own_student_id: string | null;
  // Niveau de la classe principale de l'élève (variante d'écran par âge) ; null sinon.
  own_grade?: number | null;
  own_measurable?: boolean;
  /** K4 : élève à carte d'un enseignant individuel, et le nom de son groupe. */
  own_card?: boolean;
  own_group?: string | null;
  // K2 : offre et ses limites, espace personnel d'un enseignant individuel, installation à faire.
  plan?: Plan | null;
  individual?: boolean;
  needs_setup?: boolean;
  first_name?: string | null;
  lang?: "en" | "ar" | null;
  /** K11 : l'école de cet enseignant individuel a rejoint Atlas ; `seen` après « Later ». */
  school_offer?: { organization: string; seen: boolean } | null;
}

export interface Plan {
  code: "atlas_one" | "school"; name: string; max_groups: number | null; max_students: number | null;
  ai_credits_month: number; ai_pass_buyer: "teacher" | "school_admin";
}

// Refonte phase B — plan de la semaine, check-ins, preuves, leçons (écrans E1–E6, S1–S3).
export interface CompRef {
  competency_id: string;
  code: string;
  label_en: string;
  label_ar: string;
  curriculum_mark?: CurriculumMark | null;
}
// Repère de programme (pays de l'école, classe, trimestre) — indicatif, affichage seulement
export interface CurriculumMark {
  country: string; programme_en: string; programme_ar: string; grade: number; term: number | null;
  indicative: boolean; this_term?: boolean; current_term?: number;
}
export type CellState = "mastered" | "progress" | "estimated" | "unmeasured";

export interface LessonStep {
  kind: "warmup" | "model" | "guided" | "exit";
  minutes: number;
  body_en: string;
  body_ar?: string | null;
  items?: unknown[];
}
export interface LessonSummary {
  id: string;
  key: string;
  competency_id: string;
  title_en: string;
  title_ar: string | null;
  duration_min: number;
  status: "draft" | "linguist_validated" | "active";
  origin: "atlas" | "school";
  version: number;
  arabic_complete: boolean;
  competency?: { code: string; label_en: string; label_ar: string };
}
export interface Lesson extends LessonSummary {
  steps: LessonStep[];
}
export interface LessonCoverage {
  competency_id: string;
  code: string;
  label_en: string;
  label_ar: string;
  grade: number;
  unlocks: number;
  lessons: LessonSummary[];
  best_status: string | null;
}

export interface PlanMember {
  student_id: string;
  external_ref: string | null;
  /** Prénom venu de l'IdP de l'école, sinon le code (G0, Q26). */
  display_name: string | null;
  source: "atlas" | "teacher_added";
  removed_by_teacher: boolean;
  observed_error: string | null;
  root: { state: CellState; elo: number | null; confidence: number | null };
}
export interface PlanAction {
  id: string;
  plan_id: string;
  kind: "reteach" | "recheck";
  rank: number;
  status: "proposed" | "done" | "dismissed";
  confidence: "measured" | "partly_estimated";
  root_cause: CompRef;
  blocked: CompRef;
  because_en: string;
  because_ar: string;
  lesson_id: string | null;
  lesson: LessonSummary | null;
  n_members: number;
  done_at: string | null;
  dismissed_at: string | null;
  members?: PlanMember[];
}
export interface WeeklyPlan {
  id: string;
  classroom_id: string;
  week_start: string;
  status: "active" | "superseded";
  generated_at: string | null;
  source_checkin_id: string | null;
  actions: PlanAction[];
}

export interface CheckInInfo {
  id: string;
  classroom_id: string;
  kind: "full" | "targeted";
  status: "scheduled" | "open" | "closed";
  n_competencies: number;
  competency_ids: string[] | null;
  n_members: number | null;
  plan_action_id: string | null;
  opened_at: string | null;
  closed_at: string | null;
  code?: string;
}
export interface CheckInProgress {
  checkin_id: string;
  kind: "full" | "targeted";
  status: "scheduled" | "open" | "closed";
  counts: { expected: number; joined: number; in_progress: number; finished: number; absent: number;
            took_part?: number; needed_for_plan?: number };
  tiles: { state: "absent" | "in_progress" | "finished"; n_answered: number }[];
  enough_for_plan?: boolean;
  has_plan?: boolean;
}
export interface CheckInClosed {
  checkin_id: string;
  already_closed: boolean;
  closed_sessions: number;
  plan_id: string | null;
  plan_kept?: boolean;
  proof: { action_id: string; unlocked: number; unchanged: number; not_rechecked: number } | null;
  progress: CheckInProgress;
}

export interface ProofRow {
  student_id: string;
  external_ref: string | null;
  display_name: string | null;
  competency_code: string | null;
  before: { elo: number; confidence: number; measured: boolean };
  after: { elo: number; confidence: number; measured: boolean; ci_low: number; ci_high: number } | null;
  outcome: "unlocked" | "unchanged" | "not_rechecked";
  suggestion: { kind: "upstream_cause" | "practise_again" | "add_to_next_recheck"; competency?: CompRef | null } | null;
}
export interface ProofCardData {
  action_id: string;
  status: string;
  done_at: string | null;
  root_cause: CompRef | null;
  recheck: CheckInInfo | null;
  computed: boolean;
  header: { unlocked: number; rechecked: number; not_rechecked: number; interval_note: string };
  students: ProofRow[];
  loop_closed: boolean;
}
export interface ClassroomProofs {
  classroom_id: string;
  loops_closed: number;
  proofs: ProofCardData[];
}
export interface ClassMatrix {
  classroom_id: string;
  competencies: { code: string; label_en: string; label_ar: string; grade: number | null; domain?: string | null; curriculum_mark?: CurriculumMark | null }[];
  students: {
    student_id: string;
    external_ref: string;
    display_name: string;
    cells: Record<string, { state: CellState; elo: number | null; confidence: number | null }>;
    n_mastered: number;
  }[];
}
export interface UnlockHistory {
  student_id: string;
  unlocks: { competency_code: string | null; label_en: string | null; label_ar: string | null; before_elo: number; after_elo: number | null; unlocked_at: string | null }[];
}

// Réglages du message hebdomadaire par école (B6, écran I1).
export interface SchoolMailSettings {
  id: string;
  name: string;
  organization_id: string | null;
  country: string | null;
  plan_mail_weekday: number | null;
  plan_mail_hour: number | null;
  timezone: string | null;
  family_mail_enabled?: boolean; // D4 : message famille mensuel (opt-in)
  ai_import_enabled?: boolean; // G5 (Q24) : import IA des documents de l'école, désactivé par défaut
  effective: { weekday: number; hour: number; timezone: string };
}

// File de revue de la banque (refonte A4, écran O2) — /ops/review.
export type ReviewSource = "flag" | "validation" | "school" | "import" | "new" | "arabic";
export type ReviewAction =
  | "approve" | "promote_school" | "quarantine" | "reject" | "resolve_flag" | "quarantine_template"
  | "activate" | "rehabilitate" | "regenerate";

export interface ReviewEntry {
  item_id: string;
  competency_id: string;
  competency_code: string | null;
  options_en?: string[];
  competency_label_en?: string | null;
  competency_label_ar?: string | null;
  status: string;
  origin: "atlas_template" | "school";
  version: number;
  template_key: string | null;
  template: string | null;
  owner_school_id: string | null;
  stem_en: string | null;
  stem_ar: string | null;
  ar_validated: boolean;
  n_responses: number;
  sources: ReviewSource[];
  open_flags: number;
  flag_reasons: string[];
  flag_schools: number;
  validation_errors: string[];
  created_at: string | null;
  actions: ReviewAction[];
}

export interface ReviewGroup {
  template: string | null;
  competency_code: string | null;
  items: ReviewEntry[];
  n_items: number;
  n_active: number;
  open_flags: number;
  sources: ReviewSource[];
}

export interface ReviewQueue {
  source: ReviewSource | "all";
  counts: Record<ReviewSource | "all", number>;
  groups: ReviewGroup[];
  n_items: number;
}

export interface ReviewFlag {
  id: string;
  reason: string;
  comment: string | null;
  status: "open" | "accepted" | "rejected";
  school_id: string | null;
  created_at: string | null;
}

export interface ReviewDetail extends ReviewEntry {
  content_en: { stem?: string; options?: string[]; answer?: string; [k: string]: unknown };
  content_ar: { stem?: string; options?: string[]; answer?: string; [k: string]: unknown } | null;
  difficulty_prior: number;
  difficulty_elo: number;
  calibration_reset_at: string | null;
  provenance: Record<string, unknown>;
  flags: ReviewFlag[];
  versions: { item_id: string; version: number; status: string; deleted: boolean; n_responses: number }[];
  lifecycle: string[];
}

// Attribution d'un rôle hors roster (dept_lead, group_admin) — /admin/roles.
export interface RoleGrant {
  membership_id: string;
  user_id: string;
  email: string;
  role: "dept_lead" | "group_admin";
  organization_id: string | null;
  school_id: string | null;
  school_name: string | null;
  grades: number[];
  source: "roster" | "manual";
}

// B4 : payload `standard` ADDITIF — présent UNIQUEMENT si la vue curriculaire du
// tenant ≠ ATLAS (contrat de non-régression : jamais de champ en vue neutre).
export interface StandardRef {
  framework: string;
  code: string;
  // display_code = code affichable (CCSS/UK) ou null (MoE UAE n'a pas de code officiel :
  // on affiche le label, jamais la clé technique NUM_OPS.{band}).
  display_code: string | null;
  label_en: string;
  label_ar: string;
  alignment_type: string;
  wording_en: string;
  wording_ar: string;
}

export interface ClassGap {
  curriculum_mark?: CurriculumMark | null;
  root_cause: string;
  label: string;
  root_cause_label_en: string;
  root_cause_label_ar: string;
  gap_label_en: string;
  gap_label_ar: string;
  is_self: boolean;
  student_count: number;
  diagnosis: string;
  standard?: StandardRef | null;
  standards?: StandardRef[];
  // retours test 2026-12 (H2/H3) : même calcul que le plan
  live_count?: number;
  in_plan?: boolean;
  plan_action_id?: string | null;
  not_in_plan_reason?: "plan_full" | "new_since_plan" | "no_plan" | null;
}

export interface StudentRow {
  student_id: string;
  external_ref: string;
  display_name: string;
  mean_ability: number | null;
  n_measured: number;
  n_gaps: number;
}

export interface Restitution {
  ability: number | null;
  confidence: number;
  percentile: number | null;
  level: string | null;
  is_range: boolean;
  percentile_range: [number, number] | null;
  measured: boolean;
}

export interface CompetencyMastery {
  code: string;
  label_en: string;
  label_ar: string;
  grade: number | null;
  strand: string;
  ability_elo: number;
  confidence: number;
  n_direct: number;
  measured: boolean;
  mastered: boolean;
  standard?: StandardRef | null;
  standards?: StandardRef[];
}

export interface Diagnosis {
  gap: string;
  gap_label: string;
  gap_label_ar: string;
  root_cause: string;
  root_cause_label: string;
  root_cause_label_ar: string;
  is_self: boolean;
  chain: string[];
  chain_labels: string[];
  chain_labels_ar: string[];
  explanation: string;
}

export interface StudentProfile {
  classrooms?: { id: string; name: string; subject: string }[];
  subject?: string;
  subjects?: { code: string; name_en: string; name_ar: string }[];
  student_id: string;
  external_ref: string;
  display_name: string;
  restitution: Restitution;
  competencies: CompetencyMastery[];
  diagnoses: Diagnosis[];
  n_measured: number;
  n_gaps: number;
}

export interface HomeActivity {
  item_id: string;
  answer_format: "MCQ" | "NUMERIC" | "SHORT";
  example_en: string | null;
  example_ar: string | null;
}

export interface NextStep {
  competency_code: string;
  skill_label_en: string;
  skill_label_ar: string;
  is_self: boolean;
  gap_label_en: string;
  gap_label_ar: string;
  minutes: number;
  activity: HomeActivity | null;
}

export interface Trajectory {
  subject?: string;
  subjects?: { code: string; name_en: string; name_ar: string }[];
  student_id: string;
  restitution: Restitution;
  n_mastered: number; // mesuré seulement (invariant 3)
  n_mastered_estimated?: number; // poussé au-dessus du seuil par le graphe, jamais vérifié
  mastered: { label_en: string; label_ar: string; measured?: boolean }[];
  closing_gaps: {
    label_en: string;
    label_ar: string;
    ability_elo: number;
    confidence: number;
    progress: number;
  }[];
  next_step: NextStep | null;
}

export interface EmergingGap {
  root_cause: string;
  root_cause_label_en: string;
  root_cause_label_ar: string;
  gap_label_en: string;
  gap_label_ar: string;
  is_self: boolean;
  student_count: number;
  standard?: StandardRef | null;
  standards?: StandardRef[];
}

export interface ClassDigest {
  classroom_id: string;
  window_days: number;
  since: string;
  n_students: number;
  n_active_students: number;
  n_responses: number;
  emerging_gaps: EmergingGap[];
  top_priority: ClassGap | null;
}

export interface SchoolOverview {
  subject?: string;
  subjects?: { code: string; name_en: string; name_ar: string }[];
  school_id: string;
  n_students: number;
  competencies: {
    code: string;
    label: string;
    label_ar?: string;
    grade?: number | null;
    mean_ability: number;
    mastery_rate: number; // part des élèves MESURÉS qui la maîtrisent (invariant 3)
    measured?: boolean;
    n_measured: number;
    n_estimated?: number; // élèves seulement estimés sur cette compétence, non comptés
  }[];
  // Refonte D2 (invariant 4) : plus de résultat par classe, seulement l'effectif et le niveau.
  classes: {
    classroom_id: string;
    name: string;
    grade: number | null;
    n_students: number;
  }[];
}

export interface ArCoverage {
  total_items: number;
  with_ar: number;
  ar_validated: number;
  active: number;
  math_preserved: number;
  pct_validated: number;
}

export interface ArItem {
  item_id: string;
  competency_id: string;
  status: string;
  answer_format: "MCQ" | "NUMERIC" | "SHORT";
  content_en: { stem?: string; options?: string[]; [k: string]: unknown };
  content_ar: { stem?: string; options?: string[]; [k: string]: unknown } | null;
  ar_validated: boolean;
  math_preserved: boolean;
}

// Item de la file du back-office linguiste (persona dédié). Comme ArItem, plus le flag
// de fidélité math persisté (ar_math_broken) et la provenance utile à la revue.
export interface LinguistItem {
  item_id: string;
  competency_id: string;
  status: string;
  answer_format: "MCQ" | "NUMERIC" | "SHORT";
  content_en: { stem?: string; options?: string[]; answer?: string; [k: string]: unknown };
  content_ar: { stem?: string; options?: string[]; answer?: string; [k: string]: unknown } | null;
  ar_validated: boolean;
  ar_math_broken: boolean;
  math_preserved: boolean;
  // Refonte O4 : gabarit d'origine et contrôles automatiques détaillés.
  template_key?: string | null;
  checks?: { key: LinguistCheckKey; ok: boolean | null; blocking: boolean; detail: string | null }[];
  provenance: {
    ar_proposed_by?: string;
    ar_validated_by?: string;
    ar_math_broken?: boolean;
    flag_reason?: string;
    flagged_by?: string;
  };
}

export type LinguistCheckKey = "numbers" | "stem_numbers" | "mcq_structure" | "latin_tokens" | "glyphs" | "glossary";
export interface GlossaryTerm {
  en: string;
  ar: string;
  ar_forms: string[];
}

export interface LinguistQueue {
  items: LinguistItem[];
  remaining: number;
  total?: number;
  coverage: ArCoverage;
}

export interface TutorExplanation {
  available: boolean;
  competency_code?: string;
  is_self?: boolean;
  headline_en?: string;
  headline_ar?: string;
  steps?: { from_code: string; to_code: string; reason_en: string; reason_ar: string }[];
  why_en?: string;
  why_ar?: string;
}

export interface ProofSurfaces {
  school_id: string;
  cohort: {
    window_days: number;
    before: number | null;
    after: number | null;
    n_before: number;
    n_after: number;
    delta: number | null;
  };
  gains: {
    competency_code: string;
    label_en: string;
    label_ar: string;
    before: number;
    after: number;
    delta: number;
    n_before: number;
    n_after: number;
  }[];
  trajectory: { level: string; n_students: number }[];
  n_students_measured: number;
  n_mastered_skills: number;
  n_measured_skills: number;
  // B5 (D-B5) : section ADDITIVE du rapport — absente en vue ATLAS.
  curriculum_coverage?: CurriculumCoverage;
}

// « k/n compétences alignées sur S maîtrisées » ; covered = toutes les EXACT
// maîtrisées (rapport école UNIQUEMENT, jamais au niveau élève — règle B5).
export interface CurriculumCoverage {
  framework: string;
  // MoE UAE : pas de notion de « couvert » (aucun mapping EXACT) → shows_covered=false,
  // le rapport n'affiche pas de colonne verdict (une colonne toujours fausse = bug déguisé).
  shows_covered: boolean;
  coverage_threshold: number;
  standards: {
    code: string;
    display_code: string | null;
    label: string;
    label_ar: string;
    mastered_count: number;
    total: number;
    covered: boolean | null;
  }[];
}

export interface CurriculumSettings {
  organization: { id: string; name: string };
  curriculum_view: string;            // ce que les écoles voient (un framework dépublié → "ATLAS")
  configured_view?: string;           // refonte C2 : le choix enregistré, même non publié
  configured_status?: string | null;  // draft | published
  available_frameworks: string[];
  // Refonte C1 : les frameworks viennent de la table (noms EN/AR) ; ATLAS = vue neutre.
  frameworks?: { key: string; name_en: string; name_ar: string; country?: string | null }[];
}

export interface RemediationPreview {
  available: boolean;
  competency_code: string;
  competency_id?: string;
  competency_label_en?: string;
  competency_label_ar?: string;
  item_id?: string;
  answer_format?: "MCQ" | "NUMERIC" | "SHORT";
  content?: { stem?: string; options?: string[]; [k: string]: unknown };
}

/** Phase I : figure d'une question — image déposée (asset_id) ou SVG généré par le code. */
export interface ItemFigure { asset_id?: string; svg?: string; alt?: string }
export interface ItemContent {
  stem?: string;
  options?: string[];
  figure?: ItemFigure | null;
  option_figures?: (ItemFigure | null)[] | null;
  [k: string]: unknown;
}

export interface NextItem {
  done: boolean;
  reason?: string;
  session_id?: string;
  competency_id?: string;
  item_id?: string;
  answer_format?: "MCQ" | "NUMERIC" | "SHORT";
  content_en?: ItemContent | null;
  content_ar?: ItemContent | null;
  was_correct?: boolean; // présent seulement après soumission d'une réponse
  position?: number;      // H9 : rang de la question servie
  max_items?: number;     // H9 : maximum annoncé (15 en check-in, nombre demandé en devoir)
  fixed_length?: boolean; // devoir : longueur exacte
}

// Refonte C2/C3 — curriculums dynamiques (écran O3, super admin).
export interface CurriculumFrameworkRow {
  id: string;
  key: string;
  name_en: string;
  name_ar: string;
  country: string | null;
  status: "draft" | "published";
  imported_at: string | null;
  published_at: string | null;
  source_note: string | null;
  n_standards: number;
  n_organizations: number;
}
export type AlignmentType = "EXACT" | "PARTIAL" | "BROADER" | "PREREQ" | "ENRICH";
export type MappingConfidence = "H" | "M" | "L";
export interface CurriculumMappingRow {
  competency_id: string;
  competency_code: string | null;
  competency_label_en: string | null;
  competency_label_ar: string | null;
  competency_grade: number | null;
  alignment_type: AlignmentType;
  confidence: MappingConfidence;
  enrich_kind: "grade" | "requirement" | null;
  note: string | null;
  suggested: boolean;
  reviewed_by: string | null;
  reviewed_at: string | null;
  weight_version: number;
  preview_en: string;
  preview_ar: string;
}
export type StandardState = "reviewed" | "suggested" | "unmapped";
export interface CurriculumStandardRow {
  id: string;
  code: string;
  label_en: string;
  label_ar: string;
  grade_hint: string | null;
  state: StandardState;
  no_match: boolean;
  mappings: CurriculumMappingRow[];
}
export interface FrameworkCoverageCounts {
  standards: number;
  reviewed: number;
  suggested: number;
  unmapped: number;
  competencies_mapped: number;
  competencies_total: number;
  subjects?: string[];
}
export interface FrameworkCoverage {
  framework_id: string;
  key: string;
  status: "draft" | "published";
  counts: FrameworkCoverageCounts;
  publishable: boolean;
  standards: CurriculumStandardRow[];
}
export type CurriculumDetail = CurriculumFrameworkRow & { coverage: FrameworkCoverage };
export interface GraphNode {
  id: string;
  code: string;
  label_en: string;
  label_ar: string;
  grade: number;
  strand: string;
}

// Refonte phase D — C1 revue de département.
export interface DeptCompRef extends CompRef {
  grade: number;
}
export interface DeptRootCause {
  root_cause: DeptCompRef;
  blocked: DeptCompRef;
  counts: Record<string, number>; // classroom_id → élèves distincts bloqués
  total: number;
  pattern: "all_classes" | "concentrated" | "spread" | "single_class";
  concentrated_in: string | null;
  earlier_grade: number | null;
  measured: boolean;
}
export interface DeptAction {
  action_id: string;
  classroom_id: string;
  classroom_name: string;
  lesson: { lesson_id: string; title_en: string; title_ar: string | null } | null;
  root_cause: DeptCompRef;
  done_at: string;
  effect: { state: "measured" | "recheck_scheduled" | "not_rechecked"; unlocked: number; rechecked: number; members: number };
}
export interface DeptDecision {
  id: string;
  school_id: string;
  grade: number;
  month: string;
  text: string;
  root_cause: DeptCompRef | null;
  created_at: string | null;
}
export interface DepartmentReview {
  subject?: string;
  subjects?: { code: string; name_en: string; name_ar: string }[];
  school_id: string;
  grade: number;
  month: string;
  months: string[];
  classes: { classroom_id: string; name: string; n_students: number }[];
  n_students: number;
  skills: { measured: number; total: number };
  root_causes: DeptRootCause[];
  actions: DeptAction[];
  decisions: DeptDecision[];
  previous_decision:
    | (DeptDecision & { effect: { blocked_then: number; blocked_now: number; unlocked: number; rechecked: number } | null })
    | null;
  concentration_share: number;
}

// Refonte phase D — D1 preuves par niveau, D2 classes et licences (usage seulement).
// Q18 : usage en MAU (30 jours) / QAU (90 jours).
export interface ActiveCount {
  mau: number;
  qau: number;
  total: number;
}
export interface SchoolEvidenceGrade {
  grade: number;
  classes_total: number;
  classes_active: number;
  classes_active_quarter: number;
  n_students: number;
  skills_measured: number;
  skills_total: number;
  unlocks: number;
  rechecked: number;
  common_cause: DeptCompRef | null;
  common_cause_recent?: boolean;
}
export interface SchoolEvidence {
  subject?: string;
  subjects?: { code: string; name_en: string; name_ar: string }[];
  school_id: string;
  school_name?: string | null;
  organization_id?: string | null;
  window: { since: string; until: string };
  teachers: ActiveCount;
  students: ActiveCount;
  loops_closed: number;
  unlocks: number;
  rechecked: number;
  grades: SchoolEvidenceGrade[];
}
export interface EvidencePack extends SchoolEvidence {
  school_name: string | null;
  generated_at: string;
  growth: {
    grade: number;
    competency: DeptCompRef;
    n_measured: number;
    n_estimated: number;
    mastery_rate: number;
    range: [number, number];
  }[];
  lessons: {
    grade: number;
    root_cause: DeptCompRef;
    lesson: { title_en: string; title_ar: string | null } | null;
    taught: number;
    unlocked: number;
    rechecked: number;
  }[];
  decisions: DeptDecision[];
  coverage: { grade: number; measured: number; estimated_only: number; not_measured: number }[];
  notice: string;
}
export type ClassUsageStatus = "active_month" | "active_quarter" | "inactive" | "teacher_invited" | "not_started" | "no_measure";
export interface ClassesUsage {
  school_id: string;
  licence: {
    n_schools?: number; school_used?: number; organization?: string | null;
    seats: number | null;
    used: number;
    over_by: number;
    over: boolean;
    stage: string | null;
    plan_label: string | null;
    pilot_start: string | null;
    pilot_end: string | null;
    curriculum: { key: string; name_en: string; name_ar: string } | null;
  };
  classes: {
    classroom_id: string;
    name: string;
    grade: number | null;
    n_students: number;
    roster: "synced" | "manual";
    status: ClassUsageStatus;
    last_checkin_at: string | null;
  }[];
  counts: Partial<Record<ClassUsageStatus, number>>;
  activity: { teachers: ActiveCount; students: ActiveCount };
  windows: { month_days: number; quarter_days: number };
}

// Refonte phase D — G1 vue multi-écoles (agrégats par école, comparaison sur le graphe).
export interface OrganizationOverview {
  subject?: string;
  subjects?: { code: string; name_en: string; name_ar: string }[];
  organization_id: string;
  name: string | null;
  window: { since: string; until: string } | null;
  schools: {
    school_id: string;
    name: string;
    country: string | null;
    curriculum: { key: string; name_en: string; name_ar: string } | null;
    grades: number[];
    classes_total: number;
    classes_active: number;
    classes_active_quarter: number;
    teachers: ActiveCount;
    students: ActiveCount;
    n_students: number;
    unlocks: number;
    unlocks_per_student: number | null;
    loops_closed: number;
    root_causes: DeptCompRef[];
  }[];
  common_causes: {
    root_cause: DeptCompRef;
    school_ids: string[];
    n_schools: number;
    n_curricula: number;
    students: number;
  }[];
  totals: {
    schools: number;
    students: number;
    classes_active: number;
    classes_total: number;
    unlocks: number;
    teachers_active: ActiveCount;
    students_active: ActiveCount;
  };
}

// Refonte phase D — P1 résumé famille (sans note, sans comparaison).
export interface FamilySummary {
  subject?: string;
  subjects?: { code: string; name_en: string; name_ar: string }[];
  student_id: string;
  school_name: string | null;
  month: string;
  unlocked_this_month: (DeptCompRef & { source: "after_lesson" })[]; // Q20 : déblocages prouvés seulement
  working_on: {
    root_cause: DeptCompRef;
    shows_in: DeptCompRef | null;
    class_grade: number | null;
    expected_now: boolean;
    in_class_this_week: boolean;
    home_activity: { item_id: string; answer_format: string; example_en: string | null; example_ar: string | null; minutes: number } | null;
  } | null;
  term_unlocked: number;
  note: string;
}

// Refonte phase D — console IT (I1, I2).
export interface SsoStatus {
  providers: { key: string; issuer: string | null }[];
  stores_passwords: boolean;
  mfa: string;
}
export type RosterWarningKind =
  | "students_without_class"
  | "classes_without_grade"
  | "teachers_outside_domain"
  | "sync_blocked"
  | "sync_errors";
export interface RosterWarnings {
  warnings: {
    kind: RosterWarningKind;
    count: number;
    action: string;
    summary?: string | null;
    classes?: { classroom_id: string; name: string; school_id: string }[];
  }[];
  blocking: boolean;
  allowed_domains: string[];
  last_run: { status: string; started_at: string | null; created: number; updated: number; errors: number } | null;
}
export interface DataGovernance {
  organization: { id: string; name: string };
  hosting_region: { en: string; ar: string };
  collected: string[];
  not_collected: string[];
  ai_on_student_data: string;
  audit_log: string;
  applicable_law: { country: string; en: string; ar: string }[];
  retention: {
    days_after_leaving: number;
    max_days: number;
    legal_hold_students: number;
    legal_hold_schools: { school_id: string; name: string }[];
  };
  documents: { key: string; status: string }[];
}
export interface AdminStudentRow {
  student_id: string;
  label: string;
  external_ref: string | null;
  first_name: string | null;
  school: string | null;
  class: string | null;
  legal_hold: boolean;
}

// Refonte phase D — O1 écoles et pilotes (super admin).
export type CriterionStatus = "not_started" | "on_track" | "at_risk" | "met";
export interface PilotCriterion {
  label: string;
  status: CriterionStatus;
}
export interface TenantRow {
  organization_id: string;
  name: string;
  domain: string | null;
  schools: { school_id: string; name: string; country: string | null }[];
  curriculum: { key: string; name_en: string; name_ar: string } | null;
  stage: string | null;
  plan_label: string | null;
  pilot: { week: number; of: number | null; ended: boolean } | null;
  n_students: number;
  seats: number | null;
  usage: { classes: ActiveCount; teachers: ActiveCount; students: ActiveCount };
  n_criteria: number;
}
export interface TenantPilot {
  organization_id: string;
  name: string;
  stage: string | null;
  plan_label: string | null;
  pilot_start: string | null;
  pilot_end: string | null;
  pilot: { week: number; of: number | null; ended: boolean } | null;
  criteria: PilotCriterion[];
  indicators: {
    usage: { classes: ActiveCount; teachers: ActiveCount; students: ActiveCount };
    loops_closed: number;
    unlocks: number;
    rechecked: number;
    it_warnings: number;
    it_blocking: boolean;
    window: { since: string; until: string };
  };
  report_draft: string;
}

// Refonte phase E — items d'école (E1), builder E7, question de sortie (E2).
export type SchoolItemFormat = "MCQ" | "NUMERIC" | "SHORT";
export interface SchoolItemCheck {
  key: "required" | "numeric_format" | "answer_computed" | "mcq_options" | "mcq_answer_in_options" | "mcq_single_correct" | "arabic";
  status: "ok" | "fail" | "info";
  detail: string | null;
}
export interface SchoolItem {
  id: string;
  status: "class_use" | "human_reviewed" | "linguist_validated" | "active" | "quarantined";
  answer_format: SchoolItemFormat;
  competency: DeptCompRef | null;
  content_en: { stem: string; answer: string; options?: string[]; figure?: ItemFigure | null };
  content_ar: { stem: string; answer: string; options?: string[]; figure?: ItemFigure | null } | null;
  ar_validated: boolean;
  share_scope: "private" | "department" | "organization" | null;
  owner_school_id: string | null;
  mine: boolean;
  can_edit: boolean;
  in_measurement: boolean;
  checks: SchoolItemCheck[];
  stats: { n_responses: number; success_rate: number | null; min_responses: number; eligible_for_review: boolean };
  author_email?: string | null;
  content_editable?: boolean;
  suspect?: ItemSuspect | null;
  created_at: string | null;
}
export interface ExitQuestion {
  item_id: string;
  answer_format: SchoolItemFormat;
  content: { stem: string; options?: string[] };
  language: "en" | "ar";
  counts_in_mastery: false;
}

// Phase I, I3 : chaîne de dépôt (document → brouillon d'exercices → exercices de l'organisation)
export interface DocImportExercise {
  key: number;
  include: boolean;
  stem_en: string;
  stem_ar: string;
  options: string[];
  options_ar: string[];
  answer: string;
  answer_format: SchoolItemFormat;
  competency_code: string;
  mapping: "proposed" | "given" | "matched" | "teacher" | "unmapped" | "variants";
  source_language: string;
  page: number | null;
  figure_box: number[] | null;
  figure_alt_en: string;
  figure_alt_ar: string;
  figure: ItemFigure | null;
  duplicate_of: { kind: "item"; id: string } | { kind: "draft"; key: number } | null;
  checks: SchoolItemCheck[];
  blocking: boolean;
  publishable_reason: "missing_text" | "unmapped" | "checks" | null;
}
export interface DocImportSummary { total: number; included: number; duplicates: number; unmapped: number; blocking: number; ready: number }
export interface DocImport {
  id: string;
  school_id: string;
  subject: string;
  filename: string;
  method: "structured" | "ai" | "variants" | "connector" | "pasted";
  status: "ready" | "failed" | "published" | "discarded";
  error: string | null;
  n_published: number;
  created_at: string | null;
  published_at: string | null;
  summary: DocImportSummary;
  can_recrop: boolean;
  default_share?: "private" | "department" | "organization" | null;
  requested?: number | null;
  source_pages?: number | null;
  exercises?: DocImportExercise[];
}
export interface DocImportCaps {
  structured: boolean;
  ai: boolean;
  ai_reason: "disabled_by_it" | "no_key" | null;
  max_mb: number;
  formats: { structured: string[]; ai: string[] };
}

// Phase I, I4 : séquences de l'enseignant (hors mesures Atlas)
export interface SequenceSummary {
  id: string;
  classroom_id: string;
  title: string;
  n_items: number;
  due_on: string | null;
  note: string | null;
  targeted: boolean;
  n_assigned: number;
  n_done: number;
  n_started: number;
  pct_correct: number | null;
  status: "open" | "closed" | "cancelled";
  created_at: string | null;
  counts_in_mastery: false;
}
export interface SequenceDetail extends SequenceSummary {
  can_manage: boolean;
  students: { student_id: string; display_name: string | null; status: "done" | "in_progress" | "not_started";
    n_answered: number; n_correct: number; answers: (boolean | null)[] }[];
  items: { item_id: string; position: number; stem: string; answer_format: SchoolItemFormat | null;
    n_answers: number; pct_correct: number | null; source?: "school" | "atlas"; suspect?: ItemSuspect | null }[];
}
export interface MySequence { id: string; title: string; n_items: number; n_answered: number;
  status: "done" | "in_progress" | "not_started"; due_on: string | null; note: string | null }
export interface SequenceQuestion {
  done: boolean; sequence_id: string; title: string; total: number; n_answered?: number;
  item_id?: string; position?: number; answer_format?: SchoolItemFormat; content?: ItemContent; language?: "en" | "ar";
}
export interface StudentSequenceRecord { sequence_id: string; title: string; classroom_id: string; n_items: number;
  n_answered: number; n_correct: number; last_answer_at: string | null }

// Phase I, I5 : exercice signalé d'après les réponses des élèves (jamais modifié automatiquement)
export interface ItemSuspect {
  reason: "almost_nobody" | "best_miss_more" | "one_option_wins";
  n_answers: number;
  success_rate: number;
  option?: string;
  option_share?: number;
  rate_high?: number;
  rate_low?: number;
}

// Phase I, I6 : assistant d'exercices (conversation écrite ; demande tapée, dictée ou manuscrite)
export interface AssistantMessage { role: "teacher" | "assistant"; text: string; at: string; via?: "typed" | "dictated" | "handwritten";
  attachment?: string | null; handwriting?: boolean; n_exercises?: number }
export interface AssistantThread { id: string; school_id: string; subject: string; classroom_id: string | null;
  messages: AssistantMessage[]; n_turns: number; max_turns: number; updated_at: string | null; draft: DocImport | null }

/** K4 · Élèves à carte d'un enseignant individuel. */
export type CardState = "not_yet" | "signed_in" | "blocked" | "expired";
export interface CardStudent { id: string; name: string; login_id: string; state: CardState }
export interface CardRoster {
  group: { name: string; grade: number | null; classroom_id: string };
  cap: number; count: number; students: CardStudent[];
}
/** La carte en clair : `code` et `qr_url` sont vides si la carte est à refaire. */
export interface StudentCardData extends CardStudent { code: string | null; qr_url: string | null }
export interface CardSheet { group: { name: string; grade: number | null }; expires_on: string; cards: StudentCardData[] }

/** K6 · Crédits IA. `applies: false` : ce compte n'est pas soumis aux crédits (les autres champs manquent). */
export interface Credits {
  applies: boolean;
  total: number;
  monthly: { left: number; of: number; renews_on: string };
  pass: { left: number; next_expiry: string | null };
  low: boolean;
  prices: { assistant: number; assistant_file: number; document: number };
  pass_available: boolean;
  /** K9 : enseignant d'une école : ses crédits en plus viennent de l'école, il n'achète pas. */
  school?: boolean;
}
export interface CreditLine {
  at: string; kind: "grant" | "purchase" | "use" | "transfer_in" | "transfer_out"; action: "assistant_request" | "doc_read" | null;
  label: string | null; credits: number; failed?: boolean;
  /** K7 : commande d'un AI Pass, pour ouvrir son reçu. */
  order_id?: string | null;
}
export interface CreditHistory {
  applies: boolean; month: string; months: string[]; entries: CreditLine[]; used: number; requests: number; documents: number;
}

/** K7 · AI Pass. Montants en centièmes de dirham. */
export interface AIPassCatalog {
  eligible: boolean; open: boolean; provider: string | null; countries: string[]; country: string | null; vat_included: boolean;
  products: { code: string; credits: number; amount_minor: number; currency: string; months: number }[];
}
export interface AIPassOrder {
  id: string; status: "pending" | "paid" | "failed" | "canceled"; product: string; credits: number; amount_minor: number;
  currency: string; vat_included: boolean; receipt_no: string | null; buyer_email: string; country: string;
  created_at: string; paid_at: string | null; valid_until: string | null;
  /** K9 : commande d'école. */
  quantity?: number; method?: "card" | "invoice"; invoice_no?: string | null; invoice_to?: string | null;
  tax_no?: string | null; school_id?: string | null; school?: string;
}

/** K8 · Compte d'un enseignant individuel. */
export interface Account {
  email: string; first_name: string | null; lang: "en" | "ar" | null;
  providers: { key: "google" | "microsoft"; linked: boolean }[];
  group: string | null; subjects: number; students: number;
  plan: { name: string; max_groups: number | null; max_students: number | null; ai_credits_month: number };
}

/** K9 · Crédits IA d'une école : usage seulement, jamais un résultat d'élèves. */
export interface SchoolCreditsOverview {
  applies: boolean; school: string; teachers: number; per_teacher: number;
  month: { total: number; left: number; used: number; renews_on: string };
  pass: { left: number; next_expiry: string | null;
    lots: { bought_on: string; by: string | null; credits: number; left: number; valid_until: string; order_id: string | null }[] };
  low_teachers: number;
}
export interface TeacherCredits { user_id: string; email: string; given: number; used: number; left: number; last_use: string | null; low: boolean }
export interface SchoolPassCatalog {
  open: boolean; card: boolean; provider: string | null; vat_included: boolean; max_quantity: number; invoice_to: string;
  product: { code: string; credits: number; amount_minor: number; currency: string; months: number };
}

/** K11 · « Votre école a rejoint Atlas ». */
export interface SchoolOffer {
  available: boolean; organization?: string; schools?: { id: string; name: string }[]; group?: string | null;
  students?: number; seen?: boolean;
}

// J1 · Connecteur d'assistants
export interface ConnectorConnection { id: string; client: string; scope: string[]; created_at: string; last_used_at: string | null; teacher?: string }
export interface ConnectorState {
  teacher: boolean; individual: boolean; school_allowed: boolean; self_enabled: boolean; usable: boolean;
  schools: { id: string; name: string; allowed: boolean }[]; server_url: string; scopes: string[];
  /** J3 : l'enseignant approuve dans Atlas avant toute distribution ; `approval_forced` : son école l'impose. */
  approval: boolean; approval_forced: boolean;
  connections: ConnectorConnection[];
  assignments: ConnectorAssignment[];
}
export type ConnectorAssignmentStatus = "assigned" | "pending" | "declined" | "cancelled" | "closed";
export interface ConnectorAssignment {
  id: string; status: ConnectorAssignmentStatus; title: string; classroom_id: string; class_name: string; due_on: string | null;
  exercises: number; assistant: string; created_at: string; sequence_id: string | null;
}
export interface ConnectorAssignmentDetail extends ConnectorAssignment {
  note: string | null; changed: boolean;
  exercises_detail: { question: string; question_ar: string; answer: string; answer_format: string; options: string[]; competency_code: string }[];
}
export interface ConnectorRequest extends Omit<ConnectorState, "connections" | "assignments"> { client: string; host: string; local: boolean; scope: string[] }
export interface SchoolConnector { enabled: boolean; requires_approval: boolean; results: boolean; server_url: string; connections: ConnectorConnection[] }

// Phase M (M1) : domaines d'e-mail d'une organisation, prouvés par DNS
export interface OrgDomain {
  id: string;
  domain: string;
  verified: boolean;
  verified_at: string | null;
  method: "dns" | "super_admin" | "google_admin" | "legacy" | null;
  primary: boolean;
  txt_name: string;
  txt_value: string;
}
export interface OrgDomainList {
  organization_id: string;
  primary: string | null;
  domains: OrgDomain[];
}

// Phase M (M3) : SSO propre à l'école, branché sur le courtier Keycloak
export interface SchoolSsoConnection {
  id: string;
  protocol: "saml" | "oidc" | "ldap";
  domain: string;
  status: "draft" | "tested" | "active";
  source_url: string | null;
  client_id: string | null;
  tested_at: string | null;
  activated_at: string | null;
  last_error: string | null;
  settings?: { users_dn: string; vendor: "ad" | "other"; user_filter: string | null; affiliation_attr: string | null;
               start_tls: boolean; imported: number | null } | null;
}
export interface SchoolSsoState {
  organization_id: string;
  available: boolean;
  sp: {
    saml: { entity_id: string; acs_url: string; sp_metadata_url: string; name_id_format: string; attributes: string[] };
    oidc: { redirect_uri: string; scopes: string; claims: string[] };
    ldap: { egress_ips: string[]; port: number; account: string; attributes: string[] };
  } | null;
  domains: string[];
  connections: SchoolSsoConnection[];
}
export interface SchoolSsoInput {
  protocol: "saml" | "oidc" | "ldap";
  ldap?: { users_dn: string; vendor: "ad" | "other"; user_filter?: string | null; affiliation_attr?: string | null; start_tls?: boolean };
  domain: string;
  source_url?: string | null;
  metadata_xml?: string | null;
  client_id?: string | null;
  client_secret?: string | null;
}

// Phase M (M5) : réglages de connexion d'une organisation
export interface SignInPolicyInput {
  entra_tenant_ids: string[];
  google_domains: string[];
  clever_district_ids: string[];
  classlink_tenant_ids: string[];
  allowed_providers: string[] | null;
  jit_enabled: boolean;
  jit_domains: string[];
  jit_school_id: string | null;
  jit_entra_roles: string[];
  jit_affiliations: string[];
  jit_staff_only_domains: string[];
  portal_link: boolean;
}

export interface JitAccount {
  id: string;
  email: string;
  first_name: string | null;
  active: boolean;
  via: string;
  school_id: string;
}

export interface SignInPolicy extends SignInPolicyInput {
  portal_url: string;
  options: { domains: string[]; schools: { id: string; name: string }[]; providers: string[]; usable: string[] };
}

// Phase M (M6) : SCIM 2.0
export interface ScimState {
  endpoint: string;
  tokens: { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked: boolean }[];
  pending: { user_id: string; email: string; requested_at: string; reason: string }[];
  school_id: string | null;
  staff_groups: string[];
  groups: string[];
  schools: { id: string; name: string }[];
  pushed: number;
}
