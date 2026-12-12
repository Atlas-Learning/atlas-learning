"use client";

import { ARABIC, MONO, SHOW_GRID } from "@/lib/config";
import { useLang } from "@/lib/i18n";
import Eyebrow from "./Eyebrow";
import Reveal from "./Reveal";

const cards = [
  {
    titleEn: "Data protection",
    titleAr: "حماية البيانات",
    bodyEn:
      "Student data is handled on a least-access basis, with each user seeing only their legitimate scope. Regional data-residency options for the UAE and KSA are on our roadmap.",
    bodyAr:
      "تُعالج بيانات الطلبة وفق مبدأ الحد الأدنى من الصلاحيات، بحيث لا يطّلع كل مستخدم إلا على نطاقه المشروع. وتشمل خطتنا خيارات استضافة البيانات محلياً في الإمارات والسعودية.",
  },
  {
    titleEn: "Student safety by design",
    titleAr: "سلامة الطلاب بحكم التصميم",
    bodyEn:
      "Children's data drives learning support, never advertising. AI recommendations stay under educator oversight — teachers can review and adjust what reaches a student.",
    bodyAr:
      "تُستخدم بيانات الطلبة لدعم التعلم حصراً، ولا تُستخدم للإعلانات أبداً. وتبقى توصيات الذكاء الاصطناعي تحت إشراف المعلمين — فبإمكانهم مراجعة ما يصل إلى الطالب وتعديله.",
  },
  {
    titleEn: "Compliance roadmap",
    titleAr: "خارطة طريق الامتثال",
    bodyEn:
      "We're building toward UAE PDPL and KSA PDPL alignment and independent security review. We don't claim certifications we haven't earned — we'll publish them here as we complete them.",
    bodyAr:
      "نعمل على التوافق مع قانون حماية البيانات الشخصية في كل من الإمارات والسعودية، وعلى مراجعة أمنية مستقلة. لا ندّعي شهادات لم نحصل عليها — وسننشرها هنا فور اعتمادها.",
  },
];

export default function Trust() {
  const { en, ar, t } = useLang();

  return (
    <section
      id="trust"
      style={{
        position: "relative",
        background: "#0E353B",
        color: "#F3EFE6",
        padding: "clamp(64px,9vw,116px) clamp(20px,5vw,48px)",
        overflow: "hidden",
      }}
    >
      {SHOW_GRID && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,.05) 1px, transparent 1px)",
            backgroundSize: "46px 46px",
            WebkitMaskImage: "radial-gradient(120% 90% at 20% 30%, #000, transparent 72%)",
            maskImage: "radial-gradient(120% 90% at 20% 30%, #000, transparent 72%)",
            pointerEvents: "none",
          }}
        />
      )}
      <div style={{ position: "relative", maxWidth: 1140, margin: "0 auto" }}>
        <div style={{ maxWidth: 720 }}>
          <Eyebrow
            num="05"
            en="Trust & data privacy"
            ar="الثقة وخصوصية البيانات"
            color="rgba(243,239,230,.6)"
          />
          {en && (
            <h2
              style={{
                marginTop: 14,
                fontSize: "clamp(24px,3vw,36px)",
                lineHeight: 1.15,
                letterSpacing: "-.025em",
                fontWeight: 600,
                color: "#F3EFE6",
              }}
            >
              Student data, handled responsibly.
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
                color: "#E0B45C",
              }}
            >
              بيانات الطلبة في أيدٍ أمينة.
            </h3>
          )}
          {en && (
            <p
              style={{
                marginTop: 14,
                fontSize: 15,
                lineHeight: 1.6,
                color: "rgba(243,239,230,.72)",
                maxWidth: 560,
              }}
            >
              We treat student privacy and safety as a procurement requirement, not an afterthought.
              Our commitments are being formalized as the platform matures.
            </p>
          )}
          {ar && (
            <p
              dir="rtl"
              style={{
                marginTop: 12,
                fontFamily: ARABIC,
                fontSize: 14,
                lineHeight: 1.85,
                color: "rgba(243,239,230,.65)",
                maxWidth: 560,
              }}
            >
              نتعامل مع خصوصية الطلبة وسلامتهم كمتطلب أساسي من متطلبات اعتماد أي منصة تعليمية، لا
              كفكرة لاحقة. ونعمل على توثيق التزاماتنا رسمياً مع نضج المنصة.
            </p>
          )}
        </div>

        <Reveal
          style={{
            marginTop: 32,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 18,
          }}
        >
          {cards.map((c) => (
            <div
              key={c.titleEn}
              style={{
                background: "rgba(255,255,255,.05)",
                border: "1px solid rgba(255,255,255,.14)",
                borderRadius: 14,
                padding: 22,
              }}
            >
              {en && <div style={{ fontSize: 15.5, fontWeight: 600, color: "#F3EFE6" }}>{c.titleEn}</div>}
              {ar && (
                <div
                  dir="rtl"
                  style={{ fontFamily: ARABIC, fontSize: 15.5, fontWeight: 600, color: "#F3EFE6" }}
                >
                  {c.titleAr}
                </div>
              )}
              {en && (
                <p
                  style={{
                    marginTop: 11,
                    fontSize: 13.5,
                    lineHeight: 1.6,
                    color: "rgba(243,239,230,.72)",
                  }}
                >
                  {c.bodyEn}
                </p>
              )}
              {ar && (
                <p
                  dir="rtl"
                  style={{
                    marginTop: 8,
                    fontFamily: ARABIC,
                    fontSize: 13,
                    lineHeight: 1.75,
                    color: "rgba(243,239,230,.55)",
                  }}
                >
                  {c.bodyAr}
                </p>
              )}
            </div>
          ))}
        </Reveal>

        <div
          dir={ar ? "rtl" : undefined}
          style={{
            marginTop: 20,
            display: "inline-flex",
            alignItems: "center",
            gap: 9,
            ...(ar
              ? { fontFamily: ARABIC, fontSize: 12, lineHeight: 1.7 }
              : {
                  fontFamily: MONO,
                  fontSize: 10.5,
                  letterSpacing: ".6px",
                  textTransform: "uppercase" as const,
                }),
            color: "rgba(224,180,92,.9)",
            background: "rgba(224,180,92,.1)",
            border: "1px solid rgba(224,180,92,.28)",
            padding: "6px 11px",
            borderRadius: 8,
          }}
        >
          {t(
            "We publish security and compliance certifications here only once they are independently verified — never before. UAE / KSA PDPL, FERPA and COPPA-equivalent commitments are in progress.",
            "ننشر شهادات الأمن والامتثال هنا بعد التحقق المستقل منها فقط — لا قبل ذلك أبداً. والتزاماتنا بما يعادل قوانين حماية البيانات الشخصية في الإمارات والسعودية ومعياري FERPA وCOPPA قيد الإنجاز."
          )}
        </div>
      </div>
    </section>
  );
}
