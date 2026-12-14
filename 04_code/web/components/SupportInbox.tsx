"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { Button, StatusPill } from "@/components/ui";
import { Field, Panel, Row, Rows, TEXTAREA } from "@/components/atlas/kit";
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
  // retours test 3 (U29) : la réponse se saisit dans la page, sous la demande, et reste affichée
  // sous « Done » une fois envoyée (plus de dialogue ni de `window.prompt`).
  const [replying, setReplying] = useState<string | null>(null);
  const [note, setNote] = useState("");
  // retours test 4 : retour visible après une réponse ; la carte (et « Show handled ») restent
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  if (!rows) return null;
  if (compact && rows.length === 0 && status === "open" && !sent) return null;
  return (
    <Panel className="mb-5" title={fill(t("support.inbox"), { n: rows.filter((r) => r.status === "open").length })}
      action={<Button variant="text" onClick={() => setStatus((s) => (s === "open" ? "all" : "open"))}>
        {t(status === "open" ? "support.inbox.all" : "support.inbox.open")}
      </Button>}>
      {sent && <p role="status" className="mb-2 rounded-2xl border border-teal-100 bg-mastered-tint px-4 py-3 text-[15px] text-ink">{t("flash.support_done")}</p>}
      {rows.length === 0 ? <p className="pb-1.5 text-ink-muted">{t("support.inbox.none")}</p> : (
        <Rows>
          {rows.map((r) => (
            <Row key={r.id} className="!items-start">
              <div className="min-w-0 flex-[1_1_280px]">
                <p className="font-semibold text-ink">
                  {t(`support.kind.${r.kind}` as DictKey)}
                  {!organizationId && r.organization_id && (
                    <> · <Link href={`/console/o/${r.organization_id}`} className="text-action hover:underline">{r.organization_name}</Link></>
                  )}
                  {r.school_name && ` · ${r.school_name}`}
                </p>
                <p className="mt-0.5 text-ink" dir="auto">{r.message}</p>
                <p className="mt-0.5 text-sm text-ink-muted">{fill(t("support.on"), { d: formatDate(r.created_at, lang), who: r.created_by ?? "" })}</p>
              </div>
              {r.status === "open" ? (
                replying === r.id ? null : (
                  <Button variant="secondary" size="sm" onClick={() => { setReplying(r.id); setNote(""); setFailed(null); }}>{t("support.resolve")}</Button>
                )
              ) : (
                <div className="text-end">
                  <StatusPill tone="teal">{t("support.status.done")}</StatusPill>
                  {r.resolution_note && <p className="mt-1 max-w-xs text-sm text-ink-muted" dir="auto">{r.resolution_note}</p>}
                </div>
              )}
              {replying === r.id && (
                <form className="w-full" onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(r.id); setFailed(null);
                  // l'envoi peut échouer : on le dit sous le champ, la réponse saisie reste en place
                  try { await api.consoleSupportResolve(r.id, note.trim()); setReplying(null); setSent(true); load(); }
                  catch (err) { setFailed((err as Error).message || t("error.generic")); }
                  finally { setBusy(null); }
                }}>
                  <Field label={t("support.resolve.note")}>
                    <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} dir="auto" className={TEXTAREA} />
                  </Field>
                  {failed && <p role="alert" className="mt-2 text-sm text-danger">{failed}</p>}
                  <div className="mt-3 flex flex-wrap gap-3">
                    <Button type="submit" disabled={busy === r.id || !note.trim()}>{t("support.resolve.send")}</Button>
                    <Button type="button" variant="text" onClick={() => { setReplying(null); setFailed(null); }}>{t("common.cancel")}</Button>
                  </div>
                </form>
              )}
            </Row>
          ))}
        </Rows>
      )}
    </Panel>
  );
}
