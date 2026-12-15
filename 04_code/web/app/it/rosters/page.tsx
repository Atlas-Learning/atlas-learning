"use client";

import { instant } from "@/lib/format";

import { useState } from "react";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, PageHeader, StatusPill, type StatusTone } from "@/components/ui";
import { ItCard, RosterBody, SyncButton, stepStates, useItData, type StepDisplay } from "@/components/ItConsole";
import { ScimSetup } from "@/components/ScimSetup";
import { ActionError, DataTable, FIELD, Note, RowTh, Section, Td, Th } from "@/components/school/kit";
import { api } from "@/lib/api";
import type { DictKey } from "@/lib/i18n";
import type { CurriculumSettings } from "@/lib/types";

// I1 · Rosters — maquettes v3 « ITAnnuaire » et « ITAnnuaireEnCours » (écran 39) : source et synchronisation, historique,
// vue curriculaire. Q14 : le framework affiché se règle côté Atlas (super admin) ; l'école le lit.
export default function ITRostersPage() {
  return (
    <AppShell>
      <RostersView />
    </AppShell>
  );
}

const FRAMEWORK_KEY: Record<string, DictKey> = {
  ATLAS: "curriculum.fw.atlas",
  CCSS_M: "curriculum.fw.ccssm",
  UK_NC: "curriculum.fw.uknc",
  MOE_UAE: "curriculum.fw.moe",
};

function frameworkName(cur: CurriculumSettings, key: string, lang: string, t: (k: DictKey) => string): string {
  const fw = cur.frameworks?.find((f) => f.key === key);
  if (fw) return lang === "ar" ? fw.name_ar : fw.name_en;
  return FRAMEWORK_KEY[key] ? t(FRAMEWORK_KEY[key]) : key;
}

function RostersView() {
  const { t, lang } = useLang();
  const me = useMe();
  const it = useItData();
  const [curError, setCurError] = useState(false);
  if (it.error === "load") return <ErrorPanel detail={t("it.loaderror")} />;
  if (!it.data) return <Loading label={t("common.loading")} />;
  const d = it.data;
  const st = stepStates(d);
  const cur = d.curriculum;
  const canSet = me?.roles.includes("super_admin") ?? false;
  const fmt = (iso: string | null) => !iso ? t("it.never") : instant(iso).toLocaleString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" });

  async function setView(v: string) {
    setCurError(false);
    try {
      await api.adminSetCurriculum(v);
      await it.refresh();
    } catch {
      setCurError(true);
    }
  }

  const roster: StepDisplay = d.warnings?.blocking ? "blocked" : st.roster;
  // Résultat d'une synchronisation : fait, retenue pour relecture, ou erreurs (état du système).
  const RESULT: Record<string, { tone: StatusTone; key: DictKey }> = {
    ok: { tone: "teal", key: "it5.state.done" },
    blocked: { tone: "amber", key: "sch.it.state.blocked" },
    error: { tone: "danger", key: "it.col.errors" },
  };

  return (
    <div>
      <PageHeader
        eyebrow={[d.integration?.organization.name, t("it.area")].filter(Boolean).join(" · ")}
        title={t("it5.rosters")}
        actions={<SyncButton d={d} busy={it.busy} onSync={it.sync} />}
      />
      <div className="flex flex-col gap-5">
        <ItCard title={t("it1.roster.title")} state={roster}>
          <RosterBody d={d} busy={it.busy} onSync={it.sync} failed={it.error === "action"} syncInHeader />
        </ItCard>

        {/* Phase M (M6) : comptes du personnel poussés par l'annuaire de l'école (SCIM 2.0) */}
        <ItCard title={t("scim.card")}><ScimSetup /></ItCard>

        <Section title={t("it.runs")}>
          {d.runs.length === 0 ? (
            <Note className="py-2">{t("it.noruns")}</Note>
          ) : (
            <DataTable min={640}>
              <thead>
                <tr>
                  <Th>{t("it.col.date")}</Th>
                  <Th>{t("sch.it.col.result")}</Th>
                  <Th align="end">{t("it.col.created")}</Th>
                  <Th align="end">{t("it.col.updated")}</Th>
                  <Th align="end">{t("it.col.deactivated")}</Th>
                  <Th align="end">{t("it.col.errors")}</Th>
                </tr>
              </thead>
              <tbody>
                {d.runs.map((r) => (
                  <tr key={r.id} className="tabular-nums">
                    <RowTh className="whitespace-nowrap">{fmt(r.started_at)}</RowTh>
                    <Td>{RESULT[r.status] ? <StatusPill tone={RESULT[r.status].tone}>{t(RESULT[r.status].key)}</StatusPill> : <span data-ltr>{r.status}</span>}</Td>
                    <Td align="end">{r.created}</Td>
                    <Td align="end">{r.updated}</Td>
                    <Td align="end">{r.deactivated}</Td>
                    <Td align="end" className={r.errors ? "font-semibold" : "text-ink-muted"}>{r.errors}</Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Section>

        {cur && (
          <ItCard title={t("curriculum.title")} pill={<StatusPill tone="teal">{t("it5.active")}</StatusPill>}>
            <p className="text-ink">
              <span className="text-ink-muted">{t("it5.curriculum.shown")}</span> <span className="font-semibold">{frameworkName(cur, cur.curriculum_view, lang, t)}</span>
            </p>
            {/* retours test 2 : « neutre » ici, « UAE curriculum » chez l'enseignant — on dit pourquoi */}
            {cur.curriculum_view === "ATLAS" && <Note className="mt-1">{t("curriculum.fw.atlas.note")}</Note>}
            {cur.configured_view && cur.configured_view !== cur.curriculum_view && (
              <p className="mt-2 flex flex-wrap items-center gap-2 text-ink">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-progress" aria-hidden />
                {t("curriculum.configured.draft")} <span data-ltr>({cur.configured_view})</span>
              </p>
            )}
            {canSet ? (
              <label className="mt-3 flex max-w-sm flex-col gap-1.5 pb-1.5 font-semibold text-ink">
                {t("curriculum.select")}
                <select value={cur.curriculum_view} onChange={(e) => setView(e.target.value)} className={`${FIELD} font-normal`}>
                  {cur.available_frameworks.map((fw) => <option key={fw} value={fw}>{frameworkName(cur, fw, lang, t)}</option>)}
                </select>
              </label>
            ) : (
              <Note className="mt-2 pb-1">{t("it5.curriculum.readonly")}</Note>
            )}
            {curError && <ActionError className="mt-2">{t("curriculum.error")}</ActionError>}
          </ItCard>
        )}
      </div>
    </div>
  );
}
