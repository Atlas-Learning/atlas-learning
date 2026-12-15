"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Dalil } from "@/components/ds/Dalil";
import { Button, KitArtImage, Spinner, StatusPill, buttonClass, cx } from "@/components/ui";
import { api, type MyHomework as MyHomeworkRow } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill } from "@/lib/i18n";
import type { MySequence, Trajectory } from "@/lib/types";
import type { StudentAge } from "./age";
import { BIG, HomeBar, PILL, StudentFrame, familyOf } from "./StudentShell";
import { TileLegend, TileMap } from "./TileMap";

/**
 * Accueil de l'élève (écran 22, maquettes EleveAccueil, EleveAccueilMobile, EleveRienAFaire,
 * EleveAccueilDevoirsFaits, EleveAccueilRelance) : bonjour, reprise d'une séance en pause, ce qui
 * vient de l'enseignant (évaluations, devoirs), rejoindre un check-in, entraînement libre ; à côté,
 * la carte en tuiles de la matière. Un seul bouton plein : « reprendre » s'il y a une pause, sinon
 * « rejoindre le check-in ».
 */
export function StudentHome({ paused, busy, age = "middle", notice, onResume, onBegin, onStartHomework }: {
  paused: boolean; busy: boolean; age?: StudentAge;
  /** Ce que l'entraînement libre n'a pas pu faire (U2 : aucune question Atlas en mesure dans la matière). */
  notice?: string | null;
  onResume: () => void; onBegin: (subject?: string) => void; onStartHomework: (row: MyHomeworkRow) => void;
}) {
  const me = useMe();
  const { t, lang } = useLang();
  const studentId = me?.own_student_id;
  const [subject, setSubject] = useState<string | undefined>(undefined);
  const [traj, setTraj] = useState<Trajectory | null>(null);
  const [homework, setHomework] = useState<MyHomeworkRow[] | null>(null);
  const [sequences, setSequences] = useState<MySequence[] | null>(null);

  useEffect(() => {
    if (!studentId) return;
    let stale = false;
    api.studentTrajectory(studentId, subject).then((r) => { if (!stale) setTraj(r); }).catch(() => undefined);
    return () => { stale = true; };
  }, [studentId, subject]);
  useEffect(() => {
    api.myHomework().then((r) => setHomework(r.homework)).catch(() => setHomework([]));
    api.mySequences().then((r) => setSequences(r.sequences)).catch(() => setSequences([]));
  }, []);

  // K4 : pour un élève à carte, le check-in ouvert de sa classe s'affiche seul, sans code de séance.
  const card = !!me?.own_card;
  const [openCi, setOpenCi] = useState<{ id: string }[]>([]);
  const [entering, setEntering] = useState(false);
  useEffect(() => {
    if (!card) return;
    const load = () => api.openCheckins().then((r) => setOpenCi(r.checkins)).catch(() => undefined);
    load();
    const id = window.setInterval(load, 8000);
    return () => window.clearInterval(id);
  }, [card]);
  const enterCheckin = async () => {
    if (!openCi[0] || entering) return;
    setEntering(true);
    try {
      const r = await api.enterCheckin(openCi[0].id, lang);
      window.location.assign(`/student?session=${r.session_id}`);
    } catch { setEntering(false); setOpenCi([]); }
  };

  const code = subject ?? traj?.subject;
  const subjectName = (() => {
    const s = traj?.subjects?.find((x) => x.code === code);
    return s ? (lang === "ar" ? s.name_ar : s.name_en) : "";
  })();
  const openHw = (homework ?? []).filter((r) => r.status !== "done");
  const doneHw = (homework ?? []).filter((r) => r.status === "done");
  const openSeq = (sequences ?? []).filter((r) => r.status !== "done");
  const loaded = homework !== null && sequences !== null;
  const nothing = loaded && openHw.length === 0 && openSeq.length === 0;
  const young = age === "young";
  const hasMap = !!traj && (traj.mastered.length > 0 || traj.closing_gaps.length > 0 || !!traj.next_step || (traj.n_mastered_estimated ?? 0) > 0);

  const tilesPill = traj ? (
    <span className={PILL} aria-label={fill(t("stu.tiles.aria"), { n: traj.n_mastered })}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/kit/V01/svg/tiles/light/unlocked.svg" alt="" width={26} height={26} />
      <span className="num">{fill(t("stu.tiles"), { n: traj.n_mastered })}</span>
    </span>
  ) : null;

  return (
    <StudentFrame family={familyOf(code)}>
      <HomeBar subject={code} subjects={traj?.subjects} onPickSubject={setSubject}
        extra={tilesPill && <span className="hidden sm:block">{tilesPill}</span>} />
      <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-3.5 px-4 pb-6 pt-1 md:flex-row md:gap-6 md:px-7 md:pb-7">
        <div className="flex flex-col gap-3.5 max-md:contents md:w-[330px] md:flex-none">
          <div className="order-1">
            {young && <Dalil pose="hello" age="young" size={150} className="max-md:hidden" />}
            {/* retours test 2 : l'élève voit son prénom */}
            <h1 className={cx("font-display font-bold", young ? "text-[40px] leading-[46px]" : "text-[28px] leading-[34px] md:text-4xl md:leading-[42px]")}>
              {me?.display_name ? fill(t("student.hello"), { name: me.display_name }) : t("session.start")}
            </h1>
          </div>

          {paused && (
            <section className="order-3 flex flex-col gap-1 rounded-3xl border-2 border-progress/50 bg-progress-tint px-5 pb-[22px] pt-[18px]">
              <h2 className="font-display text-sm font-semibold text-progress-text">{t("stu.resume.eyebrow")}</h2>
              <p className="mb-2 font-display text-xl font-semibold leading-[26px]">{t("session.resume.title")}</p>
              <Button className={cx(BIG, "!px-4 whitespace-nowrap")} disabled={busy} onClick={onResume}>{busy ? <Spinner className="text-white" /> : t("session.resume")}</Button>
            </section>
          )}

          {(openSeq.length > 0 || openHw.length > 0) && (
            <section className="order-3 rounded-3xl bg-surface px-5 pb-2 pt-3.5">
              <h2 className="pb-2 font-display text-sm font-semibold text-ink-muted">{t("seq.student.title")}</h2>
              <ul>
                {/* Phase I (I4) : évaluations de l'enseignant (ses questions, dans son ordre). Hors mesure. */}
                {openSeq.map((r) => (
                  <li key={r.id} className="flex min-h-[56px] flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 border-t border-line py-2">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="font-display font-semibold" dir="auto">{r.title}</p>
                      <p className="text-sm text-ink-muted">
                        {[t("stu.seq.kind"), fill(t("seq.questions"), { n: r.n_items }), r.due_on ? fill(t("seq.due"), { d: formatDate(r.due_on, lang) }) : null,
                          r.status === "in_progress" ? fill(t("hw.mine.progress"), { a: r.n_answered, n: r.n_items }) : null].filter(Boolean).join(" · ")}
                      </p>
                      {r.note && <p className="mt-1 text-[15px]" dir="auto">{r.note}</p>}
                    </div>
                    <Link href={`/student/assessment/${r.id}`} className={buttonClass("secondary", undefined, "sm")}>
                      {r.status === "in_progress" ? t("seq.student.continue") : t("seq.student.start")}
                    </Link>
                  </li>
                ))}
                {/* F3 · devoirs maison ouverts, à commencer ou reprendre, sans code. */}
                {openHw.map((r) => (
                  <li key={r.id} className="flex min-h-[56px] flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 border-t border-line py-2">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="font-display font-semibold">{r.competencies.map((c) => (lang === "ar" ? c.label_ar : c.label_en)).join(" · ")}</p>
                      <p className="text-sm text-ink-muted">
                        {[t("hw.title"), fill(t("hw.due"), { d: formatDate(r.due_on, lang) }), fill(t("hw.questions"), { n: r.n_questions }),
                          r.status === "in_progress" ? fill(t("hw.mine.progress"), { a: r.answered, n: r.n_questions }) : null].filter(Boolean).join(" · ")}
                      </p>
                      {r.note && <p className="mt-1 text-[15px]" dir="auto">{r.note}</p>}
                      {r.reminded && <StatusPill tone="amber" className="mt-1.5">{t("hw.mine.reminded")}</StatusPill>}
                    </div>
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => onStartHomework(r)}>
                      {r.status === "in_progress" ? t("hw.mine.continue") : t("hw.mine.start")}
                    </Button>
                  </li>
                ))}
              </ul>
              {doneHw.length > 0 && <p className="border-t border-line py-2.5 text-sm text-ink-muted">{t("hw.title")} · {fill(t("hw.mine.done"), { n: doneHw.length })}</p>}
            </section>
          )}

          {nothing && !paused && !(card && openCi.length > 0) && (
            // Rien à faire (maquette EleveRienAFaire) : l'illustration « à jour », une phrase ; les deux
            // entrées restent dessous.
            <section className="order-3 flex items-center gap-3 rounded-3xl bg-surface px-4 py-3.5">
              <KitArtImage art="upToDate" className="!h-[88px] !w-[88px] flex-none" />
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold">{t("stu.nothing.title")}</h2>
                <p className="text-sm text-ink-muted">{doneHw.length > 0 ? t("hw.mine.alldone") : me?.own_measurable === false ? t("stu.nothing.body.nomeasure") : t("stu.nothing.body")}</p>
              </div>
            </section>
          )}

          {/* U2 : pas une panne, une explication, juste au-dessus des deux entrées */}
          {notice && <p className="order-4 rounded-3xl bg-surface px-5 py-3.5 text-[15px] text-ink" role="status">{notice}</p>}
          {/* retours test 5 : les deux entrées l'une sous l'autre, pour tous les âges et les deux langues */}
          <div className="order-4 flex flex-col gap-3 pb-[5px]">
            {card ? (
              openCi.length > 0 ? (
                <Button className={cx("min-h-[52px] w-full whitespace-nowrap px-3 text-[15px] font-bold", young && "min-h-[68px] text-xl")} disabled={entering} onClick={enterCheckin}>
                  {t("enter.checkin.start")}
                </Button>
              ) : <p className="rounded-2xl bg-surface px-4 py-3 text-center text-[15px] text-ink-muted" role="status">{t("enter.checkin.none")}</p>
            ) : (
              <Link href="/student/join" className={cx(buttonClass(paused ? "secondary" : "primary"), "min-h-[52px] w-full whitespace-nowrap px-3 text-[15px] font-bold", young && "min-h-[68px] text-xl")}>
                {t("join.cta")}
              </Link>
            )}
            <Button variant="secondary" className={cx("min-h-[52px] w-full whitespace-nowrap px-3 text-[15px] font-bold", young && "min-h-[68px] text-xl")} disabled={busy || me?.own_measurable === false} title={me?.own_measurable === false ? t("session.nomeasure") : undefined} onClick={() => onBegin(code)}>
              {busy && !paused ? <Spinner /> : t("stu.practice")}
            </Button>
          </div>
        </div>

        <section className="order-2 flex min-h-[300px] flex-col rounded-[32px] bg-surface px-4 pb-5 pt-4 md:min-h-0 md:flex-1 md:px-7 md:pb-6 md:pt-[22px]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold md:text-xl">{subjectName ? fill(t("stu.map.title"), { subject: subjectName }) : ""}</h2>
            {tilesPill && <span className="sm:hidden [&>span]:min-h-0 [&>span]:bg-transparent [&>span]:px-0">{tilesPill}</span>}
          </div>
          {traj && (hasMap ? (
            <>
              <div className="relative min-h-[230px] flex-1"><TileMap trajectory={traj} age={age} className="absolute inset-0" /></div>
              <TileLegend className="pt-3" />
            </>
          ) : (
            <p className="m-auto max-w-xs py-8 text-center text-ink-muted">{t(me?.own_measurable === false ? "stu.map.empty.nomeasure" : "stu.map.empty")}</p>
          ))}
        </section>
      </div>
    </StudentFrame>
  );
}
