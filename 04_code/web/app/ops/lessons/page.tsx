"use client";

import { gradeLabel } from "@/lib/grade";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, SHOW_FIRST, ShowAll, StatusPill, type StatusTone } from "@/components/ui";
import { Field, INPUT, INPUT_SM, Notice, Panel, Pills, Row, Rows, TD, TEXTAREA, TH } from "@/components/atlas/kit";
import { api, ApiError } from "@/lib/api";
import type { Lesson, LessonCoverage, LessonStep, LessonSummary } from "@/lib/types";
import { fill, type DictKey } from "@/lib/i18n";

// O5 · Mini-leçons côté Atlas (relecteur, super admin) — refonte G5, maquette v2 « atlas-mini-lecons ». Même validation que les
// fichiers data/lessons/*.json ; la couverture des causes racines (Q3) guide la rédaction.
export default function LessonsPage() {
  return (
    <AppShell>
      <LessonsView />
    </AppShell>
  );
}

const KINDS: LessonStep["kind"][] = ["warmup", "model", "guided", "exit"];

type Draft = { id?: string; competency: string; title_en: string; title_ar: string; duration_min: number; version: number; steps: LessonStep[] };

function emptyDraft(competency = ""): Draft {
  return {
    competency, title_en: "", title_ar: "", duration_min: 12, version: 1,
    steps: [
      { kind: "warmup", minutes: 2, body_en: "", body_ar: "" },
      { kind: "model", minutes: 4, body_en: "", body_ar: "" },
      { kind: "guided", minutes: 4, body_en: "", body_ar: "" },
      { kind: "exit", minutes: 2, body_en: "", body_ar: "" },
    ],
  };
}

