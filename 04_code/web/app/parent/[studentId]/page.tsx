"use client";

import { useEffect, useState } from "react";
import { AppShell, useSignOut } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { SubjectBadge, SubjectTabs, type SubjectOption } from "@/components/SubjectTabs";
import { Button, Card, ErrorPanel, Loading, SHOW_FIRST, ShowAll, TileMark, cx } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { FamilyNextStep, familyEyebrow, monthLabel } from "@/components/FamilyNextStep";
import { BackLink } from "@/components/BackLink";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { FamilySummary, Trajectory } from "@/lib/types";

/**
 * P1 · Parent (maquettes v3 `ParentHome`, `ParentHomeDebut`, `ParentProgress`), pensé pour le
 * téléphone, une seule colonne. Écran 29 : le message du mois en trois cartes, et un seul bouton
 * « See more ». Écran 30 : une ligne par matière (compétences mesurées seulement), puis pour la
 * matière choisie les compétences en cours, l'acquis mesuré et l'estimé à part, dans la brume
 * (invariant 3), enfin le parti pris éthique. Ni pourcentage, ni moyenne, ni comparaison.
 * [À CLARIFIER] La maquette montre des onglets bas « Messages » et « Settings » : aucune donnée
 * dans l'app, ils ne sont pas repris ; « Home » et « Progress » restent le bouton « See more » et
 * son retour.
 */
export default function ParentPage({ params }: { params: { studentId: string } }) {
  return (
    <AppShell narrow>
      <ParentView studentId={params.studentId} />
    </AppShell>
  );
}

const DEFAULT_SUBJECT = "MATH";

