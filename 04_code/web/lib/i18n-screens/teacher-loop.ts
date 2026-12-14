// Enseignant : semaine, classe, groupe et leçon, preuve, check-in (écrans 6 à 10).
// Clés préfixées par l'espace ; anglais ET arabe pour chaque texte visible.
export const TEACHER_LOOP = {
  // Commun
  "tl.readonly": { en: "Read only", ar: "للقراءة فقط" },
  "tl.students.show": { en: "Show students", ar: "عرض الطلاب" },
  "tl.students.hide": { en: "Hide students", ar: "إخفاء الطلاب" },
  "tl.chips.hatched": { en: "Hatched: estimated, not measured yet", ar: "المظلَّل: تقديري، لم يُقَس بعد" },
  // 6 · Cette semaine
  "tl.week.open": { en: "Open now", ar: "مفتوح الآن" },
  // 7 · Ma classe
  "tl.students.ingroup": { en: "In a group", ar: "ضمن مجموعة" },
  "tl.students.ingroup.n": { en: "Group {n} this week", ar: "المجموعة {n} هذا الأسبوع" },
  "class.legend.groups": { en: "“Group n this week”: the student is in that group of this week's plan.", ar: "«المجموعة n هذا الأسبوع»: الطالب ضمن تلك المجموعة في خطة هذا الأسبوع." },
  "tl.students.open": { en: "Open", ar: "فتح" },
  "tl.students.order": { en: "No ranking: students are listed in alphabetical order.", ar: "لا ترتيب بحسب النتائج: الطلاب مرتَّبون أبجديًا." },
  "tl.students.none": { en: "No student matches this name.", ar: "لا طالب يطابق هذا الاسم." },
  // 8 · Groupe et mini-leçon
  "tl.group.eyebrow": { en: "Action {n}", ar: "الإجراء {n}" },
  "tl.group.count": {
    en: "{n} {n|student|students} · {m} measured, {e} estimated",
    ar: "{n} {n|طالب|طلاب} · {m} بالقياس، {e} بالتقدير",
  },
  "tl.group.count.measured": { en: "{n} {n|student|students}", ar: "{n} {n|طالب|طلاب}" },
  "tl.projection.step": { en: "Step {i} of {n}", ar: "الخطوة {i} من {n}" },
  "tl.projection.nonames": { en: "No student name appears on a projected screen.", ar: "لا يظهر اسم أي طالب على شاشة معروضة." },
  "tl.print.kicker": { en: "Mini-lesson · {m} minutes", ar: "درس قصير · {m} دقيقة" },
  "tl.print.meta": {
    en: "Class {name} · group of {n} · no student name on this sheet",
    ar: "الصف {name} · مجموعة من {n} · لا اسم طالب على هذه الورقة",
  },
  "tl.print.footer": {
    en: "After the lesson, mark the action as taught: Atlas plans the re-check.",
    ar: "بعد الدرس، علِّم الإجراء على أنه مُدرَّس: يجدول أطلس إعادة القياس.",
  },
  // 9 · Carte de preuve
  "tl.proof.after.none": { en: "Not measured yet", ar: "لم يُقَس بعد" },
} as const;
