"use client";

import { useLang } from "@/components/LanguageProvider";
import { Chip } from "@/components/ui";
import { api } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { SchoolItem } from "@/lib/types";

/** Ligne d'un exercice d'école (refonte E2) : énoncé, statut, partage, avancement vers le seuil
 * de réponses (Q7). Jamais de résultat d'élève. */
const STATUS_STYLE: Record<SchoolItem["status"], string> = {
  class_use: "bg-sand-50 text-sand-700 ring-sand-200",
  human_reviewed: "bg-brand-50 text-brand-700 ring-brand-100",
  linguist_validated: "bg-brand-50 text-brand-700 ring-brand-100",
  active: "bg-teal-50 text-teal-700 ring-teal-100",
  quarantined: "bg-gold-50 text-gold-700 ring-gold-200",
};

export function SchoolItemRow({ it, onRemoved }: { it: SchoolItem; onRemoved?: () => void }) {
  const { t, lang } = useLang();
  const st = it.stats;
  const pct = Math.min(100, Math.round((st.n_responses / Math.max(1, st.min_responses)) * 100));
  return (
    <li className="rounded-xl border border-sand-200 bg-white p-4">
      <div className="flex flex-wrap items-start gap-2">
        <p className="min-w-0 flex-1 text-sm leading-relaxed text-sand-800" dir="ltr">
          {it.content_en.stem}
        </p>
        <Chip className={STATUS_STYLE[it.status]}>{t(`library.status.${it.status}` as DictKey)}</Chip>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sand-500">
        {it.competency && <span>{lang === "ar" ? it.competency.label_ar : it.competency.label_en}</span>}
        <span>· {t(`builder.format.${it.answer_format}` as DictKey)}</span>
        <span>· {t(`builder.share.${it.share_scope ?? "private"}` as DictKey)}</span>
        {it.mine && <span className="text-brand-600">· {t("library.mine")}</span>}
      </div>
      {it.status === "class_use" && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="h-1.5 w-32 overflow-hidden rounded-full bg-sand-100" data-ltr>
            <div className="h-full rounded-full bg-brand-400" style={{ width: `${pct}%` }} />
          </div>
          <span className="tabular-nums text-xs text-sand-600">
            {fill(t("library.responses"), { n: st.n_responses, m: st.min_responses })}
            {st.success_rate != null && ` · ${fill(t("library.success"), { p: Math.round(st.success_rate * 100) })}`}
          </span>
          {st.eligible_for_review && <Chip className="bg-teal-50 text-teal-700 ring-teal-100">{t("library.ready")}</Chip>}
          {it.can_edit && onRemoved && (
            <button
              onClick={async () => {
                await api.schoolItemDelete(it.id);
                onRemoved();
              }}
              className="ms-auto text-xs text-sand-400 hover:text-sand-700"
            >
              {t("library.remove")}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

