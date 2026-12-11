"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { ICEBERG_LEVELS } from "./constants";
import { useIcebergStore } from "./useIcebergStore";

interface ScrollDepthIndicatorProps {
  reducedMotion?: boolean;
  /** Salta al nivel indicado. La barra deja de ser decorativa. */
  onSelectLevel?: (level: number) => void;
}

export default function ScrollDepthIndicator({ onSelectLevel }: ScrollDepthIndicatorProps) {
  const t = useTranslations("iceberg");
  const fillRef = useRef<HTMLDivElement>(null);
  const depthRef = useRef<HTMLSpanElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Subscribe outside React render cycle — no re-renders
  useEffect(() => {
    return useIcebergStore.subscribe((state) => {
      const { scrollProgress, activeLevel } = state;

      if (fillRef.current) {
        fillRef.current.style.height = `${scrollProgress * 100}%`;
        fillRef.current.style.backgroundColor = activeLevel <= 2 ? "#1a3a5c" : "#90c0e0";
      }
      if (trackRef.current) {
        trackRef.current.style.backgroundColor = activeLevel <= 2 ? "rgba(10,22,40,0.15)" : "rgba(255,255,255,0.15)";
      }
      if (depthRef.current) {
        depthRef.current.textContent = t("depth", { percent: Math.round(scrollProgress * 100) });
        depthRef.current.style.color = activeLevel <= 2 ? "#1a3a5c" : "#90a8c8";
      }

      dotRefs.current.forEach((dot, i) => {
        if (!dot) return;
        const level = ICEBERG_LEVELS[i];
        dot.style.backgroundColor =
          activeLevel >= level.level
            ? level.labelColor
            : activeLevel <= 2
              ? "rgba(10,22,40,0.15)"
              : "rgba(255,255,255,0.15)";
        dot.style.boxShadow =
          activeLevel === level.level ? `0 0 8px ${level.labelColor}` : "none";

        const button = buttonRefs.current[i];
        if (button) button.setAttribute("aria-current", activeLevel === level.level ? "true" : "false");
      });
    });
  }, [t]);

  return (
    // Centrado en lo que se ve: --fold (descent.module.css) es la barra del navegador móvil.
    <div className="absolute right-1 top-[calc(50%-var(--fold,0px)/2)] -translate-y-1/2 flex flex-col items-center gap-2 pointer-events-none md:right-8">
      {/* La pista y el rótulo de profundidad, solo en pantallas anchas y altas: en un
          móvil en horizontal (390px de alto) no caben junto a las cinco marcas. */}
      <div ref={trackRef} className="relative hidden h-48 w-px md:[@media(min-height:501px)]:block" style={{ backgroundColor: "rgba(10,22,40,0.15)" }}>
        <div ref={fillRef} className="w-px absolute top-0" style={{ height: "0%", backgroundColor: "#1a3a5c" }} />
      </div>

      {/* Cada marca salta a su nivel. El botón es mayor que el punto para que
          sea alcanzable con el dedo sin engordar la marca visual: 44px salvo
          con ratón en pantalla ancha. */}
      <div className="flex flex-col items-center">
        {ICEBERG_LEVELS.map((level, i) => (
          <button
            key={level.level}
            ref={(el) => { buttonRefs.current[i] = el; }}
            type="button"
            onClick={() => onSelectLevel?.(level.level)}
            aria-label={t("goToLevel", { level: level.level })}
            className="pointer-events-auto flex h-11 w-11 cursor-pointer items-center justify-center md:pointer-fine:h-5 md:pointer-fine:w-5"
          >
            <div
              ref={(el) => { dotRefs.current[i] = el; }}
              className="h-1.5 w-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none"
            />
          </button>
        ))}
      </div>

      <span
        ref={depthRef}
        // En vertical con writing-mode y no con rotate: girado, el rótulo seguiría
        // ocupando su ancho y apartaría el raíl del borde.
        className="mt-1 hidden whitespace-nowrap text-[11px] tracking-[0.12em] [writing-mode:vertical-rl] transition-colors duration-500 motion-reduce:transition-none md:[@media(min-height:501px)]:block"
        style={{ color: "#1a3a5c" }}
      >
        {t("depth", { percent: 0 })}
      </span>

    </div>
  );
}
