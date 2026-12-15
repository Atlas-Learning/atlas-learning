// Connecteur d'assistants (phase J, J1) : écran d'accord, « Assistants connectés » de l'enseignant,
// réglage de l'admin IT. Clés préfixées `cn.` ; anglais ET arabe pour chaque texte visible.
// L'arabe est une proposition, à relire par la linguiste. Aucune maquette : états selon `etats.md`.
export const CONNECTOR = {
  "nav.assistants": { en: "Assistants", ar: "المساعدون" },
  "cn.title": { en: "Connected assistants", ar: "المساعدون المتصلون" },
  "cn.sub": {
    en: "Prepare exercises with the AI assistant you already use. Atlas checks them, and nothing reaches your students without your click in Atlas.",
    ar: "حضّر التمارين مع مساعد الذكاء الاصطناعي الذي تستخدمه أصلًا. يتحقق أطلس منها، ولا يصل شيء إلى طلابك دون نقرتك في أطلس.",
  },
  // — état —
  "cn.na.title": { en: "Connected assistants are for teachers", ar: "المساعدون المتصلون خاصّون بالمعلّمين" },
  "cn.na.body": { en: "You need a teacher account with at least one class.", ar: "تحتاج إلى حساب معلّم فيه صف واحد على الأقل." },
  "cn.school.off": {
    en: "Your school has not allowed connected assistants. Ask your IT administrator.",
    ar: "لم تسمح مدرستك بالمساعدين المتصلين. اطلب ذلك من مسؤول تقنية المعلومات.",
  },
  "cn.switch": { en: "Connected assistants for my account", ar: "المساعدون المتصلون لحسابي" },
  "cn.switch.on": { en: "On. An assistant you approve can work with Atlas for you.", ar: "مفعّل. المساعد الذي توافق عليه يستطيع العمل مع أطلس باسمك." },
  "cn.switch.off": { en: "Off. No assistant can act for you.", ar: "متوقف. لا يستطيع أي مساعد العمل باسمك." },
  "cn.off.confirm.title": { en: "Turn connected assistants off?", ar: "إيقاف المساعدين المتصلين؟" },
  "cn.off.confirm.body": {
    en: "Every assistant connected to your account is disconnected straight away. You can turn this back on later and connect again.",
    ar: "يُفصل فورًا كل مساعد متصل بحسابك. يمكنك إعادة التفعيل لاحقًا والاتصال من جديد.",
  },
  "cn.off.confirm.do": { en: "Turn off", ar: "إيقاف" },
  // — comment connecter —
  "cn.how.title": { en: "Connect an assistant", ar: "ربط مساعد" },
  "cn.how.1": { en: "In your assistant, add a custom connector (an “MCP server”).", ar: "في مساعدك، أضف موصّلًا مخصّصًا (\"خادم MCP\")." },
  "cn.how.2": { en: "Paste this address.", ar: "الصق هذا العنوان." },
  "cn.how.3": { en: "Your assistant sends you to Atlas: sign in and choose Allow.", ar: "يرسلك مساعدك إلى أطلس: سجّل الدخول واختر السماح." },
  "cn.how.note": {
    en: "Whether you can add a connector depends on your assistant and on your plan with it.",
    ar: "إمكانية إضافة موصّل تعتمد على مساعدك وعلى اشتراكك فيه.",
  },
  "cn.url": { en: "Atlas connector address", ar: "عنوان موصّل أطلس" },
  "cn.copy": { en: "Copy", ar: "نسخ" },
  "cn.copied": { en: "Copied", ar: "تم النسخ" },
  // — connexions —
  "cn.list.title": { en: "Assistants connected to my account", ar: "المساعدون المتصلون بحسابي" },
  "cn.list.none": { en: "No assistant is connected.", ar: "لا يوجد مساعد متصل." },
  "cn.col.assistant": { en: "Assistant", ar: "المساعد" },
  "cn.col.teacher": { en: "Teacher", ar: "المعلّم" },
  "cn.col.since": { en: "Connected on", ar: "تاريخ الاتصال" },
  "cn.col.used": { en: "Last used", ar: "آخر استخدام" },
  "cn.never": { en: "Not used yet", ar: "لم يُستخدم بعد" },
  "cn.declared": { en: "Name given by the assistant itself", ar: "الاسم كما صرّح به المساعد نفسه" },
  "cn.disconnect": { en: "Disconnect", ar: "فصل" },
  "cn.disconnect.title": { en: "Disconnect {client}?", ar: "فصل {client}؟" },
  "cn.disconnect.body": {
    en: "It loses access to Atlas straight away. Drafts already in Atlas stay.",
    ar: "يفقد الوصول إلى أطلس فورًا. المسودات الموجودة في أطلس تبقى.",
  },
  "cn.disconnect.teacher.body": {
    en: "{client} loses access to Atlas for {teacher} straight away. The teacher can connect it again.",
    ar: "يفقد {client} الوصول إلى أطلس باسم {teacher} فورًا. يستطيع المعلّم ربطه من جديد.",
  },
  "cn.disconnected": { en: "Disconnected.", ar: "تم الفصل." },
  "cn.error": { en: "That did not work. Try again.", ar: "لم ينجح ذلك. حاول مرة أخرى." },
  // — ce que l'assistant peut faire —
  "cn.rules": { en: "What it allows, and what it never does", ar: "ما يتيحه، وما لا يفعله أبدًا" },
  "cn.can.title": { en: "What a connected assistant can do", ar: "ما يستطيع المساعد المتصل فعله" },
  "cn.can.classes": { en: "See your classes and the skills of their subject", ar: "رؤية صفوفك ومهارات مادتها" },
  "cn.can.drafts": { en: "Send drafts of exercises to Atlas, which checks them", ar: "إرسال مسودات تمارين إلى أطلس ليتحقق منها" },
  "cn.can.assign": { en: "Ask to assign them: you confirm each time in Atlas", ar: "طلب إسنادها: أنت تؤكد في كل مرة داخل أطلس" },
  "cn.can.results": { en: "Read a class summary: totals only, no names, no group under 5", ar: "قراءة ملخص للصف: مجاميع فقط، بلا أسماء، ولا مجموعة أقل من 5" },
  "cn.cannot.title": { en: "What it can never do", ar: "ما لا يستطيع فعله أبدًا" },
  "cn.cannot.students": { en: "See a student’s name or answers", ar: "رؤية اسم طالب أو إجاباته" },
  "cn.cannot.assign": { en: "Give anything to your students without your click in Atlas", ar: "إعطاء أي شيء لطلابك دون نقرتك في أطلس" },
  "cn.cannot.settings": { en: "Change a setting, or do anything else in your account", ar: "تغيير إعداد، أو فعل أي شيء آخر في حسابك" },
  "cn.terms": {
    en: "What you write in your assistant is handled under its provider’s terms, not Atlas’s.",
    ar: "ما تكتبه في مساعدك يخضع لشروط مزوّده، لا لشروط أطلس.",
  },
  // — écran d'accord —
  "cn.ask.title": { en: "Allow {client} to work with Atlas for you?", ar: "هل تسمح لـ{client} بالعمل مع أطلس باسمك؟" },
  "cn.ask.host": { en: "After your answer, you go back to {host}.", ar: "بعد إجابتك، تعود إلى {host}." },
  "cn.ask.local": {
    en: "This request comes from an app on this computer. Allow it only if you started it yourself.",
    ar: "هذا الطلب صادر عن تطبيق على هذا الحاسوب. اسمح به فقط إذا بدأته أنت.",
  },
  "cn.ask.as": { en: "Signed in as {email}", ar: "مسجّل الدخول باسم {email}" },
  "cn.ask.allow": { en: "Allow", ar: "السماح" },
  "cn.ask.deny": { en: "Do not allow", ar: "عدم السماح" },
  "cn.ask.signin.title": { en: "Sign in to Atlas to continue", ar: "سجّل الدخول إلى أطلس للمتابعة" },
  "cn.ask.signin.body": { en: "An assistant asks to work with Atlas for you. Sign in to see its request.", ar: "يطلب مساعدٌ العمل مع أطلس باسمك. سجّل الدخول لترى طلبه." },
  "cn.ask.signin": { en: "Sign in", ar: "تسجيل الدخول" },
  "cn.ask.expired": {
    en: "This request has expired or was already answered. Go back to your assistant and start again.",
    ar: "انتهت صلاحية هذا الطلب أو تمت الإجابة عنه. عُد إلى مساعدك وابدأ من جديد.",
  },
  "cn.ask.off": { en: "Connected assistants are off for your account.", ar: "المساعدون المتصلون متوقفون لحسابك." },
  "cn.ask.on": { en: "Turn them on", ar: "تفعيلهم" },
  "cn.ask.leaving": { en: "Taking you back to your assistant…", ar: "نعيدك إلى مساعدك…" },
  // — brouillon venu d'un assistant (J2) —
  "cn.import.from": {
    en: "Your assistant sent this draft. Atlas checked it but did not write or correct it: read each exercise and its answer before you publish.",
    ar: "أرسل مساعدك هذه المسودة. تحقق أطلس منها لكنه لم يكتبها ولم يصححها: اقرأ كل تمرين وإجابته قبل النشر.",
  },
  // — admin IT —
  "cn.it.title": { en: "Connected assistants", ar: "المساعدون المتصلون" },
  "cn.it.sub": {
    en: "Let teachers prepare exercises with their own AI assistant. Atlas makes no AI call for this and uses no AI credit.",
    ar: "اسمح للمعلّمين بتحضير التمارين مع مساعدهم للذكاء الاصطناعي. لا يجري أطلس أي استدعاء للذكاء الاصطناعي لذلك ولا يستهلك أي رصيد.",
  },
  "cn.it.switch": { en: "Allow connected assistants in this school", ar: "السماح بالمساعدين المتصلين في هذه المدرسة" },
  "cn.it.on": { en: "Allowed. Each teacher still has to turn it on for their own account.", ar: "مسموح. على كل معلّم أن يفعّله لحسابه أيضًا." },
  "cn.it.off": { en: "Not allowed. No assistant can act for a teacher of this school.", ar: "غير مسموح. لا يستطيع أي مساعد العمل باسم معلّم في هذه المدرسة." },
  "cn.it.off.title": { en: "Stop connected assistants in this school?", ar: "إيقاف المساعدين المتصلين في هذه المدرسة؟" },
  "cn.it.off.body": {
    en: "Every assistant connected by a teacher of this school is disconnected straight away. Allowing them again later does not reconnect them.",
    ar: "يُفصل فورًا كل مساعد ربطه معلّم في هذه المدرسة. السماح بهم لاحقًا لا يعيد ربطهم.",
  },
  "cn.it.off.do": { en: "Stop", ar: "إيقاف" },
  "cn.it.notice": {
    en: "The assistant belongs to the teacher or to your school, not to Atlas: what is typed there is handled under its provider’s terms. Atlas never sends it a student’s name or answers.",
    ar: "المساعد يخصّ المعلّم أو مدرستكم، لا أطلس: ما يُكتب فيه يخضع لشروط مزوّده. لا يرسل أطلس إليه أبدًا اسم طالب أو إجاباته.",
  },
  "cn.it.list.title": { en: "Connections open in this school", ar: "الاتصالات المفتوحة في هذه المدرسة" },
  "cn.it.list.none": { en: "No teacher has connected an assistant.", ar: "لم يربط أي معلّم مساعدًا." },
} as const;
