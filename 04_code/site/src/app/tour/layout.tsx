import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Atlas in six screens — Atlas Learning",
  description: "A student’s check-in, the plan a teacher gets, the proof a school gets and the message a family reads: six screens from the Atlas app, on demonstration data.",
  alternates: { canonical: "/tour" },
};

export default function TourLayout({ children }: { children: React.ReactNode }) {
  return children;
}
