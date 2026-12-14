"use client";

import { useLang } from "@/components/LanguageProvider";
import { StatusPill, cx } from "@/components/ui";
import { abilityToPct } from "@/lib/mastery";
import type { ProofCardData, ProofRow } from "@/lib/types";

const OUTCOME_TONE: Record<ProofRow["outcome"], "teal" | "neutral"> = {
  unlocked: "teal",          // débloqué = teal (règles d'interface), jamais l'or
  unchanged: "neutral",
  not_rechecked: "neutral",
};

/**
 * Piste avant/après : le point est la mesure (teal si maîtrisé, ambre sinon), la bande sa
 * fourchette probable ; hachure si l'estimation n'est pas mesurée. LTR même en RTL (data-ltr).
 */
function DotTrack({ elo, lo, hi, mastered, estimated }: { elo: number | null; lo?: number; hi?: number; mastered: boolean; estimated: boolean }) {
  const pct = elo == null ? null : abilityToPct(elo);
  const tone = mastered ? "bg-teal-500" : "bg-gold-400";
  const band = mastered ? "bg-teal-500/30" : "bg-gold-400/30";
  return (
    <div className="relative h-4 w-full" data-ltr>
      <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-sand-100" />
      {pct != null && lo != null && hi != null && (
        <div className={cx("absolute top-1/2 h-2 -translate-y-1/2 rounded-full", band)}
          style={{ left: `${abilityToPct(lo)}%`, width: `${Math.max(2, abilityToPct(hi) - abilityToPct(lo))}%` }} />
      )}
      {pct != null && (
        <div className={cx("absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full",
          estimated ? (mastered ? "hatch-teal ring-2 ring-teal-500" : "hatch-amber ring-2 ring-gold-400") : tone)}
          style={{ left: `${pct}%` }} />
      )}
    </div>
  );
}

/**
 * Carte de preuve (E4, refonte G2) : « X of Y students unlocked » (re-mesurés seulement), puis
 * un tableau élève · avant · après · résultat, la suggestion sous le résultat. Pas de rouge.
 */
export function ProofCard({ proof, showNames = true }: { proof: ProofCardData; showNames?: boolean }) {
  const { t, lang } = useLang();
  return (
    <section className="rounded-2xl bg-white px-6 py-4 ring-1 ring-sand-200">
      <div className="hidden grid-cols-[minmax(7rem,1fr)_2fr_2fr_minmax(9rem,1.4fr)] gap-6 border-b border-sand-200 pb-3 text-[15px] font-semibold text-sand-500 sm:grid">
        <span>{t("proof.col.student")}</span><span>{t("proof.before")}</span><span>{t("proof.after")}</span><span>{t("proof.col.result")}</span>
      </div>
      <ul>
        {proof.students.map((r, i) => (
          <li key={r.student_id} className={cx("grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[minmax(7rem,1fr)_2fr_2fr_minmax(9rem,1.4fr)] sm:items-center", i > 0 && "border-t border-sand-200")}>
            <p className="text-[17px] font-semibold text-sand-800">{showNames ? r.display_name ?? r.external_ref ?? "—" : "•"}</p>
            <div>
              <p className="mb-1 text-xs text-sand-500 sm:hidden">{t("proof.before")}</p>
              <DotTrack elo={r.before.elo} mastered={r.before.elo >= 1500} estimated={!r.before.measured} />
            </div>
            <div>
              <p className="mb-1 text-xs text-sand-500 sm:hidden">{t("proof.after")}</p>
              {r.after ? (
                <DotTrack elo={r.after.elo} lo={r.after.ci_low} hi={r.after.ci_high} mastered={r.outcome === "unlocked"} estimated={!r.after.measured} />
              ) : (
                <div className="h-2 w-full rounded-full bg-sand-100" data-ltr />
              )}
            </div>
            <div>
              {/* retours test 3 : avant le re-check, « pas encore re-mesuré », sans conseil prématuré */}
              <StatusPill tone={OUTCOME_TONE[r.outcome]} className="px-3 py-1 text-sm">{proof.computed ? t(`proof.${r.outcome}` as "proof.unlocked") : t("proof.waiting")}</StatusPill>
              {proof.computed && r.suggestion && (
                <p className="mt-2 text-[15px] text-sand-500" dir="auto">
                  {r.suggestion.kind === "upstream_cause" && r.suggestion.competency && (
                    <>{t("proof.sugg.upstream")} {lang === "ar" ? r.suggestion.competency.label_ar : r.suggestion.competency.label_en}</>
                  )}
                  {r.suggestion.kind === "practise_again" && t("proof.sugg.practise")}
                  {r.suggestion.kind === "add_to_next_recheck" && t("proof.sugg.next")}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {proof.computed && (
        <div className="mt-2 flex items-center gap-3 border-t border-sand-200 pt-4 text-[15px] text-sand-500">
          <span className="relative inline-block h-4 w-12 shrink-0" aria-hidden>
            <span className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-sand-100" />
            <span className="absolute left-3 right-3 top-1/2 h-2 -translate-y-1/2 rounded-full bg-teal-500/30" />
            <span className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-500" />
          </span>
          {t("proof.legend")}
        </div>
      )}
    </section>
  );
}
