"use client";

import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";

/**
 * Les trois âges de l'univers élève (kit V02) :
 *  - `young`  : maternelle à G2 — Dalil jeune, très grandes réponses ;
 *  - `middle` : G3 à G8 — la variante par défaut ;
 *  - `senior` : G9 à G12 — aucun personnage.
 *
 * L'âge vient du niveau de la classe principale de l'élève (`own_grade` de `GET /me`). Sans classe
 * principale, la variante `middle` s'applique. `?age=young|senior` dans l'adresse sert à relire
 * les deux autres variantes (présentation seulement, aucune donnée ne change).
 */
export type StudentAge = "young" | "middle" | "senior";

export function ageFromGrade(grade: number | null | undefined): StudentAge {
  if (grade == null) return "middle";
  if (grade <= 2) return "young";
  if (grade >= 9) return "senior";
  return "middle";
}

export function useStudentAge(): StudentAge {
  const me = useMe();
  const [forced, setForced] = useState<StudentAge | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("age");
    if (q === "young" || q === "senior" || q === "middle") setForced(q);
  }, []);
  return forced ?? ageFromGrade(me?.own_grade);
}
