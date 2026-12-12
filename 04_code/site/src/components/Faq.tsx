"use client";

import { ARABIC, MONO } from "@/lib/config";
import { useLang } from "@/lib/i18n";
import Eyebrow from "./Eyebrow";
import Reveal from "./Reveal";

const faqs = [
  {
    num: "01",
    q: "What is Atlas Learning?",
    qAr: "ما هي منصة أطلس للتعلّم؟",
    a: "Atlas Learning is a bilingual Arabic–English platform for K-12 schools in the GCC that continuously measures each student's mastery, skill by skill, and shows teachers exactly where to focus.",
    aAr: "أطلس للتعلّم منصة ثنائية اللغة (عربية–إنجليزية) لمدارس التعليم المدرسي (K-12) في دول الخليج، تقيس مستوى إتقان كل طالب بشكل مستمر، مهارةً تلو الأخرى، وتوجّه المعلمين إلى مواطن التركيز بدقة.",
  },
  {
    num: "02",
    q: "Which schools is Atlas for?",
    qAr: "لمن صُممت منصة أطلس؟",
    a: "Atlas is built for K-12 schools in the GCC — private and international schools in the UAE and Saudi Arabia, and the education authorities that oversee them, including KHDA, ADEK and the Ministry of Education.",
    aAr: "صُممت أطلس لمراحل التعليم المدرسي (K-12) في دول الخليج — المدارس الخاصة والدولية في الإمارات والسعودية، والجهات المعنية بالتعليم المدرسي المشرفة عليها، ومنها هيئة المعرفة والتنمية البشرية (KHDA) ودائرة التعليم والمعرفة (ADEK) ووزارة التربية والتعليم.",
  },
  {
    num: "03",
    q: "Does Atlas work in Arabic?",
    qAr: "هل تعمل منصة أطلس باللغة العربية؟",
    a: "Yes. Atlas is right-to-left native: the interface, student experience and reporting are bilingual by design, and Arabic learning content is expanding as the platform grows.",
    aAr: "نعم. صُممت أطلس بواجهة عربية أصيلة من اليمين إلى اليسار: الواجهة وتجربة الطالب والتقارير ثنائية اللغة بحكم التصميم، ويتوسع المحتوى التعليمي العربي باستمرار مع نمو المنصة.",
  },
  {
    num: "04",
    q: "How does Atlas measure mastery?",
    qAr: "كيف تقيس منصة أطلس مستوى الإتقان؟",
    a: "Atlas breaks each subject into individual skills and continuously estimates how well a student has mastered each one from their everyday work, rather than from a single end-of-term exam. Every estimate stays under teacher oversight.",
    aAr: "تقسّم المنصة كل مادة دراسية إلى مهارات مفردة، وتقدّر باستمرار مدى إتقان الطالب لكل مهارة من خلال عمله اليومي، بدلاً من الاعتماد على اختبار واحد في نهاية الفصل. ويبقى كل تقدير خاضعاً لإشراف المعلم.",
  },
  {
    num: "05",
    q: "Is Atlas aligned to our curriculum?",
    qAr: "هل تتوافق منصة أطلس مع منهاج مدرستنا؟",
    a: "Atlas maps skills to the curriculum frameworks your school already teaches, so its mastery data lines up with your own scope and sequence and your reporting to regulators.",
    aAr: "تربط أطلس المهارات بالمنهاج المعتمد في مدرستكم ولغة التدريس فيها، لتتوافق بيانات الإتقان مع خطتكم الدراسية ومع تقاريركم للجهات المعنية بالتعليم.",
  },
  {
    num: "06",
    q: "How is student data protected?",
    qAr: "كيف تُحمى بيانات الطلبة؟",
    a: "Student data is handled on a least-access basis and used only to support learning. We are building toward UAE and KSA PDPL alignment and independent security review, and we publish certifications only once they are earned.",
    aAr: "تُعالج بيانات الطلبة وفق مبدأ الحد الأدنى من الصلاحيات، وتُستخدم لدعم التعلم حصراً. ونعمل على التوافق مع قوانين حماية البيانات الشخصية في الإمارات والسعودية وعلى مراجعة أمنية مستقلة، ولا ننشر الشهادات إلا بعد الحصول عليها.",
  },
  {
    num: "07",
    q: "How do we get started?",
    qAr: "كيف نبدأ؟",
    a: "Start with a live demo or a classroom pilot. Reach us directly at contact@atlaslearning.ae — no form required.",
    aAr: "ابدأوا بعرض توضيحي مباشر أو برنامج تجريبي في صفوفكم. تواصلوا معنا مباشرة عبر contact@atlaslearning.ae — من دون أي نماذج.",
  },
];

export default function Faq() {
  const { en, ar } = useLang();

  return (
    <section
      id="faq"
      style={{
        background: "#FBFAF6",
        padding: "clamp(64px,9vw,112px) clamp(20px,5vw,48px)",
        borderTop: "1px solid #E7E2D6",
      }}
    >
      <div style={{ maxWidth: 900, margin: "0 auto" }}>
        <div style={{ maxWidth: 720 }}>
          <Eyebrow num="07" en="Frequently asked" ar="الأسئلة الشائعة" />
          {en && (
            <h2
              style={{
                marginTop: 14,
                fontSize: "clamp(24px,3vw,36px)",
                lineHeight: 1.15,
                letterSpacing: "-.025em",
                fontWeight: 600,
                color: "#0E353B",
              }}
            >
              Questions school leaders ask us.
            </h2>
          )}
          {ar && (
            <h3
              dir="rtl"
              style={{
                marginTop: 8,
                fontFamily: ARABIC,
                fontSize: "clamp(18px,2.2vw,24px)",
                lineHeight: 1.4,
                fontWeight: 600,
                color: "#15565E",
              }}
            >
              أسئلة تطرحها علينا القيادات المدرسية.
            </h3>
          )}
        </div>

        <Reveal style={{ marginTop: 32, display: "flex", flexDirection: "column", gap: 14 }}>
          {faqs.map((f) => (
            <div
              key={f.num}
              style={{
                background: "#FFFFFF",
                border: "1px solid #E7E2D6",
                borderRadius: 14,
                padding: "22px 24px",
              }}
            >
              <div style={{ display: "flex", gap: 12, alignItems: "baseline" }}>
                <span style={{ fontFamily: MONO, fontSize: 12, color: "var(--accent)", flex: "none" }}>
                  {f.num}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {en && (
                    <h3
                      style={{
                        fontSize: "clamp(16px,1.9vw,19px)",
                        fontWeight: 600,
                        letterSpacing: "-.01em",
                        color: "#0E353B",
                      }}
                    >
                      {f.q}
                    </h3>
                  )}
                  {ar && (
                    <div
                      dir="rtl"
                      style={{
                        marginTop: 4,
                        fontFamily: ARABIC,
                        fontSize: 15,
                        fontWeight: 600,
                        color: "#15565E",
                      }}
                    >
                      {f.qAr}
                    </div>
                  )}
                  {en && (
                    <p style={{ marginTop: 12, fontSize: 14, lineHeight: 1.65, color: "#4A483F" }}>
                      {f.a}
                    </p>
                  )}
                  {ar && (
                    <p
                      dir="rtl"
                      style={{
                        marginTop: 8,
                        fontFamily: ARABIC,
                        fontSize: 13.5,
                        lineHeight: 1.8,
                        color: "#6E6A5C",
                      }}
                    >
                      {f.aAr}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
