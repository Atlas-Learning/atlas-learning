// Questions de la page : une seule source pour la section et pour les données structurées (layout).
export type Qa = { q: string; qAr: string; a: string[]; aAr: string[] };

export const FAQS: Qa[] = [
  {
    q: "What does a pilot involve, and what does it cost?",
    qAr: "ما الذي تتضمنه التجربة، وكم تكلّف؟",
    a: [
      "One grade, one subject, one term. We connect your directory, your teachers run the weekly loop, and you get a printed proof report at the end to decide on the next term.",
      // [À CLARIFIER] prix du pilote : non fixé, donc non affiché (décision du 2026-12-14).
      "The price is agreed in writing before the pilot starts. It includes the exercise assistant, within a monthly allowance of 100 AI credits for each teacher.",
      "One request to the assistant uses 1 credit, one document turned into exercises uses 3. Your IT lead sees each teacher’s use, can move credits from one teacher to another, and can buy an AI Pass if the school needs more. Nothing is charged without your IT lead or administration asking for it.",
    ],
    aAr: [
      "صف واحد، مادة واحدة، فصل دراسي واحد. نربط دليل مدرستكم، وينفّذ معلّموكم الحلقة الأسبوعية، وتحصلون في النهاية على تقرير أدلّة مطبوع لتقرّروا بشأن الفصل التالي.",
      "يُتَّفق على السعر كتابيًا قبل بدء التجربة. ويشمل مساعد التمارين، في حدود 100 رصيد للذكاء الاصطناعي لكل معلّم شهريًا.",
      "يستهلك كل طلب إلى المساعد رصيدًا واحدًا، وكل مستند يُحوَّل إلى تمارين 3 أرصدة. يرى مسؤول تقنية المعلومات استخدام كل معلّم، ويستطيع نقل الأرصدة من معلّم إلى آخر، وشراء AI Pass إذا احتاجت المدرسة إلى المزيد. لا يُحتسب أي مبلغ دون طلب من مسؤول تقنية المعلومات أو إدارة المدرسة.",
    ],
  },
  {
    q: "How long does set-up take?",
    qAr: "كم يستغرق الإعداد؟",
    a: ["Your IT lead connects the school directory once. Classes, teachers and students come from it, and everyone signs in with their school account. We agree on the dates with you during the demo."],
    aAr: ["يربط مسؤول تقنية المعلومات دليل المدرسة مرة واحدة. تأتي منه الصفوف والمعلّمون والطلاب، ويدخل الجميع بحساب المدرسة. نتفق معكم على المواعيد خلال العرض."],
  },
  {
    q: "Which curricula, subjects and grades are covered?",
    qAr: "ما المناهج والمواد والصفوف المشمولة؟",
    a: ["Atlas covers mathematics and other subjects from KG to Grade 12. Coverage is not the same for every subject and grade: in the demo we show you what is ready for the grade and subject you choose. Skills carry reference points from the national curricula of the Gulf countries."],
    aAr: ["يغطّي أطلس الرياضيات ومواد أخرى من الروضة إلى الصف الثاني عشر. التغطية ليست واحدة في كل مادة وصف: نعرض لكم خلال العرض ما هو جاهز للصف والمادة اللذين تختارونهما. وتحمل المهارات إحالات إلى المناهج الوطنية في دول الخليج."],
  },
  {
    q: "Does it work in Arabic?",
    qAr: "هل يعمل بالعربية؟",
    a: ["Yes. Every screen exists in English and in Arabic, and Arabic pages read right to left. Each student and each adult chooses their language. The Arabic wording of questions goes through a linguist’s review."],
    aAr: ["نعم. كل شاشة متاحة بالإنجليزية والعربية، والصفحات العربية تُقرأ من اليمين إلى اليسار. يختار كل طالب وكل معلّم لغته. وتمرّ الصياغة العربية للأسئلة بمراجعة لغوية."],
  },
  {
    q: "I am a teacher: can I start without my school?",
    qAr: "أنا معلّم: هل أستطيع البدء دون مدرستي؟",
    a: ["Yes. Create a free Atlas One account with Google, Microsoft or a link sent to your e-mail. You get one class of up to 100 students, every subject, and 15 AI credits a month for the exercise assistant. Your students sign in with a printed card. If your school joins Atlas later, you can bring your class with you."],
    aAr: ["نعم. أنشئ حساب Atlas One مجانيًا عبر Google أو Microsoft أو رابط يصلك بالبريد الإلكتروني. تحصل على صف واحد حتى 100 طالب، وجميع المواد، و15 رصيدًا للذكاء الاصطناعي شهريًا لمساعد التمارين. يدخل طلابك ببطاقة مطبوعة. وإذا انضمّت مدرستك إلى أطلس لاحقًا، يمكنك نقل صفك معك."],
  },
];
