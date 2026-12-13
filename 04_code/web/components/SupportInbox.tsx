"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { Button, StatusPill } from "@/components/ui";
import { api, type SupportRequest } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill, type DictKey } from "@/lib/i18n";

/** H43, H44 · Super admin : demandes des écoles à traiter (classe, places, document, contact). */
export function SupportInbox({ organizationId, compact }: { organizationId?: string; compact?: boolean }) {
  const { t, lang } = useLang();
  const [rows, setRows] = useState<SupportRequest[] | null>(null);
  const [status, setStatus] = useState<"open" | "all">("open");
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    api.consoleSupportRequests(status, organizationId).then((r) => setRows(r.requests)).catch(() => setRows([]));
  }, [status, organizationId]);
  useEffect(() => { load(); }, [load]);
  if (!rows) return null;
  if (compact && rows.length === 0 && status === "open") return null;
  return (
    <section className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-sand-800">
          {fill(t("support.inbox"), { n: rows.filter((r) => r.status === "open").length })}
        </h2>
        <Button variant="text" onClick={() => setStatus((s) => (s === "open" ? "all" : "open"))}>
          {t(status === "open" ? "support.inbox.all" : "support.inbox.open")}
        </Button>
      </div>
      {rows.length === 0 ? <p className="mt-3 text-[15px] text-sand-500">{t("support.inbox.none")}</p> : (
        <ul className="mt-3">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-4 border-t border-sand-200 py-3 first:border-0">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-sand-800">
                  {t(`support.kind.${r.kind}` as DictKey)}
                  {!organizationId && r.organization_id && (
                    <> · <Link href={`/console/o/${r.organization_id}`} className="text-brand-600 hover:underline">{r.organization_name}</Link></>
                  )}
                  {r.school_name && ` · ${r.school_name}`}
                </p>
                <p className="mt-0.5 text-[15px] text-sand-800" dir="auto">{r.message}</p>
                <p className="mt-0.5 text-sm text-sand-500">{fill(t("support.on"), { d: formatDate(r.created_at, lang), who: r.created_by ?? "" })}</p>
              </div>
              {r.status === "open" ? (
                <Button variant="secondary" disabled={busy === r.id} onClick={async () => {
                  const note = window.prompt(t("support.resolve.note")) ?? undefined;
                  setBusy(r.id);
                  try { await api.consoleSupportResolve(r.id, note); load(); } finally { setBusy(null); }
                }}>{t("support.resolve")}</Button>
              ) : <StatusPill tone="teal">{t("support.status.done")}</StatusPill>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
