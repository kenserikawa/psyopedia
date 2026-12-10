"use client";

import { memo } from "react";
import { useTranslations } from "next-intl";
import { ICEBERG_LEVELS } from "../constants";
import { useIcebergStore } from "../useIcebergStore";
import type { IcebergOperation } from "../types";
import styles from "./descent.module.css";

interface HotspotProps {
  operation: IcebergOperation;
  /** Posición en el marco de referencia 1600×900; el bucle la proyecta a px. */
  fx: number;
  fy: number;
  /** Orden de prominencia dentro del nivel: desfasa el latido. */
  rank: number;
  levelName: string;
  onActivate: (operation: IcebergOperation) => void;
}

/**
 * Un dot: el botón de una operación sobre el hielo. Su posición y su escala
 * las escribe el bucle del descenso directamente en el DOM; aquí solo vive el
 * marcado y la interacción.
 */
function Hotspot({ operation, fx, fy, rank, levelName, onActivate }: HotspotProps) {
  const tEnum = useTranslations("enums");
  const t = useTranslations("iceberg.descent");
  const selected = useIcebergStore((s) => s.selectedOperationId === operation.id);
  const setHovered = useIcebergStore((s) => s.setHoveredOperation);
  const level = ICEBERG_LEVELS[operation.icebergLevel - 1];
  const surface = operation.icebergLevel === 1;

  return (
    <button
      type="button"
      className={`${styles.hs} ${selected ? styles.on : ""}`}
      data-hs={operation.id}
      data-fx={fx}
      data-fy={fy}
      data-level={operation.icebergLevel}
      data-side="right"
      aria-label={t("dotLabel", { title: operation.title, level: levelName })}
      style={
        {
          "--dot": level.dotColor,
          "--cross": operation.icebergLevel >= 4 ? "var(--ink)" : "#fff",
          "--lc": level.labelColor,
          "--sc": level.subtitleColor,
          "--ping-delay": `${-((rank * 0.37) % 2.4)}s`,
        } as React.CSSProperties
      }
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setHovered(operation.id);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setHovered(null);
      }}
      onFocus={() => setHovered(operation.id)}
      onBlur={() => setHovered(null)}
      onClick={() => onActivate(operation)}
    >
      <span className={styles.pt} aria-hidden />
      <span className={`${styles.lbl} ${surface ? styles.lblLight : styles.lblDark}`} aria-hidden>
        {operation.title}
        <em>
          {tEnum(`era.${operation.era}`)} · {tEnum(`status.${operation.status}`)}
        </em>
      </span>
    </button>
  );
}

export default memo(Hotspot);
