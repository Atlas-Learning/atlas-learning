// Connexion, onboarding, 404, parent (écrans 1 à 5, 27 à 30).
// Clés préfixées par l'espace ; anglais ET arabe pour chaque texte visible.
export const ACCESS = {
  // — Connexion (écran 1) —
  "acc.login.sub": { en: "Use your school account.", ar: "استخدم حساب مدرستك." },
  "acc.login.brand.body": {
    en: "We make a child's learning trajectory visible and provable — skill by skill.",
    ar: "نُظهر مسار تعلّم الطفل — قابلًا للقياس والإثبات — مهارةً مهارة.",
  },
  "acc.login.providers.loading": { en: "Loading the sign-in methods…", ar: "جارٍ تحميل طرق الدخول…" },
  "acc.login.newlink": { en: "Ask for a new link", ar: "اطلب رابطًا جديدًا" },
  "acc.login.demo.accounts": { en: "{n} accounts", ar: "{n} حسابات" },
  "acc.login.demo.pick": { en: "Choose an account", ar: "اختر حسابًا" },
  "acc.lang.label": { en: "Language", ar: "اللغة" },

  // — Liens par e-mail (écrans 2, 3, 27, 28, 43, 44) —
  "acc.confirm.opening": { en: "Opening…", ar: "جارٍ الفتح…" },
  "acc.link.sending": { en: "Sending…", ar: "جارٍ الإرسال…" },
  "acc.link.other": { en: "Use another address", ar: "استخدام عنوان آخر" },
  "acc.link.email.work": { en: "Work e-mail", ar: "البريد الإلكتروني المهني" },
  "acc.link.email.yours": { en: "Your e-mail", ar: "بريدك الإلكتروني" },
  "acc.parent.promise": { en: "No grades, no comparisons with other children.", ar: "بلا درجات ولا مقارنات مع أطفال آخرين." },
  "acc.parent.sent.help.title": { en: "Nothing after a few minutes?", ar: "لم يصلك شيء بعد بضع دقائق؟" },
  "acc.parent.sent.help.body": {
    en: "Look in your spam folder, or ask the school which address they have for you.",
    ar: "تحقّق من مجلد الرسائل غير المرغوب فيها، أو اسأل المدرسة عن العنوان المسجَّل لديها.",
  },

  // — Page introuvable (écran 5) —
  "acc.notfound.body": { en: "The link may be old, or the page has moved.", ar: "قد يكون الرابط قديمًا، أو أنّ الصفحة نُقلت." },

  // — Parent (écrans 29 et 30) —
  "acc.parent.subjects": { en: "Progress by subject", ar: "التقدّم حسب المادة" },
  "acc.parent.subject.unlocked": { en: "{n} {n|skill|skills} mastered", ar: "{n} مهارات مُتقَنة" },
  "acc.parent.subject.next": { en: "1 next step", ar: "خطوة تالية واحدة" },
  "acc.parent.subject.none": { en: "Not started yet", ar: "لم تبدأ بعد" },
  "acc.parent.tiles.note": {
    en: "A tile counts what a check-in has measured. No scores, no averages.",
    ar: "تُحتسب البلاطة ممّا قاسه فحص في الصف فقط. بلا درجات ولا معدّلات.",
  },
} as const;
