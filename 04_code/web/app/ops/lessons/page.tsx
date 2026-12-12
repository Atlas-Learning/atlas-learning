"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, SHOW_FIRST, ShowAll, StatusPill, cx, type StatusTone } from "@/components/ui";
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
        actions={!draft ? <Button variant="secondary" onClick={() => setDraft(emptyDraft())}>{t("lessons.new")}</Button> : undefined}
      />
      {notice && <p className="mb-4 rounded-xl bg-teal-50 px-4 py-3 text-[15px] text-teal-700" role="status">{notice}</p>}

      {draft ? (
        <section className="space-y-4 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <h2 className="text-lg font-semibold text-sand-800">{draft.id ? t("lessons.edit") : t("lessons.new")}</h2>
          {error && <p className="text-sm text-danger" dir="auto">{error}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("lessons.field.competency")}>
              <input list="comps" value={draft.competency} onChange={(e) => setDraft({ ...draft, competency: e.target.value })} className={INPUT} data-ltr />
              <datalist id="comps">{coverage.map((c) => <option key={c.code} value={c.code}>{label(c)}</option>)}</datalist>
            </Field>
            <Field label={t("lessons.field.title")}><input value={draft.title_en} onChange={(e) => setDraft({ ...draft, title_en: e.target.value })} className={INPUT} /></Field>
            <Field label={t("lessons.field.title_ar")}><input value={draft.title_ar} onChange={(e) => setDraft({ ...draft, title_ar: e.target.value })} className={INPUT} dir="rtl" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("lessons.field.duration")}><input type="number" min={1} max={60} value={draft.duration_min} onChange={(e) => setDraft({ ...draft, duration_min: Number(e.target.value) })} className={INPUT} /></Field>
              <Field label={t("lessons.field.version")}><input type="number" min={1} value={draft.version} onChange={(e) => setDraft({ ...draft, version: Number(e.target.value) })} className={INPUT} disabled={!!draft.id} /></Field>
            </div>
          </div>
          <ol className="space-y-3">
            {draft.steps.map((st, i) => (
              <li key={KINDS[i]} className="rounded-xl border border-sand-200 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-[15px] font-semibold text-sand-800">{t(`group.step.${st.kind}` as DictKey)}</p>
                  <label className="flex items-center gap-1 text-xs text-sand-500">
                    <input type="number" min={1} max={60} value={st.minutes} className="num w-14 rounded-md border border-sand-300 px-2 py-1 text-sm"
                      onChange={(e) => setDraft({ ...draft, steps: draft.steps.map((x, j) => j === i ? { ...x, minutes: Number(e.target.value) } : x) })} />
                    {t("lessons.field.minutes")}
                  </label>
                </div>
                <textarea rows={3} value={st.body_en} placeholder={t("lessons.field.body_en")} className={cx(INPUT, "mt-2")}
                  onChange={(e) => setDraft({ ...draft, steps: draft.steps.map((x, j) => j === i ? { ...x, body_en: e.target.value } : x) })} />
                <textarea rows={2} value={st.body_ar ?? ""} placeholder={t("lessons.field.body_ar")} className={cx(INPUT, "mt-2 font-ar")} dir="rtl"
                  onChange={(e) => setDraft({ ...draft, steps: draft.steps.map((x, j) => j === i ? { ...x, body_ar: e.target.value } : x) })} />
              </li>
            ))}
          </ol>
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => { setDraft(null); setError(null); }} disabled={busy}>{t("lessons.cancel")}</Button>
            <Button onClick={save} disabled={busy || !draft.competency || !draft.title_en}>{t("lessons.save")}</Button>
          </div>
        </section>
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
  const label = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const best = (c: LessonCoverage) => c.lessons.find((l) => l.status === c.best_status) ?? c.lessons[0] ?? null;
  const rows = [...coverage].sort((a, b) => b.unlocks - a.unlocks).filter((c) => filter === "all" || best(c)?.status === filter);
  const shown = all ? rows : rows.slice(0, SHOW_FIRST + 1);
  return (
    <>
      <div className="mb-6 flex flex-wrap gap-2" role="tablist">
        {FILTERS.map((f) => (
          <button key={f} role="tab" aria-selected={f === filter} onClick={() => { setFilter(f); setAll(false); }}
            className={cx("min-h-[44px] rounded-full border px-4 text-[15px]",
              f === filter ? "border-2 border-brand-600 bg-brand-50 font-semibold text-brand-600" : "border-sand-300 bg-white text-sand-800 hover:border-brand-300")}>
            {t(FILTER_KEY[f])}
          </button>
        ))}
      </div>
      <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        {rows.length === 0 ? (
          <p className="py-6 text-[15px] text-sand-500">{t("lessons.none")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[15px]">
              <thead>
                <tr className="text-sm text-sand-500">
                  <th className="py-2 pe-4 text-start font-semibold">{t("lessons.col.step")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("evidence.col.grade")}</th>
                  <th className="py-2 pe-4 text-end font-semibold">{t("lessons.col.unlocks")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("lessons.col.lesson")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("usage.col.status")}</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => {
                  const l = best(c);
                  return (
                    <tr key={c.code} className="border-t border-sand-200 align-top">
                      <td className="py-3 pe-4 font-semibold text-sand-800">{label(c)}</td>
                      <td className="py-3 pe-4 whitespace-nowrap text-sand-800">{t("usage.grade")} {c.grade}</td>
                      <td className="py-3 pe-4 text-end tabular-nums text-sand-800">{c.unlocks}</td>
                      <td className="py-3 pe-4 text-sand-800">
                        {l ? (
                          <>
                            <span dir="auto">{lang === "ar" && l.title_ar ? l.title_ar : l.title_en}</span>
                            <span className="block text-sm text-sand-500">{fill(t("week.row.lesson"), { m: l.duration_min })}{l.arabic_complete ? ` · ${t("lessons.ar.done")}` : ""}</span>
                          </>
                        ) : <span className="text-sand-500">{t("lessons.coverage.none")}</span>}
                      </td>
                      <td className="py-3 pe-4">{l && <StatusPill tone={STATUS_TONE[l.status]}>{t(STATUS_KEY[l.status])}</StatusPill>}</td>
                      <td className="py-3 text-end whitespace-nowrap">
                        {l ? (
                          <span className="inline-flex gap-4">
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
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-sand-500">{t("lessons.sorted")}</p>
          {rows.length > SHOW_FIRST + 1 && <ShowAll total={rows.length} expanded={all} onToggle={() => setAll((v) => !v)} />}
        </div>
      </section>
    </>
  );
}

const INPUT = "w-full rounded-lg border border-sand-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-400";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-sand-500">{label}</span>
      {children}
    </label>
  );
}
