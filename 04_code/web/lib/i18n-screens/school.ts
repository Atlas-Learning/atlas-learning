// Direction, département, groupe, IT (écrans 31 à 42).
// Clés préfixées par l'espace ; anglais ET arabe pour chaque texte visible.
export const SCHOOL = {
  // 31 · Vue d'ensemble
  "sch.overview.empty": { en: "No skill has been measured yet", ar: "لم تُقَس أي مهارة بعد" },
  // 32 · Classes et licences
  "sch.classes.empty.title": { en: "No class yet", ar: "لا يوجد صف بعد" },
  "sch.classes.empty.body": { en: "Classes arrive with the roster sync (IT page).", ar: "تصل الصفوف مع مزامنة القوائم (صفحة تقنية المعلومات)." },
  // 33 · Preuves par niveau et rapport imprimable
  "sch.report.empty": { en: "No proof by grade yet", ar: "لا توجد أدلة حسب الصف بعد" },
  "sch.report.of.rechecked": { en: "out of {n} {n|re-check|re-checks}", ar: "من أصل {n} إعادة قياس" },
  "sch.print.col.skill": { en: "Skill worked on", ar: "المهارة التي جرى العمل عليها" },
  "sch.print.col.rechecked": { en: "Re-measured", ar: "أُعيد قياسهم" },
  "sch.print.col.unlocked": { en: "Unlocked", ar: "أتقنوها" },
  // 35 · Revue de département
  "sch.dept.noscope": { en: "No grade is assigned to you yet", ar: "لم يُسنَد إليك أي صف بعد" },
  // 36 · Vue multi-écoles
  "sch.group.empty": { en: "No school in this group yet", ar: "لا توجد مدرسة في هذه المجموعة بعد" },
  // 37 à 39 · Mise en place, connexion, annuaire
  "sch.it.state.blocked": { en: "Blocked", ar: "متوقفة" },
  "sch.it.setup.blocked": { en: "The sync stopped: one thing to fix before going on", ar: "توقفت المزامنة: أمر واحد يجب إصلاحه قبل المتابعة" },
  "sch.it.connected": { en: "Connected", ar: "متصل" },
  "sch.it.col.result": { en: "Result", ar: "النتيجة" },
  // 40 · Élèves et enseignants
  "sch.people.students": { en: "Students", ar: "الطلاب" },
  "sch.people.teachers": { en: "Teachers", ar: "المعلمون" },
  "sch.people.account": { en: "Account", ar: "الحساب" },
} as const;
