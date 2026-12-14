"use client";

import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button, Card, Legend, MasteryPill, PageHeader, StatusPill, Tabs, Toggle, cx } from "@/components/ui";
import { HexTile } from "@/components/ds/HexTile";
import { ICON_NAMES, Icon } from "@/components/ds/Icon";
import { FAMILY_CLASS, SUBJECT_STYLE, kitAsset, type SubjectFamily } from "@/components/ds/subjects";
import { KitLottie } from "@/components/ds/KitLottie";
import { SoundControl } from "@/components/ds/SoundControl";
import { sound, type Cue } from "@/lib/sound";
import type { DictKey } from "@/lib/i18n";

// Page de référence interne du design system (aucune donnée, aucun appel d'API) :
// ce qui est affiché ici est ce que les écrans peuvent utiliser. docs/refonte/15-design-system.md.

const SEMANTIC: { cls: string; key: DictKey; token: string }[] = [
  { cls: "bg-action", key: "ds.color.action", token: "action" },
  { cls: "bg-mastered", key: "ds.color.mastered", token: "mastered" },
  { cls: "bg-progress", key: "ds.color.progress", token: "progress" },
  { cls: "bg-unmeasured", key: "ds.color.unmeasured", token: "unmeasured" },
  { cls: "hatch-sand", key: "ds.color.estimated", token: "hatch" },
  { cls: "bg-ground ring-1 ring-inset ring-line", key: "ds.color.ground", token: "ground" },
  { cls: "bg-ink", key: "ds.color.ink", token: "ink" },
  { cls: "bg-danger", key: "ds.color.danger", token: "danger" },
];

const FAMILIES: SubjectFamily[] = ["sky", "lilac", "rose", "lime", "coral"];

const TYPE: { cls: string; name: string }[] = [
  { cls: "text-display", name: "display" },
  { cls: "text-title", name: "title" },
  { cls: "text-heading", name: "heading" },
  { cls: "text-subheading", name: "subheading" },
  { cls: "text-body-large", name: "body-large" },
  { cls: "text-body", name: "body" },
  { cls: "text-small", name: "small" },
  { cls: "text-caption", name: "caption" },
  { cls: "font-display text-play-display", name: "play-display" },
  { cls: "font-display text-play-title", name: "play-title" },
  { cls: "font-display text-play-label", name: "play-label" },
];

const GUIDE = ["hello", "listen", "think", "encourage", "celebrate"];
const CUES: Cue[] = ["select", "submit", "join", "unlock", "done", "goal", "hello", "welcomeBack", "tileAppear", "mistClear", "back", "copied"];
const EMPTY = ["noStudents", "noResults", "upToDate", "offline"];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-heading text-ink">{title}</h2>
      {children}
    </section>
  );
}

