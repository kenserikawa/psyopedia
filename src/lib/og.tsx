import fs from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import { ICEBERG_LEVELS } from "@/components/iceberg/constants";
import type { Operation } from "@/lib/content/types";
import { SITE_URL } from "@/lib/site";

/*
 * Imágenes OG (1200×630) con la identidad del sitio: tinta sobre tono glaciar,
 * EB Garamond para los titulares y etiquetas mono de expediente. Se generan en
 * el build como ficheros .png (ver src/app/og/).
 */

const SIZE = { width: 1200, height: 630 };
const SITE_LABEL = SITE_URL.replace(/^https?:\/\//, "");

const INK = "#0a1628";
const INK2 = "#1a3a5c";
const ICE = "#e4f4ff";
const SKY = "#b6d5e8";
const MUTED = "#4a5b70";
const HAIRLINE = "rgba(10, 22, 40, 0.12)";
const LEVEL_DOTS = ICEBERG_LEVELS.map((level) => level.dotColor);

const COPY = {
  en: { messages: en, files: (count: number) => `${count} files · 5 levels`, level: "Level" },
  es: { messages: es, files: (count: number) => `${count} expedientes · 5 niveles`, level: "Nivel" },
};

const copyFor = (locale: string) => (locale === "es" ? COPY.es : COPY.en);

// ─── Fuentes ───────────────────────────────────────────────────────────────
// Satori no lee las fuentes del sistema ni el woff2 de next/font: se piden a
// Google Fonts en TTF durante el build (como hace next/font) y se reutilizan
// en todas las imágenes del mismo proceso.

type OgFont = { name: string; data: ArrayBuffer; weight: 400 | 500; style: "normal" };

async function googleFont(family: string, weight: 400 | 500): Promise<OgFont> {
  const cssUrl = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}:wght@${weight}`;
  const css = await (await fetch(cssUrl)).text();
  const url = css.match(/src: url\((.+?)\) format\('(?:truetype|opentype)'\)/)?.[1];
  if (!url) throw new Error(`OG: Google Fonts no devolvió un TTF para ${family} ${weight}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`OG: no se pudo descargar ${family} ${weight} (${response.status})`);
  return { name: family, data: await response.arrayBuffer(), weight, style: "normal" };
}

let fontsPromise: Promise<OgFont[]> | undefined;

function ogFonts(): Promise<OgFont[]> {
  fontsPromise ??= Promise.all([
    googleFont("EB Garamond", 400),
    googleFont("EB Garamond", 500),
    googleFont("IBM Plex Mono", 500),
  ]);
  return fontsPromise;
}

// ─── Imágenes de public/ ──────────────────────────────────────────────────

const dataUrls = new Map<string, string>();

function publicImage(file: string): string {
  let url = dataUrls.get(file);
  if (!url) {
    const bytes = fs.readFileSync(path.join(process.cwd(), "public", file));
    url = `data:image/png;base64,${bytes.toString("base64")}`;
    dataUrls.set(file, url);
  }
  return url;
}

// ─── Piezas comunes ───────────────────────────────────────────────────────

const label = {
  fontFamily: "IBM Plex Mono",
  fontWeight: 500,
  fontSize: 18,
  letterSpacing: "0.14em",
  textTransform: "uppercase" as const,
};

function Dot({ level, size = 12 }: { level: number; size?: number }) {
  return (
    <div
      style={{ width: size, height: size, borderRadius: size, background: LEVEL_DOTS[level - 1] ?? INK, flexShrink: 0 }}
    />
  );
}

