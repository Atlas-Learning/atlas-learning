"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useConfirm } from "@/components/ConfirmDialog";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, Loading, PageHeader, StatusPill, buttonClass, cx, type StatusTone } from "@/components/ui";
import { ActionMenu, ActionMenuItem, Dialog, INPUT, Inline, LINK, TD, TH } from "@/components/atlas/kit";
import { LoginCard } from "@/components/cards/LoginCard";
import { ConfirmDelete } from "@/components/individual/ConfirmDelete";
import { api, ApiError, reasonOf } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { CardRoster, CardState, CardStudent, StudentCardData } from "@/lib/types";

const iso = (s: string) => `\u2068${s}\u2069`;
// Pas de teal ni d'ambre ici (invariant 9) : l'état d'une carte n'est pas une maîtrise.
const TONE: Record<CardState, StatusTone> = { signed_in: "navy", not_yet: "neutral", blocked: "neutral", expired: "neutral" };

/**
 * B4 · Gérer mes élèves (maquette `b2c/B4GererMesElevesARevoir`) : la liste, l'état de chaque
 * carte, « Show card », « New card » (l'ancienne cesse de marcher), « Remove » (effacement),
 * et, derrière « More », corriger le prénom et exporter les données de l'élève.
 */
export default function StudentsPage() {
  return <AppShell><Students /></AppShell>;
}

