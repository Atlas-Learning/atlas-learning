"use client";

import { gradeLabel } from "@/lib/grade";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, cx } from "@/components/ui";
import { api, ApiError, type QuestionCoverage, type QuestionDraft, type QuestionSkill, type SuperSubject } from "@/lib/api";
import { fill } from "@/lib/i18n";

// F6 · Questions des matières sans gabarit (staff Atlas) : couverture par compétence, écrire une
// question, ou demander des propositions à l'IA. Tout part en `ai_generated` dans la file de revue.
export default function QuestionsPage() {
  return (
    <AppShell>
      <QuestionsView />
    </AppShell>
  );
}

function QuestionsView() {
  const { t, lang } = useLang();
  const me = useMe();
  const isSuper = me?.roles.includes("super_admin") ?? false;
  const [subjects, setSubjects] = useState<SuperSubject[] | null>(null);
  const [subject, setSubject] = useState<string | null>(null);
  const [cov, setCov] = useState<QuestionCoverage | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<{ skill: string; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.questionSubjects().then((r) => {
      setSubjects(r.subjects);
      setSubject(r.subjects.find((x) => x.n_skills > 0)?.code ?? r.subjects[0]?.code ?? null);
    }).catch((e) => setError(e.message));
  }, []);
  const load = useCallback(() => {
    if (subject) api.questionCoverage(subject).then(setCov).catch((e) => setError(e.message));
  }, [subject]);
  useEffect(() => { setCov(null); load(); }, [load]);

  if (error) return <ErrorPanel detail={error} />;
  if (!subjects) return <Loading label={t("common.loading")} />;
  const name = (s: { name_en: string; name_ar: string }) => (lang === "ar" ? s.name_ar : s.name_en);
  const pill = (on: boolean) => cx("min-h-[44px] rounded-full border px-4 text-[15px]",
    on ? "border-2 border-brand-600 bg-brand-50 font-semibold text-brand-600" : "border-sand-300 bg-white text-sand-800 hover:border-brand-300");

  const propose = async (sk: QuestionSkill) => {
    setBusy(sk.id); setNote(null);
    try {
      const r = await api.questionPropose(sk.id, 3);
      setNote({ skill: sk.id, text: fill(t("q.proposed"), { n: r.n }) });
      load();
    } catch (e) {
      setNote({ skill: sk.id, text: e instanceof ApiError ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <PageHeader eyebrow={t("q.eyebrow")} title={t("q.title")} subtitle={t("q.subtitle")} />
      {subjects.length === 0 ? (
        <div>
          <p className="text-[15px] text-sand-500">{t("q.nosubject")}</p>
          {isSuper && <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
            <Link href="/super" className="font-semibold text-brand-600 hover:underline">{t("q.go.subject")}</Link>
            <Link href="/super/imports" className="font-semibold text-brand-600 hover:underline">{t("nav.imports")}</Link>
          </div>}
        </div>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap gap-2" role="radiogroup" aria-label={t("imp.subject")}>
            {subjects.map((s) => (
              <button key={s.code} role="radio" aria-checked={s.code === subject} className={pill(s.code === subject)}
                onClick={() => setSubject(s.code)}>
                {name(s)}
                <span className="ms-2 text-sm font-normal tabular-nums text-sand-500">{fill(t("super.skills"), { n: s.n_skills })}</span>
              </button>
            ))}
          </div>
          {!cov ? <Loading label={t("common.loading")} /> : cov.skills.length === 0 ? (
            <p className="text-[15px] text-sand-500">{t("q.noskill")}</p>
          ) : (
            <>
              {!cov.ai_available && <p className="mb-4 text-sm text-sand-500">{t("q.ai.off")}</p>}
              <ul className="rounded-2xl bg-white px-6 ring-1 ring-sand-200">
                {cov.skills.map((sk) => (
                  <li key={sk.id} className="border-t border-sand-200 py-4 first:border-0">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold text-sand-800">{lang === "ar" ? sk.label_ar : sk.label_en}</p>
                        <p className="text-sm text-sand-500"><span dir="ltr">{sk.code}</span> · {gradeLabel(t, sk.grade)}</p>
                      </div>
                      <span className="text-sm tabular-nums text-sand-800">{t("q.col.active")} {sk.active} · {t("q.col.review")} {sk.in_review}</span>
                      <span className="flex gap-2">
                        <Button variant="secondary" onClick={() => { setOpen(open === sk.id ? null : sk.id); setNote(null); }}>{t("q.write")}</Button>
                        {cov.ai_available && (
                          <Button variant="text" disabled={busy === sk.id} onClick={() => propose(sk)}>
                            {busy === sk.id ? t("q.proposing") : t("q.propose")}
                          </Button>
                        )}
                      </span>
                    </div>
                    {note?.skill === sk.id && <p className="mt-2 text-sm text-sand-800">{note.text}</p>}
                    {open === sk.id && (
                      <QuestionForm skill={sk} onSent={() => { setOpen(null); setNote({ skill: sk.id, text: t("q.sent") }); load(); }} />
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

const EMPTY: QuestionDraft = { answer_format: "MCQ", stem_en: "", stem_ar: null, options: ["", "", "", ""], options_ar: ["", "", "", ""], answer: "" };

function QuestionForm({ skill, onSent }: { skill: QuestionSkill; onSent: () => void }) {
  const { t } = useLang();
  const [d, setD] = useState<QuestionDraft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const mcq = d.answer_format === "MCQ";
  const opts = d.options.map((o) => o.trim()).filter(Boolean);
  const ready = d.stem_en.trim() !== "" && d.answer.trim() !== "" && (!mcq || (opts.length >= 2 && opts.includes(d.answer)));
  const input = "mt-1 min-h-[44px] w-full rounded-xl border border-sand-300 bg-white px-3 text-[15px] outline-none focus:border-brand-600";
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const keep = d.options.map((o, i) => [o.trim(), (d.options_ar[i] ?? "").trim()] as const).filter(([o]) => o);
      const anyAr = keep.some(([, a]) => a);
      await api.questionCreate({
        competency_id: skill.id, answer_format: d.answer_format, stem_en: d.stem_en.trim(),
        stem_ar: d.stem_ar?.trim() || null,
        options: mcq ? keep.map(([o]) => o) : [], options_ar: mcq && anyAr ? keep.map(([o, a]) => a || o) : [],
        answer: d.answer.trim(),
      });
      onSent();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <div className="mt-4 rounded-xl bg-sand-50 p-4">
      <label className="block max-w-xs text-sm text-sand-500">{t("q.format")}
        <select value={d.answer_format} className={input}
          onChange={(e) => setD({ ...d, answer_format: e.target.value as QuestionDraft["answer_format"], answer: "" })}>
          {(["MCQ", "NUMERIC", "SHORT"] as const).map((f) => <option key={f} value={f}>{t(`q.format.${f}`)}</option>)}
        </select>
      </label>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <label className="text-sm text-sand-500">{t("q.stem_en")}
          <input dir="ltr" value={d.stem_en} onChange={(e) => setD({ ...d, stem_en: e.target.value })} className={input} />
        </label>
        <label className="text-sm text-sand-500">{t("q.stem_ar")}
          <input dir="rtl" value={d.stem_ar ?? ""} onChange={(e) => setD({ ...d, stem_ar: e.target.value })} className={input} />
        </label>
      </div>
      {mcq ? (
        <fieldset className="mt-3">
          <legend className="text-sm text-sand-500">{t("q.correct")}</legend>
          {d.options.map((o, i) => (
            <div key={i} className="mt-2 grid items-center gap-3 md:grid-cols-[auto_1fr_1fr]">
              <input type="radio" name={`ans-${skill.id}`} aria-label={`${t("q.correct")} · ${fill(t("q.option"), { n: i + 1 })}`}
                checked={o.trim() !== "" && d.answer === o.trim()} disabled={!o.trim()}
                onChange={() => setD({ ...d, answer: o.trim() })} className="h-5 w-5 accent-brand-600" />
              <input dir="ltr" placeholder={fill(t("q.option"), { n: i + 1 })} aria-label={fill(t("q.option"), { n: i + 1 })} value={o}
                onChange={(e) => { const options = [...d.options]; const was = options[i].trim(); options[i] = e.target.value;
                  setD({ ...d, options, answer: d.answer === was ? e.target.value.trim() : d.answer }); }}
                className={cx(input, "mt-0")} />
              <input dir="rtl" placeholder={fill(t("q.option_ar"), { n: i + 1 })} aria-label={fill(t("q.option_ar"), { n: i + 1 })}
                value={d.options_ar[i] ?? ""}
                onChange={(e) => { const options_ar = [...d.options_ar]; options_ar[i] = e.target.value; setD({ ...d, options_ar }); }}
                className={cx(input, "mt-0")} />
            </div>
          ))}
        </fieldset>
      ) : (
        <label className="mt-3 block max-w-xs text-sm text-sand-500">{t("q.answer")}
          <input dir="ltr" value={d.answer} onChange={(e) => setD({ ...d, answer: e.target.value })} className={input} />
        </label>
      )}
      {err && <p className="mt-3 text-sm text-sand-800">{err}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button disabled={!ready || busy} onClick={submit}>{t("q.send")}</Button>
        <p className="text-sm text-sand-500">{t("q.fourEyes")}</p>
      </div>
    </div>
  );
}
