// Élève (écrans 22 à 26, trois âges).
// Clés préfixées par l'espace ; anglais ET arabe pour chaque texte visible.
export const STUDENT = {
  // Accueil : carte en tuiles
  "stu.map.title": { en: "Your {subject} map", ar: "خريطتك في {subject}" },
  "stu.map.aria": {
    en: "Map of {n} tiles: {a} unlocked, {b} next, {c} in the mist (estimated).",
    ar: "خريطة من {n} بلاطات: {a} مفتوحة، {b} تالية، {c} في الضباب (مُقدَّرة).",
  },
  "stu.map.empty": { en: "Your map fills in after your first check-in.", ar: "تمتلئ خريطتك بعد أول فحص لك." },
  "stu.map.empty.nomeasure": { en: "Atlas has no questions for this subject yet: your teacher's activities come first.", ar: "لا أسئلة لدى أطلس في هذه المادة بعد: أنشطة معلّمك أولًا." },
  "stu.nothing.body.nomeasure": { en: "Nothing is waiting from your teacher. Atlas practice is not open for this subject yet.", ar: "لا شيء بانتظارك من معلّمك. التدرّب في أطلس غير متاح لهذه المادة بعد." },
  "stu.tiles": { en: "{n} {n|tile|tiles}", ar: "البلاطات: {n}" },
  "stu.tiles.aria": { en: "{n} {n|tile|tiles} unlocked", ar: "البلاطات المفتوحة: {n}" },
  // Accueil : reprise, travail de l'enseignant, entrées
  "stu.resume.eyebrow": { en: "Pick up where you stopped", ar: "أكمل من حيث توقفت" },
  "stu.seq.kind": { en: "Your teacher's questions · no grade", ar: "أسئلة معلّمك · بلا درجة" },
  "stu.nothing.title": { en: "All done for today", ar: "أنجزت كل شيء لليوم" },
  "stu.nothing.body": {
    en: "Nothing is waiting from your teacher. You can join a check-in or practise freely.",
    ar: "لا شيء بانتظارك من معلّمك. يمكنك الالتحاق بفحص أو التدرّب بحرية.",
  },
  "stu.practice": { en: "Free practice", ar: "تدريب حر" },
  // Séance
  "stu.q.of": { en: "{k} of {n}", ar: "{k} من {n}" },
  "stu.q.ofmax": { en: "{k} of {n} at most", ar: "{k} من {n} على الأكثر" },
  "stu.pause.keep": { en: "Keep going", ar: "واصل" },
  "stu.seq.note": { en: "No timer. Your teacher reads the answers.", ar: "لا مؤقّت. يقرأ معلّمك الإجابات." },
  // Fin
  "stu.end.unlocked": { en: "{n|Tile|Tiles} unlocked", ar: "فُتحت {n|بلاطة|بلاطات} جديدة" },
  "stu.end.next": { en: "Next step: {skill}", ar: "الخطوة التالية: {skill}" },
} as const;
