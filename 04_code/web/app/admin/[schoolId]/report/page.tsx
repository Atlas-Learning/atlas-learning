"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, Card, ErrorPanel, Loading, SectionTitle, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { CurriculumCoverage, EvidencePack, ProofSurfaces, SchoolEvidence } from "@/lib/types";

// D1 · Preuves par niveau (refonte D2). Adoption = total d'école ; résultats = par niveau ;
// jamais de résultat par enseignant ni par classe (invariant 4). Le pack de preuves s'exporte
// (JSON) et s'imprime. Les blocs « avant / après » et « couverture du programme » existants
// restent dans le document imprimable.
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

  useEffect(() => {
    Promise.all([api.schoolEvidence(schoolId, WINDOW_DAYS), api.schoolProof(schoolId)])
      .then(([e, p]) => {
        setEv(e);
        setProof(p);
      })
      .catch((e) => setError(e.message));
  }, [schoolId]);

  async function download() {
    try {
      const p = pack ?? (await api.schoolEvidencePack(schoolId, WINDOW_DAYS));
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

  async function showPack() {
    try {
      setPack(pack ?? (await api.schoolEvidencePack(schoolId, WINDOW_DAYS)));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error) return <ErrorPanel detail={error} />;
  if (!ev) return <Loading label={t("common.loading")} />;
  const school = me?.schools.find((s) => s.id === schoolId);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">
            {school ? `${school.name} · ` : ""}
            {fill(t("evidence.eyebrow"), { n: WINDOW_DAYS })}
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-sand-800">{t("evidence.title")}</h1>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            {t("evidence.print")}
          </Button>
          <Button variant="accent" onClick={download}>
            {t("evidence.download")}
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        {/* Q18 : adoption en MAU / QAU, total d'école seulement. */}
        <Kpi
          value={`${ev.teachers.mau}`}
          suffix={` / ${ev.teachers.total}`}
          label={`${t("evidence.kpi.teachers")} · ${fill(t("evidence.kpi.teachers.qau"), { n: ev.teachers.qau })}`}
        />
        <Kpi value={String(ev.loops_closed)} label={t("evidence.kpi.loops")} />
        <Kpi value={String(ev.unlocks)} label={t("evidence.kpi.unlocks")} accent />
      </div>

      <Card className="p-5">
        <SectionTitle title={t("evidence.bygrade")} />
        {ev.grades.length === 0 ? (
          <p className="py-6 text-center text-sm text-sand-400">{t("evidence.nogrades")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-sand-100 text-xs text-sand-500">
                  <th className="px-2 py-2 text-start font-semibold">{t("evidence.col.grade")}</th>
                  <th className="px-2 py-2 text-start font-semibold">
                    {t("evidence.col.classes")} <span className="font-normal text-sand-400">({t("evidence.col.classes.hint")})</span>
                  </th>
                  <th className="px-2 py-2 text-start font-semibold">{t("evidence.col.skills")}</th>
                  <th className="px-2 py-2 text-start font-semibold">{t("evidence.col.unlocks")}</th>
                  <th className="px-2 py-2 text-start font-semibold">{t("evidence.col.cause")}</th>
                </tr>
              </thead>
              <tbody>
                {ev.grades.map((g) => (
                  <tr key={g.grade} className="border-b border-sand-100">
                    <td className="tabular-nums px-2 py-3 font-medium text-sand-800">
                      {t("evidence.col.grade")} {g.grade}
                    </td>
                    <td className="tabular-nums px-2 py-3 text-sand-600">
                      {fill(t("evidence.of"), { a: g.classes_active, n: g.classes_total })}
                      <span className="ms-1 text-xs text-sand-400">· {g.classes_active_quarter}</span>
                    </td>
                    <td className="tabular-nums px-2 py-3 text-sand-600">{fill(t("evidence.of"), { a: g.skills_measured, n: g.skills_total })}</td>
                    <td className="num px-2 py-3 font-semibold text-teal-700">{g.unlocks}</td>
                    <td className="px-2 py-3">
                      {g.common_cause ? (
                        <span className="rounded-md border border-gold-300 bg-gold-50 px-2 py-1 text-[13px] font-semibold text-gold-700">
                          {lang === "ar" ? g.common_cause.label_ar : g.common_cause.label_en}
                        </span>
                      ) : (
                        <span className="text-sand-400">{t("evidence.nocause")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <SectionTitle title={t("evidence.pack.title")} />
          <ul className="list-disc space-y-1.5 ps-5 text-sm text-sand-700">
            <li>{t("evidence.pack.growth")}</li>
            <li>{t("evidence.pack.lessons")}</li>
            <li>{t("evidence.pack.decisions")}</li>
            <li>{t("evidence.pack.coverage")}</li>
          </ul>
          <p className="mt-3 text-xs text-sand-500">{t("evidence.pack.note")}</p>
          {!pack && (
            <Button variant="ghost" className="mt-2 px-0 print:hidden" onClick={showPack}>
              {t("evidence.pack.ready")} <span className="rtl-flip inline-block" aria-hidden>→</span>
            </Button>
          )}
        </Card>
        <Card className="bg-sand-25 p-5">
          <SectionTitle title={t("evidence.unseen.title")} />
          <p className="text-sm text-sand-600">{t("evidence.unseen.body")}</p>
          {me?.roles.includes("it_admin") && (
            <Link href="/it/data" className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">
              {t("evidence.unseen.link")}
            </Link>
          )}
        </Card>
      </div>

      {pack && <PackDocument pack={pack} />}

      {/* Document imprimable : avant / après cohorte et couverture du programme (existants). */}
      {proof && (
        <div className="rounded-2xl bg-white p-6 shadow-card ring-1 ring-sand-200 print:shadow-none print:ring-0">
          <ProofBlock proof={proof} />
          {proof.curriculum_coverage && <CoverageBlock coverage={proof.curriculum_coverage} />}
        </div>
      )}
    </div>
  );
}

function Kpi({ value, suffix, label, accent }: { value: string; suffix?: string; label: string; accent?: boolean }) {
  return (
    <Card className="p-5">
      <p className={cx("num text-3xl font-semibold", accent ? "text-teal-700" : "text-brand-700")}>
        {value}
        {suffix && <span className="text-base font-normal text-sand-400">{suffix}</span>}
      </p>
      <p className="mt-1 text-sm text-sand-600">{label}</p>
    </Card>
  );
}

function PackDocument({ pack }: { pack: EvidencePack }) {
  const { t, lang } = useLang();
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <Card className="space-y-6 p-6">
      <div>
        <SectionTitle title={t("evidence.pack.growth")} />
        <table className="w-full text-sm">
          <tbody className="divide-y divide-sand-100">
            {pack.growth.map((g) => (
              <tr key={`${g.grade}-${g.competency.code}`}>
                <td className="num py-2 pe-3 text-xs text-sand-500">G{g.grade}</td>
                <td className="py-2 text-sand-700">{lang === "ar" ? g.competency.label_ar : g.competency.label_en}</td>
                <td className="whitespace-nowrap py-2 text-end text-sand-700">
                  <span className="num">{pct(g.mastery_rate)}</span>
                  <span className="ms-2 text-xs text-sand-400">
                    {t("evidence.pack.range")} <span className="num">{pct(g.range[0])}–{pct(g.range[1])}</span> ·{" "}
                    <span className="num">n={g.n_measured}</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <SectionTitle title={t("evidence.pack.lessons")} />
        <table className="w-full text-sm">
          <tbody className="divide-y divide-sand-100">
            {pack.lessons.map((l, i) => (
              <tr key={i}>
                <td className="num py-2 pe-3 text-xs text-sand-500">G{l.grade}</td>
                <td className="py-2 text-sand-700" dir="auto">
                  {l.lesson ? (lang === "ar" && l.lesson.title_ar ? l.lesson.title_ar : l.lesson.title_en) : "—"}
                  <span className="ms-2 text-xs text-sand-400">· {lang === "ar" ? l.root_cause.label_ar : l.root_cause.label_en}</span>
                </td>
                <td className="tabular-nums whitespace-nowrap py-2 text-end text-xs text-sand-500">
                  {l.taught} {t("evidence.pack.taught")} ·{" "}
                  {l.rechecked > 0 ? fill(t("department.effect.measured"), { u: l.unlocked, n: l.rechecked }) : t("department.effect.not_rechecked")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pack.decisions.length > 0 && (
        <div>
          <SectionTitle title={t("evidence.decisions")} />
          <ul className="space-y-1.5 text-sm text-sand-700">
            {pack.decisions.map((d) => (
              <li key={d.id}>
                <span className="num me-2 text-xs text-sand-500">
                  G{d.grade} · {d.month}
                </span>
                <span dir="auto">{d.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <SectionTitle title={t("evidence.pack.coverage")} />
        <ul className="tabular-nums space-y-1 text-sm text-sand-700">
          {pack.coverage.map((c) => (
            <li key={c.grade}>
              G{c.grade} · {c.measured} {t("evidence.pack.measured")} ·{" "}
              <span className="hatch-estimated rounded px-1">{c.estimated_only} {t("evidence.pack.estimated")}</span> ·{" "}
              {c.not_measured} {t("evidence.pack.notmeasured")}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-[11px] text-sand-400">{t("evidence.pack.note")}</p>
    </Card>
  );
}

function ProofBlock({ proof }: { proof: ProofSurfaces }) {
  const { t, lang } = useLang();
  const { cohort, gains, trajectory } = proof;
  const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
  const hasData = cohort.before != null && cohort.after != null;
  const maxBand = Math.max(1, ...trajectory.map((b) => b.n_students));

  return (
    <section className="mt-8 rounded-xl border border-brand-100 bg-brand-50/40 p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-brand-800">{t("proof.title")}</h3>
        <span className="text-[11px] text-sand-500">
          {t("proof.subtitle").replace("{n}", String(cohort.window_days))}
        </span>
      </div>

      {!hasData ? (
        <p className="mt-3 text-sm text-sand-500">{t("proof.nodata")}</p>
      ) : (
        <>
          {/* Avant / après cohorte — le récit d'impact. */}
          <div className="mt-4 flex items-center gap-4">
            <BeforeAfter label={t("proof.before")} value={pct(cohort.before)} tone="muted" />
            <span className="text-brand-300 rtl-flip" aria-hidden>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <BeforeAfter label={t("proof.after")} value={pct(cohort.after)} tone="strong" />
            {cohort.delta != null && cohort.delta !== 0 && (
              <span
                className={cx(
                  "num ms-1 rounded-md px-2 py-0.5 text-xs font-semibold",
                  cohort.delta > 0 ? "bg-emerald-50 text-emerald-700" : "bg-gold-50 text-gold-700",
                )}
              >
                {cohort.delta > 0 ? "+" : ""}
                {Math.round(cohort.delta * 100)} pts
              </span>
            )}
            <span className="num ms-auto text-[11px] text-sand-400">{t("proof.cohort")}</span>
          </div>

          {/* Plus gros gains par compétence. */}
          {gains.length > 0 && (
            <div className="mt-5">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-sand-500">
                {t("proof.gains")}
              </h4>
              <ul className="space-y-1.5">
                {gains.slice(0, 4).map((g) => (
                  <li key={g.competency_code} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate text-sand-700">{lang === "ar" ? g.label_ar : g.label_en}</span>
                    <span className="num shrink-0 text-xs text-sand-500" data-ltr>
                      {Math.round(g.before * 100)}% → {Math.round(g.after * 100)}%
                      <span
                        className={cx(
                          "ms-2 font-semibold",
                          g.delta >= 0 ? "text-emerald-700" : "text-gold-700",
                        )}
                      >
                        {g.delta >= 0 ? "+" : ""}
                        {Math.round(g.delta * 100)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {/* Projection trajectoire — distribution de la cohorte par niveau. */}
      <div className="mt-5">
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-sand-500">
          {t("proof.trajectory")}
        </h4>
        <div className="flex items-end gap-2" data-ltr>
          {trajectory.map((b) => (
            <div key={b.level} className="flex flex-1 flex-col items-center gap-1">
              <span className="num text-[11px] text-sand-500">{b.n_students}</span>
              <div
                className="w-full rounded-t bg-brand-400"
                style={{ height: `${8 + (b.n_students / maxBand) * 56}px` }}
              />
              <span className="num text-[11px] font-medium text-sand-600">{b.level}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-4 text-[11px] text-sand-400">{t("proof.honest")}</p>
    </section>
  );
}

function CoverageBlock({ coverage }: { coverage: CurriculumCoverage }) {
  const { t, lang } = useLang();
  return (
    <section className="mt-8">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="mb-2 text-sm font-semibold text-sand-700">{t("coverage.title")}</h3>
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

function BeforeAfter({ label, value, tone }: { label: string; value: string; tone: "muted" | "strong" }) {
  return (
    <div className="text-center">
      <p className="text-[11px] uppercase tracking-wide text-sand-400">{label}</p>
      <p className={cx("num text-2xl font-semibold", tone === "strong" ? "text-brand-700" : "text-sand-500")}>
        {value}
      </p>
    </div>
  );
}
