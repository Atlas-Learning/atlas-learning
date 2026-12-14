"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { Button, StatusPill } from "@/components/ui";
import { Dialog, Field, Panel, Row, Rows, TEXTAREA } from "@/components/atlas/kit";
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
  // Clôture d'une demande : dialogue dans la page (planche « Dialogues »), à la place de
  // `window.prompt`. La note est facultative ; même appel d'API.
  const [closing, setClosing] = useState<SupportRequest | null>(null);
  const [note, setNote] = useState("");
  const [closeError, setCloseError] = useState<string | null>(null);
  const resolve = async () => {
    if (!closing) return;
    setBusy(closing.id); setCloseError(null);
    try {
      await api.consoleSupportResolve(closing.id, note.trim() || undefined);
      setClosing(null); setNote("");
      load();
    } catch (e) {
      setCloseError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  if (!rows) return null;
  if (compact && rows.length === 0 && status === "open") return null;
  return (
    <Panel className="mb-5" title={fill(t("support.inbox"), { n: rows.filter((r) => r.status === "open").length })}
      action={<Button variant="text" onClick={() => setStatus((s) => (s === "open" ? "all" : "open"))}>
        {t(status === "open" ? "support.inbox.all" : "support.inbox.open")}
      </Button>}>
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
                <Button variant="secondary" size="sm" disabled={busy === r.id} onClick={() => { setNote(""); setCloseError(null); setClosing(r); }}>{t("support.resolve")}</Button>
              ) : <StatusPill tone="teal">{t("support.status.done")}</StatusPill>}
            </Row>
          ))}
        </Rows>
      )}
      {closing && (
        <Dialog title={t("atl.support.close.title")}
          body={[t(`support.kind.${closing.kind}` as DictKey), closing.organization_name, closing.school_name].filter(Boolean).join(" · ")}
          onClose={() => setClosing(null)} confirmLabel={t("support.resolve")} onConfirm={resolve} busy={busy !== null} error={closeError}>
          <p className="rounded-2xl bg-ground px-4 py-3 text-ink" dir="auto">{closing.message}</p>
          <Field label={t("support.resolve.note")}>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} dir="auto" className={TEXTAREA} />
          </Field>
        </Dialog>
      )}
    </Panel>
  );
}
