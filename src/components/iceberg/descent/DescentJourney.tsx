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
  descendProgress,
  dotIn,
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
  stationText,
  visionText,
  type Orientation,
  type Rect,
} from "@/lib/iceberg-descent";
import profileCalibration from "@/lib/iceberg-profile.calibration.json";
import {
  alignRows,
  profileMinDist,
  profileRegion,
  rowExtent,
  splashAt,
  toScreen,
  viewAt,
  worldToImage,
  type ProfileCalibration,
  type View,
  type Viewport,
} from "@/lib/iceberg-profile";
import { ICEBERG_LEVELS } from "../constants";
import { useIcebergStore } from "../useIcebergStore";
import { useIcebergPreferences } from "../useIcebergPreferences";
import ClassifiedPanel from "../ClassifiedPanel";
import ScrollDepthIndicator from "../ScrollDepthIndicator";
import ProfileRail from "../ProfileRail";
import ScrollToTopButton from "../ScrollToTopButton";
import type { IcebergOperation } from "../types";
import Hotspot from "./Hotspot";
import { FrameCache } from "./useFrameCache";
import { ProfileRenderer } from "./ProfileRenderer";
import { MarineSnow } from "./MarineSnow";
import styles from "./descent.module.css";

interface Props {
  operations: IcebergOperation[];
  locale: string;
}

const LEVEL_NUMBERS = [1, 2, 3, 4, 5] as const;

/* ─── Perfil (vertical) ─────────────────────────────────────────────────── */

const PROFILE = profileCalibration as unknown as ProfileCalibration;
/** Alto de las filas del final (zona táctil de 44 px). */
const FEAT_ROW = 44;
/** Margen izquierdo de las etiquetas N1…N5 del hero. */
const BAND_LEFT = 18;
/**
 * Un punto por zona, en px de imagen: la mitad de la zona dentro del hielo y
 * el borde izquierdo de la silueta a esa altura. Ahí apuntan las etiquetas del
 * hero y las hairlines del final.
 */
const ZONE_ANCHORS = (() => {
  const ys = PROFILE.outline.map(([, y]) => y);
  const [iceTop, iceBottom] = [Math.min(...ys), Math.max(...ys)];
  return PROFILE.bands.map(([top, bottom]) => {
    const iy = (Math.max(top, iceTop) + Math.min(bottom, iceBottom)) / 2;
    return { iy, ix: rowExtent(PROFILE.outline, iy)?.[0] ?? PROFILE.width / 2 };
  });
})();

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

/**
 * Px de scroll que recorren el progreso 0…1: el alto de la historia menos una
 * pantalla y menos la cola (--tail), el tramo final en el que el escenario ya
 * no cambia y el panel del archivo sube sobre él.
 */
