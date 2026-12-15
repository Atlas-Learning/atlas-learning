"use client";

import { C, CONTACT, DEMO_URL, DISPLAY, TOUR_URL, appSignupUrl } from "@/lib/config";
import { useLang } from "@/lib/i18n";
import { Bullets, Dalil, Eyebrow, H2, Shot, Step } from "./ui";

const h3 = { fontFamily: DISPLAY, fontWeight: 600, fontSize: 20, lineHeight: 1.25, color: C.ink } as const;

function useCta() {
  const { lang, t } = useLang();
  return {
    demo: t("Book a school demo", "احجز عرضًا لمدرستك"),
    free: t("Get a free class", "احصل على صف مجاني"),
    signup: appSignupUrl(lang),
  };
}

export function Hero() {
  const { ar, t } = useLang();
  const cta = useCta();
  return (
    <section id="top" style={{ background: C.sky }}>
      <div className="wrap hero" style={{ paddingBlock: "clamp(36px, 7vw, 72px)" }}>
        <div>
          <Eyebrow color={C.skyDeep}>{t("For K-12 schools in the Gulf", "لمدارس التعليم العام في الخليج")}</Eyebrow>
          <h1 style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: "clamp(34px, 5.2vw, 52px)", lineHeight: 1.12, color: C.ink, textWrap: "balance" }}>
            {t("Give your school the proof of learning families and regulators ask for",
              "امنح مدرستك الدليل على التعلّم الذي يطلبه أولياء الأمور والجهات التنظيمية")}
          </h1>
          <p style={{ marginTop: 18, fontSize: 19, lineHeight: 1.55, color: C.body, maxWidth: 520 }}>
            {t("Atlas measures what each student has mastered, skill by skill. Teachers see what to teach next. Leadership sees the before and after.",
              "يقيس أطلس ما أتقنه كل طالب، مهارةً بمهارة. يرى المعلّمون ما يدرّسونه بعد ذلك، وترى الإدارة ما قبل وما بعد.")}
          </p>
          <div className="cta-row" style={{ marginTop: 26 }}>
            <a className="btn btn-primary btn-block-sm" href={DEMO_URL}>{cta.demo}</a>
            <a className="link" href={cta.signup} style={{ minHeight: 44, display: "inline-flex", alignItems: "center", gap: 8 }}>
              {t("I am a teacher: get a free class", "أنا معلّم: أحصل على صف مجاني")}
              <span aria-hidden="true">{ar ? "←" : "→"}</span>
            </a>
          </div>
          <p style={{ marginTop: 18, fontSize: 15, color: C.skyDeep, maxWidth: 520 }}>
            {t("20 minutes, for heads, principals and academic leads. Pilots open for one grade, one subject, one term.",
              "20 دقيقة، لمديري المدارس والقيادات الأكاديمية. تجارب متاحة لصف واحد، ومادة واحدة، وفصل دراسي واحد.")}
          </p>
        </div>
        <Shot eager src={`/product/teacher-week-${ar ? "ar" : "en"}.webp`}
          alt={t("The teacher’s week in Atlas: the plan of actions for one class", "أسبوع المعلّم في أطلس: خطة الإجراءات لصف واحد")} />
      </div>
    </section>
  );
}

