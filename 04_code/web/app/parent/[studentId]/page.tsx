"use client";

import { useEffect, useState } from "react";
import { AppShell, useSignOut } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { SubjectTabs } from "@/components/SubjectTabs";
import { Button, ErrorPanel, Loading, SHOW_FIRST, ShowAll, Swatch } from "@/components/ui";
import { FamilyNextStep, familyEyebrow, monthLabel } from "@/components/FamilyNextStep";
import { BackLink } from "@/components/BackLink";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { FamilySummary, Trajectory } from "@/lib/types";

/**
 * P1 · Parent — refonte G3 (maquettes v2 « parent-mon-enfant », « parent-voir-plus »), pensé pour
 * le téléphone. Écran 1 : le message du mois, et un seul bouton « See more ». Écran 2 : compétences
 * en cours, acquis (mesuré, et l'estimé à part, hachuré : invariant 3), parti pris éthique.
 * Ni centile, ni comparaison, ni « préparation SAT » : la carte héritée est retirée.
 */
export default function ParentPage({ params }: { params: { studentId: string } }) {
  return (
    <AppShell narrow>
      <ParentView studentId={params.studentId} />
    </AppShell>
  );
}

function ParentView({ studentId }: { studentId: string }) {
  const { t, lang } = useLang();
  const signOut = useSignOut();
  const [data, setData] = useState<Trajectory | null>(null);
  const [family, setFamily] = useState<FamilySummary | null>(null);
  const [childName, setChildName] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState<string | undefined>(undefined);

  useEffect(() => {
    setData(null);
    setFamily(null);
    setMore(false);
    api.studentTrajectory(studentId, subject).then(setData).catch((e) => setError(e.message));
    api.familySummary(studentId, undefined, subject).then(setFamily).catch(() => setFamily(null));
    api.parentChildren()
      .then((r) => {
        const label = r.children.find((c) => c.student_id === studentId)?.label ?? null;
        // Le libellé est le prénom (G0) ; à défaut, l'e-mail : on ne l'affiche pas comme un prénom.
        setChildName(label && !label.includes("@") ? label : null);
      })
      .catch(() => setChildName(null));
  }, [studentId, subject]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [more]);

  if (error) return <ErrorPanel detail={error} />;
  if (!data) return <Loading label={t("common.loading")} />;

  const footer = (
    <div className="mt-10 text-center">
      <button onClick={signOut} className="min-h-[44px] px-4 text-[17px] font-semibold text-sand-800 hover:text-brand-600">
        {t("nav.signout")}
      </button>
    </div>
  );

  if (!more) {
    return (
      <div className="py-2">
        {family && <p className="text-[15px] text-sand-500">{familyEyebrow(family, t, lang)}</p>}
        <h1 className="mt-2 text-3xl font-semibold text-sand-800">
          {childName ? fill(t("parent.next.title"), { name: childName }) : t("family.title")}
        </h1>
        <SubjectTabs className="mt-4" subjects={family?.subjects} value={family?.subject ?? "MATH"}
          onChange={(c) => { setData(null); setSubject(c); }} />
        <div className="mt-6">
          {family ? <FamilyNextStep data={family} /> : <p className="text-[15px] text-sand-500">{t("parent.position")}</p>}
        </div>
        <Button variant="secondary" className="mt-10 w-full py-3.5 text-lg" onClick={() => setMore(true)}>
          {t("parent.more")}
        </Button>
        {footer}
      </div>
    );
  }

  return (
    <div className="py-2">
      <BackLink onClick={() => setMore(false)}>
        {family ? fill(t("parent.more.back"), { month: monthLabel(family.month, lang) }) : t("common.back")}
      </BackLink>
      <h1 className="mt-4 text-3xl font-semibold text-sand-800">
        {childName ? fill(t("parent.more.title"), { name: childName }) : t("parent.more.title.anon")}
      </h1>
      <MoreView data={data} family={family} />
      <div className="mt-8 border-t border-sand-200 pt-6">
        <h2 className="text-lg font-semibold text-sand-800">{t("ethics.title")}</h2>
        <p className="mt-2 text-[17px] leading-relaxed text-sand-500">{t("ethics.body")}</p>
      </div>
      {footer}
    </div>
  );
}

function MoreView({ data, family }: { data: Trajectory; family: FamilySummary | null }) {
  const { t, lang } = useLang();
  const [showAll, setShowAll] = useState(false);
  const gaps = showAll ? data.closing_gaps : data.closing_gaps.slice(0, SHOW_FIRST);
  const lbl = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const estimated = data.n_mastered_estimated ?? 0;
  return (
    <div className="mt-6 space-y-4">
      <section className="rounded-2xl bg-white px-5 py-5 ring-1 ring-sand-200 sm:px-6">
        <h2 className="text-lg font-semibold text-sand-800">{t("parent.closing")}</h2>
        <p className="mt-1 text-[15px] text-sand-500">{t("parent.closing.sub")}</p>
        {data.closing_gaps.length === 0 ? (
          <p className="mt-4 border-t border-sand-200 pt-4 text-[17px] text-sand-800">{t("profile.nogaps.body")}</p>
        ) : (
          <ul className="mt-4">
            {gaps.map((g) => (
              <li key={g.label_en} className="flex items-start gap-3 border-t border-sand-200 py-3.5 text-[17px] text-sand-800">
                <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-gold-400" aria-hidden />
                {lbl(g)}
              </li>
            ))}
          </ul>
        )}
        {data.closing_gaps.length > SHOW_FIRST && (
          <ShowAll total={data.closing_gaps.length} expanded={showAll} onToggle={() => setShowAll((s) => !s)} />
        )}
      </section>

      <section className="rounded-2xl bg-white px-5 py-5 ring-1 ring-sand-200 sm:px-6">
        <div className="flex items-center gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-teal-50 text-teal-700" aria-hidden>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
          <div>
            <p className="text-lg font-semibold text-sand-800">{fill(t("parent.mastered.sofar"), { n: data.n_mastered })}</p>
            {family && <p className="text-[15px] text-sand-500">{fill(t("family.term"), { n: family.term_unlocked })}</p>}
          </div>
        </div>
        {/* Invariant 3 : l'estimé n'est pas additionné au mesuré ; il est dit à part, hachuré. */}
        {estimated > 0 && (
          <p className="mt-4 flex items-start gap-3 border-t border-sand-200 pt-4 text-[15px] leading-relaxed text-sand-500">
            <Swatch kind="hatch-teal" className="mt-1" />
            {fill(t("parent.mastered.estimated"), { k: estimated })}
          </p>
        )}
      </section>
    </div>
  );
}
