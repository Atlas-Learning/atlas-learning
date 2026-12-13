"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button, StatusPill } from "@/components/ui";
import { api, type SupportKind, type SupportRequest } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill, type DictKey } from "@/lib/i18n";

/** H43, H44 : demander un changement à Atlas (classe, places, document, contact) et suivre la
 * réponse. Les demandes arrivent dans la console du super admin. */
export function SupportRequests({ schoolId, kinds, initialKind, title }: {
  schoolId: string; kinds: SupportKind[]; initialKind?: SupportKind; title?: string;
}) {
  const { t, lang } = useLang();
  const [rows, setRows] = useState<SupportRequest[] | null>(null);
  const [kind, setKind] = useState<SupportKind>(initialKind ?? kinds[0]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.supportRequests(schoolId).then((r) => setRows(r.requests)).catch(() => setRows([]));
  }, [schoolId]);
  useEffect(() => { if (initialKind) setKind(initialKind); }, [initialKind]);
  const mine = (rows ?? []).filter((r) => kinds.includes(r.kind));
  return (
    <section id="ask-atlas" className="mt-10 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <h2 className="text-lg font-semibold text-sand-800">{title ?? t("support.title")}</h2>
      <p className="mt-1 text-[15px] text-sand-500">{t("support.sub")}</p>
      <form className="mt-4 grid gap-4 sm:grid-cols-[16rem_1fr]" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setErr(null); setSent(false);
        try {
          const r = await api.supportRequestCreate(schoolId, { kind, message });
          setRows((x) => [r, ...(x ?? [])]); setMessage(""); setSent(true);
        } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
      }}>
        <label className="text-[15px] font-semibold text-sand-800">
          {t("support.kind")}
          <select value={kind} onChange={(e) => setKind(e.target.value as SupportKind)}
            className="mt-2 block min-h-[44px] w-full rounded-xl bg-white px-3 text-[15px] ring-1 ring-sand-300">
            {kinds.map((k) => <option key={k} value={k}>{t(`support.kind.${k}` as DictKey)}</option>)}
          </select>
        </label>
        <label className="text-[15px] font-semibold text-sand-800">
          {t("support.message")}
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={1000}
            placeholder={t(`support.ph.${kind}` as DictKey)}
            className="mt-2 block w-full rounded-xl bg-white px-3 py-2 text-[15px] ring-1 ring-sand-300" />
          <span className="mt-1 block text-sm font-normal text-sand-500">{t("support.nostudent")}</span>
        </label>
        <div className="flex items-center justify-end gap-4 sm:col-span-2">
          {sent && <span className="text-[15px] text-teal-700" role="status">{t("support.sent")}</span>}
          {err && <span className="text-[15px] text-sand-800">{err}</span>}
          <Button type="submit" variant="secondary" disabled={busy || !message.trim()}>{t("support.send")}</Button>
        </div>
      </form>
      {mine.length > 0 && (
        <ul className="mt-6 border-t border-sand-200">
          {mine.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-4 border-b border-sand-200 py-3 last:border-0">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-sand-800">{t(`support.kind.${r.kind}` as DictKey)}</p>
                <p className="mt-0.5 text-[15px] text-sand-800" dir="auto">{r.message}</p>
                <p className="mt-0.5 text-sm text-sand-500">
                  {fill(t("support.on"), { d: formatDate(r.created_at, lang), who: r.created_by ?? "" })}
                  {r.resolution_note && ` · ${r.resolution_note}`}
                </p>
              </div>
              <StatusPill tone={r.status === "done" ? "teal" : "neutral"}>{t(r.status === "done" ? "support.status.done" : "support.status.open")}</StatusPill>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
