"use client";

import { useLang } from "@/components/LanguageProvider";
import { TileMark, cx, type SwatchKind } from "@/components/ui";
import { abilityToPct } from "@/lib/mastery";
import type { ProofCardData, ProofRow } from "@/lib/types";

// Le résultat s'écrit en encre ; c'est la tuile voisine qui porte la couleur (charte).
// Débloqué = tuile teal, inchangé = tuile ambre (prochaine étape), non re-mesuré = tuile sable.
const OUTCOME_TILE: Record<ProofRow["outcome"], SwatchKind> = {
  unlocked: "mastered",
  unchanged: "next",
  not_rechecked: "unmeasured",
};

/**
 * Piste avant/après : le point est la mesure (teal si maîtrisé, ambre sinon), la bande sa
 * fourchette probable, en demi-ton plein : jamais hachurée, la hachure est réservée à l'estimé.
 * Un point estimé (non mesuré) est hachuré dans la couleur de l'état. LTR même en RTL (data-ltr).
 */
function DotTrack({ elo, lo, hi, mastered, estimated }: { elo: number | null; lo?: number; hi?: number; mastered: boolean; estimated: boolean }) {
  const pct = elo == null ? null : abilityToPct(elo);
  const tone = mastered ? "bg-mastered" : "bg-progress";
  return (
    <div className="relative my-2.5 h-2 w-full rounded-full bg-unmeasured" data-ltr aria-hidden>
      {pct != null && lo != null && hi != null && (
        <span className={cx("absolute inset-y-0 rounded-full opacity-[0.35]", tone)}
          style={{ left: `${abilityToPct(lo)}%`, width: `${Math.max(2, abilityToPct(hi) - abilityToPct(lo))}%` }} />
      )}
      {pct != null && (
        <span className={cx("absolute -top-[3px] h-3.5 w-3.5 rounded-full",
          estimated ? (mastered ? "hatch-teal ring-2 ring-mastered" : "hatch-amber ring-2 ring-progress") : tone)}
          style={{ left: `calc(${pct}% - 7px)` }} />
      )}
    </div>
  );
}

const COLS = "sm:grid-cols-[minmax(6rem,18fr)_25fr_25fr_minmax(9rem,32fr)]";

/**
 * Carte de preuve (E4, maquettes v3 « TeacherProof » et « TeacherProofAttente ») : un tableau
 * élève · avant · après · résultat, la suggestion sous le résultat ; sur téléphone, les lignes
 * s'empilent. Tant que la preuve n'est pas calculée, « après » dit « pas encore mesuré ».
 * Pas de rouge.
 */
export function ProofCard({ proof, showNames = true }: { proof: ProofCardData; showNames?: boolean }) {
  const { t, lang } = useLang();
  return (
    <section className="rounded-3xl border border-line bg-surface px-5 pb-5 pt-3 sm:px-7">
      <div className={cx("hidden gap-x-3 py-2 text-[13px] font-medium text-ink-muted sm:grid", COLS)}>
        <span>{t("proof.col.student")}</span><span>{t("proof.before")}</span><span>{t("proof.after")}</span><span>{t("proof.col.result")}</span>
      </div>
      <ul>
        {proof.students.map((r, i) => {
          // retours test 3 : avant le re-check, « pas encore re-mesuré », sans conseil prématuré
          const waiting = !proof.computed;
          return (
            <li key={r.student_id} className={cx("grid gap-x-3 gap-y-1.5 py-3 sm:items-center sm:py-2.5 sm:border-t sm:border-line", COLS, i > 0 && "border-t border-line")}>
              <p className="font-semibold text-ink sm:font-medium">{showNames ? r.display_name ?? r.external_ref ?? "—" : "•"}</p>
              <div className="sm:pe-3">
                <p className="text-[13px] text-ink-muted sm:hidden">{t("proof.before")}</p>
                <DotTrack elo={r.before.elo} mastered={r.before.elo >= 1500} estimated={!r.before.measured} />
              </div>
              <div className="sm:pe-3">
                <p className="text-[13px] text-ink-muted sm:hidden">{t("proof.after")}</p>
                {r.after ? (
                  <DotTrack elo={r.after.elo} lo={r.after.ci_low} hi={r.after.ci_high} mastered={r.outcome === "unlocked"} estimated={!r.after.measured} />
                ) : !proof.computed ? (
                  <p className="text-ink-muted">{t("tl.proof.after.none")}</p>
                ) : (
                  <div className="my-2.5 h-2 w-full rounded-full bg-unmeasured" data-ltr aria-hidden />
                )}
              </div>
              <div className="flex items-start gap-2">
                <TileMark kind={waiting ? "unmeasured" : OUTCOME_TILE[r.outcome]} size={32} />
                <div className="min-w-0 pt-1">
                  <p className="font-semibold text-ink">{waiting ? t("proof.waiting") : t(`proof.${r.outcome}` as "proof.unlocked")}</p>
                  {r.suggestion && !waiting && (
                    <p className="text-sm text-ink-muted" dir="auto">
                      {r.suggestion.kind === "upstream_cause" && r.suggestion.competency && (
                        <>{t("proof.sugg.upstream")} {lang === "ar" ? r.suggestion.competency.label_ar : r.suggestion.competency.label_en}</>
                      )}
                      {r.suggestion.kind === "practise_again" && t("proof.sugg.practise")}
                      {r.suggestion.kind === "add_to_next_recheck" && t("proof.sugg.next")}
                    </p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {proof.computed && (
        <div className="mt-1 flex items-center gap-3 border-t border-line pt-3.5 text-[13px] text-ink-muted">
          <span className="relative inline-block h-2 w-12 shrink-0 rounded-full bg-unmeasured" data-ltr aria-hidden>
            <span className="absolute inset-y-0 left-2 right-2 rounded-full bg-mastered opacity-[0.35]" />
            <span className="absolute -top-[3px] left-[calc(50%-7px)] h-3.5 w-3.5 rounded-full bg-mastered" />
          </span>
          {t("proof.legend")}
        </div>
      )}
    </section>
  );
}
