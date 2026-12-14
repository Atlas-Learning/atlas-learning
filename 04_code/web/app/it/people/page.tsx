"use client";

import { useEffect, useMemo, useState } from "react";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useAdminSchools } from "@/components/ItConsole";
import { EmptyState, ErrorPanel, Loading, PageHeader, SHOW_FIRST, ShowAll, StatusPill, Tabs } from "@/components/ui";
import { DataTable, FIELD, Note, RowTh, Section, Td, Th } from "@/components/school/kit";
import { api, type ItPeople } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill } from "@/lib/i18n";

// H44 · Élèves et enseignants de l'école, pour l'admin IT (maquette v3 « ITPersonnes », écran 40) : qui est là, dans quelle classe,
// actif quand. Lecture seule ; l'export et l'effacement restent sur « Data and compliance ».
export default function ItPeoplePage() {
  return (
    <AppShell>
      <People />
    </AppShell>
  );
}

function People() {
  const { t, lang } = useLang();
  const me = useMe();
  const [schools] = useAdminSchools();
  const [schoolId, setSchoolId] = useState<string>("");
  const [data, setData] = useState<ItPeople | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"students" | "teachers">("students");
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);

  useEffect(() => { if (!schoolId && schools && schools[0]) setSchoolId(schools[0].id); }, [schools, schoolId]);
  useEffect(() => {
    if (!schoolId) return;
    setData(null);
    api.itPeople(schoolId).then(setData).catch((e) => setError(e.message));
  }, [schoolId]);

  const needle = q.trim().toLowerCase();
  const students = useMemo(() => (data?.students ?? []).filter((r) => !needle
    || [r.display_name, r.code, ...r.classes].some((x) => (x ?? "").toLowerCase().includes(needle))), [data, needle]);
  const teachers = useMemo(() => (data?.teachers ?? []).filter((r) => !needle
    || [r.email, ...r.classes].some((x) => x.toLowerCase().includes(needle))), [data, needle]);

  if (error) return <ErrorPanel detail={error} />;
  if (schools && schools.length === 0) return <Note>{t("it5.noschool")}</Note>;
  if (!data) return <Loading label={t("common.loading")} />;
  const rows = tab === "students" ? students : teachers;
  const shown = all ? rows : rows.slice(0, SHOW_FIRST * 4);
  const last = (iso: string | null) => (iso ? formatDate(iso, lang) : t("people.never"));
  return (
    <div>
      <PageHeader eyebrow={[me?.organizations[0]?.name, t("it5.setup")].filter(Boolean).join(" · ")} title={t("people.title")} subtitle={t("people.sub")} />
      <Tabs
        className="!mb-4"
        tabs={[
          { key: "students", label: t("sch.people.students"), count: data.students.length },
          { key: "teachers", label: t("sch.people.teachers"), count: data.teachers.length },
        ]}
        active={tab}
        onChange={(k) => { setTab(k); setAll(false); }}
      />
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <label className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5 font-semibold text-ink sm:max-w-[420px]">
          {t("people.search")}
          <input value={q} onChange={(e) => setQ(e.target.value)} type="search" className={`${FIELD} font-normal`} />
        </label>
        {schools && schools.length > 1 && (
          <label className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5 font-semibold text-ink sm:max-w-[280px]">
            {t("builder.school")}
            <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className={`${FIELD} font-normal`}>
              {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {rows.length === 0 ? (
        <EmptyState art="noResults" title={t("people.none")} />
      ) : (
        <Section label={t("people.title")}>
          <DataTable min={520}>
            <thead>
              <tr>
                <Th>{t(tab === "students" ? "proof.col.student" : "people.col.teacher")}</Th>
                <Th>{t("people.col.classes")}</Th>
                {tab === "students" && <Th>{t("sch.people.account")}</Th>}
                <Th align="end">{t("people.col.last")}</Th>
              </tr>
            </thead>
            <tbody>
              {tab === "students"
                ? (shown as ItPeople["students"]).map((r) => (
                  <tr key={r.student_id}>
                    <RowTh>
                      <span className="inline-flex flex-wrap items-baseline gap-x-2">
                        {r.display_name || <span dir="ltr">{r.code}</span>}
                        {r.display_name && r.code && <span className="text-sm font-normal text-ink-muted" dir="ltr">{r.code}</span>}
                      </span>
                    </RowTh>
                    <Td>{r.classes.join(", ") || "—"}</Td>
                    <Td><StatusPill tone={r.has_account ? "teal" : "neutral"}>{t(r.has_account ? "it5.active" : "people.noaccount")}</StatusPill></Td>
                    <Td align="end" className="whitespace-nowrap tabular-nums">{last(r.last_active)}</Td>
                  </tr>
                ))
                : (shown as ItPeople["teachers"]).map((r) => (
                  <tr key={r.user_id}>
                    <RowTh><span dir="ltr">{r.email}</span></RowTh>
                    <Td>{r.classes.join(", ") || "—"}</Td>
                    <Td align="end" className="whitespace-nowrap tabular-nums">{last(r.last_active)}</Td>
                  </tr>
                ))}
            </tbody>
          </DataTable>
          {rows.length > SHOW_FIRST * 4 && <ShowAll className="mt-1" total={rows.length} expanded={all} onToggle={() => setAll((v) => !v)} />}
        </Section>
      )}
    </div>
  );
}
