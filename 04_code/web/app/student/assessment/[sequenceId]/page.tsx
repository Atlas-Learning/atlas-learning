"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { QuestionLayout } from "@/components/QuestionLayout";
import { Dalil } from "@/components/ds/Dalil";
import { BIG, HomeBar, RoundAction, STAGE_BODY, Stage, StudentFrame, bigFor } from "@/components/student/StudentShell";
import { useStudentAge } from "@/components/student/age";
import { Button, ErrorPanel, Loading, buttonClass, cx } from "@/components/ui";
import type { SequenceQuestion } from "@/lib/types";
import { api } from "@/lib/api";

// Écran 26 (maquettes v3 EleveEvaluation, EleveEvaluationFin, EleveEvaluationFermee).
// Phase I, I4 · l'élève passe l'évaluation de son enseignant : ses questions, dans son ordre, la
// même mise en page qu'une session. « Réponse enregistrée », jamais de note : le résultat va dans
// son dossier, pour l'enseignant, et ne change pas sa maîtrise Atlas.
export default function StudentSequencePage() {
  return (
    <AppShell chrome="none">
      <Run />
    </AppShell>
  );
}

function Run() {
  const { t, lang } = useLang();
  const { sequenceId } = useParams<{ sequenceId: string }>();
  const [q, setQ] = useState<SequenceQuestion | null>(null);
  const [pending, setPending] = useState<SequenceQuestion | null>(null);
  const [selected, setSelected] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.sequenceNext(sequenceId, lang).then(setQ).catch((e) => setError((e as Error).message));
  }, [sequenceId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    if (!q?.item_id || !selected.trim()) return;
    setBusy(true);
    try {
      const next = await api.sequenceAnswer(sequenceId, { item_id: q.item_id, answer: selected, lang });
      setPending(next);
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function goNext() {
    setQ(pending);
    setPending(null);
    setSelected("");
    setSaved(false);
  }

  const age = useStudentAge();
  // La matière d'une évaluation n'est pas donnée à l'élève : fond sky.
  if (error) return <StudentFrame><HomeBar /><div className="mx-auto w-full max-w-2xl px-5 py-6"><ErrorPanel detail={error} /></div></StudentFrame>;
  if (!q) return <StudentFrame><div className="mx-auto w-full max-w-2xl px-5 py-10"><Loading label={t("common.loading")} /></div></StudentFrame>;
  if (q.done) {
    const closed = (q.n_answered ?? 0) < q.total;
    return (
      <StudentFrame>
        <HomeBar />
        <Stage
          age={age}
          art={age === "senior" ? undefined : <Dalil pose={closed ? "neutral" : "proud"} age={age === "young" ? "young" : "middle"} size={300} className="max-md:h-[160px] max-md:w-[160px]" />}
          title={closed ? <span dir="auto">{q.title}</span> : t("seq.student.done.title")}
          actions={<Link href="/student" className={buttonClass("primary", bigFor(age))}>{t("seq.student.back")}</Link>}
        >
          <p className={STAGE_BODY}>{closed ? t("seq.student.closed") : t("seq.student.done.body")}</p>
        </Stage>
      </StudentFrame>
    );
  }
  const content = q.content!;
  const answered = (q.position ?? 1) - 1;
  return (
    <QuestionLayout
      age={age}
      answered={saved ? answered + 1 : answered} saved={saved} stem={content.stem ?? ""} format={q.answer_format}
      options={content.options ?? null} selected={selected} onSelect={setSelected}
      stemDir={q.language === "ar" ? "rtl" : "ltr"} maxItems={q.total} fixedLength
      figure={content.figure ?? null} optionFigures={content.option_figures ?? null}
      // Chaque réponse est enregistrée à l'envoi : quitter ramène à l'accueil, où l'évaluation se reprend.
      leading={<RoundAction label={t("seq.student.back")} href="/student" />}
      context={q.title}
      // retours test 4 : une question sans arabe le dit, au lieu de passer à l'anglais en silence
      note={lang === "ar" && q.language !== "ar" ? `${t("stu.q.noarabic")} ${t("stu.seq.note")}` : t("stu.seq.note")}
      action={saved ? (
        <Button className={cx(BIG, "sm:min-w-[180px]")} onClick={goNext}>{pending && !pending.done ? t("session.next") : t("seq.student.done.title")}</Button>
      ) : (
        <Button className={cx(BIG, "sm:min-w-[180px]")} onClick={submit} disabled={busy || !selected.trim()}>{t("session.submit")}</Button>
      )}
    />
  );
}
