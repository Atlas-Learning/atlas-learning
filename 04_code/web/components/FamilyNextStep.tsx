"use client";

import { useLang } from "@/components/LanguageProvider";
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

/**
 * P1 · Prochaine étape côté famille — refonte G3 (maquette v2 « parent-mon-enfant »). Une seule
 * carte en trois temps : débloqué ce mois (teal), en cours (ambre), 5 minutes à la maison.
 * Partagée par la page parent et l'aperçu de la fiche élève (E6). Jamais de note, de rang ni de
 * comparaison ; jamais de rouge. Q20 : « débloqué » ne contient que des déblocages prouvés.
 */
export function FamilyNextStep({ data }: { data: FamilySummary }) {
  const { t, lang } = useLang();
  const label = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const w = data.working_on;
  const exampleOptions: string[] = (w?.home_activity
    ? (lang === "ar" && (w.home_activity as { options_ar?: string[] }).options_ar?.length
      ? (w.home_activity as { options_ar?: string[] }).options_ar : (w.home_activity as { options_en?: string[] }).options_en)
    : null) ?? [];
  const example = w?.home_activity
    ? (lang === "ar" ? w.home_activity.example_ar : w.home_activity.example_en) ?? w.home_activity.example_en
    : null;

  return (
    <div>
      <section className="divide-y divide-sand-200 rounded-2xl bg-white px-5 ring-1 ring-sand-200 sm:px-6">
        <div className="py-5">
          <p className="flex items-center gap-2.5 text-[15px] font-semibold text-teal-700">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-500" aria-hidden />
            {t("family.unlocked")}
          </p>
          {data.unlocked_this_month.length === 0 ? (
            <p className="mt-2 text-[17px] leading-relaxed text-sand-800">{t("family.unlocked.none")}</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {data.unlocked_this_month.map((u) => (
                <li key={u.competency_id} className="text-[17px] font-semibold text-sand-800">{label(u)}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="py-5">
          <p className="flex items-center gap-2.5 text-[15px] font-semibold text-gold-700">
            <span className="h-2.5 w-2.5 rounded-full bg-gold-400" aria-hidden />
            {t("family.working")}
          </p>
          {w ? (
            <>
              <p className="mt-2 text-xl font-semibold leading-snug text-sand-800">{label(w.root_cause)}</p>
              <p className="mt-2 text-[15px] leading-relaxed text-sand-500">
                {w.expected_now && w.class_grade != null
                  ? fill(t("family.working.expected"), { g: w.class_grade })
                  : !w.expected_now
                    ? t("family.working.earlier")
                    : null}{" "}
                {w.in_class_this_week && t("family.working.class")}
              </p>
            </>
          ) : (
            <p className="mt-2 text-[17px] leading-relaxed text-sand-800">{t("family.working.none")}</p>
          )}
        </div>

        {w && (
          <div className="py-5">
            <p className="text-[15px] font-semibold text-sand-500">{t("family.home")}</p>
            {example ? (
              <>
                <p className="mt-2 text-[17px] text-sand-800">{t("family.home.intro")}</p>
                <div className="mt-3 rounded-xl bg-sand-50 px-4 py-3.5" dir="auto">
                  <p className="text-[17px] font-semibold text-sand-800"><MathText text={example} /></p>
                  {exampleOptions.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {exampleOptions.map((o) => <li key={o} className="rounded-lg bg-white px-3 py-1.5 text-[15px] text-sand-800 ring-1 ring-sand-200"><MathText text={o} /></li>)}
                    </ul>
                  )}
                </div>
                {/* H32 : pourquoi la réponse n'est pas donnée (la question peut revenir en classe) */}
                <p className="mt-2 text-sm text-sand-500">{t("family.home.noanswer")}</p>
              </>
            ) : (
              <p className="mt-2 text-[17px] text-sand-800">{t("family.home.none")}</p>
            )}
          </div>
        )}
      </section>
      <p className="mt-4 text-[15px] leading-relaxed text-sand-500">{t("family.note")}</p>
    </div>
  );
}
