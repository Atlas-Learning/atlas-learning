"use client";

import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Copyable } from "@/components/DomainManager";
import { Button } from "@/components/ui";
import { INPUT } from "@/components/atlas/kit";
import { FormError } from "@/components/teacher-tools/kit";
import { api, ApiError } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { ScimState } from "@/lib/types";

/** Phase M (M6) : l'annuaire de l'école (Entra ID, Okta, Google par un connecteur…) pousse les
 *  comptes du personnel par SCIM 2.0. L'IT crée le jeton, choisit l'école et les groupes « personnel »,
 *  et confirme ou écarte les désactivations retenues. */
export function ScimSetup({ base = "/admin/scim" }: { base?: string }) {
  const { t } = useLang();
  const confirm = useConfirm();
  const [st, setSt] = useState<ScimState | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [school, setSchool] = useState("");
  const [groups, setGroups] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const take = (x: ScimState) => { setSt(x); setSchool(x.school_id ?? ""); setGroups(x.staff_groups.join(", ")); };
  const load = useCallback(() => api.scimState(base).then(take).catch((e) => setError(e instanceof ApiError ? e.detail : String(e))), [base]);
  useEffect(() => { load(); }, [load]);
  const run = async (fn: () => Promise<ScimState & { new_token?: string }>, msg?: string) => {
    setBusy(true); setError(null); setNotice(null);
    try { const x = await fn(); take(x); if (x.new_token) setFresh(x.new_token); if (msg) setNotice(msg); }
    catch (e) { setError(e instanceof ApiError ? e.detail : String(e)); }
    finally { setBusy(false); }
  };
  if (!st) return error ? <FormError>{error}</FormError> : null;
  const live = st.tokens.filter((x) => !x.revoked);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink">{t("scim.intro")}</p>
      {notice && <p role="status" className="rounded-xl bg-mastered-tint px-4 py-2 text-ink">{notice}</p>}
      {error && <FormError>{error}</FormError>}

      <div className="rounded-2xl bg-surface p-4 text-sm text-ink">
        <p className="mb-2 font-semibold">{t("scim.give")}</p>
        <dl className="grid gap-x-3 gap-y-1.5 sm:grid-cols-[auto_1fr]">
          <dt className="font-semibold">{t("scim.endpoint")}</dt><dd className="min-w-0"><Copyable value={st.endpoint} /></dd>
          <dt className="font-semibold">{t("scim.auth")}</dt><dd>{t("scim.auth.v")}</dd>
        </dl>
      </div>

      {fresh && (
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="mb-2 font-semibold text-ink">{t("scim.token.once")}</p>
          <Copyable value={fresh} />
        </div>
      )}
      <div>
        <p className="font-semibold text-ink">{t("scim.tokens")}</p>
        {live.length === 0 ? <p className="text-sm text-ink-muted">{t("scim.tokens.none")}</p> : (
          <ul className="divide-y divide-line">
            {live.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-ink"><span className="font-semibold">{x.name}</span> · <code data-ltr>{x.prefix}…</code>
                  <span className="ms-2 text-sm text-ink-muted">{x.last_used_at ? t("scim.used") : t("scim.unused")}</span></span>
                <Button size="sm" variant="danger-text" disabled={busy} onClick={async () => {
                  if (await confirm({ body: t("scim.revoke.confirm"), danger: true, confirmLabel: t("scim.revoke") }))
                    run(() => api.scimRevoke(base, x.id), t("scim.revoked"));
                }}>{t("scim.revoke")}</Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2"><Button size="sm" variant="secondary" disabled={busy}
          onClick={() => run(() => api.scimToken(base, "SCIM"), t("scim.token.created"))}>{t("scim.token.new")}</Button></div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl bg-sand-50 p-4">
        <p className="font-semibold text-ink">{t("scim.staff")}</p>
        <p className="text-sm text-ink-muted">{t("scim.staff.hint")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("scim.school")}</span>
            <select value={school} onChange={(e) => setSchool(e.target.value)} className={INPUT}>
              <option value="">{t("scim.school.none")}</option>
              {st.schools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select></label>
          <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("scim.groups")}</span>
            <input value={groups} onChange={(e) => setGroups(e.target.value)} placeholder="Teachers, Staff" className={INPUT} data-ltr />
            {st.groups.length > 0 && <span className="text-sm font-normal text-ink-muted">{fill(t("scim.groups.seen"), { g: st.groups.join(", ") })}</span>}
          </label>
        </div>
        <div><Button size="sm" disabled={busy} onClick={() => run(() => api.scimSettings(base, {
          school_id: school || null, staff_groups: groups.split(",").map((g) => g.trim()).filter(Boolean) }), t("scim.saved"))}>{t("scim.save")}</Button></div>
      </div>

      {st.pending.length > 0 && (
        <div className="flex flex-col gap-2 rounded-2xl border border-line p-4">
          <p className="font-semibold text-ink">{fill(t("scim.pending"), { n: String(st.pending.length) })}</p>
          <p className="text-sm text-ink-muted">{t("scim.pending.hint")}</p>
          <ul className="text-sm text-ink">{st.pending.slice(0, 20).map((p) => <li key={p.user_id} data-ltr>{p.email}</li>)}</ul>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="danger" disabled={busy} onClick={async () => {
              if (await confirm({ body: t("scim.pending.confirm.q"), danger: true, confirmLabel: t("scim.pending.confirm") }))
                run(() => api.scimPending(base, "confirm"));
            }}>{t("scim.pending.confirm")}</Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => api.scimPending(base, "discard"))}>{t("scim.pending.discard")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
