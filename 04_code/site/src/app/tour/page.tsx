"use client";

import Shell from "@/components/Shell";
import { Eyebrow, H2, Shot, Step } from "@/components/ui";
import { C, DEMO_URL, DISPLAY, appSignupUrl } from "@/lib/config";
import { useLang } from "@/lib/i18n";

// Visite en images (L4) : à la place de l'essai sans compte de la maquette, qui demanderait une
// séance publique dans l'app. Six écrans de l'app, sur données de démonstration (`make site-shots`).
function Tour() {
  const { lang, ar, t } = useLang();
  const steps = [
    { id: "check-in", img: "student-question", who: t("Student", "الطالب"), tint: C.sky, narrow: false,
      title: t("A check-in is a few questions", "الفحص بضعة أسئلة"),
      body: t("One question at a time, with large answers. No timer and no grade. Questions get easier or harder to fit each student.",
        "سؤال واحد في كل مرة، بإجابات كبيرة. بلا مؤقّت وبلا درجة. تصبح الأسئلة أسهل أو أصعب لتناسب كل طالب."),
      alt: t("A student question with four large answers", "سؤال للطالب مع أربع إجابات كبيرة") },
    { id: "plan", img: "teacher-week", who: t("Teacher", "المعلّم"), tint: C.sand, narrow: false,
      title: t("The week starts with a plan", "يبدأ الأسبوع بخطة"),
      body: t("At most four actions for the class: which skill, which students, and a lesson ready to teach when there is one.",
        "أربعة إجراءات على الأكثر للصف: أي مهارة، وأي طلاب، ودرس جاهز للتدريس متى وُجد."),
      alt: t("The teacher’s week: the plan of actions for one class", "أسبوع المعلّم: خطة الإجراءات لصف واحد") },
    { id: "class", img: "teacher-class", who: t("Teacher", "المعلّم"), tint: C.sand, narrow: false,
      title: t("The class, skill by skill", "الصف، مهارةً بمهارة"),
      body: t("Priorities first, then the map of skills and each student. What is estimated is shown as estimated, never as measured.",
        "الأولويات أولًا، ثم خريطة المهارات وكل طالب. ما هو تقديري يُعرض على أنه تقديري، لا على أنه مقيس."),
      alt: t("The class seen by the teacher, skill by skill", "الصف كما يراه المعلّم، مهارةً بمهارة") },
    { id: "proof", img: "proof", who: t("Teacher", "المعلّم"), tint: C.mint, narrow: false,
      title: t("The proof, on the same students", "الدليل، للطلاب أنفسهم"),
      body: t("After the lesson, a short re-check. Before and after sit side by side for each student: unlocked, unchanged, or not measured again yet.",
        "بعد الدرس، فحص قصير آخر. يظهر ما قبل وما بعد جنبًا إلى جنب لكل طالب: فُتح، أو بلا تغيير، أو لم يُعَد قياسه بعد."),
      alt: t("A proof page with before and after for the same students", "صفحة دليل تعرض ما قبل وما بعد للطلاب أنفسهم") },
    { id: "school", img: "school-overview", who: t("Leadership", "الإدارة"), tint: C.lilac, narrow: false,
      title: t("One page for the school", "صفحة واحدة للمدرسة"),
      body: t("The skill to strengthen first in each grade, counted on the students who were measured. There is no ranking of teachers.",
        "المهارة التي يُستحسن تعزيزها أولًا في كل صف، محسوبة على الطلاب الذين جرى قياسهم. لا يوجد ترتيب للمعلّمين."),
      alt: t("The school page for leadership, grade by grade", "صفحة المدرسة للإدارة، صفًّا بصف") },
    { id: "family", img: "parent", who: t("Family", "الأسرة"), tint: C.sky, narrow: true,
      title: t("A message families can read", "رسالة يفهمها أولياء الأمور"),
      body: t("Once a month, if the school chooses to send it: what their child is working on now, and five minutes to try together at home. No grades, no comparisons.",
        "مرة في الشهر، إذا اختارت المدرسة إرسالها: ما يعمل عليه الطفل الآن، وخمس دقائق للتجربة معًا في البيت. بلا درجات وبلا مقارنات."),
      alt: t("The monthly update a parent reads on a phone", "التحديث الشهري الذي يقرؤه وليّ الأمر على الهاتف") },
  ];
  return (
    <>
      <section style={{ background: C.sky }}>
        <div className="wrap" style={{ paddingBlock: "clamp(32px, 6vw, 56px)", maxWidth: 1000 }}>
          <Eyebrow color={C.skyDeep}>{t("See it before you talk to us", "شاهده قبل أن تتحدث إلينا")}</Eyebrow>
          <h1 style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: "clamp(32px, 4.6vw, 44px)", lineHeight: 1.15, color: C.ink }}>
            {t("One week of Atlas, in six screens", "أسبوع من أطلس، في ست شاشات")}
          </h1>
          <p style={{ marginTop: 14, fontSize: 19, color: C.body, maxWidth: 680 }}>
            {t("No account needed. These are screens of the Atlas app, in the language of this page, filled with demonstration data: no real student appears.",
              "بلا حساب. هذه شاشات من تطبيق أطلس، بلغة هذه الصفحة، وببيانات تجريبية: لا يظهر فيها أي طالب حقيقي.")}
          </p>
        </div>
      </section>
      <section className="section">
        <ol className="wrap" style={{ maxWidth: 1000, display: "grid", gap: "clamp(28px, 5vw, 48px)" }}>
          {steps.map((s, i) => (
            <li key={s.id} id={s.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                <Step n={i + 1} /><Eyebrow>{s.who}</Eyebrow>
              </div>
              <H2 style={{ fontSize: "clamp(22px, 3vw, 28px)", marginBottom: 8 }}>{s.title}</H2>
              <p style={{ color: C.body, maxWidth: 680, marginBottom: 18 }}>{s.body}</p>
              <div className="card" style={{ background: s.tint, padding: "clamp(12px, 3vw, 28px)" }}>
                <div style={{ maxWidth: s.narrow ? 340 : undefined, marginInline: "auto" }}>
                  <Shot zoom src={`/product/${s.img}-${ar ? "ar" : "en"}.webp`} alt={s.alt} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section style={{ background: C.night }}>
        <div className="wrap" style={{ paddingBlock: "clamp(36px, 6vw, 64px)", textAlign: "center" }}>
          <H2 style={{ color: "#ffffff", marginBottom: 24 }}>{t("See Atlas on a class like yours", "شاهد أطلس على صف يشبه صفوفكم")}</H2>
          <div className="cta-row" style={{ justifyContent: "center" }}>
            <a className="btn btn-light btn-block-sm" href={DEMO_URL}>{t("Book a school demo", "احجز عرضًا لمدرستك")}</a>
            <a href={appSignupUrl(lang)} style={{ color: C.nightText, fontWeight: 600, minHeight: 44, display: "inline-flex", alignItems: "center" }}>
              {t("Teachers: get a free class", "للمعلّمين: احصلوا على صف مجاني")}
            </a>
          </div>
        </div>
      </section>
    </>
  );
}

export default function TourPage() {
  return <Shell><Tour /></Shell>;
}
