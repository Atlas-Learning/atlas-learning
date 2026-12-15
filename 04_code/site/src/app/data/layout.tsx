import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "What Atlas collects — Atlas Learning",
  description: "The data Atlas Learning processes, on one page: who is concerned, which data, what for, who else receives it and how long it is kept.",
  alternates: { canonical: "/data" },
};

export default function DataLayout({ children }: { children: React.ReactNode }) {
  return children;
}
