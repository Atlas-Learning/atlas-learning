"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe, useSuperContext } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { EmptyState, ErrorPanel, Loading, PageHeader, buttonClass } from "@/components/ui";
import { FootNote, Panel } from "@/components/teacher-tools/kit";
import { fill } from "@/lib/i18n";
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
  const me = useMe();
  const superCtx = useSuperContext();
  const className = me?.classrooms.find((c) => c.id === classroomId)?.name ?? superCtx?.classroom.name ?? "";
  const [rows, setRows] = useState<HomeworkSummary[] | null>(null);
  const [canAssign, setCanAssign] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.classroomHomework(classroomId).then((r) => { setRows(r.homework); setCanAssign(r.can_assign); }).catch((e) => setError(e.message));
  }, [classroomId]);
  if (error) return <ErrorPanel detail={error} />;
  if (!rows) return <Loading label={t("common.loading")} />;
  const setLink = canAssign ? <Link href={`/teacher/${classroomId}/homework/new`} className={buttonClass("primary")}>{t("hw.set")}</Link> : undefined;
  return (
    <div>
      <BackLink href={`/teacher/${classroomId}/week`}>{t("nav.week")}</BackLink>
      <PageHeader
        eyebrow={className ? fill(t("shell.class"), { name: className }) : undefined}
        title={t("hw.title")}
        actions={rows.length > 0 ? setLink : undefined}
      />
      {rows.length === 0 ? (
        <EmptyState art="noExercise" title={t("hw.none")} body={canAssign ? t("hw.subtitle") : t("week.nomeasure.body")} action={setLink} />
      ) : (
        <>
          <Panel className="!py-1.5">
            <ul>{rows.map((hw) => <HomeworkRow key={hw.id} hw={hw} classroomId={classroomId} />)}</ul>
          </Panel>
          <FootNote>{t("hw.subtitle")}</FootNote>
        </>
      )}
    </div>
  );
}
