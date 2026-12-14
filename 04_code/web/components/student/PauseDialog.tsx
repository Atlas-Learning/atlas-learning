"use client";

import { useEffect, useRef } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";

const BTN = "min-h-[56px] flex-1 whitespace-nowrap rounded-[18px] px-3 text-[17px] font-bold";

/** Dialogue de pause (maquette ElevePause) : « Pause » à côté, « Keep going » en bouton plein — on
 * invite à continuer. Échap ou un clic hors du dialogue : on continue. La séance reste ouverte
 * côté serveur, la reprise se fait à la même question. */
export function PauseDialog({ onPause, onKeep }: { onPause: () => void; onKeep: () => void }) {
  const { t } = useLang();
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keepRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onKeep(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKeep]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-night/45 p-4 sm:items-center" onClick={onKeep}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="pause-title" aria-describedby="pause-body"
        className="at-rise flex w-full max-w-[480px] flex-col gap-2.5 rounded-[28px] bg-surface p-7" onClick={(e) => e.stopPropagation()}>
        <h2 id="pause-title" className="font-display text-[30px] font-bold leading-9 text-ink">{t("session.pause.title")}</h2>
        <p id="pause-body" className="text-lg text-sand-700">{t("session.pause.confirm")}</p>
        <div className="flex gap-3.5 pt-3">
          <Button variant="secondary" className={BTN} onClick={onPause}>{t("session.pause")}</Button>
          <Button ref={keepRef} className={BTN} onClick={onKeep}>{t("stu.pause.keep")}</Button>
        </div>
      </div>
    </div>
  );
}
