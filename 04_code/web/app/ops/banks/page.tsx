"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, ErrorPanel, Loading, PageHeader, StatRow, StatusPill, cx } from "@/components/ui";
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

  return (
    <div>
      <PageHeader eyebrow={t("banks.eyebrow")} title={t("banks.title")} subtitle={t("banks.sub")} />
      {banks.length > 1 && (
        <div className="mb-6 flex flex-wrap gap-2" role="tablist">
          {banks.map((b) => (
            <button key={b.code} role="tab" aria-selected={b.code === code} onClick={() => setCode(b.code)}
              className={cx("min-h-[44px] rounded-full px-4 text-[15px] font-semibold ring-1",
                b.code === code ? "bg-brand-50 text-brand-600 ring-brand-600" : "bg-white text-sand-800 ring-sand-200")}>
              {lang === "ar" ? b.name_ar : b.name_en}
            </button>
          ))}
        </div>
      )}
      {error && <div className="mb-6"><ErrorPanel detail={error} /></div>}
      {notice && <p className="mb-6 text-[15px] text-teal-700" role="status">{notice}</p>}
      {!detail ? <Loading label={t("common.loading")} /> : (
        <>
          <StatRow items={[
            { value: fill(t("banks.stat.skills"), { n: detail.competencies.length }), label: lang === "ar" ? detail.subject.name_ar : detail.subject.name_en },
            { value: st("ai_generated"), label: t("banks.stat.toreview") },
            { value: st("human_reviewed"), label: t("banks.stat.reviewed") },
            { value: st("active"), label: t("banks.stat.live") },
          ]} />

          {/* Les quatre étapes, dans l'ordre. */}
          <ol className="mb-8 grid gap-4 lg:grid-cols-4">
            <Step n={1} title={t("banks.step.load")} body={detail.can_seed ? t("banks.step.load.body") : t("banks.step.load.super")}>
              {detail.can_seed && (
                <Button variant="secondary" disabled={!!busy} onClick={() => run("seed", async () => {
                  const r = await api.bankSeed(detail.code);
                  return fill(t("banks.seed.done"), { c: r.items_created ?? 0, v: r.items_new_version ?? 0, u: r.items_unchanged ?? 0 });
                })}>{t("banks.seed")}</Button>
              )}
            </Step>
            <Step n={2} title={t("banks.step.ai")} body={detail.ai_available ? fill(t("banks.step.ai.body"), { n: sum?.ai_pending ?? 0 }) : t("banks.ai.off")}>
              <Button variant="secondary" disabled={!!busy || !detail.ai_available || !sum?.ai_pending} onClick={() => run("ai", async () => {
                const r = await api.bankAiReview(detail.code);
                return fill(t("banks.ai.done"), { ok: r.ok, fix: r.fix });
              })}>{t("banks.ai.run")}</Button>
            </Step>
            {detail.expert_review ? (
              <li className="rounded-2xl bg-gold-50 p-5 ring-1 ring-gold-200 lg:col-span-2">
                <p className="font-semibold text-sand-800">{t("banks.expert.title")}</p>
                <p className="mt-2 text-[15px] text-sand-700">{t("banks.expert.body")}</p>
              </li>
            ) : <>
            <Step n={3} title={t("banks.step.approve")} body={fill(t("banks.step.approve.body"), { ok: sum?.ai_ok ?? 0, fix: sum?.ai_fix ?? 0 })}>
              <label className="mb-3 flex items-start gap-2 text-sm text-sand-800">
                <input type="checkbox" className="mt-0.5" checked={includeUnchecked} onChange={(e) => setIncludeUnchecked(e.target.checked)} />
                {t("banks.approve.unchecked")}
              </label>
              <Button disabled={!!busy || toApprove <= 0} onClick={() => run("approve", async () => {
                if (!(await confirm({ body: fill(t("banks.approve.confirm"), { n: toApprove }) }))) return "";
                const r = await api.bankApprove(detail.code, includeUnchecked);
                return fill(t("banks.approve.done"), { n: r.approved, s: r.skipped });
              })}>{fill(t("banks.approve"), { n: Math.max(0, toApprove) })}</Button>
            </Step>
            <Step n={4} title={t("banks.step.live")} body={t("banks.step.live.body")}>
              <Button disabled={!!busy || st("human_reviewed") === 0} onClick={() => run("live", async () => {
                if (!(await confirm({ body: fill(t("banks.live.confirm"), { n: st("human_reviewed") }) }))) return "";
                const r = await api.bankActivate(detail.code);
                return fill(t("banks.live.done"), { n: r.activated });
              })}>{fill(t("banks.live"), { n: st("human_reviewed") })}</Button>
            </Step>
            </>}
          </ol>

          {detail.to_fix.length > 0 && (
            <section className="mb-8 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
              <h2 className="text-lg font-semibold text-sand-800">{fill(t("banks.fix.title"), { n: detail.to_fix.length })}</h2>
              <p className="mt-1 text-[15px] text-sand-500">{t("banks.fix.sub")}</p>
              <ul className="mt-3">
                {detail.to_fix.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-start gap-4 border-t border-sand-200 py-3 first:border-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-sand-800" dir="ltr">{f.stem_en} → {f.answer_en}</p>
                      {f.stem_ar && <p className="mt-0.5 text-[15px] text-sand-800" dir="rtl">{f.stem_ar}</p>}
                      <p className="mt-0.5 text-sm text-gold-700">{f.issues.join(" · ")}</p>
                      <code className="text-xs text-sand-500" data-ltr>{f.key}</code>
                    </div>
                    <div className="flex gap-3">
                      <Button variant="text" disabled={!!busy} onClick={() => run(f.id, async () => {
                        await api.itemTransition(f.id, "human_reviewed"); return t("banks.fix.kept");
                      })}>{t("banks.fix.keep")}</Button>
                      <Button variant="secondary" disabled={!!busy} onClick={() => run(f.id, async () => {
                        await api.itemReject(f.id, `AI review: ${f.issues.join("; ")}`.slice(0, 280)); return t("banks.fix.rejected");
                      })}>{t("banks.fix.reject")}</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {Array.from(byGrade.entries()).sort((a, b) => a[0] - b[0]).map(([g, rows]) => (
            <section key={g} className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
              <h2 className="text-lg font-semibold text-sand-800">{g === 0 ? t("banks.grade.kg") : fill(t("profile.grade"), { g })}</h2>
              <div className="overflow-x-auto">
                <table className="mt-2 w-full text-[15px]">
                  <thead>
                    <tr className="text-sm text-sand-500">
                      <th className="py-2 pe-4 text-start font-semibold">{t("map.col.skill")}</th>
                      <th className="py-2 pe-4 text-start font-semibold">{t("banks.col.curriculum")}</th>
                      <th className="py-2 pe-4 text-end font-semibold">{t("banks.stat.toreview")}</th>
                      <th className="py-2 pe-4 text-end font-semibold">{t("banks.stat.reviewed")}</th>
                      <th className="py-2 text-end font-semibold">{t("banks.stat.live")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => (
                      <tr key={c.code} className="border-t border-sand-200 align-top">
                        <td className="py-3 pe-4">
                          <span className="font-semibold text-sand-800">{lang === "ar" ? c.label_ar : c.label_en}</span>
                          <span className="block text-sm text-sand-500">
                            {domainLabel(t, code, c.domain)}{c.term ? ` · ${fill(t("banks.term"), { n: c.term })}` : ""}
                            {c.ai_fix > 0 && <> · <span className="text-gold-700">{fill(t("banks.fix.n"), { n: c.ai_fix })}</span></>}
                          </span>
                        </td>
                        <td className="py-3 pe-4">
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
                        <td className="py-3 pe-4 text-end tabular-nums">{c.by_status.ai_generated ?? 0}</td>
                        <td className="py-3 pe-4 text-end tabular-nums">{c.by_status.human_reviewed ?? 0}</td>
                        <td className="py-3 text-end tabular-nums">{c.by_status.active ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
          <p className="text-sm text-sand-500">{t("banks.arabic.note")}</p>
        </>
      )}
    </div>
  );
}

function Step({ n, title, body, children }: { n: number; title: string; body: string; children?: React.ReactNode }) {
  return (
    <li className="flex flex-col rounded-2xl bg-white p-5 ring-1 ring-sand-200">
      <p className="text-sm font-semibold text-brand-600 tabular-nums">{n}</p>
      <p className="mt-1 text-[17px] font-semibold text-sand-800">{title}</p>
      <p className="mb-4 mt-1 flex-1 text-sm text-sand-500">{body}</p>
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
