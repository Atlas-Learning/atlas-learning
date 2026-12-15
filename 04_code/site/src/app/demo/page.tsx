"use client";

import { useEffect, useState } from "react";
import Shell from "@/components/Shell";
import { Bullets, Dalil, Eyebrow, H2 } from "@/components/ui";
import { C, CALENDLY_URL, CONTACT, DEMO_MAILTO, DISPLAY, appSignupUrl } from "@/lib/config";
import { useLang } from "@/lib/i18n";

const CALENDLY_ORIGIN = "https://calendly.com";

// Réserver une démo (L3, maquette LandingDemo). Les créneaux sont ceux du Calendly d'Atlas, dans
// un cadre chargé seulement quand le visiteur le demande : rien ne part vers Calendly avant ce geste,
// et le site ne reçoit ni ne garde ce qui y est saisi.
function Booking() {
  const { lang, ar, t } = useLang();
  const [shown, setShown] = useState(false);
  const [booked, setBooked] = useState(false);

  // Calendly prévient la page quand le rendez-vous est pris (message du cadre, origine vérifiée).
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin === CALENDLY_ORIGIN && e.data && e.data.event === "calendly.event_scheduled") setBooked(true);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const src = shown && CALENDLY_URL
    ? `${CALENDLY_URL}${CALENDLY_URL.includes("?") ? "&" : "?"}embed_domain=${encodeURIComponent(window.location.hostname)}&embed_type=Inline&primary_color=1f3f77`
    : "";
  const mail = <a className="link" href={DEMO_MAILTO} dir="ltr">{CONTACT}</a>;

  return (
    <section style={{ background: C.sky }}>
      <div className="wrap split" style={{ paddingBlock: "clamp(32px, 6vw, 64px)", alignItems: "start" }}>
        <div>
          <Dalil src={`/kit/dalil-plan-${ar ? "ar" : "en"}.svg`} size={110} />
          <h1 style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: "clamp(32px, 4.6vw, 44px)", lineHeight: 1.15, color: C.ink, marginTop: 8 }}>
            {t("Book a school demo", "احجز عرضًا لمدرستك")}
          </h1>
          <p style={{ marginTop: 14, fontSize: 19, color: C.body }}>
            {t("Twenty minutes for heads, principals and academic leads. We show Atlas on a class like yours, then say plainly whether a pilot makes sense.",
              "عشرون دقيقة لمديري المدارس والقيادات الأكاديمية. نعرض أطلس على صف يشبه صفوفكم، ثم نقول بوضوح إن كانت التجربة مناسبة.")}
          </p>
          <div style={{ marginTop: 22 }}>
            <Bullets check={C.skyDeep} items={[
              t("A check-in, the plan it produces, and a proof", "فحص، والخطة التي ينتجها، ودليل"),
              t("What a pilot involves: one grade, one subject, one term", "ما تتضمنه التجربة: صف واحد، مادة واحدة، فصل دراسي واحد"),
              t("Your questions on data and sign-in", "أسئلتكم عن البيانات وتسجيل الدخول"),
            ]} />
          </div>
          <p style={{ marginTop: 22, color: C.body }}>
            {t("No time that suits you? Write to ", "لا يوجد موعد يناسبكم؟ اكتبوا إلى ")}{mail}
            {t(" and we will find one together. Teaching one class? ", " وسنجد موعدًا معًا. تدرّس صفًّا واحدًا؟ ")}
            <a className="link" href={appSignupUrl(lang)}>{t("Get a free class instead", "احصل على صف مجاني بدلًا من ذلك")}</a>.
          </p>
        </div>

        <div className="card" style={{ background: C.surface, border: `1px solid ${C.line}`, padding: "clamp(18px, 3vw, 28px)" }}>
          <div role="status" aria-live="polite">
            {booked && (
              <div style={{ background: C.sky, borderRadius: 16, padding: 16, marginBottom: 16 }}>
                <p style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 20, color: C.ink }}>{t("Booked.", "تم الحجز.")}</p>
                <p style={{ color: C.body }}>{t("An invitation is on its way to your inbox.", "الدعوة في طريقها إلى بريدكم.")}</p>
              </div>
            )}
          </div>
          <Eyebrow>{t("Choose a time", "اختر موعدًا")}</Eyebrow>
          {!CALENDLY_URL ? (
            // [À CLARIFIER] lien Calendly non fourni au build (NEXT_PUBLIC_CALENDLY_URL) : e-mail en attendant.
            <>
              <H2 style={{ fontSize: 24, marginBottom: 10 }}>{t("Write to us and we will propose times", "اكتبوا إلينا وسنقترح مواعيد")}</H2>
              <p style={{ color: C.body, marginBottom: 20 }}>
                {t("Tell us your school, your role and the grade you have in mind.", "أخبرونا بمدرستكم ودوركم والصف الذي تفكّرون فيه.")}
              </p>
              <a className="btn btn-primary btn-block-sm" href={DEMO_MAILTO}>{t("Write to Atlas", "اكتبوا إلى أطلس")}</a>
            </>
          ) : !shown ? (
            <>
              <H2 style={{ fontSize: 24, marginBottom: 10 }}>{t("Pick a slot in our calendar", "اختاروا موعدًا من تقويمنا")}</H2>
              <p style={{ color: C.body, marginBottom: 20 }}>
                {t("Times are shown in your time zone. You will be asked for your name, your work e-mail, your school and your role.",
                  "تُعرض المواعيد بحسب منطقتكم الزمنية. سيُطلب منكم الاسم والبريد الإلكتروني للعمل والمدرسة والدور.")}
              </p>
              <button type="button" className="btn btn-primary btn-block-sm" onClick={() => setShown(true)}>
                {t("See available times", "عرض المواعيد المتاحة")}
              </button>
              <p style={{ marginTop: 14, fontSize: 14, color: C.muted }}>
                {t("The calendar is provided by Calendly, which receives what you enter there. It loads only when you press the button.",
                  "التقويم مقدَّم من Calendly، وهو يستلم ما تدخلونه فيه. لا يُحمَّل إلا عند الضغط على الزر.")}
              </p>
            </>
          ) : (
            <iframe src={src} title={t("Atlas demo calendar (Calendly)", "تقويم عروض أطلس (Calendly)")}
              style={{ width: "100%", height: 720, border: 0, borderRadius: 12, display: "block" }} />
          )}
        </div>
      </div>
    </section>
  );
}

export default function DemoPage() {
  return <Shell><Booking /></Shell>;
}