function ParentView({ studentId }: { studentId: string }) {
  const { t, lang } = useLang();
  const signOut = useSignOut();
  const [data, setData] = useState<Trajectory | null>(null);
  const [family, setFamily] = useState<FamilySummary | null>(null);
  const [childName, setChildName] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState<string | undefined>(undefined);
  // Écran 30 : une trajectoire par matière, chargée à l'ouverture de « See more ».
  const [bySubject, setBySubject] = useState<Record<string, Trajectory>>({});

  // Changer d'enfant ramène au message du mois.
  useEffect(() => {
    setData(null);
    setFamily(null);
    setMore(false);
    setBySubject({});
  }, [studentId]);

  useEffect(() => {
    let stale = false;
    api.studentTrajectory(studentId, subject).then((d) => {
      if (stale) return;
      setData(d);
      setBySubject((prev) => ({ ...prev, [d.subject ?? DEFAULT_SUBJECT]: d }));
    }).catch((e) => { if (!stale) setError(e.message); });
    api.familySummary(studentId, undefined, subject).then((f) => { if (!stale) setFamily(f); }).catch(() => { if (!stale) setFamily(null); });
    api.parentChildren()
      .then((r) => {
        if (stale) return;
        const label = r.children.find((c) => c.student_id === studentId)?.label ?? null;
        // Le libellé est le prénom (G0) ; à défaut, l'e-mail : on ne l'affiche pas comme un prénom.
        setChildName(label && !label.includes("@") ? label : null);
      })
      .catch(() => { if (!stale) setChildName(null); });
    return () => { stale = true; };
  }, [studentId, subject]);

  const subjects = data?.subjects ?? family?.subjects ?? null;
  const loadedCode = data ? data.subject ?? DEFAULT_SUBJECT : null;
  const subjectCodes = (subjects ?? []).map((x) => x.code).join(",");

  useEffect(() => {
    if (!more || !subjectCodes) return;
    let stale = false;
    subjectCodes.split(",").filter((c) => c !== loadedCode && !bySubject[c]).forEach((code) => {
      api.studentTrajectory(studentId, code)
        .then((d) => { if (!stale) setBySubject((prev) => ({ ...prev, [code]: d })); })
        .catch(() => { /* la ligne reste sans décompte */ });
    });
    return () => { stale = true; };
    // `loadedCode` au moment de l'ouverture suffit : les autres matières sont chargées une fois.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [more, studentId, subjectCodes]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [more]);

  if (error) return <ErrorPanel detail={error} />;
  if (!data) return <Loading label={t("common.loading")} />;

  const footer = (
    <div className="mt-8 text-center">
      <Button variant="text" onClick={signOut}>{t("nav.signout")}</Button>
    </div>
  );

  if (!more) {
    return (
      <div className="flex flex-col gap-3 py-1">
        <div className="flex items-center gap-2">
          <Dalil pose="hello" size={92} className="-ms-2" />
          <div className="min-w-0">
            {family && <p className="text-sm text-ink-muted">{familyEyebrow(family, t, lang)}</p>}
            <h1 className="text-balance font-display text-[28px] font-bold leading-[33px] text-ink">
              {childName ? fill(t("parent.next.title"), { name: childName }) : t("family.title")}
            </h1>
          </div>
        </div>
        <SubjectTabs className="!mb-0" subjects={family?.subjects} value={family?.subject ?? DEFAULT_SUBJECT}
          onChange={(c) => { setData(null); setFamily(null); setSubject(c); }} />
        {family ? <FamilyNextStep data={family} /> : <p className="text-sm text-ink-muted">{t("parent.position")}</p>}
        <Button variant="secondary" className="mt-4 w-full" onClick={() => setMore(true)}>
          {t("parent.more")}
        </Button>
        {footer}
      </div>
    );
  }

  const selected = subject ?? loadedCode ?? DEFAULT_SUBJECT;
  const trajectoryOf = (code: string) => (code === loadedCode ? data : bySubject[code] ?? null);
  const detail = trajectoryOf(selected);
  const detailFamily = family && (family.subject ?? DEFAULT_SUBJECT) === selected ? family : null;

  return (
    <div className="flex flex-col gap-3 py-1">
      <BackLink onClick={() => setMore(false)}>
        {family ? fill(t("parent.more.back"), { month: monthLabel(family.month, lang) }) : t("common.back")}
      </BackLink>
      <h1 className="text-balance font-display text-[28px] font-bold leading-[34px] text-ink">
        {childName ? fill(t("parent.more.title"), { name: childName }) : t("parent.more.title.anon")}
      </h1>
      {subjects && subjects.length > 1 && (
        <SubjectRows subjects={subjects} selected={selected} trajectoryOf={trajectoryOf} onPick={setSubject} />
      )}
      {detail ? <MoreView data={detail} family={detailFamily} /> : <Loading label={t("common.loading")} />}
      <p className="text-[13px] text-ink-muted">{t("acc.parent.tiles.note")}</p>
      <div className="mt-4 border-t border-line pt-5">
        <h2 className="font-display text-lg font-bold text-ink">{t("ethics.title")}</h2>
        <p className="mt-2 leading-relaxed text-ink-muted">{t("ethics.body")}</p>
      </div>
      {footer}
    </div>
  );
}

/** Une ligne par matière : la pastille, le nom, ce qui est mesuré. La tuile ne compte que le mesuré. */
function SubjectRows({ subjects, selected, trajectoryOf, onPick }: {
  subjects: SubjectOption[]; selected: string; trajectoryOf: (code: string) => Trajectory | null; onPick: (code: string) => void;
}) {
  const { t, lang } = useLang();
  return (
    <section aria-label={t("acc.parent.subjects")} className="flex flex-col gap-2.5">
      <h2 className="font-display text-lg font-bold text-ink">{t("acc.parent.subjects")}</h2>
      {subjects.map((x) => {
        const tr = trajectoryOf(x.code);
        const on = x.code === selected;
        const parts = tr
          ? [
              // « Pas commencé » seulement si rien n'a été mesuré dans la matière.
              tr.n_mastered > 0 || (tr.restitution.measured && !tr.next_step) ? fill(t("acc.parent.subject.unlocked"), { n: tr.n_mastered }) : null,
              tr.next_step ? t("acc.parent.subject.next") : null,
            ].filter(Boolean)
          : [];
        return (
          <button key={x.code} type="button" aria-pressed={on} onClick={() => onPick(x.code)}
            className={cx("flex min-h-[70px] w-full items-center gap-3 rounded-3xl border-2 bg-surface px-3.5 py-3 text-start",
              on ? "border-action" : "border-line hover:border-brand-200")}>
            <SubjectBadge code={x.code} size={46} />
            <span className="min-w-0 flex-1">
              <span className="block font-display font-semibold text-ink">{lang === "ar" ? x.name_ar : x.name_en}</span>
              <span className="block text-sm text-ink-muted">
                {!tr ? t("common.loading") : parts.length > 0 ? parts.join(" · ") : t("acc.parent.subject.none")}
              </span>
            </span>
            {tr && tr.n_mastered > 0 && (
              <span className="flex flex-none items-center gap-1 font-display font-bold tabular-nums text-ink" aria-hidden>
                <TileMark kind="mastered" size={32} />
                {tr.n_mastered}
              </span>
            )}
          </button>
        );
      })}
    </section>
  );
}

function MoreView({ data, family }: { data: Trajectory; family: FamilySummary | null }) {
  const { t, lang } = useLang();
  const [showAll, setShowAll] = useState(false);
  const gaps = showAll ? data.closing_gaps : data.closing_gaps.slice(0, SHOW_FIRST);
  const lbl = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const estimated = data.n_mastered_estimated ?? 0;
  return (
    <div className="flex flex-col gap-3">
      <Card as="section" className="px-4 py-4 sm:px-5">
        <h2 className="font-display text-lg font-bold text-ink">{t("parent.closing")}</h2>
        <p className="text-sm text-ink-muted">{t("parent.closing.sub")}</p>
        {data.closing_gaps.length === 0 ? (
          <p className="mt-3 border-t border-line pt-3 text-ink">{t("profile.nogaps.body")}</p>
        ) : (
          <ul className="mt-3">
            {gaps.map((g) => (
              <li key={g.label_en} className="flex items-center gap-3 border-t border-line py-3 text-ink">
                <TileMark kind="next" size={28} />
                {lbl(g)}
              </li>
            ))}
          </ul>
        )}
        {data.closing_gaps.length > SHOW_FIRST && (
          <ShowAll total={data.closing_gaps.length} expanded={showAll} onToggle={() => setShowAll((s) => !s)} />
        )}
      </Card>

      <Card as="section" className="px-4 py-4 sm:px-5">
        <div className="flex items-center gap-3">
          <TileMark kind={data.n_mastered > 0 ? "mastered" : "unmeasured"} size={56} />
          <div className="min-w-0">
            <p className="font-display text-lg font-semibold leading-6 text-ink">{fill(t("parent.mastered.sofar"), { n: data.n_mastered })}</p>
            {family && family.term_unlocked > 0 && <p className="text-sm text-ink-muted">{fill(t("family.term"), { n: family.term_unlocked })}</p>}
          </div>
        </div>
        {/* Invariant 3 : l'estimé n'est pas additionné au mesuré ; il est dit à part, dans la brume. */}
        {estimated > 0 && (
          <p className="mt-3 flex items-center gap-3 border-t border-line pt-3 text-sm leading-relaxed text-ink-muted">
            <TileMark kind="hatch-teal" size={28} />
            {fill(t("parent.mastered.estimated"), { k: estimated })}
          </p>
        )}
      </Card>
    </div>
  );
}
