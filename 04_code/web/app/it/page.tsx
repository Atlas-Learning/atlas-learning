"use client";

import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, PageHeader } from "@/components/ui";
import { ParentsBody, RosterBody, SsoBody, StepPill, stepStates, useItData, type StepDisplay } from "@/components/ItConsole";
import { DomainManager } from "@/components/DomainManager";
import { fill } from "@/lib/i18n";

// I1 · Mise en place — maquettes v3 « ITMiseEnPlace » et « ITMiseEnPlaceErreur » (écran 37). Les quatre étapes sur une
// seule carte, chacune avec son état ; le détail de chaque réglage vit sur sa page.
export default function ITSetupPage() {
  return (
    <AppShell>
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
  // Synchronisation arrêtée : le titre dit la chose à régler, l'étape 2 passe à « Blocked ».
  const blocked = !!d.warnings?.blocking;
  const roster: StepDisplay = blocked ? "blocked" : st.roster;
  return (
    <div>
      <PageHeader
        guide="tools"
        eyebrow={`${org ? `${org} · ` : ""}${t("it.area")}`}
        title={blocked ? t("sch.it.setup.blocked") : fill(t("it5.setup.title"), { n: st.nDone })}
        subtitle={t("it5.setup.sub")}
      />
      <ol className="rounded-3xl border border-line bg-surface">
        <Step n={1} state={st.sso} title={t("it5.sso.title")}><SsoBody sso={d.sso} /></Step>
        <Step n={2} state={roster} title={t("it1.roster.title")}><RosterBody d={d} busy={it.busy} onSync={it.sync} failed={it.error === "action"} /></Step>
        <Step n={3} state={st.domains} title={t("it1.domains.title")}><DomainManager base="/admin/domains" /></Step>
        <Step n={4} state={st.parents} title={t("it1.parents.title")}>
          <ParentsBody done={st.parents === "done"} busy={it.busy} onInvite={it.inviteParents} />
        </Step>
      </ol>
    </div>
  );
}

function Step({ n, state, title, children }: { n: number; state: StepDisplay; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4 border-t border-line px-5 py-[18px] first:border-t-0 sm:px-6">
      {/* numéro : teal plein quand l'étape est faite, pastel navy sinon */}
      <span
        aria-hidden
        className={state === "done"
          ? "grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-mastered font-display font-bold tabular-nums text-white"
          : "grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-action-tint font-display font-bold tabular-nums text-action"}
      >
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex min-h-[36px] flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 className="font-display text-[17px] font-semibold text-ink">{title}</h2>
          <StepPill state={state} />
        </div>
        {children}
      </div>
    </li>
  );
}
