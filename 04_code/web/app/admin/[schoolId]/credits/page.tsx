"use client";

import { AppShell } from "@/components/AppShell";
import { SchoolCredits } from "@/components/school/SchoolCredits";

// K9 · Crédits IA, pour la direction de l'école : même écran que l'admin IT.
export default function AdminCreditsPage({ params }: { params: { schoolId: string } }) {
  return <AppShell><SchoolCredits schoolId={params.schoolId} /></AppShell>;
}
