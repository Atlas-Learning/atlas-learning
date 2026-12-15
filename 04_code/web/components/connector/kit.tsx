"use client";

import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button, cx } from "@/components/ui";
import { Dialog, TD, TH } from "@/components/atlas/kit";
import { Icon } from "@/components/ds/Icon";
import { fill, type DictKey } from "@/lib/i18n";
import type { ConnectorConnection } from "@/lib/types";

/** J1 · Ce qu'un assistant connecté peut faire, et ce qu'il ne peut jamais faire. Selon les droits
 * demandés (`scope`) : `exercises` et, plus tard, `results`. Icônes en encre : ni teal ni ambre,
 * ce n'est pas une maîtrise (invariant 9). */
export function Abilities({ scope }: { scope: string[] }) {
  const { t } = useLang();
  const can: DictKey[] = [];
  if (scope.includes("exercises")) can.push("cn.can.classes", "cn.can.drafts", "cn.can.assign");
  if (scope.includes("results")) can.push("cn.can.results");
  const cannot: DictKey[] = ["cn.cannot.students", "cn.cannot.assign", "cn.cannot.settings"];
  const List = ({ title, keys, icon }: { title: DictKey; keys: DictKey[]; icon: string }) => (
    <div className="min-w-0 flex-1">
      <h3 className="pb-1.5 font-semibold text-ink">{t(title)}</h3>
      <ul className="flex flex-col gap-1.5">
        {keys.map((k) => (
          <li key={k} className="flex gap-2 text-ink"><Icon name={icon} size={18} className="mt-1 shrink-0 text-ink-muted" /><span>{t(k)}</span></li>
        ))}
      </ul>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
        <List title="cn.can.title" keys={can} icon="check" />
        <List title="cn.cannot.title" keys={cannot} icon="close" />
      </div>
      {/* J3 : la distribution part de la conversation ; la responsabilité de la relecture est dite ici */}
      {scope.includes("exercises") && <p className="rounded-2xl border border-line bg-ground px-4 py-3 text-ink">{t("cn.responsible")}</p>}
    </div>
  );
}

/** Adresse du connecteur, à coller dans l'assistant. */
export function ServerUrl({ url }: { url: string }) {
  const { t } = useLang();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-ground px-4 py-2">
      <code dir="ltr" aria-label={t("cn.url")} className="min-w-0 flex-1 text-[15px] text-ink [overflow-wrap:anywhere]">{url}</code>
      <Button variant="secondary" size="sm" onClick={copy}>{t(copied ? "cn.copied" : "cn.copy")}</Button>
      <span role="status" className="sr-only">{copied ? t("cn.copied") : ""}</span>
    </div>
  );
}

/** Connexions ouvertes : l'assistant (nom qu'il déclare lui-même), depuis quand, dernier usage. */
export function Connections({ rows, withTeacher, empty, onDisconnect }: {
  rows: ConnectorConnection[]; withTeacher?: boolean; empty: string; onDisconnect: (c: ConnectorConnection) => Promise<void>;
}) {
  const { t, lang } = useLang();
  const [target, setTarget] = useState<ConnectorConnection | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loc = lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB";
  const day = (iso: string) => new Date(iso).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" });
  if (rows.length === 0) return <p className="pb-3 text-ink-muted">{empty}</p>;
  const cols: DictKey[] = [...(withTeacher ? ["cn.col.teacher" as DictKey] : []), "cn.col.assistant", "cn.col.since", "cn.col.used"];
  const confirm = async () => {
    if (!target) return;
    setBusy(true); setError(null);
    try { await onDisconnect(target); setTarget(null); } catch { setError(t("cn.error")); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead><tr className="border-b border-line">
            {cols.map((k) => <th key={k} scope="col" className={cx(TH, k === "cn.col.used" && "max-sm:hidden")}>{t(k)}</th>)}
            <th scope="col" className={TH}><span className="sr-only">{t("cn.disconnect")}</span></th>
          </tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="border-b border-line last:border-0">
                {withTeacher && <td className={TD}><span dir="ltr" className="[overflow-wrap:anywhere]">{c.teacher}</span></td>}
                <td className={TD}><span className="font-semibold" dir="auto" title={t("cn.declared")}>{c.client}</span></td>
                <td className={TD}>{day(c.created_at)}</td>
                <td className={cx(TD, "max-sm:hidden")}>{c.last_used_at ? day(c.last_used_at) : <span className="text-ink-muted">{t("cn.never")}</span>}</td>
                <td className={`${TD} text-end`}><Button variant="danger-text" onClick={() => { setError(null); setTarget(c); }}>{t("cn.disconnect")}</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pb-2 text-sm text-ink-muted">{t("cn.declared")}</p>
      {target && (
        <Dialog title={fill(t("cn.disconnect.title"), { client: target.client })}
          body={withTeacher ? fill(t("cn.disconnect.teacher.body"), { client: target.client, teacher: target.teacher ?? "" }) : t("cn.disconnect.body")}
          confirmLabel={t("cn.disconnect")} onConfirm={confirm} onClose={() => setTarget(null)} danger busy={busy} error={error} />
      )}
    </>
  );
}
