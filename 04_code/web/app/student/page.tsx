"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell, useMe, useSignOut } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { QuestionLayout } from "@/components/QuestionLayout";
import { Button, ErrorPanel, Loading, Spinner, cx } from "@/components/ui";
import { ApiError, api, type MyHomework as MyHomeworkRow } from "@/lib/api";
import { fill } from "@/lib/i18n";
import { sound } from "@/lib/sound";
import { Dalil } from "@/components/ds/Dalil";
import { KitLottie } from "@/components/ds/KitLottie";
import { StudentHome } from "@/components/student/Home";
import { PauseDialog } from "@/components/student/PauseDialog";
import { HomeBar, RoundAction, STAGE_BODY, Stage, StageArt, StudentFrame, bigFor, familyOf } from "@/components/student/StudentShell";
import { useStudentAge, type StudentAge } from "@/components/student/age";
import type { ItemFigure, ExitQuestion, ItemContent, NextItem, Trajectory } from "@/lib/types";

// Écrans 22 à 24 (maquettes v3) : accueil, question, fin de séance. L'univers élève a sa propre
// barre, sur le pastel de la famille de la matière : la coque commune ne fournit que la session.

export default function StudentPage() {
  return (
    <AppShell chrome="none">
      <SessionFlow />
    </AppShell>
  );
}

type Phase = "intro" | "question" | "feedback" | "exit" | "done";