export default function DesignSystemPage() {
  const { t, toggle, lang, dir } = useLang();
  const [tab, setTab] = useState<"one" | "two" | "three">("one");
  const [on, setOn] = useState(true);
  const [theme, setTheme] = useState<"light" | "night">("light");
  const [run, setRun] = useState(0);
  const img = (path: string) => kitAsset(path, { theme, dir });

  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-8">
      <PageHeader
        eyebrow={<img src={kitAsset(`V02/F1/light/${lang}-inline.svg`)} alt="Atlas Learning" className="h-8" />}
        title={t("ds.title")}
        subtitle={t("ds.subtitle")}
        actions={<Button variant="secondary" onClick={toggle}>{lang === "en" ? "العربية" : "English"}</Button>}
      />

      <Section title={t("ds.colors")}>
        <h3 className="mb-3 text-subheading text-ink">{t("ds.colors.semantic")}</h3>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {SEMANTIC.map((c) => (
            <li key={c.token}>
              <Card className="overflow-hidden">
                <div className={cx("h-14", c.cls)} />
                <div className="px-4 py-3">
                  <p className="text-small font-semibold text-ink">{t(c.key)}</p>
                  <p className="font-mono text-caption text-ink-muted" data-ltr>{c.token}</p>
                </div>
              </Card>
            </li>
          ))}
        </ul>
        <h3 className="mb-3 mt-8 text-subheading text-ink">{t("ds.colors.families")}</h3>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {FAMILIES.map((f) => (
            <li key={f} className={cx("rounded-2xl px-4 py-4", FAMILY_CLASS[f].bg, FAMILY_CLASS[f].text)}>
              <p className="text-small font-semibold">{t(`ds.family.${f}` as DictKey)}</p>
              <p className="font-mono text-caption" data-ltr>{f}-tint · {f}-deep</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t("ds.type")}>
        <Card className="divide-y divide-line">
          {TYPE.map((ty) => (
            <div key={ty.name} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-6 py-4">
              <span className="w-28 shrink-0 font-mono text-caption text-ink-muted" data-ltr>{ty.name}</span>
              <span className={cx(ty.cls, "text-ink")}>{t("ds.type.sample")}</span>
            </div>
          ))}
        </Card>
      </Section>

      <Section title={t("ds.components")}>
        <Card className="space-y-6 px-6 py-6">
          <div className="flex flex-wrap items-center gap-3">
            <Button><Icon name="arrow-right" size={18} />{t("ds.btn.primary")}</Button>
            <Button variant="secondary">{t("ds.btn.secondary")}</Button>
            <Button variant="text">{t("ds.btn.text")}</Button>
            <Button disabled>{t("ds.btn.disabled")}</Button>
            <button
              type="button"
              className="at-press inline-flex min-h-[52px] items-center rounded-2xl bg-action px-6 font-display text-play-label text-white shadow-depth-action"
            >
              {t("ds.btn.play")}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <MasteryPill state="mastered">{t("ds.color.mastered")}</MasteryPill>
            <MasteryPill state="next">{t("ds.color.progress")}</MasteryPill>
            <MasteryPill state="unmeasured">{t("ds.color.unmeasured")}</MasteryPill>
            <MasteryPill state="next" estimated>{t("ds.color.progress")}</MasteryPill>
            <StatusPill tone="navy">{t("ds.tab.one")}</StatusPill>
          </div>
          <Legend
            items={[
              { kind: "mastered", label: t("ds.color.mastered") },
              { kind: "next", label: t("ds.color.progress") },
              { kind: "unmeasured", label: t("ds.color.unmeasured") },
              { kind: "hatch", label: t("ds.color.estimated") },
            ]}
          />
          <Tabs
            tabs={[
              { key: "one", label: t("ds.tab.one") },
              { key: "two", label: t("ds.tab.two"), count: 12 },
              { key: "three", label: t("ds.tab.three"), count: 26 },
            ]}
            active={tab}
            onChange={setTab}
            className="!mb-0"
          />
          <Toggle checked={on} onChange={setOn} label={t("ds.toggle")} />
        </Card>
      </Section>

      <Section title={t("ds.tiles")}>
        <Card className="flex flex-wrap gap-8 px-6 py-6">
          {([
            ["mastered", false, false, "ds.tile.unlocked"],
            ["next", false, true, "ds.tile.next"],
            ["next", true, false, "ds.tile.mist"],
            ["unmeasured", false, false, "ds.tile.unknown"],
          ] as const).map(([state, estimated, current, key]) => (
            <figure key={key} className="flex flex-col items-center gap-2">
              <HexTile state={state} estimated={estimated} current={current} size={72} label={t(key)} />
              <figcaption className="text-small text-ink-muted">{t(key)}</figcaption>
            </figure>
          ))}
        </Card>
      </Section>

      <Section title={t("ds.subjects")}>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {Object.entries(SUBJECT_STYLE).map(([code, s]) => (
            <li key={code} className={cx("flex items-center gap-3 rounded-2xl px-4 py-4", FAMILY_CLASS[s.family].bg, FAMILY_CLASS[s.family].text)}>
              <Icon name={s.icon} size={28} />
              <span className="font-mono text-small font-semibold" data-ltr>{code}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t("ds.illustrations")}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-small text-ink-muted">{t("ds.illustrations.note")}</p>
          <Button variant="secondary" onClick={() => setTheme(theme === "light" ? "night" : "light")}>
            {theme === "light" ? t("ds.theme.night") : t("ds.theme.light")}
          </Button>
        </div>
        <div className={cx("rounded-3xl px-6 py-6", theme === "night" ? "bg-night" : "bg-surface ring-1 ring-line")}>
          <div className="flex flex-wrap items-end gap-4">
            {GUIDE.map((pose) => (
              <img key={pose} src={img(`V01/svg/guide/{theme}/{dir}/middle/${pose}.svg`)} alt="" width={120} height={120} />
            ))}
            <img src={img("V02/B4/{theme}/{dir}/math.svg")} alt="" className="h-32 w-auto" />
          </div>
          <div className="mt-6 flex flex-wrap gap-4">
            {EMPTY.map((name) => (
              <img key={name} src={img(`V02/C4/{theme}/{dir}/${name}.svg`)} alt="" className="h-36 w-auto" />
            ))}
          </div>
        </div>
      </Section>

      <Section title={t("ds.motion")}>
        <Card className="space-y-6 px-6 py-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-2xl text-small text-ink-muted">{t("ds.motion.note")}</p>
            <SoundControl />
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <KitLottie key={`u${run}`} src="/kit/V02/B3/light/unlock.json" size={128}
              fallback={<HexTile state="mastered" size={96} label={t("ds.tile.unlocked")} />} />
            <KitLottie key={`g${run}`} src="/kit/V02/A6/light/middle/celebrate.json" size={128} mirror={dir === "rtl"}
              fallback={<img src={kitAsset("V01/svg/guide/light/{dir}/middle/celebrate.svg", { dir })} alt="" width={120} height={120} />} />
            <KitLottie src="/kit/V02/A6/light/middle/idle.json" size={128} loop mirror={dir === "rtl"}
              fallback={<img src={kitAsset("V01/svg/guide/light/{dir}/middle/neutral.svg", { dir })} alt="" width={120} height={120} />} />
            <Button variant="secondary" onClick={() => { setRun(run + 1); sound.play("unlock"); }}>
              <Icon name="replay" size={18} />{t("ds.motion.replay")}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {CUES.map((c) => (
              <button key={c} type="button" onClick={() => sound.play(c)}
                className="min-h-[44px] rounded-lg bg-surface px-3 font-mono text-small text-action ring-1 ring-inset ring-line hover:bg-action-tint" data-ltr>
                {c}
              </button>
            ))}
          </div>
        </Card>
      </Section>

      <Section title={`${t("ds.icons")} · ${ICON_NAMES.length}`}>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
          {ICON_NAMES.map((name) => (
            <li key={name} className="flex flex-col items-center gap-2 rounded-xl bg-surface px-2 py-3 text-center ring-1 ring-line">
              <Icon name={name} size={24} className="text-ink" />
              <span className="break-all font-mono text-[11px] leading-4 text-ink-muted" data-ltr>{name}</span>
            </li>
          ))}
        </ul>
      </Section>
    </main>
  );
}
