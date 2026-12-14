"use client";

import { useLang } from "@/components/LanguageProvider";
import { TileMark } from "@/components/ui";
import { MathText } from "@/components/MathText";
import { fill } from "@/lib/i18n";
import type { FamilySummary } from "@/lib/types";

export function monthLabel(key: string, lang: "en" | "ar") {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", {
    month: "long",
    timeZone: "UTC",
  });
}

/** « Al Noor Academy · Maths · December » : en-tête du message mensuel. */
export function familyEyebrow(data: FamilySummary, t: (k: "family.eyebrow") => string, lang: "en" | "ar") {
  // la matière affichée (retours test 2 : « الرياضيات » restait affiché en sciences)
  const subj = (data.subjects ?? []).find((x) => x.code === (data.subject ?? "MATH"));
  const subject = subj ? (lang === "ar" ? subj.name_ar : subj.name_en) : (lang === "ar" ? "الرياضيات" : "Maths");
  return `${data.school_name ? `${data.school_name} · ` : ""}${fill(t("family.eyebrow"), { month: monthLabel(data.month, lang), subject })}`;
}

const CARD = "rounded-3xl border border-line bg-surface px-4 py-3.5";
const EYEBROW = "font-display text-sm font-semibold text-ink-muted";

/**
 * P1 · Prochaine étape côté famille (maquettes v3 `ParentHome`, `ParentHomeDebut`). Trois cartes :
 * débloqué ce mois (tuile teal), en cours (tuile ambre), 5 minutes à la maison. Tant que rien
 * n'est mesuré, la tuile reste « non mesuré ». Partagée par la page parent et l'aperçu de la fiche
 * élève (E6). Jamais de note, de rang ni de comparaison ; jamais de rouge. Q20 : « débloqué » ne
 * contient que des déblocages prouvés.
 */
export function FamilyNextStep({ data }: { data: FamilySummary }) {
  const { t, lang } = useLang();
  const label = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const w = data.working_on;
  // U8 : les choix d'un QCM s'affichent avec la question (la réponse reste cachée)
  const activity = w?.home_activity as ({ options_en?: string[]; options_ar?: string[] } | null | undefined);
  const exampleOptions: string[] = (activity ? (lang === "ar" && activity.options_ar?.length ? activity.options_ar : activity.options_en) : null) ?? [];
  const example = w?.home_activity
    ? (lang === "ar" ? w.home_activity.example_ar : w.home_activity.example_en) ?? w.home_activity.example_en
    : null;
  const unlocked = data.unlocked_this_month;
  const context = w
    ? [
        w.expected_now && w.class_grade != null
          ? fill(t("family.working.expected"), { g: w.class_grade })
          : !w.expected_now
            ? t("family.working.earlier")
            : null,
        w.in_class_this_week ? t("family.working.class") : null,
      ].filter(Boolean).join(" ")
    : "";

  return (
    <div className="flex flex-col gap-3">
      <section className={`${CARD} flex items-center gap-3`}>
        <TileMark kind={unlocked.length > 0 || data.term_unlocked > 0 ? "mastered" : "unmeasured"} size={56} />
        <div className="min-w-0">
          <p className={EYEBROW}>{t("family.unlocked")}</p>
          {unlocked.length === 0 ? (
            <p className="text-ink">{t("family.unlocked.none")}</p>
          ) : (
            <ul className="space-y-1">
              {unlocked.map((u) => (
                <li key={u.competency_id} className="font-display text-lg font-semibold leading-6 text-ink">{label(u)}</li>
              ))}
            </ul>
          )}
          {data.term_unlocked > 0 && <p className="text-sm text-ink-muted">{fill(t("family.term"), { n: data.term_unlocked })}</p>}
        </div>
      </section>

      <section className={`${CARD} flex items-center gap-3`}>
        <TileMark kind={w ? "next" : "unmeasured"} size={56} />
        <div className="min-w-0">
          <p className={EYEBROW}>{t("family.working")}</p>
          {w ? (
            <>
              <p className="font-display text-lg font-semibold leading-6 text-ink">{label(w.root_cause)}</p>
              {context && <p className="text-sm text-ink-muted">{context}</p>}
            </>
          ) : (
            <p className="text-ink">{t("family.working.none")}</p>
          )}
        </div>
      </section>

      {w && (
        <section className={`${CARD} flex flex-col gap-1.5 !px-[18px] !py-4`}>
          <p className={EYEBROW}>{t("family.home")}</p>
          {example ? (
            <>
              <p className="text-ink">{t("family.home.intro")}</p>
              <div className="mt-1 rounded-[14px] bg-ground px-3.5 py-3" dir="auto">
                <p className="font-display font-medium text-ink"><MathText text={example} /></p>
                {exampleOptions.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {exampleOptions.map((o) => (
                      <li key={o} className="rounded-xl border border-line bg-surface px-3 py-1.5 text-[15px] text-ink"><MathText text={o} /></li>
                    ))}
                  </ul>
                )}
              </div>
              {/* H32 : pourquoi la réponse n'est pas donnée (la question peut revenir en classe) */}
              <p className="text-sm text-ink-muted">{t("family.home.noanswer")}</p>
            </>
          ) : (
            <p className="text-ink">{t("family.home.none")}</p>
          )}
        </section>
      )}
      <p className="text-[13px] text-ink-muted">{t("family.note")}</p>
    </div>
  );
}
