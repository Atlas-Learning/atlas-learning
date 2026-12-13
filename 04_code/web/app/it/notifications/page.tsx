"use client";

import { useState } from "react";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { PageHeader } from "@/components/ui";
import { ItCard, SchoolToggles, useAdminSchools } from "@/components/ItConsole";
import { api } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { SchoolMailSettings } from "@/lib/types";

// I1 · Notifications — refonte G5 (maquette v2 « it-notifications ») : message famille mensuel
// (opt-in par école, interrupteur), message « votre plan est prêt » (jour et heure par école,
// un seul bouton d'enregistrement).
export default function ITNotificationsPage() {
  return (
    <AppShell narrow>
      <NotificationsView />
    </AppShell>
  );
}

const COUNTRY: Record<string, { en: string; ar: string }> = {
  AE: { en: "United Arab Emirates", ar: "الإمارات العربية المتحدة" },
  SA: { en: "Saudi Arabia", ar: "المملكة العربية السعودية" },
  QA: { en: "Qatar", ar: "قطر" },
  KW: { en: "Kuwait", ar: "الكويت" },
  BH: { en: "Bahrain", ar: "البحرين" },
  OM: { en: "Oman", ar: "عُمان" },
};

function NotificationsView() {
  const me = useMe();
  const { t } = useLang();
  return (
    <div>
      {/* H34 : même en-tête que les autres pages IT (nom de l'organisation) */}
      <PageHeader eyebrow={me?.organizations[0]?.name} title={t("it5.notifications")} />
      <div className="space-y-6">
        <ItCard title={t("it1.parents.monthly")}>
          <p className="mb-4 text-[15px] text-sand-500">{t("it5.monthly.sub")}</p>
          <SchoolToggles field="family_mail_enabled" label={t("it5.monthly.col")} />
        </ItCard>
        <WeeklyPlan />
      </div>
    </div>
  );
}

function WeeklyPlan() {
  const { t, lang } = useLang();
  const [schools, setSchools] = useAdminSchools();
  const [drafts, setDrafts] = useState<Record<string, { plan_mail_weekday?: number | null; plan_mail_hour?: number | null }>>({});
  const [state, setState] = useState<"saving" | "saved" | "error" | null>(null);
  if (!schools || schools.length === 0) return null;

  const val = (s: SchoolMailSettings, k: "plan_mail_weekday" | "plan_mail_hour") => (k in (drafts[s.id] ?? {}) ? drafts[s.id][k] : s[k]);
  // H20 (retours test 2026-12) : comme les interrupteurs, un choix s'enregistre aussitôt.
  const set = async (id: string, k: "plan_mail_weekday" | "plan_mail_hour", v: number | null) => {
    setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? {}), [k]: v } }));
    setState("saving");
    try {
      const r = await api.schoolSettingsPatch(id, { [k]: v } as Record<string, never>);
      setSchools((all) => (all ?? []).map((x) => (x.id === id ? { ...x, ...r, id: x.id, name: x.name } : x)));
      setDrafts((d) => { const n = { ...d }; delete n[id]; return n; });
      setState("saved");
    } catch {
      setState("error");
    }
  };
  const day = (d: number) => t(`mail.day.${d}` as DictKey);
  const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;

  const effective = schools.map((s) => `${day(s.effective.weekday)} ${hour(s.effective.hour)}`);
  const same = effective.every((e) => e === effective[0]);
  const SELECT = "min-h-[44px] w-full rounded-xl border border-sand-300 bg-white px-3 text-[15px] text-sand-800";

  return (
    <ItCard title={t("mail.title")}>
      <p className="mb-4 text-[15px] text-sand-500">{t("it5.weekly.sub")}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-[15px]">
          <thead>
            <tr className="text-sm text-sand-500">
              <th className="py-2 pe-4 text-start font-semibold">{t("group.col.school")}</th>
              <th className="py-2 pe-4 text-start font-semibold">{t("mail.weekday")}</th>
              <th className="py-2 text-start font-semibold">{t("it5.weekly.time")}</th>
            </tr>
          </thead>
          <tbody>
            {schools.map((s) => {
              const country = s.country ? COUNTRY[s.country]?.[lang] ?? s.country : null;
              return (
                <tr key={s.id} className="border-t border-sand-200 align-top">
                  <td className="py-3 pe-4">
                    <p className="font-semibold text-sand-800">{s.name}</p>
                    <p className="text-sm text-sand-500">{[country, s.effective.timezone].filter(Boolean).join(" · ")}</p>
                  </td>
                  <td className="py-3 pe-4">
                    <select aria-label={`${t("mail.weekday")} · ${s.name}`} className={SELECT}
                      value={(val(s, "plan_mail_weekday") as number | null) ?? ""}
                      onChange={(e) => set(s.id, "plan_mail_weekday", e.target.value === "" ? null : Number(e.target.value))}>
                      <option value="">{fill(t("it5.default"), { v: day(s.effective.weekday) })}</option>
                      {[6, 0, 1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{day(d)}</option>)}
                    </select>
                  </td>
                  <td className="py-3">
                    <select aria-label={`${t("it5.weekly.time")} · ${s.name}`} className={SELECT}
                      value={(val(s, "plan_mail_hour") as number | null) ?? ""}
                      onChange={(e) => set(s.id, "plan_mail_hour", e.target.value === "" ? null : Number(e.target.value))}>
                      <option value="">{fill(t("it5.default"), { v: hour(s.effective.hour) })}</option>
                      {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <p className="text-[15px] text-sand-500" role="status">
          {state === "saved" ? t("mail.saved") : state === "error" ? t("mail.error")
            : same ? fill(t("it5.weekly.now"), { when: effective[0], tz: schools[0].effective.timezone }) : null}
        </p>
        {/* retours test 2 : pas de bouton « Save » attendu — on dit que tout s'enregistre tout de suite */}
        <p className="text-sm text-sand-500">{t("it5.autosave")}</p>
      </div>
    </ItCard>
  );
}
