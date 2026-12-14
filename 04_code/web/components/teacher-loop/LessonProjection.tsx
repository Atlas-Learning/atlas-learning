"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, cx } from "@/components/ui";
import { fill } from "@/lib/i18n";

export type ProjectedStep = { kind: string; body: string; rtl: boolean; minutes: number };

/**
 * Leçon projetée en plein écran (maquette v3 « EnsLeconProjetee », H13) : fond blanc, une étape par
 * écran en très gros caractères, aucun nom d'élève (invariant 5). Flèches ou espace pour avancer,
 * Échap pour sortir. Aucun son.
 */
export function LessonProjection({ title, steps, onExit }: { title: string; steps: ProjectedStep[]; onExit: () => void }) {
  const { t, dir } = useLang();
  const [i, setI] = useState(0);
  useEffect(() => {
    const el = document.documentElement;
    el.requestFullscreen?.().catch(() => undefined);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onExit();
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === " ") setI((x) => Math.min(x + 1, steps.length - 1));
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") setI((x) => Math.max(x - 1, 0));
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    };
  }, [onExit, steps.length]);
  const st = steps[i];
  // Le corps tient à l'écran : très grand pour une phrase courte, plus petit pour un paragraphe.
  const len = st?.body.length ?? 0;
  const size = len <= 70 ? "text-[40px] leading-[50px] sm:text-[68px] sm:leading-[82px]"
    : len <= 160 ? "text-[30px] leading-[40px] sm:text-[52px] sm:leading-[64px]"
    : len <= 320 ? "text-[24px] leading-[34px] sm:text-[38px] sm:leading-[50px]"
    : "text-[20px] leading-[30px] sm:text-[28px] sm:leading-[40px]";
  return (
    <div role="dialog" aria-modal="true" aria-label={title} dir={dir}
      className="fixed inset-0 z-[100] flex flex-col gap-6 overflow-auto bg-surface px-5 py-6 text-ink sm:px-16 sm:py-10 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <span className="flex min-w-0 items-center gap-3 font-display text-lg font-semibold sm:text-[22px]">
          <Logo size={40} />
          <span className="min-w-0">{title}</span>
        </span>
        {st && (
          <span className="text-base text-ink-muted sm:text-xl">
            {fill(t("tl.projection.step"), { i: i + 1, n: steps.length })} · {st.kind} · <span className="tabular-nums">{st.minutes}</span> {t("group.lesson.min")}
          </span>
        )}
      </div>
      {st && (
        <div className="flex min-h-0 flex-1 items-center">
          <p className={cx("max-w-[1150px] font-display font-bold", size)} dir={st.rtl ? "rtl" : "ltr"}>{st.body}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Button variant="secondary" onClick={onExit}>{t("checkin.exit")}</Button>
        <div className="flex flex-wrap gap-3.5">
          <Button variant="secondary" disabled={i === 0} onClick={() => setI((x) => Math.max(x - 1, 0))}>{t("projection.prev")}</Button>
          <Button disabled={i === steps.length - 1} onClick={() => setI((x) => Math.min(x + 1, steps.length - 1))}>{t("projection.next")}</Button>
        </div>
      </div>
      <p className="text-sm text-ink-muted sm:text-base">{t("tl.projection.nonames")}</p>
    </div>
  );
}
