"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe, useSignOut } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { MathText } from "@/components/MathText";
import { Figure } from "@/components/Figure";
import { Button, ErrorPanel, Loading, MasteryPill, Spinner, StatusPill, buttonClass, cx } from "@/components/ui";
import { api, type MyHomework as MyHomeworkRow } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill } from "@/lib/i18n";
import type {
  ItemFigure,
  ExitQuestion, ItemContent, NextItem, Trajectory } from "@/lib/types";

export default function StudentPage() {
  return (
    <AppShell narrow>
      <SessionFlow />
    </AppShell>
  );
}

type Phase = "intro" | "question" | "feedback" | "exit" | "done";

function SessionFlow() {
  const me = useMe();
  const { t, lang } = useLang();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [item, setItem] = useState<NextItem | null>(null);
  const [phase, setPhase] = useState<Phase>("intro");
  const [selected, setSelected] = useState<string>("");
  const [pendingNext, setPendingNext] = useState<NextItem | null>(null);
  const [answered, setAnswered] = useState(0);
  const [exitQ, setExitQ] = useState<ExitQuestion | null>(null);
  const [exitChecked, setExitChecked] = useState(false);
  const signOut = useSignOut();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startTraj, setStartTraj] = useState<Trajectory | null>(null);
  const [endTraj, setEndTraj] = useState<Trajectory | null>(null);

  const studentId = me?.own_student_id;

  // S1 → S2 : une session de check-in déjà ouverte (?session=) démarre sans intro.
  useEffect(() => {
    if (!studentId) return;
    const sid = new URLSearchParams(window.location.search).get("session");
    if (!sid || sessionId) return;
    api.studentTrajectory(studentId).then(setStartTraj).catch(() => undefined);
    setSessionId(sid);
    api.nextItem(sid).then((first) => { handleNext(first); setPhase(first.done ? "done" : "question"); })
      .catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  // S3 : à la fin, l'état après pour mettre en avant ce qui vient d'être débloqué.
  useEffect(() => {
    if (phase !== "done" || !studentId) return;
    api.studentTrajectory(studentId).then(setEndTraj).catch(() => undefined);
  }, [phase, studentId]);

  // E2 : avant l'écran de fin, au plus une question de sortie de l'école (hors mesure).
  useEffect(() => {
    if (phase !== "done" || exitChecked || !sessionId) return;
    api.exitQuestion(sessionId, lang)
      .then((r) => {
        setExitChecked(true);
        if (r.question) { setExitQ(r.question); setPhase("exit"); }
      })
      .catch(() => setExitChecked(true));
  }, [phase, exitChecked, sessionId, lang]);
  const exitDone = useCallback(() => setPhase("done"), []);

  async function begin() {
    if (!studentId) return;
    setBusy(true);
    setError(null);
    try {
      api.studentTrajectory(studentId).then(setStartTraj).catch(() => undefined);
      const { session_id } = await api.startSession(studentId);
      setSessionId(session_id);
      const first = await api.nextItem(session_id);
      handleNext(first);
      setPhase(first.done ? "done" : "question");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function handleNext(next: NextItem) {
    if (next.done) {
      setPhase("done");
      setItem(null);
    } else {
      setItem(next);
      setSelected("");
    }
  }

  async function submit() {
    if (!sessionId || !item?.item_id || !selected) return;
    setBusy(true);
    try {
      const res = await api.submitResponse(sessionId, item.item_id, selected, lang);
      setAnswered((n) => n + 1);
      // On garde l'item courant pour le feedback ; le payload contient déjà le SUIVANT.
      setPendingNext(res);
      setPhase("feedback");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function advance() {
    const next = pendingNext;
    setPendingNext(null);
    if (next) handleNext(next);
    if (next && !next.done) setPhase("question");
    else setPhase("done");
  }

  if (!studentId) return <ErrorPanel detail={t("error.generic")} />;
  if (error) return <ErrorPanel detail={error} />;

  async function startHomework(id: string) {
    if (!studentId) return;
    setBusy(true); setError(null);
    try {
      api.studentTrajectory(studentId).then(setStartTraj).catch(() => undefined);
      const { session_id } = await api.homeworkStart(id, lang);
      setSessionId(session_id);
      const first = await api.nextItem(session_id);
      handleNext(first);
      setPhase(first.done ? "done" : "question");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (phase === "intro") {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center py-10 text-center">
        <MyHomework busy={busy} onStart={startHomework} />
        <h1 className="text-3xl font-semibold text-sand-800 sm:text-4xl">{t("session.start")}</h1>
        <p className="mt-3 max-w-md text-lg text-sand-500">{t("session.start.body")}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/student/join" className={buttonClass("primary", "px-8 py-3.5 text-lg")}>{t("join.cta")}</Link>
          <Button variant="secondary" className="px-8 py-3.5 text-lg" disabled={busy} onClick={begin}>
            {busy ? <Spinner /> : t("session.begin")}
          </Button>
        </div>
      </div>
    );
  }

  if (phase === "exit" && sessionId) {
    return <ExitQuestionStep sessionId={sessionId} question={exitQ} onDone={exitDone} />;
  }

  if (phase === "done" && sessionId && !exitChecked) return <Loading label={t("common.loading")} />;

  if (phase === "done") {
    const before = new Set((startTraj?.mastered ?? []).map((m) => m.label_en));
    const unlocked = startTraj ? (endTraj?.mastered ?? []).filter((m) => !before.has(m.label_en)) : [];
    const lbl = (m: { label_en: string; label_ar: string }) => (lang === "ar" ? m.label_ar : m.label_en);
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center py-10 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-teal-50 text-teal-700" aria-hidden>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
        <h1 className="mt-6 text-3xl font-semibold text-sand-800 sm:text-4xl">{t("session.done.title")}</h1>
        <p className="mt-3 max-w-lg text-lg text-sand-500">{t("done.nothing")}</p>
        {/* S3 : ce qui vient d'être débloqué (teal), puis la prochaine étape (ambre). Jamais de note. */}
        {(unlocked.length > 0 || endTraj?.next_step) && (
          <div className="mt-8 w-full max-w-lg divide-y divide-sand-200 rounded-2xl bg-white px-6 ring-1 ring-sand-200">
            {unlocked.length > 0 && (
              <div className="py-5">
                <StatusPill tone="teal">{t("done.unlocked")}</StatusPill>
                <ul className="mt-2 space-y-1">
                  {unlocked.map((m) => <li key={m.label_en} className="text-lg font-semibold text-sand-800">{lbl(m)}</li>)}
                </ul>
              </div>
            )}
            {endTraj?.next_step && (
              <div className="py-5">
                <MasteryPill state="next">{t("done.next")}</MasteryPill>
                <p className="mt-2 text-lg font-semibold text-sand-800">
                  {lang === "ar" ? endTraj.next_step.skill_label_ar : endTraj.next_step.skill_label_en}
                </p>
              </div>
            )}
          </div>
        )}
        <div className="mt-8 grid w-full max-w-sm grid-cols-2 gap-3">
          <Button
            variant="secondary"
            className="py-3"
            onClick={() => {
              setSessionId(null);
              setAnswered(0);
              setExitQ(null);
              setExitChecked(false);
              setEndTraj(null);
              setPhase("intro");
            }}
          >
            {t("session.done.home")}
          </Button>
          <Button variant="secondary" className="py-3" onClick={signOut}>{t("nav.signout")}</Button>
        </div>
      </div>
    );
  }

  // question / saved
  const content: ItemContent | null =
    (lang === "ar" && item?.content_ar) ? item!.content_ar! : item?.content_en ?? null;
  const saved = phase === "feedback";
  const last = saved && (!pendingNext || pendingNext.done);

  return (
    <QuestionLayout
      answered={answered}
      saved={saved}
      maxItems={item?.max_items}
      fixedLength={item?.fixed_length}
      onPause={() => {
        if (!window.confirm(t("session.pause.confirm"))) return;
        setSessionId(null); setItem(null); setAnswered(0); setExitQ(null); setExitChecked(false); setPhase("intro");
      }}
      stem={content?.stem ?? ""}
      figure={content?.figure ?? null}
      optionFigures={content?.option_figures ?? null}
      format={item?.answer_format}
      options={Array.isArray(content?.options) ? content!.options! : null}
      selected={selected}
      onSelect={setSelected}
      footer={
        saved ? (
          <>
            <SavedNote />
            <Button className="px-8 py-3.5 text-lg" onClick={advance}>{last ? t("session.finish") : t("session.next")}</Button>
          </>
        ) : (
          <>
            <p className="text-[15px] text-sand-500">{t("session.notimer")}</p>
            <Button className="px-8 py-3.5 text-lg" disabled={!selected.trim() || busy} onClick={submit}>
              {busy ? <Spinner className="text-white" /> : t("session.submit")}
            </Button>
          </>
        )
      }
    />
  );
}

/** Mise en page commune d'une question (session et question de sortie) : points de progression,
 * énoncé, grandes cibles, barre du bas. La réponse choisie est cochée ; après validation, elle reste
 * cochée et les autres passent en gris. Aucun « juste / faux » : la session mesure, elle ne note pas. */
function QuestionLayout({
  answered, saved, stem, format, options, selected, onSelect, footer, eyebrow, dots = true, stemDir,
  maxItems, fixedLength, onPause, figure, optionFigures,
}: {
  answered: number; saved: boolean; stem: string; format?: string | null; options: string[] | null;
  selected: string; onSelect: (v: string) => void; footer: React.ReactNode; eyebrow?: React.ReactNode;
  dots?: boolean; stemDir?: "ltr" | "rtl"; maxItems?: number; fixedLength?: boolean; onPause?: () => void;
  figure?: ItemFigure | null; optionFigures?: (ItemFigure | null)[] | null;
}) {
  const { t } = useLang();
  // H9/H10 : autant de points que le maximum annoncé (15 en check-in, n en devoir) ; les points
  // suivent le sens de lecture (pas de data-ltr : en arabe, ils partent de la droite, H16).
  const current = saved ? answered : answered + 1;
  // tous les points si la longueur est fixe (devoir) ou courte (check-in, 15) ; sinon (entraînement
  // libre, 25 au plus) l'affichage compact, le texte donne le maximum
  const total = maxItems && maxItems > 0 && (fixedLength || maxItems <= 15) ? Math.max(maxItems, current) : Math.max(answered + 1, 6);
  // Points : répondues en plein, la suivante cerclée (maquettes v2 « question », « après validation »).
  return (
    <div className="mx-auto max-w-3xl py-8 sm:py-14">
      {dots && (
        <div className="mb-8">
        <div className="flex flex-wrap items-center gap-2.5" aria-hidden>
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={cx(
                "h-3 w-3 rounded-full",
                i < answered ? "bg-brand-600" : i === answered ? "bg-white ring-2 ring-inset ring-brand-600" : "bg-sand-200",
              )}
            />
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-4">
          <p className="text-sm text-sand-500">
            {maxItems ? fill(t(fixedLength ? "session.position.fixed" : "session.position.max"), { k: current, n: maxItems })
              : `${t("session.progress")} ${current}`}
          </p>
          {onPause && <button onClick={onPause} className="text-sm font-semibold text-brand-600 hover:underline">{t("session.pause")}</button>}
        </div>
        </div>
      )}
      {eyebrow}
      <h1 className="text-2xl font-semibold leading-snug text-sand-800 sm:text-4xl" dir={stemDir ?? "auto"}>
        <MathText text={stem} />
      </h1>
      {/* Phase I : figure de l'énoncé (image déposée ou SVG généré) */}
      <Figure figure={figure} className="mt-6" />

      {format === "MCQ" && options && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2" role="radiogroup">
          {options.map((opt, oi) => {
            const active = selected === opt;
            const ofig = optionFigures?.[oi] ?? null;
            return (
              <button
                key={opt}
                role="radio"
                aria-checked={active}
                disabled={saved}
                onClick={() => onSelect(opt)}
                className={cx(
                  "num flex min-h-[5.5rem] items-center justify-center gap-3 rounded-2xl border-2 px-5 py-5 text-2xl font-semibold transition-colors",
                  active ? "border-brand-600 bg-brand-50 text-sand-800" : "border-sand-300 bg-white",
                  !active && (saved ? "text-sand-500" : "text-sand-800 hover:border-brand-300"),
                )}
              >
                {active && <CheckDot />}
                {ofig ? <span className="flex flex-col items-center gap-2"><Figure figure={ofig} /><MathText text={opt} /></span> : <MathText text={opt} />}
              </button>
            );
          })}
        </div>
      )}

      {(format === "NUMERIC" || format === "SHORT") && (
        <div className="mt-8">
          <label className="mb-2 block text-[15px] font-semibold text-sand-800">{t("session.your.answer")}</label>
          <input
            value={selected}
            disabled={saved}
            autoFocus
            inputMode={format === "NUMERIC" ? "decimal" : "text"}
            onChange={(e) => onSelect(e.target.value)}
            className={cx(
              "num w-full rounded-2xl border-2 bg-white px-5 py-5 text-center text-2xl font-semibold outline-none sm:w-80",
              saved ? "border-brand-600 bg-brand-50 text-sand-800" : "border-sand-300 text-sand-800 focus:border-brand-600",
            )}
            data-ltr
          />
        </div>
      )}

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4">{footer}</div>
    </div>
  );
}

function CheckDot() {
  return (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-600 text-white" aria-hidden>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  );
}

function SavedNote() {
  const { t } = useLang();
  return (
    <p className="flex items-center gap-3 text-lg font-semibold text-sand-800" role="status">
      <span className="grid h-8 w-8 place-items-center rounded-full bg-teal-50 text-teal-700" aria-hidden>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
      {t("session.saved")}
    </p>
  );
}

/** Refonte E2 / G3 : question de sortie écrite par l'école (au plus une), posée après la dernière
 * question dans la même mise en page. HORS MESURE : la réponse ne change jamais la maîtrise. */
function ExitQuestionStep({ sessionId, question, onDone }: { sessionId: string; question: ExitQuestion | null; onDone: () => void }) {
  const { t } = useLang();
  const [answer, setAnswer] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!question) onDone();
  }, [question, onDone]);
  if (!question) return null;
  async function send() {
    if (!question || !answer.trim()) return;
    setBusy(true);
    try {
      await api.exitAnswer(sessionId, question.item_id, answer);
    } catch {
      // une question de sortie perdue ne bloque jamais l'élève
    } finally {
      setBusy(false);
      setSaved(true);
    }
  }
  return (
    <QuestionLayout
      answered={0}
      dots={false}
      saved={saved}
      stem={question.content.stem}
      figure={(question.content as { figure?: ItemFigure | null }).figure ?? null}
      stemDir={question.language === "ar" ? "rtl" : "ltr"}
      format={question.answer_format}
      options={question.content.options ?? null}
      selected={answer}
      onSelect={setAnswer}
      eyebrow={<p className="mb-3 text-[15px] font-semibold text-sand-500">{t("exit.title")}</p>}
      footer={
        saved ? (
          <>
            <SavedNote />
            <Button className="px-8 py-3.5 text-lg" onClick={onDone}>{t("session.finish")}</Button>
          </>
        ) : (
          <>
            <p className="text-[15px] text-sand-500">{t("exit.note")}</p>
            <Button className="px-8 py-3.5 text-lg" disabled={!answer.trim() || busy} onClick={send}>
              {busy ? <Spinner className="text-white" /> : t("session.submit")}
            </Button>
          </>
        )
      }
    />
  );
}

/** F3 · « Mes devoirs » : les devoirs maison ouverts, à commencer ou reprendre, sans code. */
function MyHomework({ busy, onStart }: { busy: boolean; onStart: (id: string) => void }) {
  const { t, lang } = useLang();
  const [rows, setRows] = useState<MyHomeworkRow[] | null>(null);
  useEffect(() => {
    api.myHomework().then((r) => setRows(r.homework)).catch(() => setRows([]));
  }, []);
  const open = (rows ?? []).filter((r) => r.status !== "done");
  const done = (rows ?? []).filter((r) => r.status === "done");
  if (!rows || rows.length === 0) return null;
  return (
    <section className="mb-10 w-full max-w-2xl text-start">
      <h2 className="text-xl font-semibold text-sand-800">{t("hw.mine")}</h2>
      {open.length === 0 && <p className="mt-2 text-[15px] text-sand-500">{t("hw.mine.alldone")}</p>}
      <ul className="mt-3 space-y-3">
        {open.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-4 rounded-2xl bg-white px-5 py-4 ring-1 ring-sand-200">
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-semibold text-sand-800">{r.competencies.map((c) => (lang === "ar" ? c.label_ar : c.label_en)).join(" · ")}</p>
              <p className="mt-0.5 text-sm text-sand-500">
                {[fill(t("hw.due"), { d: formatDate(r.due_on, lang) }), fill(t("hw.questions"), { n: r.n_questions }),
                  r.status === "in_progress" ? fill(t("hw.mine.progress"), { a: r.answered, n: r.n_questions }) : null].filter(Boolean).join(" · ")}
              </p>
              {r.note && <p className="mt-1 text-[15px] text-sand-800" dir="auto">{r.note}</p>}
              {r.reminded && <StatusPill tone="amber" className="mt-2">{t("hw.mine.reminded")}</StatusPill>}
            </div>
            <Button disabled={busy} onClick={() => onStart(r.id)}>{r.status === "in_progress" ? t("hw.mine.continue") : t("hw.mine.start")}</Button>
          </li>
        ))}
      </ul>
      {done.length > 0 && <p className="mt-3 text-sm text-sand-500">{fill(t("hw.mine.done"), { n: done.length })}</p>}
    </section>
  );
}