function Students() {
  const { t, lang } = useLang();
  const router = useRouter();
  const confirm = useConfirm();
  const [roster, setRoster] = useState<CardRoster | null>(null);
  const [shown, setShown] = useState<StudentCardData | null>(null);
  const [renaming, setRenaming] = useState<CardStudent | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const load = useCallback(() => api.myStudents().then(setRoster), []);
  useEffect(() => {
    load().catch((e) => router.replace(e instanceof ApiError && e.status === 409 ? "/welcome" : "/"));
  }, [load, router]);
  if (!roster) return <Loading label={t("common.loading")} />;

  const show = async (st: CardStudent) => {
    setNote(null);
    try { setShown((await api.studentCards(st.id)).cards[0]); } catch { setNote({ tone: "error", text: t("cards.err") }); }
  };
  const renew = async (st: CardStudent) => {
    if (!(await confirm({ body: fill(t("cards.new.confirm"), { name: iso(st.name) }), confirmLabel: t("cards.new") }))) return;
    try { setShown(await api.newStudentCard(st.id)); await load(); setNote({ tone: "ok", text: fill(t("cards.new.done"), { name: iso(st.name) }) }); }
    catch { setNote({ tone: "error", text: t("cards.err") }); }
  };
  const remove = async (st: CardStudent) => {
    if (!(await confirm({ body: fill(t("cards.remove.confirm"), { name: iso(st.name) }), confirmLabel: t("cards.remove"), danger: true }))) return;
    try { await api.removeStudent(st.id); await load(); setNote({ tone: "ok", text: fill(t("cards.remove.done"), { name: iso(st.name) }) }); }
    catch { setNote({ tone: "error", text: t("cards.err") }); }
  };
  const exportOne = async (st: CardStudent) => {
    try {
      const blob = new Blob([JSON.stringify(await api.exportStudent(st.id), null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `atlas-${st.login_id}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch { setNote({ tone: "error", text: t("cards.err") }); }
  };
  const rename = async () => {
    if (!renaming) return;
    setBusy(true); setDialogError(null);
    try { await api.renameStudent(renaming.id, name); await load(); setRenaming(null); }
    catch (e) { setDialogError(t(reasonOf(e) === "duplicate" ? "cards.rename.err.duplicate" : "cards.rename.err.family")); }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow={<bdi>{roster.group.name}</bdi>}
        title={t("cards.title")}
        guide="hello"
        actions={roster.count > 0 && (
          <>
            <Link href="/teacher/students/cards" className={buttonClass("secondary")}>{t("cards.reprint")}</Link>
            <Link href="/teacher/students/add" className={buttonClass("primary")}>{t("cards.add.cta")}</Link>
          </>
        )}
      />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="w-full max-w-[360px]">
          <p className="num font-semibold text-ink">{fill(t("cards.count.students"), { n: roster.count, cap: roster.cap })}</p>
          <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-unmeasured">
            <div className="h-full rounded-full bg-action" style={{ width: `${Math.min(100, (100 * roster.count) / roster.cap)}%` }} />
          </div>
        </div>
        <p className="text-ink-muted">{t("cards.firstnames")}</p>
      </div>
      {note && <Inline tone={note.tone}>{note.text}</Inline>}

      {roster.count === 0 ? (
        <EmptyState title={t("cards.empty.title")} body={t("cards.empty.body")}
          action={<Link href="/teacher/students/add" className={buttonClass("primary")}>{t("cards.add.cta")}</Link>} />
      ) : (
        <section className="overflow-x-auto rounded-3xl border border-line bg-surface px-5 py-2">
          <table className="w-full">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={TH}>{t("cards.col.student")}</th>
                <th scope="col" className={TH}>{t("cards.col.id")}</th>
                <th scope="col" className={TH}>{t("cards.col.card")}</th>
                <th scope="col" className={cx(TH, "!pe-0")}><span className="sr-only">{t("cards.col.actions")}</span></th>
              </tr>
            </thead>
            <tbody>
              {roster.students.map((st) => (
                <tr key={st.id} className="border-b border-line last:border-0">
                  <th scope="row" className={cx(TD, "text-start font-semibold")}><bdi>{st.name}</bdi></th>
                  <td className={cx(TD, "num font-display font-semibold tracking-wide")}><bdi dir="ltr">{st.login_id}</bdi></td>
                  <td className={TD}><StatusPill tone={TONE[st.state]}>{t(`cards.state.${st.state}`)}</StatusPill></td>
                  <td className="py-2">
                    <div className="flex flex-wrap items-center justify-end gap-x-4">
                      <button type="button" className={LINK} onClick={() => show(st)}>{t("cards.show")}</button>
                      <button type="button" className={LINK} onClick={() => renew(st)}>{t("cards.new")}</button>
                      <ActionMenu label={t("cards.more")}>
                        <ActionMenuItem onClick={() => { setRenaming(st); setName(st.name); setDialogError(null); }}>{t("cards.rename")}</ActionMenuItem>
                        <ActionMenuItem onClick={() => exportOne(st)}>{t("cards.export")}</ActionMenuItem>
                        <ActionMenuItem onClick={() => remove(st)}>{t("cards.remove")}</ActionMenuItem>
                      </ActionMenu>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <p className="text-sm text-ink-muted">{t("cards.new.note")}</p>
      {roster.count > 0 && (
        <section className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-3xl border border-line bg-surface px-5 py-4">
          <div className="min-w-[240px] flex-1">
            <h2 className="font-display text-lg font-bold text-ink">{t("cards.year.title")}</h2>
            <p className="text-ink-muted">{t("cards.year.body")}</p>
          </div>
          <Button variant="danger" onClick={() => { setClearing(true); setDialogError(null); }}>{t("cards.year.cta")}</Button>
        </section>
      )}
      {clearing && (
        <ConfirmDelete title={t("cards.year.confirm")} lead={t("cards.year.lead")} cta={t("cards.year.cta")} busy={busy} error={dialogError}
          points={[fill(t("cards.year.p1"), { n: roster.count }), t("cards.year.p2")]} note={t("cards.year.kept")}
          onCancel={() => setClearing(false)}
          onConfirm={async (word) => {
            setBusy(true); setDialogError(null);
            try { const r = await api.clearStudents(word); await load(); setClearing(false); setNote({ tone: "ok", text: fill(t("cards.year.done"), { n: r.removed }) }); }
            catch { setDialogError(t("cards.err")); }
            setBusy(false);
          }} />
      )}

      {shown && (
        <Dialog title={fill(t("cards.show.title"), { name: iso(shown.name) })} onClose={() => setShown(null)}
          confirmLabel={t("cards.show.close")} onConfirm={() => setShown(null)}>
          <div className="mx-auto w-full max-w-[340px]"><LoginCard card={shown} group={roster.group.name} lang={lang} /></div>
          <p className="text-sm text-ink-muted">{t("cards.show.note")}</p>
        </Dialog>
      )}
      {renaming && (
        <Dialog title={t("cards.rename")} onClose={() => setRenaming(null)} confirmLabel={t("cards.rename.save")} onConfirm={rename}
          confirmDisabled={!name.trim() || name.trim() === renaming.name} busy={busy} error={dialogError}>
          <label className="flex flex-col gap-1.5 font-semibold text-ink">
            {t("cards.rename.label")}
            <input className={cx(INPUT, "font-normal")} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            <span className="text-sm font-normal text-ink-muted">{t("cards.rename.help")}</span>
          </label>
        </Dialog>
      )}
    </div>
  );
}
