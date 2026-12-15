"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, ErrorPanel, Loading, PageHeader, StatRow, StatusPill } from "@/components/ui";
import { SubjectBadge } from "@/components/SubjectTabs";
import { Notice, Panel, Pills, Row, Rows, TD, TH } from "@/components/atlas/kit";
import { api, ApiError, type BankDetail, type BankRow } from "@/lib/api";
import { DICT, fill, type DictKey } from "@/lib/i18n";

// Banques de matières (décision du 2026-12-13) : questions générées par du code depuis
// data/subjects/*.json, relues par l'IA puis en lot par l'équipe, mises en mesure avec un arabe
// provisoire que le linguiste valide ensuite. Chaque étape passe par la machine à états.
export default function BanksPage() {
  return (
    <AppShell>
      <Banks />
    </AppShell>
  );
}

const COUNTRIES = ["AE", "SA", "QA", "OM", "KW", "BH"] as const;

function Banks() {
  const { t, lang } = useLang();
  const confirm = useConfirm();
  const [banks, setBanks] = useState<BankRow[] | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [detail, setDetail] = useState<BankDetail | null>(null);
  const [includeUnchecked, setIncludeUnchecked] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.banks().then((r) => { setBanks(r.banks); setCode((c) => c ?? r.banks[0]?.code ?? null); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (code) api.bank(code).then(setDetail).catch((e) => setError(e.message)); }, [code]);

  async function run(key: string, fn: () => Promise<string>) {
    setBusy(key); setError(null); setNotice(null);
    try {
      setNotice(await fn());
      load();
      if (code) setDetail(await api.bank(code));
    } catch (e) { setError(e instanceof ApiError ? e.detail : (e as Error).message); } finally { setBusy(null); }
  }

  if (error && !banks) return <ErrorPanel detail={error} />;
  if (!banks) return <Loading label={t("common.loading")} />;
  const sum = detail?.summary;
  const st = (k: string) => sum?.by_status?.[k] ?? 0;
  const toApprove = sum ? (includeUnchecked ? st("ai_generated") - sum.ai_fix : Math.min(sum.ai_ok, st("ai_generated"))) : 0;
  const byGrade = new Map<number, BankDetail["competencies"]>();
  (detail?.competencies ?? []).forEach((c) => byGrade.set(c.grade, [...(byGrade.get(c.grade) ?? []), c]));

  // Un seul bouton plein : la mise en mesure dès qu'il y a des questions relues, sinon la relecture en lot.
  const main: "live" | "approve" = st("human_reviewed") > 0 ? "live" : "approve";

  return (
    <div>
      <PageHeader eyebrow={t("banks.eyebrow")} title={t("banks.title")} subtitle={t("banks.sub")} />
      {banks.length > 1 && (
        <Pills label={t("banks.title")} active={code} onChange={setCode}
          // retours test 5 : maths d'abord, puis l'ordre alphabétique du nom, comme partout ailleurs
          items={[...banks].sort((a, b) => (a.code === "MATH" ? -1 : b.code === "MATH" ? 1
            : (lang === "ar" ? a.name_ar : a.name_en).localeCompare(lang === "ar" ? b.name_ar : b.name_en))).map((b) => ({ key: b.code, label: lang === "ar" ? b.name_ar : b.name_en, lead: <SubjectBadge code={b.code} /> }))} />
      )}
      {error && <Notice tone="error" className="mb-5">{error}</Notice>}
      {notice && <Notice tone="ok" className="mb-5">{notice}</Notice>}
      {!detail ? <Loading label={t("common.loading")} /> : (
        <>
          {/* IA indisponible : bandeau (etats.md, ligne 47). */}
          {!detail.ai_available && <Notice className="mb-5">{t("banks.ai.off")}</Notice>}
          <StatRow items={[
            { value: fill(t("banks.stat.skills"), { n: detail.competencies.length }), label: lang === "ar" ? detail.subject.name_ar : detail.subject.name_en },
            { value: st("ai_generated"), label: t("banks.stat.toreview") },
            { value: st("human_reviewed"), label: t("banks.stat.reviewed") },
            { value: st("active"), label: t("banks.stat.live") },
          ]} />

          {/* Les quatre étapes, dans l'ordre. */}
          <Panel className="mb-5 !pt-5">
            <ol className="grid gap-3 pb-1 sm:grid-cols-2 xl:grid-cols-4">
              <Step n={1} title={t("banks.step.load")} body={detail.can_seed ? t("banks.step.load.body") : t("banks.step.load.super")}>
                {detail.can_seed && (
                  <Button variant="secondary" size="sm" disabled={!!busy} onClick={() => run("seed", async () => {
                    const r = await api.bankSeed(detail.code);
                    return fill(t("banks.seed.done"), { c: r.items_created ?? 0, v: r.items_new_version ?? 0, u: r.items_unchanged ?? 0 });
                  })}>{t("banks.seed")}</Button>
                )}
              </Step>
              <Step n={2} title={t("banks.step.ai")} body={fill(t("banks.step.ai.body"), { n: sum?.ai_pending ?? 0 })}>
                <Button variant="secondary" size="sm" disabled={!!busy || !detail.ai_available || !sum?.ai_pending} onClick={() => run("ai", async () => {
                  const r = await api.bankAiReview(detail.code);
                  return fill(t("banks.ai.done"), { ok: r.ok, fix: r.fix });
                })}>{t("banks.ai.run")}</Button>
              </Step>
              {detail.expert_review ? (
                <li className="rounded-2xl border border-gold-200 bg-progress-tint p-4 sm:col-span-2">
                  <p className="font-display text-[17px] font-bold text-ink">{t("banks.expert.title")}</p>
                  <p className="mt-1.5 text-ink">{t("banks.expert.body")}</p>
                  {/* Décision du 2026-12-15 : masquée aux écoles tant que la relecture qualifiée n'est pas faite */}
                  {detail.hidden !== undefined && (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <StatusPill tone="neutral">{t(detail.hidden ? "banks.hidden" : "banks.visible")}</StatusPill>
                      {detail.can_seed && (
                        <Button variant="secondary" size="sm" disabled={!!busy} onClick={() => run("visibility", async () => {
                          const r = await api.superSubjectVisibility(detail.code, !detail.hidden);
                          return t(r.hidden ? "banks.hidden.done" : "banks.visible.done");
                        })}>{t(detail.hidden ? "banks.show" : "banks.hide")}</Button>
                      )}
                    </div>
                  )}
                </li>
              ) : <>
                <Step n={3} title={t("banks.step.approve")} body={fill(t("banks.step.approve.body"), { ok: sum?.ai_ok ?? 0, fix: sum?.ai_fix ?? 0 })}>
                  <label className="mb-3 flex min-h-[44px] items-center gap-2.5 text-sm text-ink">
                    <input type="checkbox" className="h-5 w-5 shrink-0 accent-action" checked={includeUnchecked} onChange={(e) => setIncludeUnchecked(e.target.checked)} />
                    {t("banks.approve.unchecked")}
                  </label>
                  <Button variant={main === "approve" ? "primary" : "secondary"} size="sm" disabled={!!busy || toApprove <= 0} onClick={() => run("approve", async () => {
                    if (!(await confirm({ body: fill(t("banks.approve.confirm"), { n: toApprove }) }))) return "";
                    const r = await api.bankApprove(detail.code, includeUnchecked);
                    return fill(t("banks.approve.done"), { n: r.approved, s: r.skipped });
                  })}>{fill(t("banks.approve"), { n: Math.max(0, toApprove) })}</Button>
                </Step>
                <Step n={4} title={t("banks.step.live")} body={t("banks.step.live.body")}>
                  <Button variant={main === "live" ? "primary" : "secondary"} size="sm" disabled={!!busy || st("human_reviewed") === 0} onClick={() => run("live", async () => {
                    if (!(await confirm({ body: fill(t("banks.live.confirm"), { n: st("human_reviewed") }) }))) return "";
                    const r = await api.bankActivate(detail.code);
                    return fill(t("banks.live.done"), { n: r.activated });
                  })}>{fill(t("banks.live"), { n: st("human_reviewed") })}</Button>
                </Step>
              </>}
            </ol>
          </Panel>

          {detail.to_fix.length > 0 && (
            <Panel className="mb-5" title={fill(t("banks.fix.title"), { n: detail.to_fix.length })} sub={t("banks.fix.sub")}>
              <Rows>
                {detail.to_fix.map((f) => (
                  <Row key={f.id} className="!items-start">
                    <div className="min-w-0 flex-[1_1_320px]">
                      <p className="font-semibold text-ink" dir="ltr">{f.stem_en} → {f.answer_en}</p>
                      {f.stem_ar && <p className="mt-0.5 font-ar text-ink" dir="rtl">{f.stem_ar}</p>}
                      <p className="mt-1 flex items-start gap-2 text-sm text-ink">
                        <span aria-hidden className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-progress" />
                        {f.issues.join(" · ")}
                      </p>
                      <code className="text-xs text-ink-muted" data-ltr>{f.key}</code>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <Button variant="text" disabled={!!busy} onClick={() => run(f.id, async () => {
                        await api.itemTransition(f.id, "human_reviewed"); return t("banks.fix.kept");
                      })}>{t("banks.fix.keep")}</Button>
                      <Button variant="secondary" size="sm" disabled={!!busy} onClick={() => run(f.id, async () => {
                        await api.itemReject(f.id, `AI review: ${f.issues.join("; ")}`.slice(0, 280)); return t("banks.fix.rejected");
                      })}>{t("banks.fix.reject")}</Button>
                    </div>
                  </Row>
                ))}
              </Rows>
            </Panel>
          )}

          {Array.from(byGrade.entries()).sort((a, b) => a[0] - b[0]).map(([g, rows]) => (
            <Panel key={g} className="mb-5" title={g === 0 ? t("banks.grade.kg") : fill(t("profile.grade"), { g })}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px]">
                  <thead>
                    <tr>
                      <th className={TH}>{t("map.col.skill")}</th>
                      <th className={TH}>{t("banks.col.curriculum")}</th>
                      <th className={`${TH} !text-end`}>{t("banks.stat.toreview")}</th>
                      <th className={`${TH} !text-end`}>{t("banks.stat.reviewed")}</th>
                      <th className={`${TH} !pe-0 !text-end`}>{t("banks.stat.live")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => (
                      <tr key={c.code} className="border-t border-line align-top">
                        <td className={TD}>
                          <span className="font-semibold text-ink">{lang === "ar" ? c.label_ar : c.label_en}</span>
                          <span className="block text-sm text-ink-muted">
                            {domainLabel(t, code, c.domain)}{c.term ? ` · ${fill(t("banks.term"), { n: c.term })}` : ""}
                            {c.ai_fix > 0 && <> · <span className="font-semibold text-ink">{fill(t("banks.fix.n"), { n: c.ai_fix })}</span></>}
                          </span>
                        </td>
                        <td className={TD}>
                          <span className="flex flex-wrap gap-1.5">
                            {COUNTRIES.filter((k) => c.curriculum[k]?.length).map((k) => {
                              const ref = c.curriculum[k][0];
                              const other = ref.grade !== c.grade;
                              return (
                                <span key={k} title={fill(t(other ? "banks.ref.other" : "banks.ref.same"), { g: ref.grade, t: ref.term ?? "—" })}>
                                  <StatusPill tone={other ? "amber" : "navy"}>{k}{other ? ` · G${ref.grade}` : ""}</StatusPill>
                                </span>
                              );
                            })}
                          </span>
                        </td>
                        <td className={`${TD} text-end tabular-nums`}>{c.by_status.ai_generated ?? 0}</td>
                        <td className={`${TD} text-end tabular-nums`}>{c.by_status.human_reviewed ?? 0}</td>
                        <td className={`${TD} !pe-0 text-end tabular-nums`}>{c.by_status.active ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          ))}
          <p className="text-sm text-ink-muted">{t("banks.arabic.note")}</p>
        </>
      )}
    </div>
  );
}

function Step({ n, title, body, children }: { n: number; title: string; body: string; children?: React.ReactNode }) {
  const { t } = useLang();
  return (
    <li className="flex flex-col items-start rounded-2xl bg-ground p-4">
      <p className="font-display font-bold text-action">{fill(t("atl.step"), { n })}</p>
      <p className="mt-1 font-semibold text-ink">{title}</p>
      <p className="mb-3 mt-1 flex-1 text-sm text-ink-muted">{body}</p>
      {children}
    </li>
  );
}

// Domaine d'une compétence : clé propre à la matière d'abord (« ICT.data »), puis clé commune ;
// à défaut, le code du domaine lisible (jamais une clé brute à l'écran).
function domainLabel(t: (k: DictKey) => string, subject: string | null, domain: string): string {
  for (const k of [`banks.domain.${subject}.${domain}`, `banks.domain.${domain}`]) {
    if (k in DICT) return t(k as DictKey);
  }
  return domain.replace(/_/g, " ").replace(/^./, (m) => m.toUpperCase());
}
