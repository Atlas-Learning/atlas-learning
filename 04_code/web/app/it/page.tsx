"use client";

import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, PageHeader } from "@/components/ui";
import { DomainsBody, ParentsBody, RosterBody, SsoBody, StepPill, stepStates, useItData, type StepState } from "@/components/ItConsole";
import { fill } from "@/lib/i18n";

// I1 · Mise en place — refonte G5 (maquette v2 « it-mise-en-place »). Les quatre étapes sur une
// seule carte, chacune avec son état ; le détail de chaque réglage vit sur sa page.
export default function ITSetupPage() {
  return (
    <AppShell narrow>
      <SetupView />
    </AppShell>
  );
}

function SetupView() {
  const { t } = useLang();
  const it = useItData();
  if (it.error === "load") return <ErrorPanel detail={t("it.loaderror")} />;
  if (!it.data) return <Loading label={t("common.loading")} />;
  const d = it.data;
  const st = stepStates(d);
  const org = d.integration?.organization.name;
  return (
    <div>
      <PageHeader
        eyebrow={`${org ? `${org} · ` : ""}${t("it5.setup")}`}
        title={fill(t("it5.setup.title"), { n: st.nDone })}
        subtitle={t("it5.setup.sub")}
      />
      {it.error === "action" && <p className="mb-4 text-[15px] text-gold-700" role="alert">{t("it.syncerror")}</p>}
      <ol className="divide-y divide-sand-200 rounded-2xl bg-white px-6 ring-1 ring-sand-200">
        <Step n={1} state={st.sso} title={t("it5.sso.title")}><SsoBody sso={d.sso} /></Step>
        <Step n={2} state={st.roster} title={t("it1.roster.title")}><RosterBody d={d} busy={it.busy} onSync={it.sync} failed={it.error === "action"} /></Step>
        <Step n={3} state={st.domains} title={t("it1.domains.title")}><DomainsBody warnings={d.warnings} /></Step>
        <Step n={4} state={st.parents} title={t("it1.parents.title")}>
          <ParentsBody done={st.parents === "done"} busy={it.busy} onInvite={it.inviteParents} />
        </Step>
      </ol>
    </div>
  );
}

function Step({ n, state, title, children }: { n: number; state: StepState; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-5 py-6">
      <span
        aria-hidden
        className={state === "done"
          ? "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-teal-50 text-teal-700"
          : "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sand-50 text-[15px] font-semibold tabular-nums text-sand-500"}
      >
        {state === "done" ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" /></svg>
        ) : n}
      </span>
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold text-sand-800">{title}</h2>
          <StepPill state={state} />
        </div>
        {children}
      </div>
    </li>
  );
}
