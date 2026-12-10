"use client";

import { useRef } from "react";
import Link from "next/link";

interface TiltCardProps {
  href: string;
  className?: string;
  children: React.ReactNode;
}

/** Tarjeta que se inclina hacia el puntero. Sin hover o con movimiento reducido, quieta. */
export default function TiltCard({ href, className, children }: TiltCardProps) {
  const ref = useRef<HTMLAnchorElement>(null);
  const still = () =>
    window.matchMedia("(prefers-reduced-motion: reduce), (hover: none)").matches;

  return (
    <Link
      ref={ref}
      href={href}
      className={className}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el || e.pointerType !== "mouse" || still()) return;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = `perspective(1000px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg)`;
      }}
      onPointerLeave={() => {
        if (ref.current) ref.current.style.transform = "";
      }}
    >
      {children}
    </Link>
  );
}