function LessonsView() {
  const { t, lang } = useLang();
  const [lessons, setLessons] = useState<LessonSummary[] | null>(null);
  const [coverage, setCoverage] = useState<LessonCoverage[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.opsLessons().then((r) => { setLessons(r.lessons); setCoverage(r.coverage); })
      .catch((e) => setError(e instanceof ApiError ? e.detail : (e as Error).message));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function edit(id: string) {
    const l: Lesson = await api.lesson(id);
    setDraft({ id: l.id, competency: l.competency?.code ?? "", title_en: l.title_en, title_ar: l.title_ar ?? "",
      duration_min: l.duration_min, version: l.version, steps: l.steps.map((s) => ({ ...s, body_ar: s.body_ar ?? "" })) });
  }

  async function save() {
    if (!draft) return;
    setBusy(true); setError(null); setNotice(null);
    const body = {
      competency: draft.competency.trim(), title_en: draft.title_en.trim(), title_ar: draft.title_ar.trim() || null,
      duration_min: Number(draft.duration_min), version: Number(draft.version),
      steps: draft.steps.filter((s) => s.body_en.trim()).map((s) => ({ kind: s.kind, minutes: Number(s.minutes), body_en: s.body_en.trim(), body_ar: (s.body_ar ?? "").trim() || null })),
    };
    try {
      if (draft.id) await api.opsLessonUpdate(draft.id, body); else await api.opsLessonCreate(body);
      setNotice(t("lessons.saved")); setDraft(null); load();
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
    } finally { setBusy(false); }
  }

  if (error && !draft) return <ErrorPanel detail={error} />;
  if (!lessons) return <Loading label={t("common.loading")} />;
  const label = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);

  return (
    <div>
      <PageHeader
        eyebrow={t("review.eyebrow")}
        title={t("lessons.title")}
        subtitle={t("lessons.subtitle2")}
        actions={!draft ? <Button onClick={() => setDraft(emptyDraft())}>{t("lessons.new")}</Button> : undefined}
      />
      {notice && <Notice tone="ok" className="mb-5">{notice}</Notice>}

      {draft ? (
        <Panel title={draft.id ? t("lessons.edit") : t("lessons.new")}>
          <div className="flex flex-col gap-4 pb-1.5">
            {error && <Notice tone="error">{error}</Notice>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("lessons.field.competency")}>
                <input list="comps" value={draft.competency} onChange={(e) => setDraft({ ...draft, competency: e.target.value })} className={INPUT} data-ltr />
                <datalist id="comps">{coverage.map((c) => <option key={c.code} value={c.code}>{label(c)}</option>)}</datalist>
              </Field>
              <Field label={t("lessons.field.title")}><input value={draft.title_en} onChange={(e) => setDraft({ ...draft, title_en: e.target.value })} className={INPUT} /></Field>
              <Field label={t("lessons.field.title_ar")}><input value={draft.title_ar} onChange={(e) => setDraft({ ...draft, title_ar: e.target.value })} className={`${INPUT} font-ar`} dir="rtl" /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label={t("lessons.field.duration")}><input type="number" min={1} max={60} value={draft.duration_min} onChange={(e) => setDraft({ ...draft, duration_min: Number(e.target.value) })} className={INPUT} /></Field>
                <Field label={t("lessons.field.version")}><input type="number" min={1} value={draft.version} onChange={(e) => setDraft({ ...draft, version: Number(e.target.value) })} className={INPUT} disabled={!!draft.id} /></Field>
              </div>
            </div>
            <ol className="flex flex-col gap-3">
              {draft.steps.map((st, i) => (
                <li key={KINDS[i]} className="rounded-2xl bg-ground p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="font-display text-[17px] font-bold text-ink">{t(`group.step.${st.kind}` as DictKey)}</p>
                    <label className="flex items-center gap-2 text-sm text-ink-muted">
                      <input type="number" min={1} max={60} value={st.minutes} className={`${INPUT_SM} !w-20 tabular-nums`}
                        onChange={(e) => setDraft({ ...draft, steps: draft.steps.map((x, j) => j === i ? { ...x, minutes: Number(e.target.value) } : x) })} />
                      {t("lessons.field.minutes")}
                    </label>
                  </div>
                  <textarea rows={3} value={st.body_en} placeholder={t("lessons.field.body_en")} aria-label={t("lessons.field.body_en")} className={`${TEXTAREA} mt-3`}
                    onChange={(e) => setDraft({ ...draft, steps: draft.steps.map((x, j) => j === i ? { ...x, body_en: e.target.value } : x) })} />
                  <textarea rows={2} value={st.body_ar ?? ""} placeholder={t("lessons.field.body_ar")} aria-label={t("lessons.field.body_ar")} className={`${TEXTAREA} mt-3 font-ar`} dir="rtl"
                    onChange={(e) => setDraft({ ...draft, steps: draft.steps.map((x, j) => j === i ? { ...x, body_ar: e.target.value } : x) })} />
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="secondary" onClick={() => { setDraft(null); setError(null); }} disabled={busy}>{t("lessons.cancel")}</Button>
              <Button onClick={save} disabled={busy || !draft.competency || !draft.title_en}>{t("lessons.save")}</Button>
            </div>
          </div>
        </Panel>
      ) : (
        <LessonTable coverage={coverage} onEdit={edit} onNew={(code) => setDraft(emptyDraft(code))} onChanged={load} />
      )}
    </div>
  );
}

type LessonFilter = "all" | "draft" | "linguist_validated" | "active";
const FILTERS: LessonFilter[] = ["all", "draft", "linguist_validated", "active"];
const FILTER_KEY: Record<LessonFilter, DictKey> = {
  all: "lessons.filter.all", draft: "lessons.filter.draft", linguist_validated: "lessons.filter.validate", active: "lessons.filter.active",
};
const STATUS_TONE: Record<string, StatusTone> = { draft: "neutral", linguist_validated: "navy", active: "teal" };
const STATUS_KEY: Record<string, DictKey> = { draft: "lessons.status.draft", linguist_validated: "lessons.status.validated", active: "lessons.status.active" };

/** Une ligne par étape manquante, triée par nombre d'élèves qu'elle débloquerait (Q3). */
function LessonTable({ coverage, onEdit, onNew, onChanged }: {
  coverage: LessonCoverage[]; onEdit: (id: string) => void; onNew: (code: string) => void; onChanged: () => void;
}) {
  const { t, lang } = useLang();
  const [filter, setFilter] = useState<LessonFilter>("all");
  const [all, setAll] = useState(false);
  // H38 : demandes de leçon des enseignants, par compétence (nombre de classes et d'écoles).
  const [requests, setRequests] = useState<Record<string, { n_classes: number; n_schools: number; code: string | null;
    label_en: string | null; label_ar: string | null; grade: number | null }>>({});
  useEffect(() => { api.opsLessonRequests().then((r) => setRequests(r.requests)).catch(() => setRequests({})); }, []);
  const label = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const best = (c: LessonCoverage) => c.lessons.find((l) => l.status === c.best_status) ?? c.lessons[0] ?? null;
  // retours test 4 : une étape demandée par des enseignants passe en tête (sinon cachée sous « Show all »)
  const rows = [...coverage].sort((a, b) => (requests[b.competency_id]?.n_classes ?? 0) - (requests[a.competency_id]?.n_classes ?? 0)
    || b.unlocks - a.unlocks).filter((c) => filter === "all" || best(c)?.status === filter);
  const shown = all ? rows : rows.slice(0, SHOW_FIRST + 1);
  // Étapes demandées qui n'ont encore aucune leçon : elles ne figurent pas dans la couverture.
  const covered = new Set(coverage.map((c) => c.competency_id));
  const orphans = Object.entries(requests).filter(([id, r]) => !covered.has(id) && r.code)
    .sort((a, b) => b[1].n_classes - a[1].n_classes);
  return (
    <>
      {orphans.length > 0 && (
        <Panel className="mb-5" title={t("lessonreq.orphans")}>
          <Rows>
            {orphans.map(([id, r]) => (
              <Row key={id}>
                <div className="min-w-0 flex-[1_1_240px]">
                  <p className="font-semibold text-ink">{lang === "ar" ? r.label_ar : r.label_en}</p>
                  {r.grade != null && <p className="text-sm text-ink-muted">{gradeLabel(t, r.grade)}</p>}
                </div>
                <StatusPill tone="amber">{fill(t("lessonreq.ops"), { n: r.n_classes, k: r.n_schools })}</StatusPill>
                <Button variant="secondary" size="sm" onClick={() => onNew(r.code!)}>{t("lessons.new")}</Button>
              </Row>
            ))}
          </Rows>
        </Panel>
      )}
      <Pills label={t("usage.col.status")} active={filter} onChange={(f) => { setFilter(f); setAll(false); }}
        items={FILTERS.map((f) => ({ key: f, label: t(FILTER_KEY[f]) }))} />
      {rows.length === 0 ? (
        <EmptyState art="noLesson" title={t("lessons.none")} />
      ) : (
        <Panel className="!pt-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px]">
              <thead>
                <tr>
                  <th className={TH}>{t("lessons.col.step")}</th>
                  <th className={TH}>{t("evidence.col.grade")}</th>
                  <th className={`${TH} !text-end`}>{t("lessons.col.unlocks")}</th>
                  <th className={TH}>{t("lessons.col.lesson")}</th>
                  <th className={TH}>{t("usage.col.status")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => {
                  const l = best(c);
                  return (
                    <tr key={c.code} className="border-t border-line align-top">
                      <td className={`${TD} font-semibold`}>
                        {label(c)}
                        {requests[c.competency_id] && (
                          <StatusPill tone="navy" className="mt-1 !flex w-fit !whitespace-normal py-1">
                            {fill(t("lessonreq.ops"), { n: requests[c.competency_id].n_classes, k: requests[c.competency_id].n_schools })}
                          </StatusPill>
                        )}
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>{gradeLabel(t, c.grade)}</td>
                      <td className={`${TD} text-end tabular-nums`}>{c.unlocks}</td>
                      <td className={TD}>
                        {l ? (
                          <>
                            <span dir="auto">{lang === "ar" && l.title_ar ? l.title_ar : l.title_en}</span>
                            <span className="block text-sm text-ink-muted">{fill(t("week.row.lesson"), { m: l.duration_min })}{l.arabic_complete ? ` · ${t("lessons.ar.done")}` : ""}</span>
                          </>
                        ) : <span className="text-ink-muted">{t("lessons.coverage.none")}</span>}
                      </td>
                      {/* retours test 5 : la pastille passe à la ligne plutôt que d'être coupée */}
                      <td className={`${TD} min-w-[150px]`}>{l && <StatusPill tone={STATUS_TONE[l.status]} className="!whitespace-normal py-1 leading-snug">{t(STATUS_KEY[l.status])}</StatusPill>}</td>
                      <td className="py-1 text-end">
                        {l ? (
                          <span className="inline-flex flex-col items-end gap-1">
                            {l.status === "linguist_validated" && (
                              <Button variant="text" onClick={async () => { await api.lessonActivate(l.id); onChanged(); }}>{t("lessons.activate")}</Button>
                            )}
                            <Button variant="text" onClick={() => onEdit(l.id)}>{t("lessons.edit")}</Button>
                          </span>
                        ) : (
                          <Button variant="text" onClick={() => onNew(c.code)}>{t("lessons.write")}</Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-2">
            <p className="text-sm text-ink-muted">{t("lessons.sorted")}</p>
            {rows.length > SHOW_FIRST + 1 && <ShowAll total={rows.length} expanded={all} onToggle={() => setAll((v) => !v)} />}
          </div>
        </Panel>
      )}
    </>
  );
}
