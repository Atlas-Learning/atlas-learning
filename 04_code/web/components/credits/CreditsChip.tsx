"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { cx } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { rememberPassBack, renewLabel, useCredits } from "@/lib/credits";
import { fill } from "@/lib/i18n";

/**
 * D1 · Mon solde (maquette `b2c/D1MonSolde`) : le total dans la barre, le détail des deux réserves
 * au clic. Ni rouge, ni teal, ni ambre : un solde n'est pas une maîtrise (invariant 9). Solde bas
 * ou nul : le contour s'épaissit, rien d'autre. Absent pour un compte sans crédits (staff, élève).
 */
export function CreditsChip({ className }: { className?: string }) {
  const { t, lang } = useLang();
  const c = useCredits();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) close(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousedown", onDown); };
  }, [open, close]);
  if (!c || !c.applies) return null;
  const tight = c.low || c.total === 0;
  const renew = renewLabel(c.monthly.renews_on, lang);
  return (
    <div className={cx("relative", className)} ref={box}>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className={cx("num inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full bg-surface px-3.5 font-display text-[15px] font-semibold text-ink",
          tight ? "border-2 border-ink" : "border border-line hover:border-brand-200")}>
        <Icon name="skill" size={16} className="text-action" />
        {fill(t("cr.chip"), { n: c.total })}
      </button>
      {open && (
        <div role="dialog" aria-label={t("cr.detail")}
          className="absolute end-0 top-14 z-30 flex w-[310px] max-w-[88vw] flex-col gap-3 rounded-3xl border border-line bg-surface p-5 text-start shadow-[0_12px_32px_rgba(14,26,51,0.14)]">
          <p className="num font-display text-lg font-bold text-ink">{fill(t("cr.chip"), { n: c.total })}</p>
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-semibold text-ink">{t("cr.free")}</p>
              <p className="num text-ink">{fill(t("cards.count"), { n: c.monthly.left, cap: c.monthly.of })}</p>
            </div>
            <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-unmeasured">
              <div className="h-full rounded-full bg-action" style={{ width: `${Math.min(100, (100 * c.monthly.left) / Math.max(1, c.monthly.of))}%` }} />
            </div>
            <p className="mt-1.5 text-sm text-ink-muted">{fill(t("cr.free.note"), { n: c.monthly.of, date: renew })}</p>
          </div>
          {(c.pass_available || c.pass.left > 0) && (
            <div className="border-t border-line pt-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-semibold text-ink">{t(c.school ? "cr.school" : "cr.pass")}</p>
                <p className="num text-ink">{c.pass.left}</p>
              </div>
              <p className="mt-1 text-sm text-ink-muted">{t(c.school ? "cr.school.note" : "cr.pass.note")}</p>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-line pt-2">
            <Link href="/teacher/credits" onClick={close} className="inline-flex min-h-[44px] items-center font-semibold text-action hover:underline">{t("cr.history")}</Link>
            {c.pass_available && (
              <Link href="/teacher/credits/pass" onClick={() => { rememberPassBack(); close(); }}
                className="inline-flex min-h-[44px] items-center font-semibold text-action hover:underline">{t("cr.more")}</Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
