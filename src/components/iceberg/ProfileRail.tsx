"use client";

import { useEffect, useMemo, useRef } from "react";
import { useTranslations } from "next-intl";
import { viewAt, viewRectImage, type ProfileCalibration } from "@/lib/iceberg-profile";
import { ICEBERG_LEVELS } from "./constants";
import { useIcebergStore } from "./useIcebergStore";

interface ProfileRailProps {
  calibration: ProfileCalibration;
  /** Salta al nivel indicado. */
  onSelectLevel: (level: number) => void;
  /** Con movimiento reducido el recuadro salta entre encuadres clave, como la cámara. */
  reducedMotion?: boolean;
}

/** Tamaño del minimapa en px: cinco zonas táctiles de 44 px y la franja libre de la derecha (56 px). */
const RAIL_H = 5 * 44;
const RAIL_W = 52;
/** Margen alrededor de la silueta, en px de imagen. */
const PAD = 40;
/** Del final del texto al centro de la etiqueta: media etiqueta (9 px) y 8 de aire. */
const LABEL_CLEAR = 17;
const ICE = "#e4f4ff";
const GLINT = "#8fd8ff";

/**
 * El raíl en vertical: el iceberg en miniatura, con la línea de flotación,
 * las cinco franjas, la del nivel activo resaltada y el recuadro «estás aquí»
 * que baja con la cámara. Cinco botones de 44 px encima saltan a cada nivel.
 *
 * Como `ScrollDepthIndicator`, se actualiza suscrito al store y sin re-render.
 * La silueta se estrecha en horizontal para caber en la franja del raíl: es un
 * esquema, no la escala real.
 */
