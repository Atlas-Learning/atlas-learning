"use client";

import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { PageHeader } from "@/components/ui";
import { SchoolClasses } from "@/components/SchoolClasses";

// Classes d'une école sans annuaire (constat de production du 2026-12-16) : l'admin IT crée les
// classes, y rattache enseignants et élèves par e-mail, ou importe un CSV. Aucune maquette.
export default function ItClassesPage() {
  return (
    <AppShell>
      <View />
    </AppShell>
  );
}

function View() {
  const { t } = useLang();
  const me = useMe();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={[me?.organizations[0]?.name, t("it.area")].filter(Boolean).join(" · ")}
        title={t("cls.title")} subtitle={t("cls.sub")} />
      <SchoolClasses />
    </div>
  );
}
