"use client";

import { ARABIC } from "@/lib/config";
import { useLang } from "@/lib/i18n";
import Eyebrow from "./Eyebrow";
import Reveal from "./Reveal";

const enH2Style = {
  marginTop: 14,
  fontSize: "clamp(22px,2.6vw,30px)",
  lineHeight: 1.2,
  letterSpacing: "-.02em",
  fontWeight: 600,
  color: "#0E353B",
} as const;

const arH3Style = {
  marginTop: 8,
  fontFamily: ARABIC,
  fontSize: "clamp(17px,2vw,21px)",
  lineHeight: 1.4,
  fontWeight: 600,
  color: "#15565E",
} as const;

const cardStyle = {
  marginTop: 20,
  border: "1px solid #E7E2D6",
  borderRadius: 14,
  background: "#FCFBF7",
  padding: 22,
} as const;

const enPStyle = { fontSize: 15, lineHeight: 1.65, color: "#4A483F" } as const;

const arPStyle = {
  fontFamily: ARABIC,
  fontSize: 14,
  lineHeight: 1.85,
  color: "#6E6A5C",
} as const;

export default function ProblemSolution() {
  const { en, ar } = useLang();

  return (
    <section style={{ background: "#FBFAF6", padding: "clamp(64px,9vw,112px) clamp(20px,5vw,48px)" }}>
      <Reveal
        style={{
          maxWidth: 1140,
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))",
          gap: "clamp(24px,4vw,48px)",
        }}
      >
        <div>
          <Eyebrow num="01" en="The problem" ar="التحدي" />
          {en && (
            <h2 style={enH2Style}>
              Grades tell you a student passed. They don&apos;t tell you what they&apos;ve mastered.
            </h2>
          )}
          {ar && (
            <h3 dir="rtl" style={arH3Style}>
              تُظهر الدرجات أن الطالب نجح، لكنها لا تُظهر ما الذي أتقنه فعلاً.
            </h3>
          )}
          <div style={cardStyle}>
            {en && (
              <p style={enPStyle}>
                Across the Gulf, school leaders answer to parents <em>and</em> to regulators like
                KHDA, ADEK and the Ministry of Education for real learning. Yet a term grade hides
                which specific skills each child has actually mastered — so gaps surface too late,
                teachers can&apos;t see them class-wide, and families receive a report card instead
                of a clear picture of where their child stands.
              </p>
            )}
            {ar && (
              <p dir="rtl" style={arPStyle}>
                في مدارس دول الخليج، يقع على عاتق القيادات المدرسية إثبات تحقق تعلّم حقيقي أمام
                أولياء الأمور والجهات المعنية بالتعليم المدرسي، مثل هيئة المعرفة والتنمية البشرية
                (KHDA) ودائرة التعليم والمعرفة (ADEK) ووزارة التربية والتعليم. غير أن درجة نهاية الفصل تُخفي
                المهارات التي أتقنها كل طالب فعلياً — فتظهر الفجوات التعليمية متأخرة، ويصعب على
                المعلمين رصدها على مستوى الصف، ويتسلّم أولياء الأمور بطاقة درجات بدلاً من صورة
                واضحة لمستوى أبنائهم.
              </p>
            )}
          </div>
        </div>

        <div>
          <Eyebrow num="02" en="How Atlas helps" ar="كيف تساعدكم منصة أطلس" />
          {en && <h2 style={enH2Style}>Atlas turns everyday work into a live map of mastery.</h2>}
          {ar && (
            <h3 dir="rtl" style={arH3Style}>
              تحوّل منصة أطلس العمل اليومي إلى خريطة حيّة لمستوى الإتقان.
            </h3>
          )}
          <div style={cardStyle}>
            {en && (
              <p style={enPStyle}>
                Instead of a single grade, every student gets a living map of what they&apos;ve
                mastered, what they&apos;re practicing, and what to focus on next — skill by skill,
                in Arabic and English. Teachers see the whole class at a glance and know exactly
                where to step in, and leaders can show families and regulators evidence of real
                progress.
              </p>
            )}
            {ar && (
              <p dir="rtl" style={arPStyle}>
                بدلاً من درجة واحدة، يحصل كل طالب على مسار تعلّم حيّ يُظهر ما أتقنه، وما يتدرب
                عليه حالياً، وما ينبغي التركيز عليه في الخطوة التالية — مهارةً تلو الأخرى،
                وباللغتين العربية والإنجليزية. يرى المعلمون الصف بأكمله في لمحة واحدة ويعرفون
                بدقة أين يتدخلون، ويقدّم القادة أدلة ملموسة على التقدم لأولياء الأمور والجهات
                المعنية.
              </p>
            )}
          </div>
        </div>
      </Reveal>
    </section>
  );
}
