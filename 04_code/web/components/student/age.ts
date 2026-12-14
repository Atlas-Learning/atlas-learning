"use client";

import { useEffect, useState } from "react";

/**
 * Les trois âges de l'univers élève (kit V02) :
 *  - `young`  : maternelle à G2 — Dalil jeune, très grandes réponses ;
 *  - `middle` : G3 à G8 — la variante par défaut ;
 *  - `senior` : G9 à G12 — aucun personnage.
 *
 * [À CLARIFIER] Côté élève, l'API ne donne pas le niveau de la classe : `GET /me` renvoie
 * `classrooms: []` pour un élève, et `restitution.level` est un niveau mesuré, pas un âge. Tant que
 * ce champ manque, tout le monde reçoit `middle`. Les écrans prennent déjà l'âge en prop : le jour
 * où `/me` expose le niveau, il suffit de le lire ici. `?age=young|senior` dans l'adresse sert à
 * relire les deux autres variantes (présentation seulement, aucune donnée ne change).
 */
export type StudentAge = "young" | "middle" | "senior";

export function ageFromGrade(grade: number | null | undefined): StudentAge {
  if (grade == null) return "middle";
  if (grade <= 2) return "young";
  if (grade >= 9) return "senior";
  return "middle";
}

export function useStudentAge(): StudentAge {
  const [age, setAge] = useState<StudentAge>("middle");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("age");
    if (q === "young" || q === "senior") setAge(q);
  }, []);
  return age;
}