export default function ProfileRail({ calibration: cal, onSelectLevel, reducedMotion = false }: ProfileRailProps) {
  const t = useTranslations("iceberg");
  const navRef = useRef<HTMLElement>(null);
  const viewRef = useRef<SVGRectElement>(null);
  const bandRef = useRef<SVGRectElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const { box, path } = useMemo(() => {
    const xs = cal.outline.map(([x]) => x);
    const ys = cal.outline.map(([, y]) => y);
    const x0 = Math.min(...xs) - PAD;
    const y0 = Math.min(...ys) - PAD;
    return {
      box: { x: x0, y: y0, w: Math.max(...xs) + PAD - x0, h: Math.max(...ys) + PAD - y0 },
      path: `M${cal.outline.map(([x, y]) => `${x},${y}`).join("L")}Z`,
    };
  }, [cal]);

  useEffect(() => {
    const code = (level: number) => t("descent.levelCode", { level });
    // Borde superior del minimapa en px del escenario. El raíl va centrado en
    // 50 % − fold/2 y fold no cambia con la barra (lvh − svh): solo al redimensionar.
    let navTop = 0;
    const measure = () => {
      if (navRef.current) navTop = navRef.current.offsetTop - RAIL_H / 2;
    };
    measure();
    const update = ({ scrollProgress: sp, activeLevel }: { scrollProgress: number; activeLevel: number }) => {
      const stage = navRef.current?.offsetParent as HTMLElement | null;
      const rect = viewRef.current;
      if (!stage || !rect) return;
      // El encuadre de la cámara en px de imagen, recortado al minimapa.
      const r = viewRectImage(cal, viewAt(cal, sp, { w: stage.clientWidth, h: stage.clientHeight }, reducedMotion), {
        w: stage.clientWidth,
        h: stage.clientHeight,
      });
      const x0 = Math.max(box.x, r.x);
      const y0 = Math.max(box.y, r.y);
      const x1 = Math.min(box.x + box.w, r.x + r.w);
      const y1 = Math.min(box.y + box.h, r.y + r.h);
      rect.setAttribute("x", String(x0));
      rect.setAttribute("y", String(y0));
      rect.setAttribute("width", String(Math.max(0, x1 - x0)));
      rect.setAttribute("height", String(Math.max(0, y1 - y0)));

      const [top, bottom] = cal.bands[activeLevel - 1];
      bandRef.current?.setAttribute("y", String(top));
      bandRef.current?.setAttribute("height", String(bottom - top));

      // Código del nivel a la izquierda del recuadro; «Estás aquí» durante la aproximación.
      const label = labelRef.current;
      if (label) {
        const approach = sp >= 0.05 && sp <= 0.2;
        const text = approach ? `${t("youAreHere")} · ${code(activeLevel)}` : code(activeLevel);
        if (label.textContent !== text) label.textContent = text;
        label.style.right = `${RAIL_W - ((x0 - box.x) / box.w) * RAIL_W + 4}px`;
        const mid = (((y0 + y1) / 2 - box.y) / box.h) * RAIL_H;
        // La etiqueta sale a la izquierda del minimapa, sobre la columna del texto.
        // El descenso escribe dónde acaba el texto que se ve (--copy-bottom, px del
        // escenario; sin texto no está): el centro de la etiqueta no sube de ahí.
        // «Estás aquí» baja hasta ese suelo (en la aproximación no hay dots); el
        // código, que repite el chip de la estación, se oculta si no cabe a su altura.
        const copy = parseFloat(stage.style.getPropertyValue("--copy-bottom"));
        const floor = Number.isFinite(copy) ? copy - navTop + LABEL_CLEAR : -Infinity;
        label.style.top = `${approach ? Math.max(mid, floor) : mid}px`;
        const fits = approach || mid >= floor;
        if (label.style.visibility !== (fits ? "" : "hidden")) label.style.visibility = fits ? "" : "hidden";
      }
      buttonRefs.current.forEach((b, i) => b?.setAttribute("aria-current", activeLevel === i + 1 ? "true" : "false"));
    };
    update(useIcebergStore.getState());
    const onResize = () => {
      measure();
      update(useIcebergStore.getState());
    };
    window.addEventListener("resize", onResize);
    const unsubscribe = useIcebergStore.subscribe(update);
    return () => {
      unsubscribe();
      window.removeEventListener("resize", onResize);
    };
  }, [cal, box, reducedMotion, t]);

  return (
    // Centrado en lo que se ve: --fold (descent.module.css) es la barra del navegador móvil.
    <nav
      ref={navRef}
      aria-label={t("icebergMap")}
      className="pointer-events-none absolute right-1 top-[calc(50%-var(--fold,0px)/2)] -translate-y-1/2"
      style={{ width: RAIL_W, height: RAIL_H }}
    >
      <svg
        width={RAIL_W}
        height={RAIL_H}
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        preserveAspectRatio="none"
        className="absolute inset-0 overflow-visible [filter:drop-shadow(0_0_1.5px_rgba(4,9,16,0.8))]"
        aria-hidden
      >
        <defs>
          <clipPath id="profile-rail-ice">
            <path d={path} />
          </clipPath>
        </defs>
        {/* Fondo de tinta bajo el hielo: el contorno claro se lee también sobre el cielo. */}
        <path d={path} fill="#0a1628" fillOpacity={0.3} />
        <path d={path} fill={ICE} fillOpacity={0.12} />
        {/* La franja del nivel activo, dentro del hielo */}
        <rect
          ref={bandRef}
          x={box.x}
          width={box.w}
          y={cal.bands[0][0]}
          height={cal.bands[0][1] - cal.bands[0][0]}
          fill={GLINT}
          fillOpacity={0.45}
          clipPath="url(#profile-rail-ice)"
        />
        <path d={path} fill="none" stroke={ICE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {/* Línea de flotación y fronteras entre franjas */}
        {cal.bands.slice(0, 4).map(([, y], i) => (
          <line
            key={i}
            x1={i === 0 ? box.x : box.x + box.w * 0.08}
            x2={i === 0 ? box.x + box.w : box.x + box.w * 0.92}
            y1={y}
            y2={y}
            stroke={ICE}
            strokeOpacity={i === 0 ? 0.9 : 0.4}
            strokeWidth={1}
            strokeDasharray={i === 0 ? undefined : "2 2"}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {/* Estás aquí: el encuadre de la cámara */}
        <rect ref={viewRef} fill="none" stroke={GLINT} strokeWidth={1.5} vectorEffect="non-scaling-stroke">
          <title>{t("youAreHere")}</title>
        </rect>
      </svg>

      <span
        ref={labelRef}
        aria-hidden
        // Con fondo de tinta, como los chips del descenso: va sobre cielo, hielo o agua.
        className="absolute -translate-y-1/2 whitespace-nowrap rounded-[2px] bg-[rgba(10,22,40,0.82)] px-1.5 py-px text-[11px] tracking-[0.12em] text-[#e4f4ff]"
      />

      {/* Cinco zonas iguales de 44 px: el nivel 1 ocupa unos pocos px del dibujo. */}
      <div className="absolute inset-0 flex flex-col">
        {ICEBERG_LEVELS.map((level, i) => (
          <button
            key={level.level}
            ref={(el) => {
              buttonRefs.current[i] = el;
            }}
            type="button"
            onClick={() => onSelectLevel(level.level)}
            aria-label={t("goToLevelNamed", { level: level.level, name: t(`descent.levelNames.${level.level}`) })}
            className="pointer-events-auto h-11 w-full cursor-pointer rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep"
          />
        ))}
      </div>
    </nav>
  );
}