function SessionFlow() {
  const me = useMe();
  const { t, lang, dir } = useLang();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [item, setItem] = useState<NextItem | null>(null);
  const [phase, setPhase] = useState<Phase>("intro");
  const [selected, setSelected] = useState<string>("");
  const [pendingNext, setPendingNext] = useState<NextItem | null>(null);
  const [answered, setAnswered] = useState(0);
  // retours test 3 (U43) : en changeant de langue, la même option reste choisie (même rang)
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
  // Ce que l'élève doit savoir sans que ce soit une panne : matière sans mesure (U2), check-in fermé (U18).
  const [notice, setNotice] = useState<string | null>(null);
  const [startTraj, setStartTraj] = useState<Trajectory | null>(null);
  const [endTraj, setEndTraj] = useState<Trajectory | null>(null);
  // Matière de la séance, quand elle est connue (devoir : code des compétences ; entraînement
  // libre : maths) : elle donne la famille de couleur du fond. Inconnue (check-in rejoint par code) : sky.
  const [subject, setSubject] = useState<string | null>(null);
  const [pauseOpen, setPauseOpen] = useState(false);
  const age = useStudentAge();

  const studentId = me?.own_student_id;
  // Pause (retours test 2) : la session reste ouverte côté serveur ; on garde son identifiant pour
  // proposer « Reprendre » sur l'accueil, à la même question.
  // retours test 4 : l'enseignant ferme le check-in → l'élève est prévenu sans attendre sa réponse
  useEffect(() => {
    if (!sessionId || (phase !== "question" && phase !== "feedback")) return;
    const id = window.setInterval(() => {
      api.sessionStatus(sessionId).then((st) => {
        if (st.completed && st.stop_reason === "checkin_closed") {
          setNotice(t("session.closed"));
          setItem(null); setPhase("done");
        }
      }).catch(() => undefined);
    }, 8000);
    return () => window.clearInterval(id);
  }, [sessionId, phase, t]);

  // retours test 4 : la pause appartient à l'élève (tablette partagée : rien ne reste pour le suivant)
  const PAUSED_KEY = `atlas.session.paused.${studentId ?? "none"}`;
  const PAUSED_SUBJECT_KEY = `atlas.session.paused.subject.${studentId ?? "none"}`;
  const [paused, setPaused] = useState<string | null>(null);
  useEffect(() => { setPaused(studentId ? window.localStorage.getItem(PAUSED_KEY) : null); }, [phase, PAUSED_KEY, studentId]);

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

  // Design system : un seul son à la fin, jamais deux fêtes. « unlock » si une compétence vient
  // d'être débloquée (le seul moment de fête du produit), sinon « done ».
  useEffect(() => {
    if (phase !== "done" || !endTraj || (sessionId && !exitChecked)) return;
    const before = new Set((startTraj?.mastered ?? []).map((m) => m.label_en));
    const gained = !!startTraj && endTraj.mastered.some((m) => !before.has(m.label_en));
    sound.play(gained ? "unlock" : "done");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, endTraj, exitChecked]);

  async function begin(subjectCode?: string) {
    if (!studentId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      api.studentTrajectory(studentId).then(setStartTraj).catch(() => undefined);
      // L'entraînement libre se fait dans la matière affichée à l'accueil : celle de la classe
      // principale, ou celle que l'élève a choisie dans la barre. Sans matière passée (accueil pas
      // encore chargé), le serveur prend lui aussi celle de la classe principale (U2).
      const { session_id } = await api.startSession(studentId, subjectCode);
      setSubject(subjectCode ?? null);
      setSessionId(session_id);
      const first = await api.nextItem(session_id);
      handleNext(first);
      setPhase(first.done ? "done" : "question");
    } catch (e) {
      // U2 : matière sans question en mesure (éducation islamique) : on le dit sur l'accueil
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
      setSubject(window.localStorage.getItem(PAUSED_SUBJECT_KEY));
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
      // retours test 3 (U18) : l'enseignant a fermé le check-in pendant que l'élève répondait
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

  if (!studentId) return <StudentFrame><ErrorPanel detail={t("error.generic")} /></StudentFrame>;
  if (error) return <StudentFrame><ErrorPanel detail={error} /></StudentFrame>;

  async function startHomework(row: MyHomeworkRow) {
    if (!studentId) return;
    setBusy(true); setError(null);
    try {
      api.studentTrajectory(studentId).then(setStartTraj).catch(() => undefined);
      const { session_id } = await api.homeworkStart(row.id, lang);
      setSessionId(session_id);
      setSubject(row.competencies[0]?.code.split(".")[0] ?? null);
      const first = await api.nextItem(session_id);
      handleNext(first);
      setPhase(first.done ? "done" : "question");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const family = familyOf(subject);

  if (phase === "intro") {
    return <StudentHome paused={!!paused} busy={busy} age={age} notice={notice} onResume={resume} onBegin={begin} onStartHomework={startHomework} />;
  }

  if (phase === "exit" && sessionId) {
    return <ExitQuestionStep sessionId={sessionId} question={exitQ} onDone={exitDone} family={family} age={age} />;
  }

  if (phase === "done" && sessionId && !exitChecked) {
    return <StudentFrame family={family}><div className="mx-auto w-full max-w-2xl px-5 py-10"><Loading label={t("common.loading")} /></div></StudentFrame>;
  }

  if (phase === "done") {
    const before = new Set((startTraj?.mastered ?? []).map((m) => m.label_en));
    const unlocked = startTraj ? (endTraj?.mastered ?? []).filter((m) => !before.has(m.label_en)) : [];
    const lbl = (m: { label_en: string; label_ar: string }) => (lang === "ar" ? m.label_ar : m.label_en);
    const won = unlocked.length > 0;
    const next = endTraj?.next_step ? fill(t("stu.end.next"), { skill: lang === "ar" ? endTraj.next_step.skill_label_ar : endTraj.next_step.skill_label_en }) : null;
    const kitAge = age === "young" ? "young" : "middle";
    // Lycée : aucun personnage. Sinon Dalil ferme la séance ; avec un déblocage, il fête la tuile.
    const art = won ? (
      <div className="flex flex-col items-center">
        {age !== "senior" && <Dalil pose="celebrate" age={kitAge} size={age === "young" ? 220 : 180} className="at-cheer relative z-10 -mb-12 max-md:h-[130px] max-md:w-[130px]" />}
        {/* Compétence débloquée : la tuile teal, animée une fois (900 ms) ; pose fixe en mouvement réduit. */}
        <KitLottie src="/kit/V02/B3/light/unlock.json" size={age === "senior" ? 160 : 200}
          // eslint-disable-next-line @next/next/no-img-element
          fallback={<img src="/kit/V01/svg/tiles/light/unlocked.svg" alt="" width={190} height={190} className="at-pop" />} />
      </div>
    ) : age === "senior" ? undefined : (
      <StageArt src={`/kit/V02/C2/light/${dir}/${kitAge}/sessionDone.svg`} />
    );
    return (
      <StudentFrame family={family} celebrate={won}>
        <HomeBar />
        <Stage
          age={age}
          art={art}
          // U23 : « Mastered today », pas « unlocked » (la famille ne compte que les déblocages prouvés par un re-check)
          title={won ? t("done.unlocked") : t("session.done.title")}
          titleClass={won ? "text-mastered-text" : undefined}
          // S3 : ce qui vient d'être débloqué (teal), puis la prochaine étape. Jamais de note.
          lead={won ? <ul className="space-y-1">{unlocked.map((m) => <li key={m.label_en}>{lbl(m)}</li>)}</ul> : notice ? <p role="status">{notice}</p> : next}
          actions={
            <>
              <Button
                variant={me?.own_card ? "secondary" : "primary"}
                className={cx(bigFor(age), me?.own_card && "order-2 font-bold")}
                onClick={() => {
                  setSessionId(null);
                  setAnswered(0);
                  setExitQ(null);
                  setExitChecked(false);
                  setEndTraj(null);
                  setSubject(null);
                  setNotice(null);
                  setPhase("intro");
                }}
              >
                {t("session.done.home")}
              </Button>
              <Button variant={me?.own_card ? "primary" : "secondary"} className={cx(bigFor(age), "font-bold", me?.own_card && "order-1")} onClick={signOut}>{t("nav.signout")}</Button>
            </>
          }
        >
          {won && notice && <p className={STAGE_BODY} role="status">{notice}</p>}
          {won && next && <p className="font-display text-lg font-semibold">{next}</p>}
          <p className={STAGE_BODY}>{t(me?.own_card ? "enter.done.shared" : "done.nothing")}</p>
        </Stage>
      </StudentFrame>
    );
  }

  // question / saved
  const content: ItemContent | null =
    (lang === "ar" && item?.content_ar) ? item!.content_ar! : item?.content_en ?? null;
  const saved = phase === "feedback";
  const last = saved && (!pendingNext || pendingNext.done);

  return (
    <>
      <QuestionLayout
        family={family}
        age={age}
        answered={answered}
        saved={saved}
        maxItems={item?.max_items}
        fixedLength={item?.fixed_length}
        leading={<RoundAction label={t("session.pause")} onClick={() => setPauseOpen(true)} />}
        stem={content?.stem ?? ""}
        figure={content?.figure ?? null}
        optionFigures={content?.option_figures ?? null}
        format={item?.answer_format}
        options={Array.isArray(content?.options) ? content!.options! : null}
        selected={selected}
        onSelect={setSelected}
        // retours test 5 (V22) : une question de banque sans arabe le dit, comme dans une évaluation
        note={lang === "ar" && item && !item.content_ar ? `${t("stu.q.noarabic")} ${t("session.notimer")}` : t("session.notimer")}
        stemDir={lang === "ar" && item && !item.content_ar ? "ltr" : undefined}
        action={
          saved ? (
            <Button className={cx(bigFor(age), "sm:min-w-[180px]")} onClick={advance}>{last ? t("session.finish") : t("session.next")}</Button>
          ) : (
            <Button className={cx(bigFor(age), "sm:min-w-[180px]")} disabled={!selected.trim() || busy} onClick={submit}>
              {busy ? <Spinner className="text-white" /> : t("session.submit")}
            </Button>
          )
        }
      />
      {pauseOpen && (
        <PauseDialog
          onKeep={() => setPauseOpen(false)}
          onPause={() => {
            // Pause (retours test 2) : la séance reste ouverte côté serveur ; on garde son identifiant.
            if (sessionId) window.localStorage.setItem(PAUSED_KEY, sessionId);
            if (subject) window.localStorage.setItem(PAUSED_SUBJECT_KEY, subject);
            else window.localStorage.removeItem(PAUSED_SUBJECT_KEY);
            setPauseOpen(false);
            setSessionId(null); setItem(null); setAnswered(0); setExitQ(null); setExitChecked(false); setSubject(null); setPhase("intro");
          }}
        />
      )}
    </>
  );
}

/** Refonte E2 / G3 : question de sortie écrite par l'école (au plus une), posée après la dernière
 * question dans la même mise en page. HORS MESURE : la réponse ne change jamais la maîtrise. */
function ExitQuestionStep({ sessionId, question, onDone, family, age }: {
  sessionId: string; question: ExitQuestion | null; onDone: () => void; family: ReturnType<typeof familyOf>; age: StudentAge;
}) {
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
      family={family}
      age={age}
      answered={0}
      progress={false}
      saved={saved}
      stem={question.content.stem}
      figure={(question.content as { figure?: ItemFigure | null }).figure ?? null}
      stemDir={question.language === "ar" ? "rtl" : "ltr"}
      format={question.answer_format}
      options={question.content.options ?? null}
      selected={answer}
      onSelect={setAnswer}
      context={t("exit.title")}
      note={t("exit.note")}
      action={
        saved ? (
          <Button className={cx(bigFor(age), "sm:min-w-[180px]")} onClick={onDone}>{t("session.finish")}</Button>
        ) : (
          <Button className={cx(bigFor(age), "sm:min-w-[180px]")} disabled={!answer.trim() || busy} onClick={send}>
            {busy ? <Spinner className="text-white" /> : t("session.submit")}
          </Button>
        )
      }
    />
  );
}
