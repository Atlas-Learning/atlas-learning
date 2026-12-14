"use client";

import { gradeLabel } from "@/lib/grade";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { Inline, Row, Rows } from "@/components/atlas/kit";
import { BackLink } from "@/components/BackLink";
import { Card, Field, HistoryList, MembershipList, ROW_LINK, ShortId } from "@/components/Console";
import { api, ApiError, type ConsolePerson } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill, type DictKey } from "@/lib/i18n";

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
    if (locked && !(await confirm({ body: t("console.lock.confirm"), danger: true, confirmLabel: t("console.lock") }))) return;
    setBusy(true); setActionError(null);
    try {
      setP(await api.consoleLock(id, locked));
    } catch (e) {
      setActionError(e instanceof ApiError ? e.detail : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // K1 : compte recréé chez le fournisseur (la connexion répond « déjà lié à une autre personne »).
  async function resetSignIn() {
    if (!(await confirm({ body: t("console.reset.confirm"), danger: true, confirmLabel: t("console.reset") }))) return;
    setBusy(true); setActionError(null);
    try {
      setP(await api.consoleResetSignIn(id));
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
        title={<span className="break-all" data-ltr>{p.email}</span>}
        actions={<ShortId value={p.short_id} />}
      />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title={t("console.identity")} action={<StatusPill tone={p.is_active ? "teal" : "neutral"}>{p.is_active ? t("console.active") : t("console.locked")}</StatusPill>}>
          <dl className="divide-y divide-line">
            <Field label={t("login.email")}><span className="break-all" data-ltr>{p.email}</span></Field>
            <Field label={t("console.signin.mode")}>{p.managed_by_directory ? t("console.signin.directory") : t("console.signin.manual")}</Field>
            <Field label={t("console.created")}>{p.created_at ? formatDate(p.created_at, lang) : "—"}</Field>
            {p.student && <Field label={t("console.student")}>{p.student.school ?? "—"}</Field>}
            <Field label={t("console.linked")}>
              {p.identities.length === 0 ? t("console.linked.none")
                : p.identities.map((i) => (
                  <span key={i.id} className="block">
                    {t(`console.provider.${i.provider}` as DictKey)}
                    {i.last_login_at ? ` · ${fill(t("console.linked.last"), { d: formatDate(i.last_login_at, lang) })}` : ""}
                  </span>
                ))}
            </Field>
            <Field label={t("console.sessions")}><span dir="ltr">{p.active_sessions}</span></Field>
          </dl>
          <div className="mt-2 border-t border-line pt-3">
            {!self && (p.is_active
              ? <Button variant="secondary" disabled={busy} onClick={() => lock(true)}>{t("console.lock")}</Button>
              : <Button variant="secondary" disabled={busy} onClick={() => lock(false)}>{t("console.unlock")}</Button>)}
            <p className="mt-2 text-sm text-ink-muted">{t("console.lock.help")}</p>
            {(p.identities.length > 0 || p.active_sessions > 0) && (
              <div className="mt-3">
                <Button variant="secondary" disabled={busy} onClick={resetSignIn}>{t("console.reset")}</Button>
                <p className="mt-2 text-sm text-ink-muted">{t("console.reset.help")}</p>
              </div>
            )}
            {actionError && <p className="mt-2"><Inline tone="error">{actionError}</Inline></p>}
          </div>
        </Card>
        <Card title={t("console.memberships")}>
          <MembershipList rows={p.memberships} show="scope" onChanged={load} />
          <p className="mt-2 text-sm text-ink-muted">{t("console.memberships.note")}</p>
        </Card>
        {p.classes.length > 0 && (
          <Card title={t("console.classes.taught")}>
            <Rows>
              {p.classes.map((c) => (
                <Row key={c.id}>
                  <div className="min-w-0 flex-1">
                    <p>
                      <Link href={`/teacher/${c.id}/week`} className={ROW_LINK}>
                        {c.grade != null ? `${gradeLabel(t, c.grade)} · ` : ""}{c.name}
                      </Link>
                    </p>
                    <p className="text-sm text-ink-muted">{c.school}</p>
                  </div>
                </Row>
              ))}
            </Rows>
          </Card>
        )}
        <Card title={t("console.activity")}>
          <HistoryList rows={p.history} />
        </Card>
      </div>
    </div>
  );
}
