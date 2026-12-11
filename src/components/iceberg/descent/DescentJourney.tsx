"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { asset } from "@/lib/site";
import {
  DESCENT_CALIBRATION as C,
  STATIONS,
  clamp,
  coverFit,
  depthAt,
  ease,
  focusXAt,
  frameIndex,
  jumpProgress,
  lerp,
  levelAt,
  mixColor,
  placeDots,
  placeLabels,
  scrub,
  seg,
  type Orientation,
  type Rect,
} from "@/lib/iceberg-descent";
import { ICEBERG_LEVELS } from "../constants";
import { useIcebergStore } from "../useIcebergStore";
import { useIcebergPreferences } from "../useIcebergPreferences";
import ClassifiedPanel from "../ClassifiedPanel";
import ScrollDepthIndicator from "../ScrollDepthIndicator";
import ScrollToTopButton from "../ScrollToTopButton";
import type { IcebergOperation } from "../types";
import Hotspot from "./Hotspot";
import { FrameCache } from "./useFrameCache";
import { MarineSnow } from "./MarineSnow";
import styles from "./descent.module.css";

interface Props {
  operations: IcebergOperation[];
  locale: string;
}

const LEVEL_NUMBERS = [1, 2, 3, 4, 5] as const;

/** Parámetros de atmósfera de `ICEBERG_LEVELS` interpolados por profundidad continua. */
function atmosphere(depth: number) {
  const i = clamp(Math.floor(depth) - 1, 0, 3);
  const f = clamp(depth - (i + 1));
  const a = ICEBERG_LEVELS[i];
  const b = ICEBERG_LEVELS[i + 1];
  return {
    bg: mixColor(a.bgColor, b.bgColor, f),
    vignette: lerp(a.vignette, b.vignette, f),
    grain: lerp(a.grain, b.grain, f),
    particles: lerp(a.particleDensity, b.particleDensity, f),
  };
}

/** Texto partido en palabras (y en líneas por `\n`) para entrar palabra a palabra. */
function Words({ text }: { text: string }) {
  return text.split("\n").map((line, li) => (
    <span key={li} className={styles.wline}>
      {line.split(" ").map((word, wi) => (
        <Fragment key={wi}>
          <span className={styles.w} data-w>
            {word}
          </span>{" "}
        </Fragment>
      ))}
    </span>
  ));
}

