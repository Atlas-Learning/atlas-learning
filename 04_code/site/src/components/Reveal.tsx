"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

// Scroll-reveal wrapper — IntersectionObserver settings match the design prototype
// (threshold .12, rootMargin -6% bottom, 4s above-the-fold safety net).
export default function Reveal({
  style,
  children,
}: {
  style?: CSSProperties;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) {
      el.classList.add("sc-in");
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            el.classList.add("sc-in");
            io.unobserve(el);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
    );
    io.observe(el);
    const t = setTimeout(() => {
      if (!el.classList.contains("sc-in") && el.getBoundingClientRect().top < window.innerHeight) {
        el.classList.add("sc-in");
      }
    }, 4000);
    return () => {
      io.disconnect();
      clearTimeout(t);
    };
  }, []);

  return (
    <div ref={ref} data-reveal style={style}>
      {children}
    </div>
  );
}
