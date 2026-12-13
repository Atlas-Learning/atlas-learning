"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { QuestionLayout, SavedNote } from "@/components/QuestionLayout";
import { Button, ErrorPanel, Loading, buttonClass } from "@/components/ui";
import type { SequenceQuestion } from "@/lib/types";
import { api } from "@/lib/api";

// Phase I, I4 · l'élève passe l'évaluation de son enseignant : ses questions, dans son ordre, la
// même mise en page qu'une session. « Réponse enregistrée », jamais de note : le résultat va dans
// son dossier, pour l'enseignant, et ne change pas sa maîtrise Atlas.
export default function StudentSequencePage() {
  return (
    <AppShell>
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

  if (error) return <div className="mx-auto max-w-2xl py-10"><ErrorPanel detail={error} /></div>;
  if (!q) return <Loading label={t("common.loading")} />;
  if (q.done) {
    const closed = (q.n_answered ?? 0) < q.total;
    return (
      <div className="mx-auto flex max-w-2xl flex-col items-center py-16 text-center">
        <h1 className="text-3xl font-semibold text-sand-800">{closed ? q.title : t("seq.student.done.title")}</h1>
        <p className="mt-3 text-lg text-sand-600">{closed ? t("seq.student.closed") : t("seq.student.done.body")}</p>
        <Link href="/student" className={buttonClass("primary", "mt-8")}>{t("seq.student.back")}</Link>
      </div>
    );
  }
  const content = q.content!;
  const answered = (q.position ?? 1) - 1;
  return (
    <QuestionLayout
      answered={saved ? answered + 1 : answered} saved={saved} stem={content.stem ?? ""} format={q.answer_format}
      options={content.options ?? null} selected={selected} onSelect={setSelected}
      stemDir={q.language === "ar" ? "rtl" : "ltr"} maxItems={q.total} fixedLength
      figure={content.figure ?? null} optionFigures={content.option_figures ?? null}
      eyebrow={<p className="mb-3 text-sm font-semibold text-brand-700" dir="auto">{q.title}</p>}
      footer={saved ? (
        <>
          <SavedNote />
          <Button onClick={goNext}>{pending && !pending.done ? t("session.next") : t("seq.student.done.title")}</Button>
        </>
      ) : (
        <>
          <span />
          <Button onClick={submit} disabled={busy || !selected.trim()}>{t("session.submit")}</Button>
        </>
      )}
    />
  );
}
