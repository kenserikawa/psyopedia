"use client";

import { useEffect, useRef } from "react";

/**
 * Cifra que cuenta desde 0 la primera vez que entra en pantalla. El servidor ya
 * pinta el valor final (SEO y sin JS); con movimiento reducido no anima.
 */
export default function CountUp({ value, locale }: { value: number; locale: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const format = new Intl.NumberFormat(locale);
    let raf = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const start = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / 1600);
          const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          el.textContent = format.format(Math.round(value * e));
          if (t < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      },
      // Cuando la cifra está entera en pantalla. Un margen inferior no sirve: al
      // final de la página las cifras quedan en el último 30 % del viewport y no
      // llegarían nunca a la línea.
      { threshold: 1 },
    );
    el.textContent = format.format(0);
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      el.textContent = format.format(value);
    };
  }, [value, locale]);

  return <span ref={ref}>{new Intl.NumberFormat(locale).format(value)}</span>;
}