export function Audiences() {
  const { ar, t } = useLang();
  const cta = useCta();
  return (
    <section id="schools" className="section">
      <div className="wrap two">
        <div className="card" style={{ background: C.night, color: C.nightText }}>
          <Dalil src={`/kit/dalil-report-${ar ? "ar" : "en"}.svg`} size={120} />
          <Eyebrow color={C.nightMuted}>{t("I lead a school", "أنا أدير مدرسة")}</Eyebrow>
          <H2 style={{ color: "#ffffff", marginBottom: 16 }}>{t("Start with a pilot", "ابدأ بتجربة")}</H2>
          <Bullets color={C.nightText} check={C.nightMuted} items={[
            t("Proof by grade for leadership, with no ranking of teachers", "أدلّة حسب الصف للإدارة، دون ترتيب للمعلّمين"),
            t("Sign-in and class lists from Google Workspace", "تسجيل الدخول وقوائم الصفوف من Google Workspace"),
            t("A data and compliance page for your IT lead", "صفحة للبيانات والامتثال لمسؤول تقنية المعلومات"),
          ]} />
          <div className="cta-row" style={{ marginTop: 24 }}>
            <a className="btn btn-light btn-block-sm" href={DEMO_URL}>{cta.demo}</a>
            <span style={{ color: C.nightMuted, fontSize: 15 }}>{t("One grade, one subject, one term", "صف واحد، مادة واحدة، فصل دراسي واحد")}</span>
          </div>
        </div>
        <div className="card" style={{ background: C.sand, display: "flex", flexDirection: "column" }}>
          <Dalil src={`/kit/dalil-present-${ar ? "ar" : "en"}.svg`} size={120} />
          <Eyebrow color={C.sandDeep}>{t("I am a teacher", "أنا معلّم")}</Eyebrow>
          <h2 style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 26, lineHeight: 1.2, color: C.ink, marginBottom: 12 }}>
            {t("Use Atlas with one class, free", "استخدم أطلس مع صف واحد، مجانًا")}
          </h2>
          <p style={{ color: C.body, marginBottom: 24 }}>
            {t("Every subject. The exercise assistant is included up to a monthly allowance of 15 AI credits. The free plan is called Atlas One.",
              "جميع المواد. مساعد التمارين مشمول في حدود 15 رصيدًا للذكاء الاصطناعي كل شهر. اسم الباقة المجانية Atlas One.")}
          </p>
          <div style={{ marginTop: "auto" }}><a className="btn btn-secondary btn-block-sm" href={cta.signup}>{cta.free}</a></div>
        </div>
      </div>
    </section>
  );
}

