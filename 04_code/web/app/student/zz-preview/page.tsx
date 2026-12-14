"use client";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { QuestionLayout } from "@/components/QuestionLayout";
import { Button, cx } from "@/components/ui";
import { BIG, RoundAction, familyOf } from "@/components/student/StudentShell";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80" viewBox="0 0 240 80"><rect x="4" y="20" width="232" height="40" fill="#fff" stroke="#1b1a17" stroke-width="2"/><rect x="4" y="20" width="116" height="40" fill="#8aa2cc"/><line x1="62" y1="20" x2="62" y2="60" stroke="#1b1a17" stroke-width="2"/><line x1="120" y1="20" x2="120" y2="60" stroke="#1b1a17" stroke-width="2"/><line x1="178" y1="20" x2="178" y2="60" stroke="#1b1a17" stroke-width="2"/></svg>';
export default function P() { return <AppShell chrome="none"><V /></AppShell>; }
function V() {
  const [sel, setSel] = useState("");
  const k = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("k") : "";
  const saved = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("saved") === "1";
  const common = { answered: 2, saved, selected: sel, onSelect: setSel, leading: <RoundAction label="Pause" />, note: "No timer. Questions get easier or harder to fit you.",
    action: <Button className={cx(BIG, "sm:min-w-[180px]")} disabled={!sel}>Submit</Button> };
  if (k === "num") return <QuestionLayout {...common} family={familyOf("MATH")} maxItems={5} fixedLength stem="What is 3 × 15?" format="NUMERIC" options={null} />;
  if (k === "long") return <QuestionLayout {...common} family={familyOf("SCI")} maxItems={15} stem="A plant is kept in a dark cupboard for two weeks. Its leaves turn pale and it stops growing. Which statement best explains what happened to the plant?" format="MCQ"
    options={["It could not make food because it had no light for photosynthesis", "It had too much water in the soil", "The cupboard was too warm for the roots", "It was eaten by insects"]} />;
  if (k === "fig") return <QuestionLayout {...common} family={familyOf("MATH")} maxItems={8} fixedLength stem="Which fraction of the bar is shaded?" format="MCQ" figure={{ svg: SVG, alt: "bar" }}
    options={["1/2", "1/4", "2/3", "3/4"]} optionFigures={null} />;
  if (k === "optfig") return <QuestionLayout {...common} family={familyOf("MATH")} maxItems={8} fixedLength stem="Which bar shows one half?" format="MCQ"
    options={["A", "B"]} optionFigures={[{ svg: SVG, alt: "a" }, { svg: SVG, alt: "b" }]} />;
  return <QuestionLayout {...common} family={familyOf("ENG")} progress={false} context="One last question from your teacher" stem="Write one thing you learned today." format="SHORT" options={null} note="It does not change your results." />;
}
