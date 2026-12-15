"use client";

import { useEffect, useState } from "react";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useAdminSchools } from "@/components/ItConsole";
import { Loading, cx } from "@/components/ui";
import { INPUT } from "@/components/atlas/kit";
import { Note } from "@/components/school/kit";
import { SchoolConnector } from "@/components/connector/SchoolConnector";

// J1 · Connecteur d'assistants, pour l'admin IT : le réglage de l'école choisie (une organisation peut avoir plusieurs écoles).
export default function ItAssistantsPage() {
  return <AppShell><View /></AppShell>;
}

function View() {
  const { t } = useLang();
  const me = useMe();
  const [schools] = useAdminSchools();
  const [schoolId, setSchoolId] = useState("");
  useEffect(() => {
    if (schoolId || !schools || !schools[0]) return;
    const q = new URLSearchParams(window.location.search).get("school");
    setSchoolId(q && schools.some((x) => x.id === q) ? q : schools[0].id);
  }, [schools, schoolId]);
  if (schools && schools.length === 0) return <Note>{t("it5.noschool")}</Note>;
  if (!schools || !schoolId) return <Loading label={t("common.loading")} />;
  return (
    <div className="flex flex-col gap-3">
      {schools.length > 1 && (
        <label className="flex max-w-[360px] flex-col gap-1.5 font-semibold text-ink">{t("sc.school")}
          <select className={cx(INPUT, "font-normal")} value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
            {schools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
      )}
      <SchoolConnector key={schoolId} schoolId={schoolId} eyebrow={[me?.organizations[0]?.name, t("nav.assistants")].filter(Boolean).join(" · ")} />
    </div>
  );
}
