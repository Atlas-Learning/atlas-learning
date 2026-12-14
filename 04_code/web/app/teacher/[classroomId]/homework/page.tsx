"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, PageHeader, buttonClass } from "@/components/ui";
import { BackLink } from "@/components/BackLink";
import { HomeworkRow } from "@/components/HomeworkRow";
import { api, type HomeworkSummary } from "@/lib/api";

// F3 · Devoirs maison de la classe : avancement de chacun, et « Set homework ».
export default function HomeworkListPage({ params }: { params: { classroomId: string } }) {
  return (
    <AppShell>
      <HomeworkList classroomId={params.classroomId} />
    </AppShell>
  );
}

function HomeworkList({ classroomId }: { classroomId: string }) {
  const { t } = useLang();
  const [rows, setRows] = useState<HomeworkSummary[] | null>(null);
  const [canAssign, setCanAssign] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.classroomHomework(classroomId).then((r) => { setRows(r.homework); setCanAssign(r.can_assign); }).catch((e) => setError(e.message));
  }, [classroomId]);
  if (error) return <ErrorPanel detail={error} />;
  if (!rows) return <Loading label={t("common.loading")} />;
  return (
    <div>
      <BackLink href={`/teacher/${classroomId}/week`}>{t("nav.week")}</BackLink>
      <PageHeader
        title={t("hw.title")}
        subtitle={canAssign || rows.length > 0 ? t("hw.subtitle") : t("week.nomeasure.body")}
        actions={canAssign ? <Link href={`/teacher/${classroomId}/homework/new`} className={buttonClass("primary")}>{t("hw.set")}</Link> : undefined}
      />
      <section className="rounded-2xl bg-white px-6 py-2 ring-1 ring-sand-200">
        {rows.length === 0 ? <p className="py-6 text-[15px] text-sand-500">{t("hw.none")}</p> : (
          <ul>{rows.map((hw) => <HomeworkRow key={hw.id} hw={hw} classroomId={classroomId} />)}</ul>
        )}
      </section>
    </div>
  );
}
