"use client";

import { useCallback, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { Dialog, linkClass } from "@/components/teacher-tools/kit";
import { api } from "@/lib/api";
import type { TutorExplanation } from "@/lib/types";

/**
 * Tuteur causal interrogeable (Mouvement 04) — le moteur « parle ».
 * Explique « pourquoi cet exercice » à partir du diagnostic cause-racine, à la demande.
 * Déterministe, sans PII : un repli, pas une boucle d'engagement.
 * Maquettes v3 (planche « Dialogues ») : l'explication s'ouvre dans un dialogue.
 */
export function TutorExplain({ studentId, gapCode }: { studentId: string; gapCode: string; studentName?: string }) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<TutorExplanation | null>(null);
  const [loading, setLoading] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  const show = async () => {
    setOpen(true);
    if (!data) {
      setLoading(true);
      try {
        setData(await api.tutorExplain(studentId, gapCode));
      } finally {
        setLoading(false);
      }
    }
  };

  const headline = data && (lang === "ar" ? data.headline_ar : data.headline_en);
  const why = data && (lang === "ar" ? data.why_ar : data.why_en);

  return (
    <>
      <button type="button" onClick={show} aria-haspopup="dialog" className={linkClass}>{t("tutor.why")}</button>
      {open && (
        <Dialog title={t("tutor.why")} labelledBy="tutor-title" onClose={close}
          footer={<Button onClick={close}>{t("common.close")}</Button>}>
          {loading || !data ? (
            <div role="status" className="flex flex-col gap-2.5 py-1">
              <span className="block h-4 w-[90%] animate-pulse rounded-full bg-unmeasured" />
              <span className="block h-4 w-[70%] animate-pulse rounded-full bg-unmeasured" />
              <span className="sr-only">{t("tutor.loading")}</span>
            </div>
          ) : !data.available ? (
            <p className="text-ink">{t("profile.nogaps.body")}</p>
          ) : (
            <>
              <p className="text-ink">{headline}</p>
              {data.steps && data.steps.length > 0 && (
                <ol className="flex flex-col gap-2.5">
                  {data.steps.map((s, i) => (
                    <li key={s.from_code + s.to_code} className="flex items-start gap-3">
                      <span className="num mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-action-tint text-sm font-semibold text-ink">{i + 1}</span>
                      <span className="text-ink">{lang === "ar" ? s.reason_ar : s.reason_en}</span>
                    </li>
                  ))}
                </ol>
              )}
              {why && <p className="text-ink">{why}</p>}
              <p className="text-sm text-ink-muted">{t("tutor.governance")}</p>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
