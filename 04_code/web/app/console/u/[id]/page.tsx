"use client";

import { gradeLabel } from "@/lib/grade";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { BackLink } from "@/components/BackLink";
import { Card, Field, HistoryList, MembershipList, ShortId } from "@/components/Console";
import { api, ApiError, type ConsolePerson } from "@/lib/api";
import { formatDate } from "@/lib/format";

// F2b · Fiche personne : identité, appartenances et rôles, classes, connexion (SSO, annuaire),
// sécurité (verrouiller), historique d'activité. Pas de mot de passe : la connexion passe par
// l'IdP de l'école ou un lien à usage unique.
export default function ConsolePersonPage({ params }: { params: { id: string } }) {
  return (
    <AppShell>
      <PersonView id={params.id} />
    </AppShell>
  );
}

function PersonView({ id }: { id: string }) {
  const { t, lang } = useLang();
  const confirm = useConfirm();
  const me = useMe();
  const [p, setP] = useState<ConsolePerson | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const load = useCallback(() => {
    api.consolePerson(id).then(setP).catch((e) => setError(e.message));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  if (error) return <ErrorPanel detail={error} />;
  if (!p) return <Loading label={t("common.loading")} />;
  const self = me?.email === p.email;

  async function lock(locked: boolean) {
    if (locked && !(await confirm({ body: t("console.lock.confirm"), danger: true }))) return;
    setBusy(true); setActionError(null);
    try {
      setP(await api.consoleLock(id, locked));
    } catch (e) {
      setActionError(e instanceof ApiError ? e.detail : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <BackLink href="/console">{t("console.title")}</BackLink>
      <PageHeader
        eyebrow={t("console.person")}
        title={<span data-ltr>{p.email}</span>}
        actions={<ShortId value={p.short_id} />}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t("console.identity")} action={<StatusPill tone={p.is_active ? "teal" : "neutral"}>{p.is_active ? t("console.active") : t("console.locked")}</StatusPill>}>
          <dl>
            <Field label={t("login.email")}><span data-ltr>{p.email}</span></Field>
            <Field label={t("console.signin.mode")}>{p.managed_by_directory ? t("console.signin.directory") : t("console.signin.manual")}</Field>
            <Field label={t("console.created")}>{p.created_at ? formatDate(p.created_at, lang) : "—"}</Field>
            {p.student && <Field label={t("console.student")}>{p.student.school ?? "—"}</Field>}
          </dl>
          <div className="mt-4 border-t border-sand-200 pt-4">
            {!self && (p.is_active
              ? <Button variant="secondary" disabled={busy} onClick={() => lock(true)}>{t("console.lock")}</Button>
              : <Button variant="secondary" disabled={busy} onClick={() => lock(false)}>{t("console.unlock")}</Button>)}
            <p className="mt-2 text-sm text-sand-500">{t("console.lock.help")}</p>
            {actionError && <p className="mt-2 text-[15px] text-gold-700" role="alert">{actionError}</p>}
          </div>
        </Card>
        <Card title={t("console.memberships")}>
          <MembershipList rows={p.memberships} show="scope" onChanged={load} />
          <p className="mt-3 text-sm text-sand-500">{t("console.memberships.note")}</p>
        </Card>
        {p.classes.length > 0 && (
          <Card title={t("console.classes.taught")}>
            <ul>
              {p.classes.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 border-t border-sand-200 py-3 first:border-0">
                  <Link href={`/teacher/${c.id}/week`} className="text-[15px] font-semibold text-brand-600 hover:underline">
                    {c.grade != null ? `${gradeLabel(t, c.grade)} · ` : ""}{c.name}
                  </Link>
                  <span className="ms-auto text-sm text-sand-500">{c.school}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card title={t("console.activity")}>
          <HistoryList rows={p.history} />
        </Card>
      </div>
    </div>
  );
}