function scrollRange(story: HTMLElement): number {
  const tail = story.querySelector<HTMLElement>("[data-r=tail]")?.offsetHeight ?? 0;
  return story.offsetHeight - window.innerHeight - tail;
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
  const [orientation, setOrientation] = useState<Orientation>(() =>
    window.innerWidth >= window.innerHeight ? "landscape" : "portrait",
  );
  // En vertical, el perfil completo del iceberg en un canvas; en horizontal, la película.
  const profile = orientation === "portrait";
  const plates = !profile && (reducedMotion || saveData || failed);

  const rootRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const snowRef = useRef<HTMLCanvasElement>(null);
  const cacheRef = useRef<FrameCache | null>(null);
  const profileRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<ProfileRenderer | null>(null);
  /** Progreso al girar el dispositivo: el recorrido mide 1200vh y el mismo scroll cae en otro punto. */
  const resumeRef = useRef<number | null>(null);

  const byLevel = useMemo(() => {
    const out: Record<number, IcebergOperation[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    for (const op of operations) out[op.icebergLevel]?.push(op);
    return out;
  }, [operations]);
  const total = operations.length;
  const sources = useMemo(() => operations.reduce((sum, op) => sum + (op.sourceCount ?? 0), 0), [operations]);
  const maxCount = Math.max(...LEVEL_NUMBERS.map((n) => byLevel[n].length), 1);
  const chartPoints = LEVEL_NUMBERS.map((n) => [10 + (n - 1) * 50, 64 - (byLevel[n].length / maxCount) * 54]);

  // Colocación de los dots: pura y determinista, por nivel y modo. En el perfil,
  // fx/fy son px de la imagen virtual; en la película, del frame 1600×900.
  const placements = useMemo(() => {
    const out: Record<number, { op: IcebergOperation; fx: number; fy: number; rank: number }[]> = {};
    for (const n of LEVEL_NUMBERS) {
      const ops = byLevel[n];
      const { dots } = profile
        ? placeDots(ops, profileRegion(PROFILE, n), profileMinDist(PROFILE, n), `level-${n}`)
        : placeDots(ops, C.regions.landscape[n], 70, `level-${n}`);
      out[n] = dots.map((d) => ({ ...d, op: ops.find((o) => o.id === d.id)! }));
    }
    return out;
  }, [byLevel, profile]);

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
    // Posición en el documento: offsetTop es relativo a .descent y no cuenta la cabecera del sitio.
    return story.getBoundingClientRect().top + window.scrollY + sp * scrollRange(story);
  }, []);

  const jumpToLevel = useCallback(
    (level: number) => {
      window.scrollTo({ top: progressTarget(jumpProgress(level)), behavior: reducedMotion ? "instant" : "smooth" });
    },
    [progressTarget, reducedMotion],
  );

  // La pista del hero: baja hasta la visión, la primera parada del descenso.
  const descend = useCallback(() => {
    window.scrollTo({ top: progressTarget(descendProgress), behavior: reducedMotion ? "instant" : "smooth" });
  }, [progressTarget, reducedMotion]);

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

  // Caché de frames del vídeo (no existe en modo plates ni en el perfil).
  useEffect(() => {
    if (profile || plates || !videoRef.current || !canvasRef.current) return;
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
  }, [profile, plates, lowPower]);

  // El perfil en canvas: la vista general al montar y las tiras según el encuadre.
  useEffect(() => {
    if (!profile || !profileRef.current) return;
    const renderer = new ProfileRenderer(profileRef.current, PROFILE, {
      src: (file) => asset(`/iceberg/${file}`),
      prefetch: !saveData,
      dprCap: lowPower ? 1.5 : 2,
    });
    rendererRef.current = renderer;
    renderer.start();
    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [profile, saveData, lowPower]);

  // Al girar el dispositivo cambian los dots: el expediente abierto se cierra.
  useEffect(() => () => useIcebergStore.getState().setSelectedOperation(null), [profile]);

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
    // Solo en la película (horizontal); en el perfil no se montan.
    const heroImg = root.querySelector<HTMLImageElement>("[data-r=hero]");
    const plateImg = root.querySelector<HTMLImageElement>("[data-r=plate]");
    const cutoutBox = root.querySelector<HTMLElement>("[data-r=camf]");
    const cutoutImg = root.querySelector<HTMLImageElement>("[data-r=cutout]");
    const hud = root.querySelector<HTMLElement>("[data-r=hud]");
    const mist = root.querySelector<HTMLElement>("[data-r=mist]");
    const canvas = canvasRef.current;
    const floes = qa<HTMLElement>("[data-floe]");
    // Solo en el perfil (vertical).
    const bandsLayer = root.querySelector<HTMLElement>("[data-r=bands]");
    const bandLabels = qa<HTMLElement>("[data-band]");
    const foldProbe = root.querySelector<HTMLElement>("[data-r=fold]");
    // Comunes.
    const atmo = q("[data-r=atmo]");
    const murk = q("[data-r=murk]");
    const l0 = q("[data-r=l0]");
    const heroCopy = q("[data-r=herocopy]");
    const h1 = q("[data-r=h1]");
    const h1Inner = q("[data-r=h1inner]");
    const l1 = q("[data-r=l1]");
    const caption = q("[data-r=caption]");
    const hint = q("[data-r=hint]");
    const vision = q("[data-r=vision]");
    const visionWords = qa<HTMLElement>("[data-w]", vision);
    const visionFade = qa<HTMLElement>("[data-fade]", vision);
    const stations = qa<HTMLElement>("[data-station]").map((el) => ({
      el,
      head: qa<HTMLElement>("[data-head]", el),
      words: qa<HTMLElement>("[data-w]", el),
    }));
    const groups = qa<HTMLElement>("[data-group]").map((el) => {
      const dots = qa<HTMLButtonElement>("[data-hs]", el);
      return { el, dots, pos: dots.map((b) => [Number(b.dataset.fx), Number(b.dataset.fy)] as const) };
    });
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
    let vp: Viewport = { w: 0, h: 0 };
    let lineLength = 0;
    let stationFits: ReturnType<typeof coverFit>[] = [];
    let plateStation = -1;
    /** Perfil: dónde acaba cada bloque de texto (lo mide layoutProfile). */
    let copyBottoms: { vision: number; stations: number[]; cred: number } | null = null;
    /** Perfil: el --copy-bottom escrito en el escenario; -1 sin texto a la vista, null sin escribir. */
    let copyBottom: number | null = null;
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

    /* ── Maquetación de la película: hero, HUD, titular y dots sobre el frame ── */
    const layoutFilm = () => {
      const cw = W * 1.06;
      const ch = H * 1.12;
      const ox = -0.03 * W;
      const oy = -0.09 * H;
      const heroFit = coverFit(cw, ch, C.frameW / 2);
      placeImg(heroImg!, heroFit);
      placeImg(cutoutImg!, heroFit);
      stationFits = C.focusX.map((fx) => coverFit(cw, ch, fx));
      if (plateStation >= 0) placeImg(plateImg!, stationFits[plateStation]);

      // Reposo de cámara del arranque (.06H). Con movimiento reducido `.cam` no
      // lleva transformación y los picos quedan esa altura más arriba.
      const rest = rm ? 0 : 0.06 * H;

      // HUD sobre la cara de la cúpula.
      hud!.style.left = `${ox + heroFit.dx + C.hud[0] * heroFit.s}px`;
      hud!.style.top = `${oy + heroFit.dy + C.hud[1] * heroFit.s + rest}px`;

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
        const sides = placeLabels(inputs, { w: W, h: H }, avoid);
        dots.forEach((btn) => (btn.dataset.side = sides.get(btn.dataset.hs!) ?? "none"));
        el.dataset.ready = "1";
      });
    };

    /* ── Maquetación del perfil: el canvas y las filas del final ── */
    const layoutProfile = () => {
      // Las capas de cámara no se mueven: el encuadre lo pinta el canvas.
      for (const c of cam) c.style.transform = "";
      h1.style.fontSize = "";
      heroCopy.style.top = "";
      groups.forEach(({ el, dots }) => {
        dots.forEach((btn) => (btn.dataset.side = "none"));
        el.dataset.ready = "1";
      });
      rendererRef.current?.resize();
      // Dónde acaba cada bloque de texto (visión, estaciones, final), en px del
      // escenario: la etiqueta del minimapa no sube por encima del que se ve. Sin
      // transformaciones (offset*): sus capas son absolutas y cubren el escenario.
      const bottomOf = (el: HTMLElement) => Math.round(el.offsetTop + el.offsetHeight);
      copyBottoms = { vision: bottomOf(vision), stations: stations.map(({ el }) => bottomOf(el)), cred: bottomOf(cred) };
      copyBottom = null;

      // Final: cada fila a la altura de su franja en la vista general de salida.
      const end = viewAt(PROFILE, 1, vp);
      const anchors = ZONE_ANCHORS.map(({ ix, iy }) => toScreen(PROFILE, end, vp, ix, iy));
      const credBottom = cred.offsetTop + cred.offsetHeight;
      const fold = foldProbe?.offsetHeight ?? 0;
      const rows = alignRows(
        anchors.map(([, y]) => y),
        FEAT_ROW,
        credBottom + 12,
        H - fold - 24,
      );
      if (rows) {
        delete feats.dataset.stacked;
        const rowLeft = 18;
        const rowRight = Math.round(0.56 * W) - 12;
        feats.style.setProperty("--row-w", `${rowRight - rowLeft}px`);
        const water = toScreen(PROFILE, end, vp, 0, PROFILE.waterline)[1];
        featRows.forEach((row, i) => {
          row.style.top = `${rows[i]}px`;
          row.dataset.tone = rows[i] < water ? "sky" : "water";
          // Hairline desde el final de la fila hasta el borde del hielo, en su franja.
          const dx = anchors[i][0] - 4 - (rowRight + 6);
          const dy = anchors[i][1] - rows[i];
          row.style.setProperty("--len", `${Math.max(0, Math.hypot(dx, dy))}px`);
          row.style.setProperty("--ang", `${Math.atan2(dy, dx)}rad`);
        });
      } else {
        feats.dataset.stacked = "1";
        feats.style.removeProperty("--row-w");
        for (const row of featRows) {
          row.style.top = "";
          delete row.dataset.tone;
        }
      }
    };

    /* ── Maquetación: al cargar, en resize y con las fuentes listas ── */
    const layout = () => {
      W = stage.clientWidth;
      H = stage.clientHeight;
      vp = { w: W, h: H };
      const nextOrientation: Orientation = W >= H ? "landscape" : "portrait";
      if (nextOrientation !== orientation) {
        resumeRef.current = sp;
        setOrientation(nextOrientation);
        return;
      }
      if (profile) layoutProfile();
      else layoutFilm();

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
      const range = scrollRange(story);
      return range > 0 ? clamp(-story.getBoundingClientRect().top / range) : 0;
    };
    let sp = progressNow();
    if (resumeRef.current !== null) {
      // Recién girado: vuelve al mismo punto del descenso en el otro modo.
      sp = resumeRef.current;
      resumeRef.current = null;
      window.scrollTo({ top: progressTarget(sp), behavior: "instant" });
    }
    let lastVt = scrub(sp);
    let lastCy: number | null = null;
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

      // Respiración de la cámara en las mesetas.
      let breathe = 0;
      for (const [p0, p1] of STATIONS) breathe = Math.max(breathe, Math.sin(Math.PI * seg(sp, p0 - 0.02, p1 + 0.02)) * 0.02);

      // Perfil: el encuadre del canvas, con la respiración y el parallax del puntero.
      let view: View | null = null;
      if (profile) {
        const v = { ...viewAt(PROFILE, sp, vp, rm) };
        if (!rm) {
          v.scale *= 1 + breathe;
          v.cx += (sx * 18) / v.scale;
        }
        view = v;
        rendererRef.current?.setView(v);
        rendererRef.current?.draw();
      } else {
        // Vídeo
        if (cache) {
          cache.setWant(frameIndex(vt, C.frames, lowPower ? 2 : 1));
          cache.setFocus(focusXAt(sp));
        }
        // Cámara: empuje inicial, respiración en las mesetas y parallax del puntero.
        const vpush = ease(seg(sp, 0.05, 0.2));
        const camT = rm
          ? "none"
          : `translate3d(${-sx * 18}px, ${-sy * 12 + (1 - vpush) * H * 0.06}px, 0) scale(${1 + 0.02 * (1 - vpush) + breathe})`;
        for (const c of cam) c.style.transform = camT;
      }
      const shown = plates ? -1 : (cache?.shown ?? -1);

      // Relevo del hero y plates de estación (solo en la película).
      if (profile) {
        // Nada: el perfil no tiene hero ni plates.
      } else if (plates) {
        if (canvas) canvas.style.visibility = "hidden";
        const onHero = sp < 0.17;
        heroImg!.style.opacity = onHero ? "1" : "0";
        const n = level - 1;
        if (plateStation !== n) {
          plateStation = n;
          plateImg!.src = asset(`/iceberg/plate-${n + 1}.webp`);
          placeImg(plateImg!, stationFits[n]);
        }
        plateImg!.style.opacity = onHero ? "0" : "1";
        cutoutBox!.style.opacity = String(1 - seg(sp, 0.03, 0.06));
        setVis(cutoutBox!, sp < 0.06);
      } else {
        const ho = shown < 0 ? 0 : shown === 0 ? seg(sp, 0.03, 0.06) : 1;
        heroImg!.style.opacity = String(1 - ho);
        setVis(heroImg!, ho < 1);
        cutoutBox!.style.opacity = String(1 - ho);
        setVis(cutoutBox!, ho < 1);
        let n = -1;
        STATIONS.forEach(([p0, p1], i) => {
          if (sp > p0 - 0.03 && sp < p1 + 0.03) n = i;
        });
        if (n >= 0 && plateStation !== n) {
          plateStation = n;
          plateImg!.style.opacity = "0";
          plateImg!.src = asset(`/iceberg/plate-${n + 1}.webp`);
          placeImg(plateImg!, stationFits[n]);
        }
        if (n >= 0 && n < 4 && sp > STATIONS[n][0] && !preloaded.has(n + 1)) {
          preloaded.add(n + 1);
          new Image().src = asset(`/iceberg/plate-${n + 2}.webp`);
        }
        const [p0, p1] = n >= 0 ? STATIONS[n] : [0, 0];
        const po = n >= 0 && shown === C.stationFrames[n] ? Math.min(seg(sp, p0, p0 + 0.015), 1 - seg(sp, p1 - 0.015, p1)) : 0;
        plateImg!.style.opacity = String(po);
        setVis(plateImg!, po > 0);
      }

      // Hero: titular, HUD, pie y pista.
      const h = rm ? (sp > 0.07 ? 1 : 0) : seg(sp, 0.015, 0.07);
      heroCopy.style.transform = rm ? "" : `translate3d(${-sx * 10}px, ${-h * 80 - sy * 6}px, 0) scale(${1 + h * 0.12})`;
      heroCopy.style.filter = rm || h === 0 ? "" : `blur(${h * 14}px)`;
      heroCopy.style.opacity = String(1 - h);
      setVis(l0, h < 1);
      if (hud) {
        const hudFade = rm ? 1 - h : 1 - seg(sp, 0.015, 0.06);
        hud.style.opacity = String(hudFade);
        hud.style.transform = rm ? "" : `translate3d(${sx * 26}px, ${sy * 18 - h * 40}px, 0)`;
      }
      const footFade = rm ? 1 - h : 1 - seg(sp, 0.008, 0.04);
      caption.style.opacity = String(footFade);
      hint.style.opacity = String(footFade);
      // Es un botón: transparente no debe recibir toques ni foco.
      setVis(hint, footFade > 0);
      // Al principio la cabecera del sitio empuja el escenario: lo que va anclado
      // abajo sube lo mismo para no quedar bajo el pliegue.
      const pushed = Math.max(0, story.getBoundingClientRect().top);
      if (pushed !== lastPushed) {
        lastPushed = pushed;
        l1.style.setProperty("--pushed", `${pushed}px`);
      }
      setVis(l1, h < 1);

      // Perfil: etiquetas N1…N5 junto a la silueta, mientras se ve la vista general.
      if (bandsLayer && view) {
        bandsLayer.style.opacity = String(1 - h);
        setVis(bandsLayer, h < 1);
        if (h < 1) {
          bandLabels.forEach((el, i) => {
            const [x, y] = toScreen(PROFILE, view, vp, ZONE_ANCHORS[i].ix, ZONE_ANCHORS[i].iy);
            el.style.transform = `translate3d(0, ${y}px, 0) translateY(-100%)`;
            el.style.setProperty("--reach", `${Math.max(0, x - 6 - BAND_LEFT)}px`);
          });
        }
      }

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
      if (mist) mist.style.opacity = String(1 - seg(sp, 0.3, 0.34));

      // Visión (durante la aproximación).
      const vision01 = visionText(sp);
      const vIn = rm ? (sp > 0.09 && sp < 0.18 ? 1 : 0) : vision01.vIn;
      const vOut = rm ? 0 : vision01.vOut;
      visionWords.forEach((w, i) => {
        // Escalonado proporcional al número de palabras: con un paso fijo por
        // palabra, a partir de la novena no llegaban nunca a verse enteras.
        const k = rm ? vIn : clamp(vIn * 1.6 - (i / visionWords.length) * 0.6);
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
      // El bloque de texto a la vista (perfil): el minimapa no pone su etiqueta encima.
      let copy = vIn > 0 && vOut < 1 ? (copyBottoms?.vision ?? -1) : -1;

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
        murk.style.transform =
          rm || profile ? "" : `translate3d(${(fg - 1) * 18 + sx * -10}vw, ${sy * -6}px, 0)`;
      }
      setVis(murk, fg > 0);

      // Estaciones: texto y dots.
      stations.forEach(({ el, head, words }, i) => {
        const [p0, p1] = STATIONS[i];
        const phase = stationText(sp, i);
        const tIn = rm ? (phase.tIn > 0 && phase.tOut < 1 ? 1 : 0) : phase.tIn;
        const tOut = rm ? 0 : phase.tOut;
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
        if (tIn > 0 && tOut < 1) copy = copyBottoms?.stations[i] ?? -1;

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
        // En el perfil los dots siguen al encuadre: solo los del grupo que se ve.
        if (view && tIn > 0 && tOut < 1) {
          group.dots.forEach((btn, di) => {
            const [x, y] = toScreen(PROFILE, view, vp, group.pos[di][0], group.pos[di][1]);
            btn.style.left = `${x}px`;
            btn.style.top = `${y}px`;
          });
        }
        group.dots.forEach((btn, di) => {
          const k = rm ? (active ? 1 : 0) : dotIn(sp, i, di, group.dots.length);
          const s = k * (1 - tOut);
          btn.style.transform =
            rm || profile ? `scale(${s})` : `translate3d(${sx * -8}px, ${sy * -6}px, 0) scale(${s})`;
        });
      });

      // Fin del descenso.
      const sIn = seg(sp, 0.86, 0.9);
      cred.style.opacity = String(sIn);
      cred.style.transform = rm ? "" : `translateY(${(1 - sIn) * 30}px)`;
      cred.style.filter = rm || sIn === 1 ? "" : `blur(${(1 - sIn) * 8}px)`;
      setVis(cred, sIn > 0);
      if (sIn > 0) copy = copyBottoms?.cred ?? -1;
      if (profile && copy !== copyBottom) {
        copyBottom = copy;
        if (copy < 0) stage.style.removeProperty("--copy-bottom");
        else stage.style.setProperty("--copy-bottom", `${copy}px`);
      }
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

      // Cruce de la línea de flotación: en el perfil, al bajar de la superficie entre dos estaciones.
      const waterIy = view ? worldToImage(PROFILE, 0, view.cy)[1] : 0;
      const w = view ? splashAt(PROFILE, sp, vp) : seg(vt, C.waterlineVt - 0.012, C.waterlineVt + 0.012);
      splash.style.transform = `translateY(${(1 - w) * 140 - 20}%)`;
      splash.style.opacity = String(Math.sin(Math.PI * w) * 0.55);
      setVis(splash, !rm && w > 0 && w < 1);

      // Atmósfera.
      stage.style.background = air.bg;
      atmo.style.setProperty("--vig", (air.vignette * 0.8).toFixed(3));
      atmo.style.setProperty("--grain", (air.grain * 3).toFixed(3));
      if (snow) {
        const under = view ? waterIy > PROFILE.waterline : vt >= C.waterlineVt;
        // Lo que sube la escena en px: el avance del vídeo o el descenso del encuadre.
        const rise = view ? (lastCy === null ? 0 : (lastCy - view.cy) * view.scale) : (vt - lastVt) * H * 2.2;
        snow.update(dt, rm ? 0 : Math.round(air.particles * (lowPower ? 50 : 140)), rise, under && !rm);
      }
      lastVt = vt;
      lastCy = view ? view.cy : null;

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
    // Sin overflow: clip (Safari < 16) el escenario aún se puede desplazar: se devuelve a su sitio.
    const unscroll = () => {
      if (stage.scrollLeft || stage.scrollTop) stage.scrollTo(0, 0);
    };
    stage.addEventListener("scroll", unscroll, { passive: true });

    return () => {
      stop();
      observer.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointer);
      stage.removeEventListener("scroll", unscroll);
    };
  }, [orientation, profile, plates, reducedMotion, lowPower, noHover, total, progressTarget]);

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
    <div
      ref={rootRef}
      className={`${styles.descent} ${reducedMotion ? styles.still : ""}`}
      data-focus="0"
      data-mode={profile ? "profile" : "film"}
    >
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
          {/* 1 · Cámara: el perfil en canvas (vertical) o el canvas del vídeo, plates y bruma (horizontal) */}
          <div className={styles.cam} data-cam>
            {profile ? (
              <canvas key="profile" ref={profileRef} data-r="profile" aria-hidden />
            ) : (
              <>
                <canvas key="film" ref={canvasRef} aria-hidden />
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
              </>
            )}
          </div>

          {/* 2 · Vídeo fuente: diminuto pero dentro del viewport (Chrome Android pausa los de fuera) */}
          {!profile && !plates && <video ref={videoRef} className={styles.video} muted playsInline aria-hidden />}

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

          {/* 6b · Perfil: códigos de nivel (N1…N5) junto a la silueta de la vista general. Los nombres no
              caben entre el borde y el hielo; salen en cada estación. */}
          {profile && (
            <div data-r="bands" className={styles.bands} aria-hidden>
              {LEVEL_NUMBERS.map((n) => (
                <span key={n} data-band className={styles.bandLbl} style={{ color: ICEBERG_LEVELS[n - 1].labelColor }}>
                  {t("levelCode", { level: n })}
                </span>
              ))}
            </div>
          )}

          {/* 7 · Recorte frontal: los picos por delante del titular */}
          {!profile && (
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

          )}

          {/* 8 · Témpanos */}
          {!profile && (
            <>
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
            </>
          )}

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
            {!profile && (
              <div data-r="hud" className={styles.hud}>
                <span className={styles.cross} aria-hidden />
                <span className={`${styles.chip} ${styles.chipSurface}`}>{t("hudLevel")}</span>
                <pre className={styles.hudPre}>
                  {`${t("hudFiles").padEnd(8)}${total}\n${t("hudAccess").padEnd(8)}${t("hudPublic")}`}
                </pre>
                <span className={styles.hudFrame} aria-hidden />
              </div>
            )}
            <p data-r="caption" className={styles.caption}>
              {t("caption")}
            </p>
            <button type="button" data-r="hint" className={styles.hint} onClick={descend}>
              <span className={styles.hintIcon} aria-hidden />
              {t("scrollHint")}
            </button>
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
                  <span>
                    <span className={styles.featFull}>
                      {t("levelRow", { name: levelName(n), classification: tIceberg(`levels.${n}`) })}
                    </span>
                    {/* Alineadas con su franja (perfil) solo cabe el nombre. */}
                    <span className={styles.featShort}>{levelName(n)}</span>
                  </span>
                  <span>{byLevel[n].length}</span>
                  <span aria-hidden>→</span>
                  <i className={styles.leader} aria-hidden />
                </Link>
              ))}
            </nav>
          </div>

          <div data-r="splash" className={styles.splash} aria-hidden />
          {/* Mide --fold (la barra del navegador) para colocar las filas del final */}
          <div data-r="fold" className={styles.foldProbe} aria-hidden />
          {/* Mide --tail, la cola del recorrido (ver scrollRange) */}
          <div data-r="tail" className={styles.tailProbe} aria-hidden />

          {/* 11 · Expediente, raíl de profundidad (el minimapa en vertical) y subir */}
          <ClassifiedPanel operations={operations} />
          {profile ? (
            <ProfileRail calibration={PROFILE} onSelectLevel={jumpToLevel} reducedMotion={reducedMotion} />
          ) : (
            <ScrollDepthIndicator reducedMotion={reducedMotion} onSelectLevel={jumpToLevel} />
          )}
          <ScrollToTopButton onScrollToTop={scrollToTop} reducedMotion={reducedMotion} />
        </div>
      </section>
    </div>
  );
}
