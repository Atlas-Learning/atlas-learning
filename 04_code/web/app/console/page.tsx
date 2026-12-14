"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { Field, INPUT, Inline, Panel, Row, Rows, TEXTAREA } from "@/components/atlas/kit";
import { SupportInbox } from "@/components/SupportInbox";
import { Card, ROW_LINK, roleLabel, stageLabel } from "@/components/Console";
import { api, ApiError, type ConsoleSearch } from "@/lib/api";
import { fill } from "@/lib/i18n";

// F2b · Console d'administration des comptes clients — recherche et création. D'après la
// référence de l'utilisateur : trois niveaux (organisation O-…, école S-…, personne U-…).
export default function ConsolePage() {
  return (
    <AppShell>
      <ConsoleHome />
    </AppShell>
  );
}

function ConsoleHome() {
  const { t } = useLang();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<ConsoleSearch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const h = setTimeout(() => {
      api.consoleSearch(q).then(setRes).catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(h);
  }, [q]);

  if (error) return <ErrorPanel detail={error} />;
  return (
    <div>
      <PageHeader
        eyebrow={t("super.eyebrow")}
        title={t("console.title")}
        subtitle={t("console.subtitle")}
        actions={!creating ? <Button variant="secondary" onClick={() => setCreating(true)}>{t("console.org.new")}</Button> : undefined}
      />
      {creating && <NewOrg onCancel={() => setCreating(false)} />}
      {!q && <SupportInbox compact />}
      <Field label={t("console.search")} className="mb-5 max-w-xl">
        <input id="console-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("console.search.ph")} autoFocus className={INPUT} />
      </Field>
      {!res ? <Loading label={t("common.loading")} /> : (
        <div className="flex flex-col gap-5">
          {(res.organizations.length > 0 || !q) && (
            <Card title={q ? t("console.organizations") : t("console.organizations.all")}>
              {res.organizations.length === 0 ? <p className="text-ink-muted">{t("console.none")}</p> : (
                <Rows>
                  {res.organizations.map((o) => (
                    <Row key={o.id}>
                      <div className="min-w-0 flex-[1_1_240px]">
                        <p><Link href={`/console/o/${o.id}`} className={ROW_LINK}>{o.name}</Link></p>
                        <p className="text-sm text-ink-muted">
                          <code data-ltr>{o.short_id}</code>
                          {[o.domain, fill(t(o.n_schools === 1 ? "console.n_schools.one" : "console.n_schools"), { n: o.n_schools })].filter(Boolean).map((x) => ` · ${x}`).join("")}
                        </p>
                      </div>
                      {o.stage && <StatusPill>{stageLabel(t, o.stage)}</StatusPill>}
                    </Row>
                  ))}
                </Rows>
              )}
            </Card>
          )}
          {res.schools.length > 0 && (
            <Card title={t("console.schools")}>
              <Rows>
                {res.schools.map((x) => (
                  <Row key={x.id}>
                    <div className="min-w-0 flex-1">
                      <p><Link href={`/console/s/${x.id}`} className={ROW_LINK}>{x.name}</Link></p>
                      <p className="text-sm text-ink-muted"><code data-ltr>{x.short_id}</code>{x.organization ? ` · ${x.organization}` : ""}</p>
                    </div>
                  </Row>
                ))}
              </Rows>
            </Card>
          )}
          {res.people.length > 0 && (
            <Card title={t("console.people")}>
              <Rows>
                {res.people.map((u) => (
                  <Row key={u.id}>
                    <div className="min-w-0 flex-[1_1_240px]">
                      <p><Link href={`/console/u/${u.id}`} className={`${ROW_LINK} break-all`} data-ltr>{u.email}</Link></p>
                      <p className="text-sm text-ink-muted"><code data-ltr>{u.short_id}</code></p>
                    </div>
                    <span className="flex flex-wrap gap-2">
                      {!u.is_active && <StatusPill>{t("console.locked")}</StatusPill>}
                      {u.roles.map((r) => <StatusPill key={r} tone="navy">{roleLabel(t, r)}</StatusPill>)}
                    </span>
                  </Row>
                ))}
              </Rows>
            </Card>
          )}
          {q && res.organizations.length + res.schools.length + res.people.length === 0 && (
            <EmptyState art="noResults" title={t("console.noresult")} />
          )}
        </div>
      )}
    </div>
  );
}

function NewOrg({ onCancel }: { onCancel: () => void }) {
  const { t } = useLang();
  const router = useRouter();
  const [name, setName] = useState("");
  const [type, setType] = useState("school_group");
  const [domain, setDomain] = useState("");
  const [schools, setSchools] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const org = await api.consoleOrgCreate({ name, org_type: type, domain: domain || null, schools: schools.split("\n") });
      router.push(`/console/o/${org.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : (err as Error).message);
      setBusy(false);
    }
  }
  return (
    <Panel className="mb-5" title={t("console.org.new")}>
      <form onSubmit={submit} className="flex flex-col gap-4 pb-1.5 pt-1">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t("console.org.name")}>
            <input required value={name} onChange={(e) => setName(e.target.value)} className={INPUT} dir="auto" />
          </Field>
          <Field label={t("console.org.type")}>
            <select value={type} onChange={(e) => setType(e.target.value)} className={INPUT}>
              {["school_group", "single_school", "district"].map((x) => <option key={x} value={x}>{t(`console.type.${x}` as "console.type.school_group")}</option>)}
            </select>
          </Field>
          <Field label={t("console.org.domain")}>
            <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="ecole.ae" className={INPUT} data-ltr />
          </Field>
        </div>
        {type !== "single_school" && (
          <Field label={t("console.org.schools")} hint={t("console.org.schools.help")}>
            <textarea value={schools} onChange={(e) => setSchools(e.target.value)} rows={3} className={TEXTAREA} dir="auto" />
          </Field>
        )}
        {error && <Inline tone="error">{error}</Inline>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy || !name.trim()}>{t("console.org.create")}</Button>
          <Button variant="secondary" onClick={onCancel}>{t("lessons.cancel")}</Button>
        </div>
      </form>
    </Panel>
  );
}
