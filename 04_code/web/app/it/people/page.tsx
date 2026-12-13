"use client";

import { useEffect, useMemo, useState } from "react";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useAdminSchools } from "@/components/ItConsole";
import { ErrorPanel, Loading, PageHeader, SHOW_FIRST, ShowAll, StatusPill, cx } from "@/components/ui";
import { api, type ItPeople } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill } from "@/lib/i18n";

// H44 · Élèves et enseignants de l'école, pour l'admin IT : qui est là, dans quelle classe,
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
  if (schools && schools.length === 0) return <p className="text-[15px] text-sand-500">{t("it5.noschool")}</p>;
  if (!data) return <Loading label={t("common.loading")} />;
  const rows = tab === "students" ? students : teachers;
  const shown = all ? rows : rows.slice(0, SHOW_FIRST * 4);
  const last = (iso: string | null) => (iso ? formatDate(iso, lang) : t("people.never"));
  return (
    <div>
      <PageHeader eyebrow={me?.organizations[0]?.name} title={t("people.title")} subtitle={t("people.sub")} />
      <div className="mb-6 flex flex-wrap items-center gap-4">
        {schools && schools.length > 1 && (
          <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} aria-label={t("builder.school")}
            className="min-h-[44px] rounded-xl bg-white px-3 text-[15px] ring-1 ring-sand-300">
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <div className="flex gap-2" role="tablist">
          {(["students", "teachers"] as const).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setAll(false); }}
              className={cx("min-h-[44px] rounded-full px-4 text-[15px] font-semibold ring-1",
                tab === k ? "bg-brand-50 text-brand-600 ring-brand-600" : "bg-white text-sand-800 ring-sand-200")}>
              {fill(t(`people.tab.${k}`), { n: k === "students" ? data.students.length : data.teachers.length })}
            </button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("people.search")} aria-label={t("people.search")}
          className="min-h-[44px] flex-1 rounded-xl bg-white px-4 text-[15px] ring-1 ring-sand-300 sm:max-w-xs" />
      </div>
      <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <table className="w-full text-[15px]">
          <thead>
            <tr className="text-sm text-sand-500">
              <th className="py-2 pe-4 text-start font-semibold">{t(tab === "students" ? "proof.col.student" : "people.col.teacher")}</th>
              <th className="py-2 pe-4 text-start font-semibold">{t("people.col.classes")}</th>
              <th className="py-2 text-end font-semibold">{t("people.col.last")}</th>
            </tr>
          </thead>
          <tbody>
            {tab === "students"
              ? (shown as ItPeople["students"]).map((r) => (
                <tr key={r.student_id} className="border-t border-sand-200">
                  <td className="py-3 pe-4">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sand-800">{r.display_name || r.code}</span>
                      {r.display_name && r.code && <span className="text-sm text-sand-500" dir="ltr">{r.code}</span>}
                      {!r.has_account && <StatusPill>{t("people.noaccount")}</StatusPill>}
                    </span>
                  </td>
                  <td className="py-3 pe-4 text-sand-800">{r.classes.join(", ") || "—"}</td>
                  <td className="py-3 text-end tabular-nums text-sand-800">{last(r.last_active)}</td>
                </tr>
              ))
              : (shown as ItPeople["teachers"]).map((r) => (
                <tr key={r.user_id} className="border-t border-sand-200">
                  <td className="py-3 pe-4 font-semibold text-sand-800" dir="ltr">{r.email}</td>
                  <td className="py-3 pe-4 text-sand-800">{r.classes.join(", ") || "—"}</td>
                  <td className="py-3 text-end tabular-nums text-sand-800">{last(r.last_active)}</td>
                </tr>
              ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="py-4 text-[15px] text-sand-500">{t("people.none")}</p>}
        {rows.length > SHOW_FIRST * 4 && <ShowAll className="mt-4" total={rows.length} expanded={all} onToggle={() => setAll((v) => !v)} />}
      </section>
    </div>
  );
}
