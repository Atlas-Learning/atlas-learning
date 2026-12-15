// Page d'aide « Connect your AI assistant » (phase J, J6) : une marche à suivre par fournisseur.
// Clés préfixées `ah.` ; anglais ET arabe. L'arabe est une proposition, à relire par la linguiste.
// Les étapes suivent les pages d'aide de chaque fournisseur, relevées le 2026-12-15 : elles n'ont pas
// encore été jouées sur de vrais comptes (docs/refonte/21-essai-fournisseurs.md). Les noms de menus
// restent en anglais dans les deux langues : c'est ce que l'enseignant voit dans son assistant.
export const ASSISTANTS_HELP = {
  "ah.title": { en: "Connect your AI assistant to Atlas", ar: "اربط مساعدك للذكاء الاصطناعي بأطلس" },
  "ah.sub": {
    en: "Write exercises with the assistant you already use and give them to your class from the conversation. Atlas makes no AI call for this and uses none of your AI credits.",
    ar: "اكتب التمارين مع المساعد الذي تستخدمه أصلًا وأسندها إلى صفك من داخل المحادثة. لا يجري أطلس أي استدعاء للذكاء الاصطناعي لذلك ولا يستهلك أيًّا من أرصدتك.",
  },
  "ah.dated": {
    en: "Steps follow each provider’s own help pages, read in December 2026. Menus move: if a name has changed, look for “Connectors”.",
    ar: "تتبع الخطوات صفحات المساعدة لدى كل مزوّد، كما قُرئت في ديسمبر 2026. القوائم تتغيّر: إذا تغيّر اسمٌ، ابحث عن \"Connectors\".",
  },
  "ah.before.title": { en: "Before you start", ar: "قبل أن تبدأ" },
  "ah.before.1": { en: "In a school, your IT administrator allows connected assistants first. With a personal account (Atlas One), you decide alone.", ar: "في المدرسة، يسمح مسؤول تقنية المعلومات بالمساعدين المتصلين أولًا. بحساب شخصي (Atlas One)، القرار لك وحدك." },
  "ah.before.2": { en: "In Atlas, open your account menu, then Connected assistants, and turn them on.", ar: "في أطلس، افتح قائمة حسابك، ثم المساعدون المتصلون، وفعّلهم." },
  "ah.before.3": { en: "Copy the Atlas connector address shown there. It ends in /api/mcp.", ar: "انسخ عنوان موصّل أطلس المعروض هناك. ينتهي بـ ‎/api/mcp." },
  "ah.open": { en: "Open Connected assistants", ar: "فتح المساعدون المتصلون" },
  "ah.steps": { en: "Steps", ar: "الخطوات" },
  "ah.who": { en: "Who can add it", ar: "من يستطيع إضافته" },
  // Claude
  "ah.claude.who": { en: "You, on any plan; the free plan allows one custom connector. In a Team or Enterprise workspace, an owner adds it first.", ar: "أنت، في أي اشتراك؛ الاشتراك المجاني يسمح بموصّل مخصّص واحد. في مساحة Team أو Enterprise، يضيفه المالك أولًا." },
  "ah.claude.1": { en: "In Claude, open Settings, then Connectors.", ar: "في Claude، افتح Settings ثم Connectors." },
  "ah.claude.2": { en: "Choose “Add custom connector” and paste the Atlas address.", ar: "اختر \"Add custom connector\" والصق عنوان أطلس." },
  "ah.claude.3": { en: "Choose Connect. Claude sends you to Atlas: sign in and choose Allow.", ar: "اختر Connect. يرسلك Claude إلى أطلس: سجّل الدخول واختر السماح." },
  "ah.claude.4": { en: "In a conversation, ask: “List my Atlas classes.”", ar: "في محادثة، اطلب: \"List my Atlas classes.\"" },
  // ChatGPT
  "ah.chatgpt.who": { en: "Depends on your plan. Custom connectors need “Developer mode”; in a Business, Enterprise or Edu workspace, an administrator turns it on. Some personal plans only allow connectors that read, not ones that assign.", ar: "يعتمد على اشتراكك. الموصّلات المخصّصة تحتاج \"Developer mode\"؛ وفي مساحة Business أو Enterprise أو Edu يفعّله المسؤول. بعض الاشتراكات الشخصية تسمح بموصّلات للقراءة فقط، لا للإسناد." },
  "ah.chatgpt.1": { en: "In ChatGPT, open Settings, then Apps (or Connectors), then Advanced settings, and turn on Developer mode.", ar: "في ChatGPT، افتح Settings ثم Apps (أو Connectors) ثم Advanced settings، وفعّل Developer mode." },
  "ah.chatgpt.2": { en: "Choose Create, give it the name Atlas Learning and paste the Atlas address.", ar: "اختر Create، سمِّه Atlas Learning والصق عنوان أطلس." },
  "ah.chatgpt.3": { en: "Choose OAuth as the sign-in, then confirm. ChatGPT sends you to Atlas: sign in and choose Allow.", ar: "اختر OAuth لتسجيل الدخول ثم أكّد. يرسلك ChatGPT إلى أطلس: سجّل الدخول واختر السماح." },
  "ah.chatgpt.4": { en: "In a conversation, pick Atlas Learning from the tools, then ask for your classes.", ar: "في محادثة، اختر Atlas Learning من الأدوات، ثم اطلب صفوفك." },
  // Gemini
  "ah.gemini.who": { en: "You, on the Gemini website, with the interface in English and “Keep activity” on. School Google accounts may not offer it. In Gemini Enterprise, an administrator adds it.", ar: "أنت، على موقع Gemini، والواجهة بالإنجليزية و\"Keep activity\" مفعّل. قد لا تتيحه حسابات Google المدرسية. في Gemini Enterprise، يضيفه المسؤول." },
  "ah.gemini.1": { en: "On gemini.google.com, open Settings, then Connected apps.", ar: "على gemini.google.com، افتح Settings ثم Connected apps." },
  "ah.gemini.2": { en: "Under “Custom apps”, choose “Add a custom app” and paste the Atlas address.", ar: "تحت \"Custom apps\"، اختر \"Add a custom app\" والصق عنوان أطلس." },
  "ah.gemini.3": { en: "Gemini sends you to Atlas: sign in and choose Allow.", ar: "يرسلك Gemini إلى أطلس: سجّل الدخول واختر السماح." },
  "ah.gemini.4": { en: "In a conversation, type @ and pick Atlas Learning.", ar: "في محادثة، اكتب @ واختر Atlas Learning." },
  // Copilot
  "ah.copilot.who": { en: "An administrator of your Microsoft 365 tenant, with Copilot licences. A teacher cannot add it alone.", ar: "مسؤول مستأجر Microsoft 365 لديكم، مع تراخيص Copilot. لا يستطيع المعلّم إضافته وحده." },
  "ah.copilot.1": { en: "Your IT administrator asks Atlas for the “Atlas Learning” agent package.", ar: "يطلب مسؤول تقنية المعلومات من أطلس حزمة الوكيل \"Atlas Learning\"." },
  "ah.copilot.2": { en: "They upload it in the Microsoft 365 admin centre and make it available to teachers.", ar: "يرفعها في مركز إدارة Microsoft 365 ويتيحها للمعلّمين." },
  "ah.copilot.3": { en: "In Copilot, open the Atlas Learning agent. The first time, it sends you to Atlas: sign in and choose Allow.", ar: "في Copilot، افتح الوكيل Atlas Learning. في المرة الأولى، يرسلك إلى أطلس: سجّل الدخول واختر السماح." },
  "ah.copilot.4": { en: "Ask the agent for your classes.", ar: "اطلب من الوكيل صفوفك." },
  "ah.copilot.ask": { en: "Ask for the package", ar: "طلب الحزمة" },
  // autre assistant
  "ah.other.title": { en: "Another assistant, or no connector on your plan", ar: "مساعد آخر، أو لا موصّلات في اشتراكك" },
  "ah.other.body": {
    en: "Any assistant that accepts a “remote MCP server” works with the same address. And every assistant works by copy and paste: Atlas gives you a brief to paste into it, then you paste its answer back.",
    ar: "كل مساعد يقبل \"remote MCP server\" يعمل بالعنوان نفسه. وكل مساعد يعمل بالنسخ واللصق: يعطيك أطلس تعليمات تلصقها فيه، ثم تلصق إجابته في أطلس.",
  },
  "ah.other.cta": { en: "Use copy and paste", ar: "استخدام النسخ واللصق" },
  // essayer
  "ah.try.title": { en: "What to say once it is connected", ar: "ماذا تقول بعد الربط" },
  "ah.try.1": { en: "“Write five exercises on equivalent fractions for my Grade 4 class in Atlas.”", ar: "\"Write five exercises on equivalent fractions for my Grade 4 class in Atlas.\"" },
  "ah.try.2": { en: "“Here is a worksheet. Turn it into Atlas exercises.” (attach the file to your assistant)", ar: "\"Here is a worksheet. Turn it into Atlas exercises.\" (أرفق الملف بمساعدك)" },
  "ah.try.3": { en: "“Assign them to my class for Thursday.”", ar: "\"Assign them to my class for Thursday.\"" },
  "ah.try.4": { en: "“How did my class do on the exercises I assigned on Tuesday?”", ar: "\"How did my class do on the exercises I assigned on Tuesday?\"" },
  "ah.try.note": {
    en: "Your assistant shows you each exercise with its answer before it assigns. Read them: you are responsible for what your class receives. Atlas e-mails you each time, with a link to cancel.",
    ar: "يعرض مساعدك كل تمرين مع إجابته قبل الإسناد. اقرأها: أنت مسؤول عمّا يستلمه صفك. يرسل أطلس إليك بريدًا في كل مرة، مع رابط للإلغاء.",
  },
  // dépannage
  "ah.fix.title": { en: "If it does not work", ar: "إذا لم ينجح" },
  "ah.fix.1.q": { en: "My assistant says it is not authorised, or asks me to connect again.", ar: "يقول مساعدي إنه غير مخوّل، أو يطلب مني الربط من جديد." },
  "ah.fix.1.a": { en: "Check that connected assistants are still on in Atlas, for you and for your school. Then disconnect and connect again in your assistant.", ar: "تحقق من أن المساعدين المتصلين ما زالوا مفعّلين في أطلس، لك ولمدرستك. ثم افصل وأعد الربط في مساعدك." },
  "ah.fix.2.q": { en: "Atlas says “This request has expired”.", ar: "يقول أطلس \"انتهت صلاحية هذا الطلب\"." },
  "ah.fix.2.a": { en: "You have ten minutes to answer on the Atlas screen. Start the connection again from your assistant.", ar: "لديك عشر دقائق للإجابة على شاشة أطلس. ابدأ الربط من جديد من مساعدك." },
  "ah.fix.3.q": { en: "The exercises wait in Atlas instead of being assigned.", ar: "التمارين تنتظر في أطلس بدل أن تُسند." },
  "ah.fix.3.a": { en: "You, or your school, asked to approve in Atlas first. Open the link your assistant gives you, or change the setting under Connected assistants.", ar: "أنت، أو مدرستك، طلبتم الموافقة في أطلس أولًا. افتح الرابط الذي يعطيك إياه مساعدك، أو غيّر الإعداد ضمن المساعدون المتصلون." },
  "ah.fix.4.q": { en: "My assistant has no place to add a connector.", ar: "لا يوجد في مساعدي مكان لإضافة موصّل." },
  "ah.fix.4.a": { en: "Your plan, your school’s account or your country may not offer it. Copy and paste always works.", ar: "قد لا يتيحه اشتراكك أو حساب مدرستك أو بلدك. النسخ واللصق يعمل دائمًا." },
  "ah.contact": { en: "Still stuck? Write to {mail}.", ar: "ما زلت عالقًا؟ اكتب إلى {mail}." },
  "ah.link": { en: "Step by step for Claude, ChatGPT, Gemini and Copilot", ar: "خطوة بخطوة لـClaude وChatGPT وGemini وCopilot" },
} as const;
