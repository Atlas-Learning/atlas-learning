"use client";

import { ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Card } from "@/components/ui";
import { fill } from "@/lib/i18n";
import type { FamilySummary } from "@/lib/types";

function monthLabel(key: string, lang: "en" | "ar") {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", {
    month: "long",
    timeZone: "UTC",
  });
}

/**
 * P1 · Prochaine étape côté famille (refonte D4) — partagé par l'écran parent et l'aperçu de la
 * fiche élève (E6). Débloqué ce mois (or), en cours (ambre), 5 minutes à la maison. Jamais de
 * note, de rang ni de comparaison ; jamais de rouge.
 */
export function FamilyNextStep({ data, compact, footer }: { data: FamilySummary; compact?: boolean; footer?: ReactNode }) {
  const { t, lang } = useLang();
  const label = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const w = data.working_on;
  const example = w?.home_activity
    ? (lang === "ar" ? w.home_activity.example_ar : w.home_activity.example_en) ?? w.home_activity.example_en
    : null;

  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">
          {data.school_name ? `${data.school_name} · ` : ""}
          {fill(t("family.eyebrow"), { month: monthLabel(data.month, lang) })}
        </p>
        {!compact && <h1 className="mt-1 text-xl font-semibold text-sand-800">{t("family.title")}</h1>}
      </div>

      <Card className="border-s-4 border-gold-400 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-gold-700">{t("family.unlocked")}</p>
        {data.unlocked_this_month.length === 0 ? (
          <p className="mt-1 text-sm text-sand-600">{t("family.unlocked.none")}</p>
        ) : (
          <ul className="mt-1 space-y-1">
            {data.unlocked_this_month.map((u) => (
              <li key={u.competency_id} className="text-sm font-medium text-sand-800">
                {label(u)}
                {u.source === "after_lesson" && <span className="ms-2 text-xs font-normal text-sand-500">· {t("family.unlocked.after_lesson")}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="border-s-4 border-progress p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-gold-600">{t("family.working")}</p>
        {w ? (
          <>
            <p className="mt-1 text-sm font-medium text-sand-800">{label(w.root_cause)}</p>
            {w.shows_in && <p className="mt-0.5 text-xs text-sand-500">{fill(t("family.working.shows"), { skill: label(w.shows_in) })}</p>}
            <p className="mt-2 text-sm text-sand-600">
              {w.expected_now && w.class_grade != null
                ? fill(t("family.working.expected"), { g: w.class_grade })
                : !w.expected_now
                  ? t("family.working.earlier")
                  : null}{" "}
              {w.in_class_this_week && t("family.working.class")}
            </p>
          </>
        ) : (
          <p className="mt-1 text-sm text-sand-600">{t("family.working.none")}</p>
        )}
      </Card>

      {w && (
        <Card className="bg-teal-50/60 p-4 ring-teal-100">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">{t("family.home")}</p>
          {example ? (
            <>
              <p className="mt-1 text-sm text-sand-600">{t("family.home.intro")}</p>
              <p className="mt-1 rounded-lg bg-white px-3 py-2 text-sm text-sand-800" dir="auto">
                {example}
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-sand-700">{t("family.home.none")}</p>
          )}
        </Card>
      )}

      <p className="tabular-nums text-sm text-sand-600">{fill(t("family.term"), { n: data.term_unlocked })}</p>
      {footer}
      <p className="text-xs text-sand-400">{t("family.note")}</p>
    </div>
  );
}
