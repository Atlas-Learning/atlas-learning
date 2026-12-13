"use client";

import { useCallback, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { StatusPill, useDismiss, type StatusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { SchoolItem } from "@/lib/types";

/** Ligne d'un exercice d'école (refonte E2, G2) : énoncé, compétence · format · partage, avancement
 * vers le seuil de réponses (Q7), menu « … ». Jamais de résultat d'élève. */
const STATUS_TONE: Record<SchoolItem["status"], StatusTone> = {
  class_use: "neutral",
  human_reviewed: "navy",
  linguist_validated: "navy",
  active: "teal",
  quarantined: "amber",
};

export function SchoolItemRow({ it, onRemoved }: { it: SchoolItem; onRemoved?: () => void }) {
  const { t, lang } = useLang();
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  useDismiss(ref, menu, useCallback(() => setMenu(false), []));
  const st = it.stats;
  const pct = Math.min(100, Math.round((st.n_responses / Math.max(1, st.min_responses)) * 100));
  const meta = [
    it.competency ? (lang === "ar" ? it.competency.label_ar : it.competency.label_en) : null,
    t(`builder.format.${it.answer_format}` as DictKey),
    t(`builder.share.${it.share_scope ?? "private"}` as DictKey),
  ].filter(Boolean).join(" · ");
  const canRemove = it.status === "class_use" && it.can_edit && !!onRemoved;
  return (
    <li ref={ref} className="relative border-t border-sand-200 py-5 first:border-0">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-semibold leading-relaxed text-sand-800" dir="ltr">{it.content_en.stem}</p>
          <p className="mt-1 text-[15px] text-sand-500">{meta}</p>
          {it.status === "class_use" ? (
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <span className="h-2 w-40 overflow-hidden rounded-full bg-sand-100" data-ltr aria-hidden>
                <span className="block h-full rounded-full bg-sand-800" style={{ width: `${pct}%` }} />
              </span>
              <span className="text-[15px] text-sand-500 tabular-nums">
                {fill(t("library.responses"), { n: st.n_responses, m: st.min_responses })}
                {st.success_rate != null && ` · ${fill(t("library.success"), { p: Math.round(st.success_rate * 100) })}`}
              </span>
              {st.eligible_for_review && <StatusPill tone="teal">{t("library.ready")}</StatusPill>}
            </div>
          ) : (
            <StatusPill tone={STATUS_TONE[it.status]} className="mt-3">{t(`library.status.${it.status}` as DictKey)}</StatusPill>
          )}
        </div>
        {canRemove && (
          <button aria-label={t("guardians.more")} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-sand-800 hover:bg-sand-50">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
          </button>
        )}
      </div>
      {menu && (
        <div role="menu" className="absolute end-0 top-16 z-10 w-48 rounded-xl bg-white p-1.5 shadow-lift ring-1 ring-sand-200">
          <button role="menuitem" onClick={async () => { setMenu(false); await api.schoolItemDelete(it.id); onRemoved?.(); }}
            className="block w-full rounded-lg px-3 py-2.5 text-start text-[15px] text-sand-800 hover:bg-sand-50">
            {t("library.remove")}
          </button>
        </div>
      )}
    </li>
  );
}
