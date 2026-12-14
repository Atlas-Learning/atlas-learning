"use client";

import { instant } from "@/lib/format";

import { useState } from "react";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { ItCard, RosterBody, stepStates, useItData } from "@/components/ItConsole";
import { api } from "@/lib/api";
import type { DictKey } from "@/lib/i18n";
import type { CurriculumSettings } from "@/lib/types";

// I1 · Rosters — refonte G5 (maquette v2 « it-rosters ») : source et synchronisation, historique,
// vue curriculaire. Q14 : le framework affiché se règle côté Atlas (super admin) ; l'école le lit.
export default function ITRostersPage() {
  return (
    <AppShell narrow>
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

  return (
    <div>
      <PageHeader eyebrow={d.integration?.organization.name} title={t("it5.rosters")} />
      <div className="space-y-6">
        <ItCard title={t("it1.roster.title")} state={st.roster}>
          <RosterBody d={d} busy={it.busy} onSync={it.sync} failed={it.error === "action"} />
        </ItCard>

        <ItCard title={t("it.runs")}>
          {d.runs.length === 0 ? (
            <p className="text-[15px] text-sand-500">{t("it.noruns")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[15px]">
                <thead>
                  <tr className="text-sm text-sand-500">
                    <th className="py-2 pe-4 text-start font-semibold">{t("it.col.date")}</th>
                    <th className="py-2 pe-4 text-end font-semibold">{t("it.col.created")}</th>
                    <th className="py-2 pe-4 text-end font-semibold">{t("it.col.updated")}</th>
                    <th className="py-2 pe-4 text-end font-semibold">{t("it.col.deactivated")}</th>
                    <th className="py-2 text-end font-semibold">{t("it.col.errors")}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.runs.map((r) => (
                    <tr key={r.id} className="border-t border-sand-200 tabular-nums">
                      <td className="py-3 pe-4 text-sand-800">{fmt(r.started_at)}</td>
                      <td className="py-3 pe-4 text-end text-sand-800">{r.created}</td>
                      <td className="py-3 pe-4 text-end text-sand-800">{r.updated}</td>
                      <td className="py-3 pe-4 text-end text-sand-800">{r.deactivated}</td>
                      <td className={r.errors ? "py-3 text-end font-semibold text-gold-700" : "py-3 text-end text-sand-500"}>{r.errors}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ItCard>

        {cur && (
          <ItCard title={t("curriculum.title")} pill={<StatusPill tone="teal" className="text-sm">{t("it5.active")}</StatusPill>}>
            <p className="text-[15px] text-sand-500">
              {t("it5.curriculum.shown")} <span className="font-semibold text-sand-800">{frameworkName(cur, cur.curriculum_view, lang, t)}</span>
            </p>
            {/* retours test 2 : « neutre » ici, « UAE curriculum » chez l'enseignant — on dit pourquoi */}
            {cur.curriculum_view === "ATLAS" && <p className="mt-2 text-[15px] text-sand-500">{t("curriculum.fw.atlas.note")}</p>}
            {cur.configured_view && cur.configured_view !== cur.curriculum_view && (
              <p className="mt-2 text-[15px] text-gold-700">{t("curriculum.configured.draft")} <span data-ltr>({cur.configured_view})</span></p>
            )}
            {canSet ? (
              <label className="mt-4 block text-[15px] font-semibold text-sand-800">
                {t("curriculum.select")}
                <select
                  value={cur.curriculum_view}
                  onChange={(e) => setView(e.target.value)}
                  className="mt-2 block min-h-[44px] w-full max-w-sm rounded-xl border border-sand-300 bg-white px-3 text-[15px] font-normal text-sand-800"
                >
                  {cur.available_frameworks.map((fw) => <option key={fw} value={fw}>{frameworkName(cur, fw, lang, t)}</option>)}
                </select>
              </label>
            ) : (
              <p className="mt-3 text-[15px] text-sand-500">{t("it5.curriculum.readonly")}</p>
            )}
            {curError && <p className="mt-3 text-[15px] text-gold-700" role="alert">{t("curriculum.error")}</p>}
          </ItCard>
        )}
      </div>
    </div>
  );
}
