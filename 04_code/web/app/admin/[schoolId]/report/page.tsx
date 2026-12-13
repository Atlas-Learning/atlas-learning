"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { BackLink } from "@/components/BackLink";
import { useLang } from "@/components/LanguageProvider";
import { SubjectTabs, subjectName } from "@/components/SubjectTabs";
import { Button, ErrorPanel, Loading, PageHeader, SHOW_FIRST, StatRow } from "@/components/ui";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { CurriculumCoverage, EvidencePack, ProofSurfaces, SchoolEvidence } from "@/lib/types";

// D1 · Preuves par niveau — refonte G4 (maquette v2 « direction-preuves-par-niveau »). Adoption =
// total d'école (MAU / QAU) ; résultats = par niveau ; plus gros gains en part d'élèves MESURÉS ;
// jamais de résultat par enseignant ni par classe (invariant 4). Le pack de preuves s'exporte
// (JSON) et la page s'imprime. La couverture du programme reste affichée pour un curriculum
// non neutre.
const WINDOW_DAYS = 90;

export default function ReportPage({ params }: { params: { schoolId: string } }) {
  return (
    <AppShell>
      <Report schoolId={params.schoolId} />
    </AppShell>
  );
}

function Report({ schoolId }: { schoolId: string }) {
  const { t, lang } = useLang();
  const me = useMe();
  const [ev, setEv] = useState<SchoolEvidence | null>(null);
  const [proof, setProof] = useState<ProofSurfaces | null>(null);
  const [pack, setPack] = useState<EvidencePack | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState("MATH");

  useEffect(() => {
    Promise.all([api.schoolEvidence(schoolId, WINDOW_DAYS, subject), api.schoolProof(schoolId, subject)])
      .then(([e, p]) => {
        setEv(e);
        setProof(p);
      })
      .catch((e) => setError(e.message));
  }, [schoolId, subject]);

  async function download() {
    try {
      const p = pack && pack.subject === subject ? pack : await api.schoolEvidencePack(schoolId, WINDOW_DAYS, subject);
      setPack(p);
      const blob = new Blob([JSON.stringify(p, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `atlas-evidence-${(p.school_name ?? "school").replace(/\s+/g, "-").toLowerCase()}-${p.window.until}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error) return <ErrorPanel detail={error} />;
  if (!ev) return <Loading label={t("common.loading")} />;
  const gains = (proof?.gains ?? []).slice(0, SHOW_FIRST);
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  // H34 : vu depuis la vue groupe, le rapport dit de quelle école il s'agit et ramène au groupe
  const fromGroup = !!me?.roles.includes("group_admin") && !me?.roles.includes("ped_admin");
  return (
    <div>
      {fromGroup && ev.organization_id && (
        <div className="mb-4 print:hidden"><BackLink href={`/group/${ev.organization_id}`}>{t("group.back")}</BackLink></div>
      )}
      <PageHeader
        eyebrow={[ev.school_name, fill(t("evidence.eyebrow2"), { n: WINDOW_DAYS, subject: subjectName(ev.subjects, subject, lang) })].filter(Boolean).join(" · ")}
        title={t("evidence.title")}
        actions={
          <div className="flex items-center gap-3 print:hidden">
            <Button variant="text" onClick={() => window.print()}>{t("evidence.print")}</Button>
            <Button onClick={download}>{t("evidence.download")}</Button>
          </div>
        }
      />
      <SubjectTabs subjects={ev.subjects} value={subject} onChange={(c) => { setEv(null); setSubject(c); }} />
      {/* Q18 : adoption en MAU / QAU, total d'école seulement (invariant 4). */}
      <StatRow
        items={[
          { value: fill(t("evidence.of"), { a: ev.teachers.mau, n: ev.teachers.total }), label: fill(t("evidence.kpi.teachers2"), { q: ev.teachers.qau }) },
          { value: ev.loops_closed, label: fill(t("evidence.kpi.loops"), { n: WINDOW_DAYS }) },
          { value: ev.unlocks, label: fill(t("evidence.kpi.unlocks"), { n: WINDOW_DAYS }) },
        ]}
      />

      <section className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <h2 className="text-lg font-semibold text-sand-800">{t("evidence.bygrade")}</h2>
        {ev.grades.length === 0 ? (
          <p className="py-6 text-[15px] text-sand-500">{t("evidence.nogrades")}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-[15px]">
              <thead>
                <tr className="text-sm text-sand-500">
                  <th className="py-2 pe-4 text-start font-semibold">{t("evidence.col.grade")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("evidence.col.classes")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("evidence.col.skills")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("evidence.col.unlocks")}</th>
                  <th className="py-2 text-start font-semibold">{t("evidence.col.cause")}</th>
                </tr>
              </thead>
              <tbody>
                {ev.grades.map((g) => (
                  <tr key={g.grade} className="border-t border-sand-200 align-top">
                    <td className="py-3 pe-4 font-semibold text-sand-800">{t("evidence.col.grade")} {g.grade}</td>
                    <td className="py-3 pe-4 tabular-nums text-sand-800">
                      {fill(t("evidence.classes.mq"), { a: g.classes_active, n: g.classes_total, q: g.classes_active_quarter })}
                    </td>
                    <td className="py-3 pe-4 tabular-nums text-sand-800">{fill(t("evidence.of"), { a: g.skills_measured, n: g.skills_total })}</td>
                    <td className="py-3 pe-4 tabular-nums text-sand-800">{g.unlocks}</td>
                    <td className="py-3 text-sand-800">
                      {g.common_cause ? (
                        <>
                          {lang === "ar" ? g.common_cause.label_ar : g.common_cause.label_en}
                          <span className="block text-sm text-sand-500">{t(g.common_cause_recent ? "evidence.cause.recent" : "evidence.cause.older")}</span>
                        </>
                      ) : <span className="text-sand-500">{t("evidence.nocause")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {gains.length > 0 && (
        <section className="mb-8 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <h2 className="text-lg font-semibold text-sand-800">{fill(t("evidence.gains.title"), { n: proof!.cohort.window_days })}</h2>
          <table className="mt-3 w-full text-[15px]">
            <thead>
              <tr className="text-sm text-sand-500">
                <th className="py-2 text-start font-semibold">{t("map.col.skill")}</th>
                <th className="w-28 py-2 text-end font-semibold">{t("proof.before")}</th>
                <th className="w-28 py-2 text-end font-semibold">{t("proof.after")}</th>
              </tr>
            </thead>
            <tbody>
              {gains.map((g) => (
                <tr key={g.competency_code} className="border-t border-sand-200">
                  <td className="py-3 font-semibold text-sand-800">{lang === "ar" ? g.label_ar : g.label_en}</td>
                  <td className="py-3 text-end tabular-nums text-sand-800">{pct(g.before)}</td>
                  <td className="py-3 text-end tabular-nums text-sand-800">{pct(g.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-sm text-sand-500">{t("evidence.gains.note")}</p>
        </section>
      )}

      <div className="grid gap-8 lg:grid-cols-2">
        <div>
          <h2 className="text-lg font-semibold text-sand-800">{t("evidence.pack.title")}</h2>
          <ul className="mt-3 list-disc space-y-2 ps-5 text-[15px] text-sand-800">
            <li>{t("evidence.pack.growth")}</li>
            <li>{t("evidence.pack.lessons")}</li>
            <li>{t("evidence.pack.decisions")}</li>
            <li>{t("evidence.pack.coverage")}</li>
          </ul>
        </div>
        <div>
          <h2 className="text-lg font-semibold text-sand-800">{t("evidence.unseen.title")}</h2>
          <p className="mt-3 text-[15px] text-sand-800">{t("evidence.unseen.body")}</p>
          {me?.roles.includes("it_admin") && (
            <Link href="/it/data" className="mt-3 inline-block text-[15px] font-semibold text-brand-600 hover:underline">
              {t("evidence.unseen.link")}
            </Link>
          )}
        </div>
      </div>

      {proof?.curriculum_coverage && (
        <div className="mt-8 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <CoverageBlock coverage={proof.curriculum_coverage} />
        </div>
      )}

      <p className="mt-10 border-t border-sand-200 pt-5 text-sm text-sand-500">{t("evidence.selfeval")}</p>
    </div>
  );
}

function CoverageBlock({ coverage }: { coverage: CurriculumCoverage }) {
  const { t, lang } = useLang();
  return (
    <section>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="mb-2 text-lg font-semibold text-sand-800">{t("coverage.title")}</h3>
        <span className="font-mono text-[11px] text-sand-400" data-ltr>
          {coverage.framework.replace("_", " ")}
        </span>
      </div>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-sand-100">
          {coverage.standards.map((s) => (
            <tr key={s.code}>
              {/* CRIT-3 : MoE n'a pas de code officiel → on affiche le label, pas la
                  clé technique en font-mono (afficher NUM_OPS.G4-G5 comme un code
                  du ministère serait faux). */}
              {s.display_code ? (
                <td className="py-2 pe-3 font-mono text-xs text-sand-500" data-ltr>
                  {s.display_code}
                </td>
              ) : (
                <td className="py-2 pe-3 text-xs text-sand-400">—</td>
              )}
              <td className="py-2 text-sand-700">{lang === "ar" ? s.label_ar : s.label}</td>
              {/* Règle B5 : « k/n compétences alignées sur S maîtrisées ». */}
              <td className="whitespace-nowrap py-2 text-end text-xs text-sand-500">
                <span className="num">
                  {s.mastered_count}/{s.total}
                </span>{" "}
                {t("coverage.mastered")}
              </td>
              {/* Colonne verdict UNIQUEMENT si le framework a une notion de « couvert »
                  (CCSS/UK). MoE : shows_covered=false → colonne absente (une croix
                  toujours fausse serait un bug déguisé en verdict). */}
              {coverage.shows_covered && (
                <td className="whitespace-nowrap py-2 ps-3 text-end">
                  {s.covered ? (
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                      ✓ {t("coverage.covered")}
                    </span>
                  ) : (
                    <span className="text-xs text-sand-400">{t("common.inprogress")}</span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {/* Garde-fou anti-sur-claim (B5) : jamais « meets {code} » au niveau élève.
          Le seuil de maîtrise cohorte est explicite (MAJ-1). */}
      <p className="mt-2 text-[11px] text-sand-400">
        {t("coverage.note")}
        {coverage.shows_covered
          ? ` (${t("coverage.threshold")} ${Math.round(coverage.coverage_threshold * 100)}%)`
          : ""}
      </p>
    </section>
  );
}