export default function DescentJourney({ operations, locale }: Props) {
  const t = useTranslations("iceberg.descent");
  const tIceberg = useTranslations("iceberg");
  const router = useRouter();
  const { reducedMotion, lowPower, noHover } = useIcebergPreferences();
  const [saveData] = useState(
    () => Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData),
  );
  const [failed, setFailed] = useState(false);
  const plates = reducedMotion || saveData || failed;
  const [orientation, setOrientation] = useState<Orientation>(() =>
    window.innerWidth >= window.innerHeight ? "landscape" : "portrait",
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const snowRef = useRef<HTMLCanvasElement>(null);
  const cacheRef = useRef<FrameCache | null>(null);

  const byLevel = useMemo(() => {
    const out: Record<number, IcebergOperation[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    for (const op of operations) out[op.icebergLevel]?.push(op);
    return out;
  }, [operations]);
  const total = operations.length;
  const sources = useMemo(() => operations.reduce((sum, op) => sum + (op.sourceCount ?? 0), 0), [operations]);
  const maxCount = Math.max(...LEVEL_NUMBERS.map((n) => byLevel[n].length), 1);
  const chartPoints = LEVEL_NUMBERS.map((n) => [10 + (n - 1) * 50, 64 - (byLevel[n].length / maxCount) * 54]);

  // Colocación de los dots: pura y determinista, por nivel y orientación.
  const placements = useMemo(() => {
    const out: Record<number, { op: IcebergOperation; fx: number; fy: number; rank: number }[]> = {};
    for (const n of LEVEL_NUMBERS) {
      const ops = byLevel[n];
      const { dots } = placeDots(ops, C.regions[orientation][n], orientation === "landscape" ? 70 : 46, `level-${n}`);
      out[n] = dots.map((d) => ({ ...d, op: ops.find((o) => o.id === d.id)! }));
    }
    return out;
  }, [byLevel, orientation]);

  const levelName = useCallback((n: number) => t(`levelNames.${n}`), [t]);

  const activate = useCallback(
    (op: IcebergOperation) => {
      const store = useIcebergStore.getState();
      // Sin hover, el primer toque abre el expediente y solo el segundo navega.
      if (noHover && store.selectedOperationId !== op.id) {
        store.setSelectedOperation(op.id);
        return;
      }
      router.push(`/${locale}/catalog/${op.slug}`);
    },
    [noHover, router, locale],
  );

  const progressTarget = useCallback((sp: number) => {
    const story = storyRef.current;
    if (!story) return 0;
    return story.offsetTop + sp * (story.offsetHeight - window.innerHeight);
  }, []);

  const jumpToLevel = useCallback(
    (level: number) => {
      window.scrollTo({ top: progressTarget(jumpProgress(level)), behavior: reducedMotion ? "instant" : "smooth" });
    },
    [progressTarget, reducedMotion],
  );

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: reducedMotion ? "instant" : "smooth" });
  }, [reducedMotion]);

  // Barra de scroll oculta y pie oscuro mientras la ruta está montada.
  useEffect(() => {
    const rootStyle = document.documentElement.style;
    const previous = rootStyle.getPropertyValue("scrollbar-width");
    rootStyle.setProperty("scrollbar-width", "none");
    const style = document.createElement("style");
    style.textContent =
      "::-webkit-scrollbar { display: none !important; } footer { background: #0a1628 !important; border-color: #0a1628 !important; color: rgba(255,255,255,0.5) !important; }";
    document.head.appendChild(style);
    return () => {
      if (previous) rootStyle.setProperty("scrollbar-width", previous);
      else rootStyle.removeProperty("scrollbar-width");
      style.remove();
    };
  }, []);

  // Foco en un dot: el texto de la estación cede el paso al expediente.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const apply = (s: { hoveredOperationId: string | null; selectedOperationId: string | null }) => {
      root.dataset.focus = s.hoveredOperationId || s.selectedOperationId ? "1" : "0";
    };
    apply(useIcebergStore.getState());
    const unsubscribe = useIcebergStore.subscribe(apply);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        useIcebergStore.getState().setSelectedOperation(null);
        useIcebergStore.getState().setHoveredOperation(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      unsubscribe();
      window.removeEventListener("keydown", onKey);
      useIcebergStore.getState().setSelectedOperation(null);
      useIcebergStore.getState().setHoveredOperation(null);
    };
  }, []);

  // Caché de frames del vídeo (no existe en modo plates).
  useEffect(() => {
    if (plates || !videoRef.current || !canvasRef.current) return;
    const cache = new FrameCache(videoRef.current, canvasRef.current, {
      src: asset(lowPower ? "/iceberg/descent-960.mp4" : "/iceberg/descent-1600.mp4"),
      step: lowPower ? 2 : 1,
      dprCap: lowPower ? 1 : 1.5,
      onFail: () => setFailed(true),
    });
    cacheRef.current = cache;
    cache.start();
    return () => {
      cache.dispose();
      cacheRef.current = null;
    };
  }, [plates, lowPower]);

  // El bucle: un rAF que lee el scroll y escribe en el DOM. React no re-renderiza por scroll.
  useEffect(() => {
    const root = rootRef.current;
    const story = storyRef.current;
    const stage = stageRef.current;
    if (!root || !story || !stage) return;
    const q = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
    const qa = <T extends Element = HTMLElement>(sel: string, scope: ParentNode = root) =>
      Array.from(scope.querySelectorAll<T>(sel));

    const cam = qa<HTMLElement>("[data-cam]");
    const heroImg = q<HTMLImageElement>("[data-r=hero]");
    const plateImg = q<HTMLImageElement>("[data-r=plate]");
    const cutoutBox = q("[data-r=camf]");
    const cutoutImg = q<HTMLImageElement>("[data-r=cutout]");
    const canvas = canvasRef.current;
    const mist = q("[data-r=mist]");
    const atmo = q("[data-r=atmo]");
    const murk = q("[data-r=murk]");
    const l0 = q("[data-r=l0]");
    const heroCopy = q("[data-r=herocopy]");
    const h1 = q("[data-r=h1]");
    const h1Inner = q("[data-r=h1inner]");
    const l1 = q("[data-r=l1]");
    const hud = q("[data-r=hud]");
    const caption = q("[data-r=caption]");
    const hint = q("[data-r=hint]");
    const floes = qa<HTMLElement>("[data-floe]");
    const vision = q("[data-r=vision]");
    const visionWords = qa<HTMLElement>("[data-w]", vision);
    const visionFade = qa<HTMLElement>("[data-fade]", vision);
    const stations = qa<HTMLElement>("[data-station]").map((el) => ({
      el,
      head: qa<HTMLElement>("[data-head]", el),
      words: qa<HTMLElement>("[data-w]", el),
    }));
    const groups = qa<HTMLElement>("[data-group]").map((el) => ({
      el,
      dots: qa<HTMLButtonElement>("[data-hs]", el),
    }));
    const cred = q("[data-r=cred]");
    const card = q("[data-r=card]");
    const count = q("[data-r=count]");
    const line = q<SVGPolylineElement>("[data-r=line]");
    const feats = q("[data-r=feats]");
    const featRows = qa<HTMLElement>("[data-feat]");
    const splash = q("[data-r=splash]");
    const snow = snowRef.current ? new MarineSnow(snowRef.current) : null;
    const rm = reducedMotion;

    let W = 0;
    let H = 0;
    let lineLength = 0;
    let stationFits: ReturnType<typeof coverFit>[] = [];
    let plateStation = -1;
    const preloaded = new Set<number>();

    const setVis = (el: HTMLElement | SVGElement, on: boolean) => {
      const v = on ? "visible" : "hidden";
      if (el.style.visibility !== v) el.style.visibility = v;
    };
    const placeImg = (img: HTMLElement, fit: ReturnType<typeof coverFit>) => {
      img.style.left = `${fit.dx}px`;
      img.style.top = `${fit.dy}px`;
      img.style.width = `${fit.dw}px`;
      img.style.height = `${fit.dh}px`;
    };

    /* ── Maquetación: al cargar, en resize y con las fuentes listas ── */
    const layout = () => {
      W = stage.clientWidth;
      H = stage.clientHeight;
      const nextOrientation: Orientation = W >= H ? "landscape" : "portrait";
      if (nextOrientation !== orientation) {
        setOrientation(nextOrientation);
        return;
      }
      const cw = W * 1.06;
      const ch = H * 1.12;
      const ox = -0.03 * W;
      const oy = -0.09 * H;
      const heroFit = coverFit(cw, ch, C.frameW / 2);
      placeImg(heroImg, heroFit);
      placeImg(cutoutImg, heroFit);
      stationFits = C.focusX.map((fx) => coverFit(cw, ch, fx));
      if (plateStation >= 0) placeImg(plateImg, stationFits[plateStation]);

      // Reposo de cámara del arranque (.06H). Con movimiento reducido `.cam` no
      // lleva transformación y los picos quedan esa altura más arriba.
      const rest = rm ? 0 : 0.06 * H;

      // HUD sobre la cara de la cúpula.
      hud.style.left = `${ox + heroFit.dx + C.hud[0] * heroFit.s}px`;
      hud.style.top = `${oy + heroFit.dy + C.hud[1] * heroFit.s + rest}px`;

      // Titular detrás de los picos: solo le tapan el pie de la línea (un 20 % del
      // cuerpo). Con la mitad, como antes, quedaba pegado a la cumbre.
      if (W >= 768) {
        const k = Math.max(cw / C.frameW, ch / C.frameH);
        const peakTop = oy + (ch - C.frameH * k) / 2 + C.peakY * k + rest;
        let fs = Math.min(112, 78 * k);
        h1.style.fontSize = `${fs}px`;
        while (h1Inner.offsetWidth > W * 0.86 && fs > 28) {
          fs -= 2;
          h1.style.fontSize = `${fs}px`;
        }
        heroCopy.style.top = `${peakTop + 0.2 * fs - heroCopy.offsetHeight}px`;
      } else {
        h1.style.fontSize = "";
        heroCopy.style.top = "";
      }

      // Dots: proyección del marco de referencia sobre la caja de la cámara.
      const avoidBase: Rect[] = [{ x: W - 90, y: 0, w: 90, h: H }];
      groups.forEach(({ el, dots }, gi) => {
        const fit = stationFits[gi];
        const stationRect = stations[gi]?.el.getBoundingClientRect();
        const stageRect = stage.getBoundingClientRect();
        const avoid = stationRect
          ? [
              ...avoidBase,
              {
                x: stationRect.left - stageRect.left,
                y: stationRect.top - stageRect.top,
                w: stationRect.width,
                h: stationRect.height,
              },
            ]
          : avoidBase;
        const inputs = dots.map((btn) => {
          const fx = Number(btn.dataset.fx);
          const fy = Number(btn.dataset.fy);
          const left = fit.dx + fx * fit.s;
          const top = fit.dy + fy * fit.s;
          btn.style.left = `${left}px`;
          btn.style.top = `${top}px`;
          const label = btn.lastElementChild as HTMLElement;
          return { id: btn.dataset.hs!, x: ox + left, y: oy + top, w: label.offsetWidth, h: label.offsetHeight };
        });
        const sides =
          orientation === "landscape" ? placeLabels(inputs, { w: W, h: H }, avoid) : new Map<string, null>();
        dots.forEach((btn) => (btn.dataset.side = sides.get(btn.dataset.hs!) ?? "none"));
        el.dataset.ready = "1";
      });

      // Desde los puntos y no con getTotalLength(): en móvil la tarjeta va con
      // display:none y no todos los navegadores miden geometría sin renderizar.
      const pts = Array.from(line.points);
      lineLength = pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);
      line.style.strokeDasharray = `${lineLength}`;
      snow?.resize();
      cacheRef.current?.setFocus(focusXAt(sp));
    };

    /* ── Estado del bucle ── */
    const progressNow = () => {
      const range = story.offsetHeight - window.innerHeight;
      return range > 0 ? clamp(-story.getBoundingClientRect().top / range) : 0;
    };
    let sp = progressNow();
    let lastVt = scrub(sp);
    let last = performance.now();
    let mx = 0;
    let my = 0;
    let sx = 0;
    let sy = 0;
    let raf = 0;
    let running = false;
    let lastPushed = -1;

    const onPointer = (e: PointerEvent) => {
      mx = e.clientX / window.innerWidth - 0.5;
      my = e.clientY / window.innerHeight - 0.5;
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(64, now - last);
      last = now;
      const p = progressNow();
      if (rm) sp = p;
      else {
        sp += (p - sp) * (1 - Math.pow(0.86, dt / 16.7));
        if (Math.abs(p - sp) < 0.0002) sp = p;
      }
      if (!noHover && !rm) {
        sx += (mx - sx) * 0.06;
        sy += (my - sy) * 0.06;
      }

      const vt = scrub(sp);
      const level = levelAt(sp);
      const depth = depthAt(sp);
      const cache = cacheRef.current;

      // Vídeo
      if (cache) {
        cache.setWant(frameIndex(vt, C.frames, lowPower ? 2 : 1));
        cache.setFocus(focusXAt(sp));
      }
      const shown = plates ? -1 : (cache?.shown ?? -1);

      // Cámara: empuje inicial, respiración en las mesetas y parallax del puntero.
      const vpush = ease(seg(sp, 0.05, 0.2));
      let breathe = 0;
      for (const [p0, p1] of STATIONS) breathe = Math.max(breathe, Math.sin(Math.PI * seg(sp, p0 - 0.02, p1 + 0.02)) * 0.02);
      const camT = rm
        ? "none"
        : `translate3d(${-sx * 18}px, ${-sy * 12 + (1 - vpush) * H * 0.06}px, 0) scale(${1 + 0.02 * (1 - vpush) + breathe})`;
      for (const c of cam) c.style.transform = camT;

      // Relevo del hero y plates de estación.
      if (plates) {
        if (canvas) canvas.style.visibility = "hidden";
        const onHero = sp < 0.17;
        heroImg.style.opacity = onHero ? "1" : "0";
        const n = level - 1;
        if (plateStation !== n) {
          plateStation = n;
          plateImg.src = asset(`/iceberg/plate-${n + 1}.webp`);
          placeImg(plateImg, stationFits[n]);
        }
        plateImg.style.opacity = onHero ? "0" : "1";
        cutoutBox.style.opacity = String(1 - seg(sp, 0.03, 0.06));
        setVis(cutoutBox, sp < 0.06);
      } else {
        const ho = shown < 0 ? 0 : shown === 0 ? seg(sp, 0.03, 0.06) : 1;
        heroImg.style.opacity = String(1 - ho);
        setVis(heroImg, ho < 1);
        cutoutBox.style.opacity = String(1 - ho);
        setVis(cutoutBox, ho < 1);
        let n = -1;
        STATIONS.forEach(([p0, p1], i) => {
          if (sp > p0 - 0.03 && sp < p1 + 0.03) n = i;
        });
        if (n >= 0 && plateStation !== n) {
          plateStation = n;
          plateImg.style.opacity = "0";
          plateImg.src = asset(`/iceberg/plate-${n + 1}.webp`);
          placeImg(plateImg, stationFits[n]);
        }
        if (n >= 0 && n < 4 && sp > STATIONS[n][0] && !preloaded.has(n + 1)) {
          preloaded.add(n + 1);
          new Image().src = asset(`/iceberg/plate-${n + 2}.webp`);
        }
        const [p0, p1] = n >= 0 ? STATIONS[n] : [0, 0];
        const po = n >= 0 && shown === C.stationFrames[n] ? Math.min(seg(sp, p0, p0 + 0.015), 1 - seg(sp, p1 - 0.015, p1)) : 0;
        plateImg.style.opacity = String(po);
        setVis(plateImg, po > 0);
      }

      // Hero: titular, HUD, pie y pista.
      const h = rm ? (sp > 0.07 ? 1 : 0) : seg(sp, 0.015, 0.07);
      heroCopy.style.transform = rm ? "" : `translate3d(${-sx * 10}px, ${-h * 80 - sy * 6}px, 0) scale(${1 + h * 0.12})`;
      heroCopy.style.filter = rm || h === 0 ? "" : `blur(${h * 14}px)`;
      heroCopy.style.opacity = String(1 - h);
      setVis(l0, h < 1);
      const hudFade = rm ? 1 - h : 1 - seg(sp, 0.015, 0.06);
      hud.style.opacity = String(hudFade);
      hud.style.transform = rm ? "" : `translate3d(${sx * 26}px, ${sy * 18 - h * 40}px, 0)`;
      const footFade = rm ? 1 - h : 1 - seg(sp, 0.008, 0.04);
      caption.style.opacity = String(footFade);
      hint.style.opacity = String(footFade);
      // Al principio la cabecera del sitio empuja el escenario: lo que va anclado
      // abajo sube lo mismo para no quedar bajo el pliegue.
      const pushed = Math.max(0, story.getBoundingClientRect().top);
      if (pushed !== lastPushed) {
        lastPushed = pushed;
        l1.style.setProperty("--pushed", `${pushed}px`);
      }
      setVis(l1, h < 1);

      // Témpanos que pasan junto a la cámara.
      const fp = seg(sp, 0.03, 0.18);
      const fe = fp * fp;
      for (const f of floes) {
        const x = Number(f.dataset.x);
        const y = Number(f.dataset.y);
        const d = Number(f.dataset.depth);
        if (rm) {
          setVis(f, sp < 0.07);
          continue;
        }
        f.style.transform = `translate3d(${x * fp * 70 + sx * -24 * d}vw, ${y * fp * 60 + sy * -16 * d}vh, 0) scale(${1 + fe * 1.6 * d})`;
        f.style.filter = fe > 0 ? `blur(${fe * 5 * d}px)` : "";
        setVis(f, fp < 1);
      }

      // Bruma sobre el agua.
      mist.style.opacity = String(1 - seg(sp, 0.3, 0.34));

      // Visión (durante la aproximación).
      const vIn = rm ? (sp > 0.09 && sp < 0.18 ? 1 : 0) : seg(sp, 0.07, 0.13);
      const vOut = rm ? 0 : seg(sp, 0.16, 0.19);
      visionWords.forEach((w, i) => {
        const k = rm ? vIn : clamp(vIn * 1.6 - i * 0.08);
        w.style.opacity = String(k * (1 - vOut));
        w.style.transform = rm ? "" : `translate3d(0, ${(1 - k) * 30 - vOut * 60}px, 0)`;
        w.style.filter = rm ? "" : `blur(${(1 - k) * 12 + vOut * 14}px)`;
      });
      const vf = rm ? vIn : clamp(vIn * 2 - 0.6) * (1 - vOut);
      for (const el of visionFade) {
        el.style.opacity = String(vf);
        el.style.transform = rm ? "" : `translateY(${-vOut * 50}px)`;
      }
      setVis(vision, vIn > 0 && vOut < 1);

      // Banco de bruma / turbidez detrás del texto de cada estación.
      let fg = 0;
      let fgStation = 0;
      STATIONS.forEach(([p0, p1], i) => {
        const v = ease(seg(sp, p0 - 0.05, p0)) * (1 - ease(seg(sp, p1, p1 + 0.03)));
        if (v > fg) {
          fg = v;
          fgStation = i;
        }
      });
      const air = atmosphere(depth);
      if (fg > 0) {
        if (fgStation === 0) {
          murk.style.setProperty("--murk-a", "#cfe0ec");
          murk.style.setProperty("--murk-b", "#c3d8e6");
          murk.style.setProperty("--murk-c", "#b9d2e3");
          murk.style.setProperty("--murk-hi", "#e4f0f8");
        } else {
          murk.style.setProperty("--murk-a", air.bg);
          murk.style.setProperty("--murk-b", mixColor(air.bg, "#000000", 0.1));
          murk.style.setProperty("--murk-c", mixColor(air.bg, "#000000", 0.18));
          murk.style.setProperty("--murk-hi", mixColor(air.bg, "#ffffff", 0.12));
        }
        murk.style.opacity = String(fg);
        murk.style.transform = rm ? "" : `translate3d(${(fg - 1) * 18 + sx * -10}vw, ${sy * -6}px, 0)`;
      }
      setVis(murk, fg > 0);

      // Estaciones: texto y dots.
      stations.forEach(({ el, head, words }, i) => {
        const [p0, p1] = STATIONS[i];
        const tIn = rm ? (sp >= p0 - 0.03 && sp < p1 + 0.005 ? 1 : 0) : seg(sp, p0 - 0.03, p0 + 0.035);
        const tOut = rm ? 0 : seg(sp, p1 - 0.02, p1 + 0.005);
        const ho = clamp(tIn * 2 - 0.2) * (1 - tOut);
        for (const hd of head) {
          hd.style.opacity = String(rm ? tIn : ho);
          hd.style.transform = rm ? "" : `translateY(${(1 - tIn) * 24 - tOut * 40}px)`;
          hd.style.filter = rm ? "" : `blur(${(1 - tIn) * 8 + tOut * 10}px)`;
        }
        const n = words.length || 1;
        words.forEach((w, wi) => {
          const k = rm ? tIn : clamp(tIn * 2.2 - (wi / n) * 1.2);
          w.style.opacity = String(rm ? tIn : (0.15 + 0.85 * k) * (1 - tOut));
          w.style.filter = rm ? "" : `blur(${(1 - k) * 6 + tOut * 10}px)`;
        });
        setVis(el, tIn > 0 && tOut < 1);

        const group = groups[i];
        if (!group) return;
        const active = sp >= p0 - 0.01 && sp <= p1 + 0.005;
        if (group.el.inert === active) {
          group.el.inert = !active;
          // Al dejar la estación se cierra su expediente: en táctil la selección no
          // caduca sola y la hoja taparía el resto del descenso.
          const selected = useIcebergStore.getState().selectedOperationId;
          if (!active && selected && group.dots.some((b) => b.dataset.hs === selected)) {
            useIcebergStore.getState().setSelectedOperation(null);
          }
        }
        const delta = 0.03 / (group.dots.length || 1);
        group.dots.forEach((btn, di) => {
          const k = rm ? (active ? 1 : 0) : seg(sp, p0 + di * delta, p0 + di * delta + 0.015);
          const s = k * (1 - tOut);
          btn.style.transform = rm ? `scale(${s})` : `translate3d(${sx * -8}px, ${sy * -6}px, 0) scale(${s})`;
        });
      });

      // Fin del descenso.
      const sIn = seg(sp, 0.86, 0.9);
      cred.style.opacity = String(sIn);
      cred.style.transform = rm ? "" : `translateY(${(1 - sIn) * 30}px)`;
      cred.style.filter = rm || sIn === 1 ? "" : `blur(${(1 - sIn) * 8}px)`;
      setVis(cred, sIn > 0);
      const cIn = ease(seg(sp, 0.87, 0.92));
      card.style.opacity = String(cIn);
      card.style.transform = rm
        ? ""
        : `translate3d(${sx * -14}px, ${(1 - cIn) * 60 + sy * -10}px, 0) rotateY(${sx * 8}deg) rotateX(${-sy * 8}deg)`;
      setVis(card, cIn > 0);
      count.textContent = String(Math.round(total * (rm ? (cIn > 0 ? 1 : 0) : seg(sp, 0.88, 0.94))));
      line.style.strokeDashoffset = String(lineLength * (1 - (rm ? 1 : seg(sp, 0.885, 0.95))));
      let anyRow = false;
      featRows.forEach((row, i) => {
        const k = ease(seg(sp, 0.88 + i * 0.012, 0.92 + i * 0.012));
        row.style.opacity = String(k);
        row.style.transform = rm ? "" : `translateX(${(1 - k) * 40}px)`;
        anyRow ||= k > 0;
      });
      setVis(feats, anyRow);

      // Cruce de la línea de flotación.
      const w = seg(vt, C.waterlineVt - 0.012, C.waterlineVt + 0.012);
      splash.style.transform = `translateY(${(1 - w) * 140 - 20}%)`;
      splash.style.opacity = String(Math.sin(Math.PI * w) * 0.55);
      setVis(splash, !rm && w > 0 && w < 1);

      // Atmósfera.
      stage.style.background = air.bg;
      atmo.style.setProperty("--vig", (air.vignette * 0.8).toFixed(3));
      atmo.style.setProperty("--grain", (air.grain * 3).toFixed(3));
      if (snow) {
        const under = vt >= C.waterlineVt;
        snow.update(dt, rm ? 0 : Math.round(air.particles * (lowPower ? 50 : 140)), (vt - lastVt) * H * 2.2, under && !rm);
      }
      lastVt = vt;

      // Store: el raíl, el panel y el botón de subir lo leen de aquí.
      const store = useIcebergStore.getState();
      store.setScrollProgress(sp);
      store.setActiveLevel(level);
    };

    const start = () => {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    layout();
    const observer = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
    observer.observe(story);
    const onResize = () => layout();
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.fonts?.ready.then(() => layout());

    return () => {
      stop();
      observer.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointer);
    };
  }, [orientation, plates, reducedMotion, lowPower, noHover, total]);

  const crop = (key: "fl1" | "fl3") => {
    const [x, y, w, h] = C.floeCrops[key];
    return {
      box: { aspectRatio: `${w} / ${h}` },
      img: { width: `${(1200 / w) * 100}%`, left: `${(-x / w) * 100}%`, top: `${(-y / h) * 100}%` },
    };
  };
  const fl1 = crop("fl1");
  const fl3 = crop("fl3");
  const [m0, m1, m2, m3] = C.cutoutMask;
  const cutoutMask = `linear-gradient(90deg, transparent ${m0}%, #000 ${m1}%, #000 ${m2}%, transparent ${m3}%)`;

  return (
    <div ref={rootRef} className={`${styles.descent} ${reducedMotion ? styles.still : ""}`} data-focus="0">
      <section ref={storyRef} id="story" className={styles.story}>
        <div
          ref={stageRef}
          className={styles.stage}
          onPointerDown={(e) => {
            if (!(e.target as Element).closest("[data-hs], [data-dossier], a, button")) {
              useIcebergStore.getState().setSelectedOperation(null);
            }
          }}
        >
          {/* 1 · Cámara: canvas del vídeo, plates de alta resolución y bruma */}
          <div className={styles.cam} data-cam>
            <canvas ref={canvasRef} aria-hidden />
            {/* eslint-disable-next-line @next/next/no-img-element -- posición en px con coverFit; next/image no casaría con el canvas */}
            <img data-r="plate" className={styles.plate} alt="" aria-hidden style={{ opacity: 0 }} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              data-r="hero"
              className={styles.plate}
              src={asset("/iceberg/hero.webp")}
              alt=""
              aria-hidden
              fetchPriority="high"
            />
            <div data-r="mist" className={styles.mist} />
          </div>

          {/* 2 · Vídeo fuente: diminuto pero dentro del viewport (Chrome Android pausa los de fuera) */}
          {!plates && <video ref={videoRef} className={styles.video} muted playsInline aria-hidden />}

          {/* 3–5 · Nieve, viñeta + grano y banco de bruma */}
          <canvas ref={snowRef} className={styles.snow} aria-hidden />
          <div data-r="atmo" className={styles.atmo} />
          <div data-r="murk" className={styles.murk} aria-hidden>
            <div className={styles.m0} />
            <div className={styles.m1} />
            <div className={styles.m2} />
          </div>

          {/* 6 · L0: titular del hero, detrás de los picos */}
          <div data-r="l0" className={styles.layer}>
            <div data-r="herocopy" className={styles.heroCopy}>
              <span className={`${styles.chip} ${styles.chipSurface}`}>{t("heroChip", { count: total })}</span>
              <h1 data-r="h1" className={styles.h1}>
                <span className={styles.line}>
                  <span data-r="h1inner">{t("headline")}</span>
                </span>
              </h1>
            </div>
          </div>

          {/* 7 · Recorte frontal: los picos por delante del titular */}
          <div data-r="camf" className={`${styles.cam} ${styles.camF}`} data-cam>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              data-r="cutout"
              className={styles.plate}
              src={asset("/iceberg/hero-cutout.webp")}
              alt=""
              aria-hidden
              style={{ WebkitMaskImage: cutoutMask, maskImage: cutoutMask }}
            />
          </div>

          {/* 8 · Témpanos */}
          <div className={`${styles.floe} ${styles.fl1}`} style={fl1.box} data-floe data-x="-0.4" data-y="0.8" data-depth="1.3">
            <div className={styles.bob}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={asset("/iceberg/floes.webp")} alt="" aria-hidden style={fl1.img} />
            </div>
          </div>
          <div className={`${styles.floe} ${styles.fl3}`} style={fl3.box} data-floe data-x="1" data-y="0.7" data-depth="1.8">
            <div className={styles.bob}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={asset("/iceberg/floes.webp")} alt="" aria-hidden style={fl3.img} />
            </div>
          </div>

          {/* 9 · Dots: misma caja y transformación que la cámara, pegados al hielo */}
          <div className={`${styles.cam} ${styles.camD}`} data-cam>
            {LEVEL_NUMBERS.map((n) => (
              <div key={`${orientation}-${n}`} className={styles.group} data-group={n} inert>
                {placements[n].map(({ op, fx, fy, rank }) => (
                  <Hotspot key={op.id} operation={op} fx={fx} fy={fy} rank={rank} levelName={levelName(n)} onActivate={activate} />
                ))}
              </div>
            ))}
          </div>

          {/* 10 · L1: HUD, pie y pista del hero */}
          <div data-r="l1" className={styles.layer}>
            <div data-r="hud" className={styles.hud}>
              <span className={styles.cross} aria-hidden />
              <span className={`${styles.chip} ${styles.chipSurface}`}>{t("hudLevel")}</span>
              <pre className={styles.hudPre}>
                {`${t("hudFiles").padEnd(8)}${total}\n${t("hudAccess").padEnd(8)}${t("hudPublic")}`}
              </pre>
              <span className={styles.hudFrame} aria-hidden />
            </div>
            <p data-r="caption" className={styles.caption}>
              {t("caption")}
            </p>
            <p data-r="hint" className={styles.hint}>
              <span className={styles.hintIcon} aria-hidden />
              {t("scrollHint")}
            </p>
          </div>

          {/* L2: visión */}
          <div className={styles.layer}>
            <div data-r="vision" className={styles.vision}>
              <span data-fade className={`${styles.chip} ${styles.chipSurface}`}>
                {t("visionChip")}
              </span>
              <h2>
                <Words text={t("visionTitle")} />
              </h2>
              <p data-fade>{t("visionBody")}</p>
            </div>
          </div>

          {/* L3: estaciones */}
          <div className={styles.layer}>
            {LEVEL_NUMBERS.map((n) => {
              const lv = ICEBERG_LEVELS[n - 1];
              return (
                <div key={n} className={styles.station} data-station={n}>
                  <div className={styles.dim}>
                    <span data-head className={`${styles.chip} ${n === 1 ? styles.chipSurface : styles.chipDeep}`}>
                      {t("stationChip", { level: n, count: byLevel[n].length })}
                    </span>
                    <h2 data-head style={{ color: lv.labelColor }}>
                      {levelName(n)}
                    </h2>
                    <p data-head className={styles.cls} style={{ color: lv.subtitleColor }}>
                      {tIceberg(`levels.${n}`)}
                    </p>
                    <p className={`${styles.lead} ${n === 1 ? styles.leadSurface : styles.leadDeep}`} style={{ color: lv.labelColor }}>
                      <Words text={t(`lead.${n}`)} />
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* L4: fin del descenso */}
          <div className={`${styles.layer} ${styles.end}`}>
            <div data-r="cred" className={styles.cred}>
              <span className={`${styles.chip} ${styles.chipDeep}`}>{t("endChip")}</span>
              <h3>{t("endTitle", { count: total })}</h3>
            </div>
            <div data-r="card" className={styles.card}>
              <h4>{t("cardTitle")}</h4>
              <p className={styles.cardNote}>{t("cardNote", { count: sources })}</p>
              <p className={styles.big}>
                <strong data-r="count">{total}</strong>
                <span>{t("cardUnit")}</span>
              </p>
              <span className={`${styles.chip} ${styles.chipDeep} ${styles.cardTag}`}>L1 → L5</span>
              <svg className={styles.chart} width="220" height="70" viewBox="0 0 220 70" aria-hidden>
                <polyline
                  data-r="line"
                  points={chartPoints.map((pt) => pt.join(",")).join(" ")}
                  fill="none"
                  stroke="var(--glint)"
                  strokeWidth="1.6"
                />
                {chartPoints.map(([x, y], i) => {
                  const top = byLevel[i + 1].length === maxCount;
                  return <circle key={i} cx={x} cy={y} r={top ? 3.4 : 2.4} fill={top ? "var(--glint)" : "#fff"} />;
                })}
              </svg>
              <p className={styles.chartFoot}>L1 · L2 · L3 · L4 · L5</p>
            </div>
            <nav data-r="feats" className={styles.feats} aria-label={tIceberg("clickToExplore")}>
              {LEVEL_NUMBERS.map((n) => (
                <Link key={n} href={`/${locale}/catalog/?level=${n}`} className={styles.feat} data-feat>
                  <span>{String(n).padStart(2, "0")}</span>
                  <span>{t("levelRow", { name: levelName(n), classification: tIceberg(`levels.${n}`) })}</span>
                  <span>{byLevel[n].length}</span>
                  <span aria-hidden>→</span>
                </Link>
              ))}
            </nav>
          </div>

          <div data-r="splash" className={styles.splash} aria-hidden />

          {/* 11 · Expediente, raíl de profundidad y subir */}
          <ClassifiedPanel operations={operations} />
          <ScrollDepthIndicator reducedMotion={reducedMotion} onSelectLevel={jumpToLevel} />
          <ScrollToTopButton onScrollToTop={scrollToTop} reducedMotion={reducedMotion} />
        </div>
      </section>
    </div>
  );
}
