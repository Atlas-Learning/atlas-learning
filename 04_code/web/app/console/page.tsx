"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { SupportInbox } from "@/components/SupportInbox";
import { Card, roleLabel, stageLabel } from "@/components/Console";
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
      <label htmlFor="console-q" className="block text-[15px] font-semibold text-sand-800">{t("console.search")}</label>
      <input id="console-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("console.search.ph")} autoFocus
        className="mb-6 mt-2 min-h-[48px] w-full max-w-xl rounded-xl border border-sand-300 bg-white px-4 text-[15px] outline-none focus:border-brand-600" />
      {!res ? <Loading label={t("common.loading")} /> : (
        <div className="space-y-6">
          {(res.organizations.length > 0 || !q) && (
            <Card title={q ? t("console.organizations") : t("console.organizations.all")}>
              {res.organizations.length === 0 ? <p className="text-[15px] text-sand-500">{t("console.none")}</p> : (
                <ul>
                  {res.organizations.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center gap-3 border-t border-sand-200 py-3 first:border-0">
                      <Link href={`/console/o/${o.id}`} className="text-[15px] font-semibold text-brand-600 hover:underline">{o.name}</Link>
                      <code className="text-sm text-sand-500" data-ltr>{o.short_id}</code>
                      <span className="ms-auto text-sm text-sand-500">
                        {[o.domain, fill(t(o.n_schools === 1 ? "console.n_schools.one" : "console.n_schools"), { n: o.n_schools })].filter(Boolean).join(" · ")}
                      </span>
                      {o.stage && <StatusPill>{stageLabel(t, o.stage)}</StatusPill>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          {res.schools.length > 0 && (
            <Card title={t("console.schools")}>
              <ul>
                {res.schools.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center gap-3 border-t border-sand-200 py-3 first:border-0">
                    <Link href={`/console/s/${x.id}`} className="text-[15px] font-semibold text-brand-600 hover:underline">{x.name}</Link>
                    <code className="text-sm text-sand-500" data-ltr>{x.short_id}</code>
                    <span className="ms-auto text-sm text-sand-500">{x.organization}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {res.people.length > 0 && (
            <Card title={t("console.people")}>
              <ul>
                {res.people.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center gap-3 border-t border-sand-200 py-3 first:border-0">
                    <Link href={`/console/u/${u.id}`} className="text-[15px] font-semibold text-brand-600 hover:underline" data-ltr>{u.email}</Link>
                    <code className="text-sm text-sand-500" data-ltr>{u.short_id}</code>
                    <span className="ms-auto flex flex-wrap gap-2">
                      {!u.is_active && <StatusPill>{t("console.locked")}</StatusPill>}
                      {u.roles.map((r) => <StatusPill key={r} tone="navy">{roleLabel(t, r)}</StatusPill>)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {q && res.organizations.length + res.schools.length + res.people.length === 0 && (
            <p className="text-[15px] text-sand-500">{t("console.noresult")}</p>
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
  const INPUT = "mt-2 min-h-[44px] w-full rounded-xl border border-sand-300 bg-white px-3 text-[15px] outline-none focus:border-brand-600";
  return (
    <form onSubmit={submit} className="mb-8 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <h2 className="text-lg font-semibold text-sand-800">{t("console.org.new")}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="block text-[15px] font-semibold text-sand-800">{t("console.org.name")}
          <input required value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
        </label>
        <label className="block text-[15px] font-semibold text-sand-800">{t("console.org.type")}
          <select value={type} onChange={(e) => setType(e.target.value)} className={INPUT}>
            {["school_group", "single_school", "district"].map((x) => <option key={x} value={x}>{t(`console.type.${x}` as "console.type.school_group")}</option>)}
          </select>
        </label>
        <label className="block text-[15px] font-semibold text-sand-800">{t("console.org.domain")}
          <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="ecole.ae" className={INPUT} data-ltr />
        </label>
      </div>
      {type !== "single_school" && (
        <label className="mt-4 block text-[15px] font-semibold text-sand-800">{t("console.org.schools")}
          <textarea value={schools} onChange={(e) => setSchools(e.target.value)} rows={3} className={`${INPUT} py-2`} />
          <span className="mt-1 block text-sm font-normal text-sand-500">{t("console.org.schools.help")}</span>
        </label>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || !name.trim()}>{t("console.org.create")}</Button>
        <Button variant="text" onClick={onCancel}>{t("lessons.cancel")}</Button>
      </div>
      {error && <p className="mt-3 text-[15px] text-gold-700" role="alert">{error}</p>}
    </form>
  );
}