function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:.—-]+$/, "")}…`;
}

// ─── Portada ──────────────────────────────────────────────────────────────

export async function homeImage(locale: string, operationCount: number): Promise<ImageResponse> {
  const copy = copyFor(locale);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: `linear-gradient(165deg, ${ICE} 0%, #f5fbff 48%, #ffffff 100%)`,
          color: INK,
          fontFamily: "EB Garamond",
        }}
      >
        <div
          style={{
            width: 700,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "72px 0 64px 80px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
            <div style={{ ...label, display: "flex", background: INK, color: ICE, padding: "8px 14px", borderRadius: 3 }}>
              {copy.files(operationCount)}
            </div>
            <div style={{ fontSize: 136, fontWeight: 500, letterSpacing: "-0.03em", lineHeight: 1, marginTop: 36 }}>
              Psyopedia
            </div>
            <div style={{ fontSize: 36, lineHeight: 1.3, color: MUTED, marginTop: 24, maxWidth: 580 }}>
              {copy.messages.home.subtitle}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              borderTop: `1px solid ${HAIRLINE}`,
              paddingTop: 24,
              width: 580,
            }}
          >
            {LEVEL_DOTS.map((_, index) => (
              <Dot key={index} level={index + 1} />
            ))}
            <div style={{ ...label, color: MUTED, marginLeft: "auto", letterSpacing: "0.08em", textTransform: "none" }}>
              {SITE_LABEL}
            </div>
          </div>
        </div>

        {/* El pato, recortado para que ocupe la columna derecha a toda altura. */}
        <div style={{ position: "relative", display: "flex", flex: 1, overflow: "hidden" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- satori solo entiende <img> */}
          <img
            src={publicImage("lucid-psyduck.png")}
            width={1060}
            height={578}
            style={{ position: "absolute", left: -290, top: 36 }}
            alt=""
          />
        </div>
      </div>
    ),
    { ...SIZE, fonts: await ogFonts() },
  );
}

// ─── Ficha ────────────────────────────────────────────────────────────────

export async function operationImage(operation: Operation, locale: string): Promise<ImageResponse> {
  const copy = copyFor(locale);
  const { enums } = copy.messages;
  const level = operation.icebergLevel;
  const title = locale === "es" ? operation.titleEs : operation.title;
  const excerpt = locale === "es" ? operation.excerptEs : operation.excerpt;
  const titleSize = title.length <= 24 ? 88 : title.length <= 44 ? 72 : 60;
  const meta = [`${copy.level} ${level}`, enums.era[operation.era], enums.status[operation.status]].join(" · ");

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#ffffff", color: INK, fontFamily: "EB Garamond" }}>
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "68px 72px 60px 80px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <Dot level={level} size={14} />
              <div style={{ ...label, color: MUTED }}>{meta}</div>
            </div>
            <div
              style={{
                fontSize: titleSize,
                fontWeight: 500,
                letterSpacing: "-0.02em",
                lineHeight: 1.04,
                marginTop: 30,
                maxWidth: 900,
              }}
            >
              {title}
            </div>
            <div style={{ fontSize: 30, lineHeight: 1.4, color: MUTED, marginTop: 26, maxWidth: 860 }}>
              {shorten(excerpt, 150)}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              borderTop: `1px solid ${HAIRLINE}`,
              paddingTop: 22,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- satori solo entiende <img> */}
            <img src={publicImage("logo.png")} width={36} height={41} alt="" />
            <div style={{ fontSize: 34, fontWeight: 500, letterSpacing: "-0.02em" }}>Psyopedia</div>
            <div style={{ ...label, color: MUTED, marginLeft: "auto", letterSpacing: "0.08em", textTransform: "none" }}>
              {SITE_LABEL}
            </div>
          </div>
        </div>

        {/* Raíl de profundidad: de la superficie (nivel 1) al fondo (nivel 5). */}
        <div
          style={{
            width: 120,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-around",
            padding: "56px 0",
            background: `linear-gradient(180deg, ${ICE} 0%, ${SKY} 22%, #3578a0 52%, ${INK2} 76%, ${INK} 100%)`,
          }}
        >
          {LEVEL_DOTS.map((_, index) => {
            const current = index + 1 === level;
            return (
              <div key={index} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: current ? 26 : 12,
                    height: current ? 26 : 12,
                    borderRadius: 26,
                    // En la parte clara del raíl (niveles 1–2) el punto blanco no se vería.
                    background: current ? "#ffffff" : index < 2 ? "rgba(10, 22, 40, 0.3)" : "rgba(255, 255, 255, 0.55)",
                    border: current ? `6px solid ${LEVEL_DOTS[index]}` : "none",
                  }}
                />
                {current && (
                  <div
                    style={{
                      ...label,
                      fontSize: 14,
                      color: index < 2 ? INK : ICE,
                      letterSpacing: "0.12em",
                    }}
                  >
                    {`${level} / 5`}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    ),
    { ...SIZE, fonts: await ogFonts() },
  );
}
