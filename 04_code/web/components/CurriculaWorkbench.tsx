"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill, cx, type StatusTone } from "@/components/ui";
import { Field, INPUT, Notice, Panel, TD, TEXTAREA, TH } from "@/components/atlas/kit";
import { api, ApiError } from "@/lib/api";
import type {
  AlignmentType,
  FrameworkCoverage,
  CurriculumDetail,
  CurriculumFrameworkRow,
  CurriculumMappingRow,
  CurriculumStandardRow,
  GraphNode,
  MappingConfidence,
  StandardState,
} from "@/lib/types";
import type { DictKey } from "@/lib/i18n";
import { subjectName } from "@/components/SubjectTabs";

// O3 · Mapping d'un curriculum (refonte C3) — super admin uniquement (le serveur refuse les autres).
// Trois zones, comme la maquette Admin-curriculum : liste des référentiels + import ; table
// attendu ↔ compétence (alignement, confiance, état) ; panneau d'édition d'une ligne avec l'aperçu
// « ce que voit l'école » servi par l'API (vocabulaire fermé côté serveur, jamais composé ici).
// Règles rappelées à l'écran : une ligne suggérée n'est pas servie ; publication bloquée tant qu'un
// attendu n'est pas revu.

const ALIGNMENTS: AlignmentType[] = ["EXACT", "PARTIAL", "BROADER", "PREREQ", "ENRICH"];
const CONFIDENCES: MappingConfidence[] = ["H", "M", "L"];
// Pastilles de statut : point de couleur, texte en encre (jamais de texte coloré sur fond teinté).
const ALIGN_TONE: Record<AlignmentType, StatusTone> = {
  EXACT: "teal",
  PARTIAL: "amber",
  BROADER: "neutral",
  PREREQ: "neutral",
  ENRICH: "navy",
};
const STATE_TONE: Record<StandardState | "nomatch", StatusTone> = {
  reviewed: "teal",
  suggested: "amber",
  unmapped: "neutral",
  nomatch: "neutral",
};

type Selection = { standardId: string; competencyId: string | null };
type Draft = {
  competency_id: string;
  alignment_type: AlignmentType;
  confidence: MappingConfidence;
  enrich_kind: "grade" | "requirement" | "";
  note: string;
};

function errText(e: unknown): string {
  return e instanceof ApiError ? e.detail : (e as Error).message;
}

