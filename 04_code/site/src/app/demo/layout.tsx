import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Book a school demo — Atlas Learning",
  description: "Twenty minutes for heads, principals and academic leads: Atlas on a class like yours, and a plain answer on whether a pilot makes sense.",
  alternates: { canonical: "/demo" },
};

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
