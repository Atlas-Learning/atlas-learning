"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, Logo, useMe } from "@/components/AppShell";
import { BackLink } from "@/components/BackLink";
import { useLang } from "@/components/LanguageProvider";
import { SubjectTabs, subjectName } from "@/components/SubjectTabs";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, SHOW_FIRST, StatRow, StatusPill, TileMark, buttonClass } from "@/components/ui";
import { DataTable, Note, RowTh, Section, Td, Th } from "@/components/school/kit";
import { formatDate } from "@/lib/format";
import { gradeLabel } from "@/lib/grade";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { CurriculumCoverage, EvidencePack, ProofSurfaces, SchoolEvidence, SchoolEvidenceGrade } from "@/lib/types";

// D1 · Preuves par niveau — maquettes v3 « DirPreuves » et « ImpressionRapport » (écran 33). Adoption =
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

  // Impression : le pack (leçons et effet mesuré par niveau) se charge avant d'imprimer, pour que
  // la page A4 dise ce qui a été travaillé. Sans pack (Ctrl+P), la page imprime les chiffres par niveau.
  async function print() {
    try {
      if (!pack || pack.subject !== subject) setPack(await api.schoolEvidencePack(schoolId, WINDOW_DAYS, subject));
    } catch {
      /* l'impression reste possible sans le détail des leçons */
    }
    requestAnimationFrame(() => window.print());
  }

  if (error) return <ErrorPanel detail={error} />;
  if (!ev) return <Loading label={t("common.loading")} />;
  const gains = (proof?.gains ?? []).slice(0, SHOW_FIRST);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const subjectLabel = subjectName(ev.subjects, subject, lang);
  const cause = (g: SchoolEvidenceGrade) => (g.common_cause ? (lang === "ar" ? g.common_cause.label_ar : g.common_cause.label_en) : null);

  // H34 : vu depuis la vue groupe, le rapport dit de quelle école il s'agit et ramène au groupe
  const fromGroup = !!me?.roles.includes("group_admin") && !me?.roles.includes("ped_admin");
  return (
    <div>
      {/* La coque (barre latérale) ne s'imprime pas : seul le rapport A4 sort. */}
      <style>{"@media print { aside { display: none !important; } @page { size: A4; margin: 16mm 14mm; } }"}</style>
      <div className="print:hidden">
        {fromGroup && ev.organization_id && (
          <div className="mb-4"><BackLink href={`/group/${ev.organization_id}`}>{t("group.back")}</BackLink></div>
        )}
        <PageHeader
          guide="report"
          eyebrow={[ev.school_name, fill(t("evidence.eyebrow2"), { n: WINDOW_DAYS, subject: subjectLabel })].filter(Boolean).join(" · ")}
          title={t("evidence.title")}
          actions={
            <>
              <Button variant="secondary" onClick={print}>{t("evidence.print")}</Button>
              <Button onClick={download}>{t("evidence.download")}</Button>
            </>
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

        <h2 className="mb-3 font-display text-xl font-bold text-ink">{t("evidence.bygrade")}</h2>
        {ev.grades.length === 0 ? (
          <EmptyState className="mb-5" art="noResults" title={t("sch.report.empty")} body={t("evidence.nogrades")} />
        ) : (
          <div className="mb-5 flex flex-col gap-4">
            {ev.grades.map((g) => (
              <section key={g.grade} className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-3xl border border-line bg-surface px-5 py-[18px] sm:px-6">
                {/* teal = des déblocages mesurés ; sable = rien de mesuré encore (jamais de rouge) */}
                <TileMark kind={g.unlocks > 0 ? "mastered" : "unmeasured"} size={48} />
                <div className="min-w-0 flex-[1_1_180px]">
                  <h3 className="font-display text-xl font-bold text-ink">{gradeLabel(t, g.grade)}</h3>
                  <p className="text-ink">
                    {cause(g) ?? <span className="text-ink-muted">{t("evidence.nocause")}</span>}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {t("evidence.col.cause")}{g.common_cause ? ` · ${t(g.common_cause_recent ? "evidence.cause.recent" : "evidence.cause.older")}` : ""}
                  </p>
                </div>
                <dl className="grid flex-[2_1_360px] grid-cols-1 gap-x-5 gap-y-2 sm:grid-cols-3">
                  <Fact label={t("evidence.col.unlocks")} value={g.unlocks} sub={fill(t("sch.report.of.rechecked"), { n: g.rechecked })} />
                  <Fact label={t("evidence.col.skills")} value={fill(t("evidence.of"), { a: g.skills_measured, n: g.skills_total })} />
                  <Fact label={t("evidence.col.classes")} value={fill(t("evidence.classes.mq"), { a: g.classes_active, n: g.classes_total, q: g.classes_active_quarter })} small />
                </dl>
              </section>
            ))}
          </div>
        )}

        {gains.length > 0 && (
          <Section className="mb-5" title={fill(t("evidence.gains.title"), { n: proof!.cohort.window_days })}>
            <DataTable min={420}>
              <thead>
                <tr>
                  <Th>{t("map.col.skill")}</Th>
                  <Th align="end" className="w-28">{t("proof.before")}</Th>
                  <Th align="end" className="w-28">{t("proof.after")}</Th>
                </tr>
              </thead>
              <tbody>
                {gains.map((g) => (
                  <tr key={g.competency_code}>
                    <RowTh>{lang === "ar" ? g.label_ar : g.label_en}</RowTh>
                    <Td align="end" className="tabular-nums">{pct(g.before)}</Td>
                    <Td align="end" className="font-semibold tabular-nums">{pct(g.after)}</Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
            <Note className="mt-2">{t("evidence.gains.note")}</Note>
          </Section>
        )}

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Section title={t("evidence.pack.title")}>
            <ul className="list-disc space-y-1.5 ps-5 text-ink">
              <li>{t("evidence.pack.growth")}</li>
              <li>{t("evidence.pack.lessons")}</li>
              <li>{t("evidence.pack.decisions")}</li>
              <li>{t("evidence.pack.coverage")}</li>
            </ul>
          </Section>
          <Section title={t("evidence.unseen.title")}>
            <p className="text-ink">{t("evidence.unseen.body")}</p>
            {me?.roles.includes("it_admin") && (
              <Link href="/it/data" className={buttonClass("text", "-ms-2 mt-1")}>{t("evidence.unseen.link")}</Link>
            )}
          </Section>
        </div>

        {proof?.curriculum_coverage && (
          <Section className="mt-5">
            <CoverageBlock coverage={proof.curriculum_coverage} />
          </Section>
        )}

        <Note className="mt-5">{t("evidence.selfeval")}</Note>
      </div>

      <PrintReport ev={ev} gains={gains} windowDays={proof?.cohort.window_days} pack={pack && pack.subject === subject ? pack : null} subjectLabel={subjectLabel} />
    </div>
  );
}

function Fact({ label, value, sub, small }: { label: string; value: React.ReactNode; sub?: string; small?: boolean }) {
  return (
    <div>
      <dd className={small ? "font-semibold tabular-nums text-ink" : "font-display text-[22px] font-bold leading-7 tabular-nums text-ink"}>{value}</dd>
      <dt className="text-sm text-ink-muted">{label}{sub ? ` · ${sub}` : ""}</dt>
    </div>
  );
}

/**
 * Rapport imprimable A4 (maquette v3 « ImpressionRapport ») : en-tête de marque, un bloc par
 * niveau, tableaux à traits fins. Aucun nom d'élève, aucun résultat par enseignant ni par classe
 * (invariants 4 et 5) : des effectifs agrégés par niveau seulement.
 */
function PrintReport({ ev, gains, windowDays, pack, subjectLabel }: {
  ev: SchoolEvidence; gains: ProofSurfaces["gains"]; windowDays?: number; pack: EvidencePack | null; subjectLabel: string;
}) {
  const { t, lang } = useLang();
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const PTH = "border-b border-hatch py-1.5 text-[11px] font-semibold";
  const PTD = "border-b border-line py-2";
  return (
    <div className="hidden text-[13px] leading-snug text-ink print:block">
      <div className="flex items-center justify-between gap-4 border-b-2 border-ink pb-3">
        <span className="flex items-center gap-2.5 font-display text-base font-semibold"><Logo size={28} />{t("app.name")}</span>
        <span className="text-xs">
          {[ev.school_name, subjectLabel, `${formatDate(ev.window.since, lang)} – ${formatDate(ev.window.until, lang)}`].filter(Boolean).join(" · ")}
        </span>
      </div>
      <h1 className="mt-5 font-display text-[28px] font-bold leading-9">{t("evidence.title")}</h1>
      <p className="mt-1">
        {fill(t("evidence.of"), { a: ev.teachers.mau, n: ev.teachers.total })} {fill(t("evidence.kpi.teachers2"), { q: ev.teachers.qau })}
        {" · "}{ev.loops_closed} {fill(t("evidence.kpi.loops"), { n: WINDOW_DAYS })}
        {" · "}{ev.unlocks} {fill(t("evidence.kpi.unlocks"), { n: WINDOW_DAYS })}
      </p>

      {ev.grades.length === 0 && <p className="mt-5">{t("evidence.nogrades")}</p>}
      {ev.grades.map((g) => {
        const lessons = (pack?.lessons ?? []).filter((l) => l.grade === g.grade);
        return (
          <section key={g.grade} className="mt-6 break-inside-avoid">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-display text-lg font-bold">{gradeLabel(t, g.grade)}</h2>
              <span className="text-xs tabular-nums">{t("evidence.col.unlocks")} · {g.unlocks} · {fill(t("sch.report.of.rechecked"), { n: g.rechecked })}</span>
            </div>
            <p className="mt-1 text-xs">
              {t("evidence.col.classes")} · {fill(t("evidence.classes.mq"), { a: g.classes_active, n: g.classes_total, q: g.classes_active_quarter })}
              {" — "}{t("evidence.col.skills")} · {fill(t("evidence.of"), { a: g.skills_measured, n: g.skills_total })}
              {" — "}{t("evidence.col.cause")} · {g.common_cause ? (lang === "ar" ? g.common_cause.label_ar : g.common_cause.label_en) : t("evidence.nocause")}
            </p>
            {lessons.length > 0 && (
              <table className="mt-2 w-full border-collapse">
                <thead>
                  <tr>
                    <th className={`${PTH} text-start`}>{t("sch.print.col.skill")}</th>
                    <th className={`${PTH} w-28 text-end`}>{t("sch.print.col.rechecked")}</th>
                    <th className={`${PTH} w-28 text-end`}>{t("sch.print.col.unlocked")}</th>
                  </tr>
                </thead>
                <tbody>
                  {lessons.map((l) => (
                    <tr key={l.root_cause.competency_id}>
                      <td className={PTD}>{lang === "ar" ? l.root_cause.label_ar : l.root_cause.label_en}</td>
                      <td className={`${PTD} text-end tabular-nums`}>{l.rechecked}</td>
                      <td className={`${PTD} text-end tabular-nums`}>{l.unlocked}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}

      {gains.length > 0 && (
        <section className="mt-6 break-inside-avoid">
          <h2 className="font-display text-lg font-bold">{fill(t("evidence.gains.title"), { n: windowDays ?? WINDOW_DAYS })}</h2>
          <table className="mt-2 w-full border-collapse">
            <thead>
              <tr>
                <th className={`${PTH} text-start`}>{t("map.col.skill")}</th>
                <th className={`${PTH} w-28 text-end`}>{t("proof.before")}</th>
                <th className={`${PTH} w-28 text-end`}>{t("proof.after")}</th>
              </tr>
            </thead>
            <tbody>
              {gains.map((g) => (
                <tr key={g.competency_code}>
                  <td className={PTD}>{lang === "ar" ? g.label_ar : g.label_en}</td>
                  <td className={`${PTD} text-end tabular-nums`}>{pct(g.before)}</td>
                  <td className={`${PTD} text-end tabular-nums`}>{pct(g.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="mt-8 border-t border-hatch pt-2 text-[11px]">{t("evidence.gains.note")} {t("evidence.selfeval")}</p>
    </div>
  );
}

function CoverageBlock({ coverage }: { coverage: CurriculumCoverage }) {
  const { t, lang } = useLang();
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-2">
        <h2 className="font-display text-xl font-bold text-ink">{t("coverage.title")}</h2>
        <span className="text-[13px] text-ink-muted" data-ltr>{coverage.framework.replace("_", " ")}</span>
      </div>
      <DataTable min={460}>
        <tbody>
          {coverage.standards.map((s) => (
            <tr key={s.code}>
              {/* CRIT-3 : MoE n'a pas de code officiel → on affiche le label, pas la
                  clé technique (afficher NUM_OPS.G4-G5 comme un code du ministère serait faux). */}
              <Td className="w-28 text-[13px] text-ink-muted">{s.display_code ? <span data-ltr>{s.display_code}</span> : "—"}</Td>
              <Td>{lang === "ar" ? s.label_ar : s.label}</Td>
              {/* Règle B5 : « k/n compétences alignées sur S maîtrisées ». */}
              <Td align="end" className="whitespace-nowrap text-sm text-ink-muted">
                <span className="tabular-nums" dir="ltr">{s.mastered_count}/{s.total}</span> {t("coverage.mastered")}
              </Td>
              {/* Colonne verdict UNIQUEMENT si le framework a une notion de « couvert »
                  (CCSS/UK). MoE : shows_covered=false → colonne absente (une croix
                  toujours fausse serait un bug déguisé en verdict). */}
              {coverage.shows_covered && (
                <Td align="end" className="whitespace-nowrap">
                  {s.covered ? <StatusPill tone="teal">{t("coverage.covered")}</StatusPill> : <span className="text-sm text-ink-muted">{t("common.inprogress")}</span>}
                </Td>
              )}
            </tr>
          ))}
        </tbody>
      </DataTable>
      {/* Garde-fou anti-sur-claim (B5) : jamais « meets {code} » au niveau élève.
          Le seuil de maîtrise cohorte est explicite (MAJ-1). */}
      <Note className="mt-2">
        {t("coverage.note")}
        {coverage.shows_covered ? ` (${t("coverage.threshold")} ${Math.round(coverage.coverage_threshold * 100)}%)` : ""}
      </Note>
    </div>
  );
}