export function Loop() {
  const { ar, t } = useLang();
  const cards = [
    { img: "student-question", bg: C.sky, title: t("Check in · 10 minutes", "فحص · 10 دقائق"),
      body: t("Students answer a few questions on a tablet or a phone. No timer, no grade.", "يجيب الطلاب عن بضعة أسئلة على جهاز لوحي أو هاتف. بلا مؤقّت، وبلا درجة."),
      alt: t("A student question with four large answers", "سؤال للطالب مع أربع إجابات كبيرة") },
    { img: "teacher-class", bg: C.sand, title: t("Plan the week", "خطّط للأسبوع"),
      body: t("At most four actions per class: who needs what, with a 12-minute lesson ready to teach.", "أربعة إجراءات على الأكثر لكل صف: من يحتاج إلى ماذا، مع درس جاهز من 12 دقيقة."),
      alt: t("The class seen by the teacher, skill by skill", "الصف كما يراه المعلّم، مهارةً بمهارة") },
    { img: "proof", bg: C.mint, title: t("See the proof", "شاهد الدليل"),
      body: t("A before and after on the same students. Measured is never mixed with estimated.", "ما قبل وما بعد للطلاب أنفسهم. لا يُخلط المقيس بالتقديري أبدًا."),
      alt: t("A proof page with before and after for the same students", "صفحة دليل تعرض ما قبل وما بعد للطلاب أنفسهم") },
  ];
  return (
    <section id="how" className="section" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <Eyebrow>{t("How it works", "كيف يعمل")}</Eyebrow>
        <H2 style={{ marginBottom: 24 }}>{t("One loop, every week, in every class", "حلقة واحدة، كل أسبوع، في كل صف")}</H2>
        <ol className="three">
          {cards.map((c, i) => (
            <li key={c.img} className="card" style={{ background: c.bg, padding: 22 }}>
              <Shot src={`/product/${c.img}-${ar ? "ar" : "en"}.webp`} alt={c.alt} />
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 16, marginBottom: 8 }}>
                <Step n={i + 1} /><h3 style={h3}>{c.title}</h3>
              </div>
              <p style={{ color: C.body }}>{c.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Leadership() {
  const { ar, t } = useLang();
  const cta = useCta();
  return (
    <section style={{ background: C.lilac }}>
      <div className="wrap split section">
        <div>
          <Eyebrow color={C.lilacDeep}>{t("For leadership", "للإدارة")}</Eyebrow>
          <H2 style={{ marginBottom: 18 }}>{t("One page shows where each grade stands", "صفحة واحدة تبيّن وضع كل صف")}</H2>
          <Bullets check={C.lilacDeep} items={[
            t("The skill to work on first, grade by grade", "المهارة التي يُبدأ بها، صفًّا بصف"),
            t("Every loop that was closed, with its proof", "كل حلقة أُغلقت، مع دليلها"),
            t("A report you can print for families and inspectors", "تقرير يمكن طباعته لأولياء الأمور والمفتشين"),
          ]} />
          <a className="btn btn-primary btn-block-sm" style={{ marginTop: 24 }} href={DEMO_URL}>{cta.demo}</a>
        </div>
        <Shot src={`/product/school-overview-${ar ? "ar" : "en"}.webp`}
          alt={t("The school page for leadership, grade by grade", "صفحة المدرسة للإدارة، صفًّا بصف")} />
      </div>
    </section>
  );
}

export function Pilot() {
  const { ar, t } = useLang();
  const cta = useCta();
  const steps = [
    [t("A 20-minute demo", "عرض من 20 دقيقة"), t("We show Atlas on a class like yours and say plainly whether a pilot makes sense.", "نعرض أطلس على صف يشبه صفوفكم ونقول بوضوح إن كانت التجربة مناسبة.")],
    [t("Set-up", "الإعداد"), t("One grade, one subject. Classes come from your directory.", "صف واحد ومادة واحدة. تأتي الصفوف من دليل مدرستكم.")],
    [t("One term", "فصل دراسي واحد"), t("Teachers run the weekly loop. You follow the proof by grade.", "ينفّذ المعلّمون الحلقة الأسبوعية، وتتابعون الأدلّة حسب الصف.")],
    [t("Review", "المراجعة"), t("A printed proof report, and your decision for the next term.", "تقرير أدلّة مطبوع، وقراركم للفصل التالي.")],
  ];
  return (
    <section className="section">
      <div className="wrap">
        <div className="card" style={{ background: C.sky }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20, marginBottom: 24 }}>
            <div>
              <Eyebrow color={C.skyDeep}>{t("For schools", "للمدارس")}</Eyebrow>
              <H2>{t("What a pilot looks like", "كيف تسير التجربة")}</H2>
            </div>
            <span className="side-art-inline"><Dalil src={`/kit/dalil-plan-${ar ? "ar" : "en"}.svg`} size={110} /></span>
          </div>
          <ol className="four">
            {steps.map(([title, body], i) => (
              <li key={title}>
                <Step n={i + 1} />
                <h3 style={{ ...h3, fontSize: 18, marginTop: 12, marginBottom: 6 }}>{title}</h3>
                <p style={{ color: C.body }}>{body}</p>
              </li>
            ))}
          </ol>
          <div className="cta-row" style={{ marginTop: 28 }}>
            <a className="btn btn-primary btn-block-sm" href={DEMO_URL}>{cta.demo}</a>
            <span style={{ color: C.skyDeep, fontSize: 15 }}>{t("Pilots only for now.", "تجارب فقط في الوقت الحالي.")}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

/** « See it before you talk to us » : la visite en images (L4), sans compte. */
export function TourTeaser() {
  const { t } = useLang();
  return (
    <section className="section" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <div className="card" style={{ background: C.surface, border: `1px solid ${C.line}` }}>
          <Eyebrow>{t("See it before you talk to us", "شاهده قبل أن تتحدث إلينا")}</Eyebrow>
          <H2 style={{ marginBottom: 10 }}>{t("One week of Atlas, in six screens", "أسبوع من أطلس، في ست شاشات")}</H2>
          <p style={{ color: C.body, maxWidth: 680 }}>
            {t("Two minutes, no account. A student’s check-in, then the plan a teacher gets and the proof a school gets.",
              "دقيقتان، بلا حساب. فحص الطالب، ثم الخطة التي يحصل عليها المعلّم والدليل الذي تحصل عليه المدرسة.")}
          </p>
          <div className="cta-row" style={{ marginTop: 22 }}>
            <a className="btn btn-primary btn-block-sm" href={TOUR_URL}>{t("Take the tour", "ابدأ الجولة")}</a>
            <a className="btn btn-secondary btn-block-sm" href={`${TOUR_URL}#proof`}>{t("See a sample proof", "شاهد نموذج دليل")}</a>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Teachers() {
  const { t } = useLang();
  const cta = useCta();
  const feats = [
    [t("One class", "صف واحد"), t("Up to 100 students, on any device", "حتى 100 طالب، على أي جهاز")],
    [t("Every subject", "جميع المواد"), t("From KG to Grade 12", "من الروضة إلى الصف الثاني عشر")],
    [t("The exercise assistant", "مساعد التمارين"), t("It drafts, you decide. Included up to 15 AI credits a month", "هو يقترح وأنت تقرّر. مشمول في حدود 15 رصيدًا شهريًا")],
    [t("English and Arabic", "الإنجليزية والعربية"), t("Right to left where it should be", "من اليمين إلى اليسار حيث يجب")],
  ];
  return (
    <section id="teachers" className="section" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <div className="card" style={{ background: C.sand }}>
          <Eyebrow color={C.sandDeep}>{t("For teachers", "للمعلّمين")}</Eyebrow>
          <H2 style={{ marginBottom: 24 }}>{t("Teaching one class? It is free", "تدرّس صفًّا واحدًا؟ إنه مجاني")}</H2>
          <ul className="four">
            {feats.map(([title, body]) => (
              <li key={title}>
                <h3 style={{ ...h3, fontSize: 18, marginBottom: 6 }}>{title}</h3>
                <p style={{ color: C.body }}>{body}</p>
              </li>
            ))}
          </ul>
          <div className="cta-row" style={{ marginTop: 28 }}>
            <a className="btn btn-primary btn-block-sm" href={cta.signup}>{cta.free}</a>
            <span style={{ color: C.sandDeep, fontSize: 15, maxWidth: 520 }}>
              {t("Atlas One is free for individual teachers. No payment card needed. Your students sign in with a printed card: no e-mail address is asked of them.",
                "Atlas One مجاني للمعلّمين الأفراد. بلا بطاقة دفع. يدخل طلابك ببطاقة مطبوعة، دون أن يُطلب منهم أي بريد إلكتروني.")}
            </span>
          </div>
          <p style={{ marginTop: 20, paddingTop: 16, borderTop: `1px solid ${C.line}`, color: C.body, maxWidth: 760 }}>
            {t("Need more than 15 credits in a month? An AI Pass adds 100 credits for AED 55, with no subscription. They stay valid for 12 months. The AI Pass is sold in the United Arab Emirates for now. Everything else in Atlas stays free.",
              "تحتاج إلى أكثر من 15 رصيدًا في الشهر؟ يضيف AI Pass 100 رصيد مقابل 55 درهمًا إماراتيًا، دون اشتراك، وتبقى صالحة 12 شهرًا. يُباع AI Pass في الإمارات العربية المتحدة حاليًا. وكل ما عدا ذلك في أطلس يبقى مجانيًا.")}
          </p>
        </div>
      </div>
    </section>
  );
}

export function Privacy() {
  const { ar, t } = useLang();
  const points = [
    [t("Only what a check-in needs", "ما يحتاجه الفحص فقط"), t("The list is public, on one page", "القائمة منشورة في صفحة واحدة")],
    [t("No student data goes to the AI", "لا تُرسل بيانات الطلاب إلى الذكاء الاصطناعي"), t("The assistant only reads what the teacher sends it", "المساعد يقرأ فقط ما يرسله المعلّم إليه")],
    [t("No ranking, no public scores", "بلا ترتيب، وبلا درجات معلنة"), t("For students, teachers and classes", "للطلاب والمعلّمين والصفوف")],
    [t("Your school is in control", "مدرستكم هي المتحكّمة"), t("Of the assistant, of exports, of erasure", "في المساعد والتصدير والحذف")],
  ];
  return (
    <section id="privacy" className="section" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <div className="card" style={{ background: C.surface, border: `1px solid ${C.line}` }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20, marginBottom: 24 }}>
            <div>
              <Eyebrow>{t("Privacy", "الخصوصية")}</Eyebrow>
              <H2>{t("Student data, handled with care", "بيانات الطلاب، بعناية")}</H2>
            </div>
            <span className="side-art-inline"><Dalil src={`/kit/dalil-shield-${ar ? "ar" : "en"}.svg`} size={110} /></span>
          </div>
          <ul className="four">
            {points.map(([title, body]) => (
              <li key={title}>
                <h3 style={{ ...h3, fontSize: 18, marginBottom: 6 }}>{title}</h3>
                <p style={{ color: C.body }}>{body}</p>
              </li>
            ))}
          </ul>
          <a className="btn btn-secondary btn-block-sm" style={{ marginTop: 24 }} href="/data">{t("See what Atlas collects", "شاهد ما يجمعه أطلس")}</a>
        </div>
      </div>
    </section>
  );
}

const founders = [
  { name: "Nassim Boughazi", photo: "/founders/nassim.jpg", role: "Co-founder · Engineering and go-to-market", roleAr: "شريك مؤسس · الهندسة والدخول إلى السوق",
    linkedin: "https://www.linkedin.com/in/nassimboughazi/" },
  { name: "Yasmine Al Bydeoi", photo: "/founders/yasmine.jpg", role: "Co-founder · Pedagogy and localization", roleAr: "شريكة مؤسسة · التربية والتوطين",
    linkedin: "https://www.linkedin.com/in/yasmine-al-bydeoi-b159ab213/" },
];

export function About() {
  const { en, t } = useLang();
  return (
    <section id="about" className="section" style={{ paddingTop: 0 }}>
      <div className="wrap about">
        <div>
          <Eyebrow>{t("About", "عن أطلس")}</Eyebrow>
          <H2 style={{ marginBottom: 14 }}>{t("Built for the languages schools teach in", "مصمَّم للّغات التي تدرّس بها المدارس")}</H2>
          <p style={{ color: C.body }}>
            {t("Atlas Learning builds a bilingual, Arabic and English mastery platform for K-12 schools across the Gulf. We started from one conviction: schools here deserve to see, and to prove, how much each student is learning.",
              "تبني أطلس للتعلّم منصة إتقان ثنائية اللغة، بالعربية والإنجليزية، لمدارس التعليم العام في الخليج. انطلقنا من قناعة واحدة: مدارس المنطقة تستحق أن ترى، وأن تثبت، مقدار ما يتعلّمه كل طالب.")}
          </p>
        </div>
        <ul style={{ display: "grid", gap: 16, alignContent: "start" }}>
          {founders.map((f) => (
            <li key={f.name} style={{ display: "flex", alignItems: "center", gap: 16, background: C.surface, border: `1px solid ${C.line}`, borderRadius: 20, padding: 16 }}>
              <img src={f.photo} alt="" width={64} height={64} loading="lazy" style={{ width: 64, height: 64, borderRadius: 16, objectFit: "cover", flex: "none" }} />
              <div>
                <a href={f.linkedin} target="_blank" rel="noopener noreferrer" lang="en" style={{ ...h3, fontSize: 18, textDecoration: "none" }}>{f.name}</a>
                <p style={{ color: C.muted, fontSize: 15 }}>{en ? f.role : f.roleAr}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function FinalCta() {
  const { t } = useLang();
  const cta = useCta();
  return (
    <section style={{ background: C.night }}>
      <div className="wrap" style={{ paddingBlock: "clamp(40px, 7vw, 72px)", textAlign: "center" }}>
        <H2 style={{ color: "#ffffff", marginBottom: 24 }}>{t("See Atlas on a class like yours", "شاهد أطلس على صف يشبه صفوفكم")}</H2>
        <div className="cta-row" style={{ justifyContent: "center" }}>
          <a className="btn btn-light btn-block-sm" href={DEMO_URL}>{cta.demo}</a>
          <a href={cta.signup} style={{ color: C.nightText, fontWeight: 600, minHeight: 44, display: "inline-flex", alignItems: "center" }}>
            {t("Teachers: get a free class", "للمعلّمين: احصلوا على صف مجاني")}
          </a>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  const { t } = useLang();
  const legal = [
    ["/data", t("What Atlas collects", "ما يجمعه أطلس")],
    ["/legal/privacy", t("Privacy notice", "إشعار الخصوصية")],
    ["/legal/terms", t("Terms", "الشروط")],
    ["/legal/notice", t("Legal notice", "البيانات القانونية")],
  ];
  return (
    <footer style={{ background: C.night, borderTop: `1px solid ${C.action}`, color: C.nightMuted, fontSize: 15 }}>
      <div className="wrap" style={{ paddingBlock: 24, display: "flex", flexWrap: "wrap", gap: "8px 24px", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontFamily: DISPLAY, fontWeight: 600, color: C.nightText }}>{t("Atlas Learning", "أطلس للتعلّم")}</span>
        <span style={{ display: "flex", flexWrap: "wrap", gap: "4px 20px", alignItems: "center" }}>
          {legal.map(([href, label]) => (
            <a key={href} href={href} style={{ color: C.nightText, minHeight: 44, display: "inline-flex", alignItems: "center" }}>{label}</a>
          ))}
          <a href={`mailto:${CONTACT}`} dir="ltr" style={{ color: C.nightText, minHeight: 44, display: "inline-flex", alignItems: "center" }}>{CONTACT}</a>
        </span>
      </div>
    </footer>
  );
}