export function CurriculaWorkbench({ frameworkId }: { frameworkId?: string }) {
  const { t, lang } = useLang();
  // retours test 3 (U32) : le total ne compte que les matières du référentiel ; on les nomme
  const [subjectList, setSubjectList] = useState<{ code: string; name_en: string; name_ar: string }[] | null>(null);
  useEffect(() => { api.subjectNames().then((r) => setSubjectList(r.subjects)).catch(() => undefined); }, []);
  const confirm = useConfirm();
  const router = useRouter();
  const [frameworks, setFrameworks] = useState<CurriculumFrameworkRow[] | null>(null);
  const [detail, setDetail] = useState<CurriculumDetail | null>(null);
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [filter, setFilter] = useState<StandardState | "all">("all");
  const [sel, setSel] = useState<Selection | null>(null);

  const name = (fw: { name_en: string; name_ar: string }) => (lang === "ar" ? fw.name_ar : fw.name_en);
  const label = (x: { label_en: string | null; label_ar: string | null }) => (lang === "ar" ? x.label_ar : x.label_en) ?? "";

  const loadList = useCallback(() => {
    api.opsCurricula().then((r) => setFrameworks(r.frameworks)).catch((e) => setError(errText(e)));
  }, []);
  const loadDetail = useCallback(() => {
    if (!frameworkId) {
      setDetail(null);
      return;
    }
    api.opsCurriculum(frameworkId).then(setDetail).catch((e) => setError(errText(e)));
  }, [frameworkId]);

  useEffect(() => {
    loadList();
    api.competencies().then((r) => setNodes(r.nodes)).catch(() => setNodes([]));
  }, [loadList]);
  useEffect(() => {
    setSel(null);
    setNotice(null);
    loadDetail();
  }, [loadDetail]);
  // G5 : sans curriculum choisi, on ouvre le premier (la page n'est jamais vide).
  useEffect(() => {
    if (!frameworkId && !importing && frameworks && frameworks.length > 0) router.replace(`/ops/curricula/${frameworks[0].id}`);
  }, [frameworkId, importing, frameworks, router]);

  // Après une action sur les lignes, l'API renvoie la couverture : on la pose sans recharger.
  function applyCoverage(cov: FrameworkCoverage) {
    setDetail((d) => (d ? { ...d, coverage: cov } : d));
  }

  async function run<T>(fn: () => Promise<T>, after?: (r: T) => void) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const r = await fn();
      after?.(r);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  if (error && !frameworks) return <ErrorPanel detail={error} />;
  if (!frameworks) return <Loading label={t("common.loading")} />;

  const cov = detail?.coverage;
  const standards = cov?.standards ?? [];
  const shown = filter === "all" ? standards : standards.filter((s) => s.state === filter);
  const validated = standards.flatMap((s) => s.mappings.filter((m) => !m.suggested));
  const alignCounts = ALIGNMENTS.map((a) => [a, validated.filter((m) => m.alignment_type === a).length] as const).filter(([, n]) => n > 0);
  const selStd = sel ? standards.find((s) => s.id === sel.standardId) ?? null : null;
  const selMap = selStd && sel?.competencyId ? selStd.mappings.find((m) => m.competency_id === sel.competencyId) ?? null : null;

  return (
    <div>
      <PageHeader
        eyebrow={detail ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {t("curricula.eyebrow2")}
            <StatusPill tone={detail.status === "published" ? "navy" : "neutral"}>
              {t(detail.status === "published" ? "curricula.short.published" : "curricula.short.draft")}
            </StatusPill>
          </span>
        ) : t("curricula.eyebrow2")}
        title={detail ? name(detail) : t("curricula.title")}
        subtitle={detail && cov ? (
          <span className="tabular-nums">
            {cov.counts.reviewed} {t("curricula.of")} {cov.counts.standards} {t("curricula.reviewed.label")}
            {" · "}
            {cov.counts.competencies_mapped} {t("curricula.of")} {cov.counts.competencies_total} {t("curricula.skills.label")}
            {cov.counts.subjects && cov.counts.subjects.length > 0 && ` (${cov.counts.subjects.map((c) => subjectName(subjectList, c, lang)).join(", ")})`}
            {" · "}
            {t(detail.status === "published" ? "curricula.status.published" : "curricula.status.draft")}
            {/* retours test 5 (V29) : la note sur les repères des banques reste visible avec un programme ouvert */}
            <span className="mt-1 block font-normal">{t("curricula.banks.note")}</span>
          </span>
        ) : `${t("curricula.subtitle")} ${t("curricula.banks.note")}`}
        actions={detail && cov ? (
          <>
            {detail.status === "draft" && detail.n_organizations === 0 && (
              <Button variant="text" disabled={busy} onClick={async () => {
                if (!(await confirm({ body: t("curricula.delete.confirm"), danger: true }))) return;
                run(() => api.opsCurriculumDelete(detail.id), () => router.push("/ops/curricula"));
              }}>
                {t("curricula.delete")}
              </Button>
            )}
            {detail.status === "draft" && (
              <Button variant="secondary" disabled={busy} onClick={() => run(() => api.opsCurriculumSuggest(detail.id), (r) => {
                setNotice(`${r.suggested} ${t("curricula.suggested.n")}`);
                loadDetail();
              })}>
                {t("curricula.suggest")}
              </Button>
            )}
            {detail.status === "published" ? (
              <Button variant="secondary" disabled={busy} onClick={() => run(() => api.opsCurriculumUnpublish(detail.id), () => {
                setNotice(t("curricula.unpublished"));
                loadList();
                loadDetail();
              })}>
                {t("curricula.unpublish")}
              </Button>
            ) : (
              <Button disabled={busy || !cov.publishable} title={cov.publishable ? undefined : t("curricula.notpublishable")}
                onClick={() => run(() => api.opsCurriculumPublish(detail.id), () => {
                  setNotice(t("curricula.published"));
                  loadList();
                  loadDetail();
                })}>
                {t("curricula.publish")}
              </Button>
            )}
          </>
        ) : undefined}
      />

      <div className="flex flex-col gap-5">
        {notice && <Notice tone="ok">{notice}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        {detail && cov && detail.status === "draft" && !cov.publishable && <Notice>{t("curricula.notpublishable")}</Notice>}

        {/* Référentiels + import */}
        {frameworks.length === 0 && !importing ? (
          <EmptyState art="noResults" title={t("atl.curricula.none")} body={t("curricula.subtitle")}
            action={<Button variant="secondary" onClick={() => setImporting(true)}>{t("curricula.import")}</Button>} />
        ) : (
          <Panel title={t("curricula.list")}
            action={<Button variant="secondary" size="sm" onClick={() => setImporting(true)}>{t("curricula.import")}</Button>}>
            <ul className="flex flex-wrap gap-2 pb-1.5">
              {frameworks.map((fw) => {
                const on = fw.id === frameworkId;
                return (
                  <li key={fw.id}>
                    <Link href={`/ops/curricula/${fw.id}`} aria-current={on ? "page" : undefined}
                      className={cx("flex min-h-[52px] flex-col justify-center rounded-2xl border-2 bg-surface px-4 py-1.5",
                        on ? "border-action" : "border-line hover:border-brand-200")}>
                      <span className="font-semibold text-ink">{name(fw)}</span>
                      <span className="text-sm tabular-nums text-ink-muted">
                        {t(fw.status === "published" ? "curricula.short.published" : "curricula.short.draft")} · {fw.n_standards}{" "}
                        {t("curricula.standards.label")}
                        {fw.n_organizations > 0 ? ` · ${fw.n_organizations} ${t("curricula.orgs.label")}` : ""}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}

        {importing ? (
          <ImportForm
            busy={busy}
            onCancel={() => setImporting(false)}
            onSubmit={(body) =>
              run(() => api.opsCurriculaImport(body), (r) => {
                setImporting(false);
                setNotice(t("curricula.imported"));
                loadList();
                router.push(`/ops/curricula/${r.id}`);
              })
            }
          />
        ) : !detail || !cov ? (
          frameworks.length > 0 && <Panel><p className="py-8 text-center text-ink-muted">{t("curricula.pick")}</p></Panel>
        ) : (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            {/* Table attendu ↔ compétence */}
            <Panel className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 pb-2">
                {alignCounts.map(([a, n]) => (
                  <StatusPill key={a} tone={ALIGN_TONE[a]}>
                    <span data-ltr>{a}</span> · <span className="tabular-nums">{n}</span>
                  </StatusPill>
                ))}
                {cov.counts.suggested > 0 && (
                  <StatusPill tone={STATE_TONE.suggested}>
                    {t("curricula.state.suggested")} · <span className="tabular-nums">{cov.counts.suggested}</span>
                  </StatusPill>
                )}
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as StandardState | "all")}
                  className="ms-auto min-h-[44px] rounded-xl border border-hatch bg-surface px-3 text-[15px] text-ink"
                  aria-label={t("curricula.col.state")}
                >
                  <option value="all">{t("curricula.filter.all")}</option>
                  <option value="suggested">{t("curricula.state.suggested")}</option>
                  <option value="unmapped">{t("curricula.state.unmapped")}</option>
                  <option value="reviewed">{t("curricula.state.reviewed")}</option>
                </select>
              </div>
              {shown.length === 0 ? (
                <p className="py-8 text-center text-ink-muted">{t("curricula.empty")}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[36rem]">
                    <thead>
                      <tr>
                        <th className={cx(TH, "ps-2")}>{t("curricula.col.standard")}</th>
                        <th className={TH}>{t("curricula.col.skill")}</th>
                        <th className={TH}>{t("curricula.col.alignment")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((st) => (
                        <StandardRows key={st.id} st={st} sel={sel} onSelect={setSel} label={label} t={t} />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            {/* Panneau d'édition */}
            {!selStd ? (
              <Panel><p className="py-6 text-center text-ink-muted">{t("curricula.editor.pick")}</p></Panel>
            ) : (
              <MappingEditor
                key={`${selStd.id}:${sel?.competencyId ?? "new"}`}
                frameworkId={detail.id}
                published={detail.status === "published"}
                st={selStd}
                m={selMap}
                nodes={nodes}
                busy={busy}
                onSaved={(c) => {
                  applyCoverage(c);
                  setNotice(t("curricula.saved"));
                }}
                onRemoved={(c) => {
                  applyCoverage(c);
                  setSel({ standardId: selStd.id, competencyId: null });
                }}
                run={run}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function StandardRows({
  st, sel, onSelect, label, t,
}: {
  st: CurriculumStandardRow;
  sel: Selection | null;
  onSelect: (s: Selection) => void;
  label: (x: { label_en: string | null; label_ar: string | null }) => string;
  t: (k: DictKey) => string;
}) {
  const stateKey: DictKey = st.no_match ? "curricula.state.nomatch" : (`curricula.state.${st.state}` as DictKey);
  const stateChip = <StatusPill tone={STATE_TONE[st.no_match ? "nomatch" : st.state]}>{t(stateKey)}</StatusPill>;
  const stdCell = (
    <td className={cx(TD, "ps-2 align-top")}>
      <span className="block font-mono text-xs tabular-nums text-ink-muted" data-ltr>
        {st.code}
        {st.grade_hint ? ` · ${st.grade_hint}` : ""}
      </span>
      <span className="block font-semibold text-ink">{label(st)}</span>
      {/* L'état de l'attendu se lit sous son libellé (le tableau tient à côté du panneau d'édition). */}
      <span className="mt-1.5 block">{stateChip}</span>
    </td>
  );
  // Une ligne se choisit au clic ou au clavier (Entrée, Espace).
  const pick = (competencyId: string | null) => ({
    tabIndex: 0,
    onClick: () => onSelect({ standardId: st.id, competencyId }),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect({ standardId: st.id, competencyId }); }
    },
  });
  if (st.mappings.length === 0) {
    const active = sel?.standardId === st.id && sel.competencyId === null;
    return (
      <tr {...pick(null)} aria-selected={active}
        className={cx("cursor-pointer border-t border-line", active ? "bg-action-tint" : "hover:bg-ground")}>
        {stdCell}
        <td className={cx(TD, "text-ink-muted")} colSpan={2}>—</td>
      </tr>
    );
  }
  return (
    <>
      {st.mappings.map((m, i) => {
        const active = sel?.standardId === st.id && sel.competencyId === m.competency_id;
        return (
          <tr key={m.competency_id} {...pick(m.competency_id)} aria-selected={active}
            className={cx("cursor-pointer", i === 0 && "border-t border-line", active ? "bg-action-tint" : "hover:bg-ground")}>
            {i === 0 ? stdCell : <td className="pe-4" />}
            <td className={cx(TD, "align-top")}>
              <span className="block text-ink">{label({ label_en: m.competency_label_en, label_ar: m.competency_label_ar })}</span>
              <span className="block font-mono text-xs tabular-nums text-ink-muted" data-ltr>
                {m.competency_code}
                {m.competency_grade != null ? ` · G${m.competency_grade}` : ""}
              </span>
            </td>
            <td className="py-2 pe-4 align-top">
              <StatusPill tone={ALIGN_TONE[m.alignment_type]} className={cx(m.suggested && "border-dashed")}>
                <span data-ltr>{m.alignment_type}</span>
                {m.enrich_kind ? ` · ${m.enrich_kind}` : ""}
              </StatusPill>
              {/* La confiance se lit sous l'alignement : une colonne de moins, le tableau tient à côté du panneau. */}
              <span className="mt-1 block text-sm text-ink-muted">{t("curricula.col.confidence")} <span data-ltr>{m.confidence}</span></span>
              {m.suggested && <StatusPill tone={STATE_TONE.suggested} className="mt-1">{t("curricula.state.suggested")}</StatusPill>}
            </td>
          </tr>
        );
      })}
    </>
  );
}

function MappingEditor({
  frameworkId, published, st, m, nodes, busy, onSaved, onRemoved, run,
}: {
  frameworkId: string;
  published: boolean;
  st: CurriculumStandardRow;
  m: CurriculumMappingRow | null;
  nodes: GraphNode[];
  busy: boolean;
  onSaved: (c: FrameworkCoverage) => void;
  onRemoved: (c: FrameworkCoverage) => void;
  run: <T>(fn: () => Promise<T>, after?: (r: T) => void) => Promise<void>;
}) {
  const { t, lang } = useLang();
  const [draft, setDraft] = useState<Draft>({
    competency_id: m?.competency_id ?? "",
    alignment_type: m?.alignment_type ?? "EXACT",
    confidence: m?.confidence ?? "H",
    enrich_kind: m?.enrich_kind ?? "",
    note: m?.note ?? "",
  });
  const [preview, setPreview] = useState<{ preview_en: string; preview_ar: string } | null>(
    m ? { preview_en: m.preview_en, preview_ar: m.preview_ar } : null,
  );
  const [previewErr, setPreviewErr] = useState<string | null>(null);

  // Aperçu « ce que voit l'école » : demandé au serveur à chaque changement (vocabulaire fermé).
  useEffect(() => {
    if (draft.alignment_type === "ENRICH" && !draft.enrich_kind) {
      setPreview(null);
      setPreviewErr(null);
      return;
    }
    const h = setTimeout(() => {
      api
        .opsCurriculumPreview(frameworkId, {
          standard_id: st.id,
          alignment_type: draft.alignment_type,
          confidence: draft.confidence,
          enrich_kind: draft.alignment_type === "ENRICH" ? draft.enrich_kind : null,
        })
        .then((p) => {
          setPreview(p);
          setPreviewErr(null);
        })
        .catch((e) => setPreviewErr(errText(e)));
    }, 150);
    return () => clearTimeout(h);
  }, [frameworkId, st.id, draft.alignment_type, draft.confidence, draft.enrich_kind]);

  const sorted = useMemo(() => [...nodes].sort((a, b) => a.grade - b.grade || a.code.localeCompare(b.code)), [nodes]);
  const canSave = !!draft.competency_id && (draft.alignment_type !== "ENRICH" || !!draft.enrich_kind);
  const hasValidated = st.mappings.some((x) => !x.suggested);

  function save() {
    run(
      () =>
        api.opsCurriculumSetMapping(frameworkId, {
          standard_id: st.id,
          competency_id: draft.competency_id,
          alignment_type: draft.alignment_type,
          confidence: draft.confidence,
          enrich_kind: draft.alignment_type === "ENRICH" ? draft.enrich_kind : null,
          note: draft.note.trim() || null,
        }),
      onSaved,
    );
  }

  return (
    <Panel title={m ? t("curricula.editor.title") : t("curricula.editor.new")} className="xl:sticky xl:top-4">
      <div className="flex flex-col gap-4 pb-1.5">
        <div>
          <p className="text-sm font-semibold text-ink-muted">{t("curricula.editor.standard")}</p>
          <p className="font-mono text-xs tabular-nums text-ink-muted" data-ltr>
            {st.code}
            {st.grade_hint ? ` · ${st.grade_hint}` : ""}
          </p>
          <p className="font-semibold text-ink" dir="ltr">{st.label_en}</p>
          <p className="font-ar text-ink" dir="rtl">{st.label_ar}</p>
        </div>
        {m?.suggested && <Notice>{t("curricula.editor.suggested")}</Notice>}

        <Field label={t("curricula.editor.skill")}>
          <select value={draft.competency_id} onChange={(e) => setDraft({ ...draft, competency_id: e.target.value })} className={INPUT} disabled={!!m}>
            <option value="">{t("curricula.editor.skill.pick")}</option>
            {sorted.map((n) => (
              <option key={n.id} value={n.id}>
                G{n.grade} · {lang === "ar" ? n.label_ar : n.label_en} ({n.code.replace("MATH.", "")})
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("curricula.editor.alignment")}>
            <select value={draft.alignment_type} onChange={(e) => setDraft({ ...draft, alignment_type: e.target.value as AlignmentType })} className={INPUT}>
              {ALIGNMENTS.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </Field>
          <Field label={t("curricula.editor.confidence")}>
            <select value={draft.confidence} onChange={(e) => setDraft({ ...draft, confidence: e.target.value as MappingConfidence })} className={INPUT}>
              {CONFIDENCES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>
        <p className="-mt-2 text-sm text-ink-muted">{t(`curricula.alignment.${draft.alignment_type}` as DictKey)}</p>
        {draft.alignment_type === "ENRICH" && (
          <Field label={t("curricula.editor.enrich")}>
            <select value={draft.enrich_kind} onChange={(e) => setDraft({ ...draft, enrich_kind: e.target.value as Draft["enrich_kind"] })} className={INPUT}>
              <option value="">—</option>
              <option value="grade">{t("curricula.enrich.grade")}</option>
              <option value="requirement">{t("curricula.enrich.requirement")}</option>
            </select>
          </Field>
        )}
        <Field label={t("curricula.editor.note")}>
          <input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} className={INPUT} dir="auto" />
        </Field>

        <div className="rounded-2xl bg-ground p-4">
          <p className="text-sm font-semibold text-ink-muted">{t("curricula.editor.preview")}</p>
          {previewErr ? (
            <p className="mt-1 text-sm text-ink-muted" dir="auto">{previewErr}</p>
          ) : preview ? (
            <>
              <p className="mt-1 text-ink" dir="ltr">{preview.preview_en}</p>
              <p className="mt-0.5 font-ar text-ink" dir="rtl">{preview.preview_ar}</p>
            </>
          ) : (
            <p className="mt-1 text-ink-muted">—</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={save} disabled={busy || !canSave}>
            {m?.suggested ? t("curricula.editor.validate") : t("curricula.editor.save")}
          </Button>
          {m && (
            <Button variant="text" disabled={busy} onClick={() => run(() => api.opsCurriculumDeleteMapping(frameworkId, st.id, m.competency_id), onRemoved)}>
              {t("curricula.editor.remove")}
            </Button>
          )}
        </div>
        {!published && (st.no_match || !hasValidated) && (
          <div className="border-t border-line pt-3">
            {st.no_match ? (
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(() => api.opsCurriculumNoMatch(frameworkId, st.id, false), onSaved)}>
                {t("curricula.editor.reopen")}
              </Button>
            ) : (
              <>
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(() => api.opsCurriculumNoMatch(frameworkId, st.id, true), onRemoved)}>
                  {t("curricula.editor.nomatch")}
                </Button>
                <p className="mt-2 text-sm text-ink-muted">{t("curricula.editor.nomatch.hint")}</p>
              </>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

function ImportForm({
  busy, onCancel, onSubmit,
}: {
  busy: boolean;
  onCancel: () => void;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const { t } = useLang();
  const [f, setF] = useState({ key: "", name_en: "", name_ar: "", country: "", source_note: "", csv: "", suggest: true });

  function loadFile(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setF((x) => ({ ...x, csv: String(reader.result ?? "") }));
    reader.readAsText(file);
  }

  return (
    <Panel title={t("curricula.import.title")} sub={t("curricula.import.hint")}>
      <div className="flex flex-col gap-4 pb-1.5 pt-2">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("curricula.import.key")}>
            <input value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} className={INPUT} data-ltr />
          </Field>
          <Field label={t("curricula.import.country")}>
            <input value={f.country} maxLength={2} onChange={(e) => setF({ ...f, country: e.target.value })} className={INPUT} data-ltr />
          </Field>
          <Field label={t("curricula.import.name_en")}>
            <input value={f.name_en} onChange={(e) => setF({ ...f, name_en: e.target.value })} className={INPUT} dir="ltr" />
          </Field>
          <Field label={t("curricula.import.name_ar")}>
            <input value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} className={cx(INPUT, "font-ar")} dir="rtl" />
          </Field>
          <Field label={t("curricula.import.source")} className="sm:col-span-2">
            <input value={f.source_note} onChange={(e) => setF({ ...f, source_note: e.target.value })} className={INPUT} />
          </Field>
        </div>
        <Field label={t("curricula.import.csv")}>
          <textarea rows={8} value={f.csv} onChange={(e) => setF({ ...f, csv: e.target.value })} className={cx(TEXTAREA, "font-mono !text-sm")} dir="ltr"
            placeholder={"code,label_en,label_ar,grade_hint\nY4.F.1,Recognise and show families of equivalent fractions,,Y4"} />
        </Field>
        <label className="flex flex-wrap items-center gap-3 text-ink">
          <span className="font-semibold">{t("curricula.import.file")}</span>
          <input type="file" accept=".csv,text/csv" onChange={(e) => loadFile(e.target.files?.[0])} className="min-h-[44px] text-sm" />
        </label>
        <label className="flex min-h-[44px] items-center gap-2.5 text-ink">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-action" checked={f.suggest} onChange={(e) => setF({ ...f, suggest: e.target.checked })} />
          {t("curricula.import.suggest")}
        </label>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>{t("lessons.cancel")}</Button>
          <Button disabled={busy || !f.key.trim() || !f.name_en.trim() || !f.csv.trim()}
            onClick={() => onSubmit({
              key: f.key.trim(), name_en: f.name_en.trim(), name_ar: f.name_ar.trim() || null, country: f.country.trim() || null,
              source_note: f.source_note.trim() || null, csv: f.csv, suggest: f.suggest,
            })}>
            {t("curricula.import.submit")}
          </Button>
        </div>
      </div>
    </Panel>
  );
}
