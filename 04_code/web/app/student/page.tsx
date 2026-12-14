"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import Link from "next/link";
import { AppShell, useMe, useSignOut } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { MathText } from "@/components/MathText";
import { Figure } from "@/components/Figure";
import { QuestionLayout, SavedNote } from "@/components/QuestionLayout";
import { Button, ErrorPanel, Loading, MasteryPill, Spinner, StatusPill, buttonClass, cx } from "@/components/ui";
import { api, type MyHomework as MyHomeworkRow, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill } from "@/lib/i18n";
import type {
  ItemFigure,
  ExitQuestion, ItemContent, MySequence, NextItem, Trajectory } from "@/lib/types";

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
  // retours test 3 : en changeant de langue, la même option reste choisie (même rang)
  const prevLang = useRef(lang);
  useEffect(() => {
    const from = prevLang.current;
    prevLang.current = lang;
    if (from === lang || !item || !selected) return;
    const opts = (l: string) => ((l === "ar" && item.content_ar) ? item.content_ar : item.content_en)?.options;
    const a = opts(from), b = opts(lang);
    if (Array.isArray(a) && Array.isArray(b)) {
      const i = a.indexOf(selected);
      if (i >= 0 && b[i] !== undefined) setSelected(b[i]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  const [exitQ, setExitQ] = useState<ExitQuestion | null>(null);
  const [exitChecked, setExitChecked] = useState(false);
  const signOut = useSignOut();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [startTraj, setStartTraj] = useState<Trajectory | null>(null);
  const [endTraj, setEndTraj] = useState<Trajectory | null>(null);

  const studentId = me?.own_student_id;
  const confirm = useConfirm();
  // Pause (retours test 2) : la session reste ouverte côté serveur ; on garde son identifiant pour
  // proposer « Reprendre » sur l'accueil, à la même question.
  const PAUSED_KEY = "atlas.session.paused";
  const [paused, setPaused] = useState<string | null>(null);
  useEffect(() => { setPaused(window.localStorage.getItem(PAUSED_KEY)); }, [phase]);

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
      // matière sans question en mesure (éducation islamique) : on le dit sur l'accueil
      if (e instanceof ApiError && e.status === 409) setNotice(t("session.nomeasure"));
      else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function handleNext(next: NextItem) {
    if (next.done) {
      window.localStorage.removeItem(PAUSED_KEY);
      setPhase("done");
      setItem(null);
    } else {
      setItem(next);
      setSelected("");
      // reprise (code saisi à nouveau, pause) : la position vient du serveur, pas d'un compteur local
      if (next.position) setAnswered(next.position - 1);
    }
  }

  async function resume() {
    if (!paused) return;
    setBusy(true); setError(null);
    try {
      const first = await api.nextItem(paused);
      setSessionId(paused);
      window.localStorage.removeItem(PAUSED_KEY);
      handleNext(first);
      setPhase(first.done ? "done" : "question");
    } catch {
      window.localStorage.removeItem(PAUSED_KEY);   // session close ou expirée : on repart de l'accueil
      setPaused(null);
    } finally {
      setBusy(false);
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
      // retours test 3 : l'enseignant a fermé le check-in pendant que l'élève répondait
      if (e instanceof ApiError && e.status === 409) {
        setNotice(t("session.closed"));
        window.localStorage.removeItem(PAUSED_KEY);
        setItem(null); setPhase("done");
      } else setError((e as Error).message);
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
        {/* retours test 2 : l'élève voit son prénom ; un seul bouton principal (rejoindre la classe) */}
        {me?.display_name && <p className="mb-6 text-xl font-semibold text-sand-800">{fill(t("student.hello"), { name: me.display_name })}</p>}
        {paused && (
          <div className="mb-8 flex w-full max-w-xl flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-6 py-4 text-start ring-1 ring-sand-200">
            <p className="text-[15px] font-semibold text-sand-800">{t("session.resume.title")}</p>
            <Button disabled={busy} onClick={resume}>{t("session.resume")}</Button>
          </div>
        )}
        <MySequences />
        <MyHomework busy={busy} onStart={startHomework} />
        <h1 className="text-3xl font-semibold text-sand-800 sm:text-4xl">{t("session.start")}</h1>
        <p className="mt-3 max-w-md text-lg text-sand-500">{t("session.start.body")}</p>
        {notice && <p className="mt-4 max-w-md rounded-xl bg-sand-100 px-4 py-3 text-[15px] text-sand-800" role="status">{notice}</p>}
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/student/join" className={buttonClass(paused ? "secondary" : "primary", "px-8 py-3.5 text-lg")}>{t("join.cta")}</Link>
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
        {notice && <p className="mb-6 max-w-md rounded-xl bg-sand-100 px-4 py-3 text-[15px] text-sand-800" role="status">{notice}</p>}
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
              setNotice(null);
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
      onPause={async () => {
        if (!(await confirm({ title: t("session.pause.title"), body: t("session.pause.confirm"), confirmLabel: t("session.pause") }))) return;
        if (sessionId) window.localStorage.setItem(PAUSED_KEY, sessionId);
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
            <Button variant="secondary" disabled={busy} onClick={() => onStart(r.id)}>{r.status === "in_progress" ? t("hw.mine.continue") : t("hw.mine.start")}</Button>
          </li>
        ))}
      </ul>
      {done.length > 0 && <p className="mt-3 text-sm text-sand-500">{fill(t("hw.mine.done"), { n: done.length })}</p>}
    </section>
  );
}

/** Phase I (I4) : évaluations de l'enseignant à faire (ses questions, dans son ordre). Hors mesure. */
function MySequences() {
  const { t, lang } = useLang();
  const [rows, setRows] = useState<MySequence[] | null>(null);
  useEffect(() => {
    api.mySequences().then((r) => setRows(r.sequences)).catch(() => setRows([]));
  }, []);
  const open = (rows ?? []).filter((r) => r.status !== "done");
  if (open.length === 0) return null;
  return (
    <section className="mb-10 w-full max-w-2xl text-start">
      <h2 className="text-xl font-semibold text-sand-800">{t("seq.student.title")}</h2>
      <ul className="mt-3 space-y-3">
        {open.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-4 rounded-2xl bg-white px-5 py-4 ring-1 ring-sand-200">
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-semibold text-sand-800" dir="auto">{r.title}</p>
              <p className="mt-0.5 text-sm text-sand-500">
                {[fill(t("seq.questions"), { n: r.n_items }), r.due_on ? fill(t("seq.due"), { d: formatDate(r.due_on, lang) }) : null,
                  r.status === "in_progress" ? fill(t("hw.mine.progress"), { a: r.n_answered, n: r.n_items }) : null].filter(Boolean).join(" · ")}
              </p>
              {r.note && <p className="mt-1 text-[15px] text-sand-800" dir="auto">{r.note}</p>}
            </div>
            <Link href={`/student/assessment/${r.id}`} className={buttonClass("secondary")}>
              {r.status === "in_progress" ? t("seq.student.continue") : t("seq.student.start")}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
