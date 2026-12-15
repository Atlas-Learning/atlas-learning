"use client";

import { AppShell } from "@/components/AppShell";
import { DomainManager } from "@/components/DomainManager";
import { SchoolSsoSetup } from "@/components/SchoolSsoSetup";
import { SignInPolicy } from "@/components/SignInPolicy";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, PageHeader } from "@/components/ui";
import { ItCard, ParentsBody, SsoBody, stepStates, useItData } from "@/components/ItConsole";

// I1 · Connexion — maquette v3 « ITConnexion » (écran 38) : SSO, domaines autorisés, accès parents.
export default function ITSignInPage() {
  return (
    <AppShell>
      <SignInView />
    </AppShell>
  );
}

function SignInView() {
  const { t } = useLang();
  const it = useItData();
  if (it.error === "load") return <ErrorPanel detail={t("it.loaderror")} />;
  if (!it.data) return <Loading label={t("common.loading")} />;
  const d = it.data;
  const st = stepStates(d);
  return (
    <div>
      <PageHeader eyebrow={[d.integration?.organization.name, t("it.area")].filter(Boolean).join(" · ")} title={t("it5.signin")} />
      <div className="flex flex-col gap-5">
        <ItCard title={t("it5.sso.title")} state={st.sso}><SsoBody sso={d.sso} /></ItCard>
        <ItCard title={t("it1.domains.title")} state={st.domains}><DomainManager base="/admin/domains" /></ItCard>
        {/* Phase M (M3) : le SSO propre à l'école, par le courtier */}
        <ItCard title={t("sso.card")}><SchoolSsoSetup base="/admin/school-sso" /></ItCard>
        {/* Phase M (M5) : annuaire rattaché, moyens autorisés, création à la première connexion, portail */}
        <ItCard title={t("sip.card")}><SignInPolicy base="/admin/sign-in-policy" /></ItCard>
        <ItCard title={t("it1.parents.title")} state={st.parents}>
          <ParentsBody done={st.parents === "done"} busy={it.busy} onInvite={it.inviteParents} />
        </ItCard>
      </div>
    </div>
  );
}
