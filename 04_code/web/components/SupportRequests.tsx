"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button, StatusPill } from "@/components/ui";
import { ActionError, FIELD, Section } from "@/components/school/kit";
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
    <Section id="ask-atlas" className="mt-5 scroll-mt-20" title={title ?? t("support.title")} sub={t("support.sub")}>
      <form className="mt-2 grid gap-4 sm:grid-cols-[16rem_1fr]" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setErr(null); setSent(false);
        try {
          const r = await api.supportRequestCreate(schoolId, { kind, message });
          setRows((x) => [r, ...(x ?? [])]); setMessage(""); setSent(true);
        } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
      }}>
        <label className="flex flex-col gap-1.5 font-semibold text-ink">
          {t("support.kind")}
          <select value={kind} onChange={(e) => setKind(e.target.value as SupportKind)} className={`${FIELD} font-normal`}>
            {kinds.map((k) => <option key={k} value={k}>{t(`support.kind.${k}` as DictKey)}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 font-semibold text-ink">
          {t("support.message")}
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={1000} dir="auto"
            placeholder={t(`support.ph.${kind}` as DictKey)}
            className={`${FIELD} py-3 font-normal`} />
          <span className="text-sm font-normal text-ink-muted">{t("support.nostudent")}</span>
        </label>
        {err && <ActionError className="sm:col-span-2">{err}</ActionError>}
        <div className="flex flex-wrap items-center justify-end gap-4 sm:col-span-2">
          {sent && <StatusPill tone="navy"><span role="status">{t("support.sent")}</span></StatusPill>}
          <Button type="submit" variant="secondary" disabled={busy || !message.trim()}>{t("support.send")}</Button>
        </div>
      </form>
      {mine.length > 0 && (
        <ul className="mt-4">
          {mine.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 border-t border-line py-3">
              <div className="min-w-0 flex-[1_1_240px]">
                <p className="font-semibold text-ink">{t(`support.kind.${r.kind}` as DictKey)}</p>
                <p className="text-ink" dir="auto">{r.message}</p>
                <p className="text-sm text-ink-muted">
                  {fill(t("support.on"), { d: formatDate(r.created_at, lang), who: r.created_by ?? "" })}
                </p>
                {/* retours test 4 : la réponse d'Atlas est mise en avant, pas noyée dans la ligne grise */}
                {r.resolution_note && (
                  <p className="mt-2 rounded-2xl bg-action-tint px-3.5 py-2.5 text-ink" dir="auto">
                    <span className="font-semibold">{t("support.reply.from")}</span> {r.resolution_note}
                  </p>
                )}
              </div>
              {/* Demande traitée (etats.md, 32) : la pastille porte la date de la réponse. */}
              <StatusPill tone={r.status === "done" ? "navy" : "neutral"} className="!whitespace-normal py-1">
                {t(r.status === "done" ? "support.status.done" : "support.status.open")}
                {r.status === "done" && r.resolved_at ? ` · ${formatDate(r.resolved_at, lang)}` : ""}
              </StatusPill>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
