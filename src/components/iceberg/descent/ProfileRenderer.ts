import {
  backgroundStops,
  overviewIsEnough,
  toScreen,
  visibleStrips,
  type ProfileCalibration,
  type View,
  type Viewport,
} from "@/lib/iceberg-profile";

interface ProfileRendererOptions {
  /** URL pública de un fichero de `public/iceberg`. */
  src: (file: string) => string;
  /** Pedir también la tira siguiente hacia abajo (no con ahorro de datos). */
  prefetch: boolean;
  /** Tope del DPR del canvas. */
  dprCap?: number;
}

const WATERLINE = "rgba(255,255,255,.55)";
const WATERLINE_GLOW = 24;

/**
 * Pinta el perfil del iceberg en un canvas 2D para el móvil en vertical.
 *
 * Capas: el degradado del fondo, la imagen general (siempre) y encima las
 * tiras nítidas que ya han llegado, así que con red lenta se ve el hielo
 * borroso, nunca un hueco. Sin React: el bucle del descenso llama a
 * `setView` y `draw`; `draw` no hace nada si nada ha cambiado.
 */
export class ProfileRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private cal: ProfileCalibration;
  private opts: ProfileRendererOptions;
  private view: View | null = null;
  private vp: Viewport = { w: 0, h: 0 };
  private dpr = 1;
  private dirty = true;
  private disposed = false;
  private overview: HTMLImageElement | null = null;
  private strips = new Map<number, HTMLImageElement>();
  private requested = new Set<number>();
  private raf: number | null = null;

  constructor(canvas: HTMLCanvasElement, cal: ProfileCalibration, opts: ProfileRendererOptions) {
    this.canvas = canvas;
    this.cal = cal;
    this.opts = opts;
    this.ctx = canvas.getContext("2d");
  }

  /** Carga la imagen general y ajusta el canvas a su tamaño. */
  start() {
    this.resize();
    this.load(this.cal.overview.file, (img) => (this.overview = img));
  }

  setView(view: View) {
    const v = this.view;
    if (v && Math.abs(v.cx - view.cx) <= 1e-4 && Math.abs(v.cy - view.cy) <= 1e-4 && Math.abs(v.scale - view.scale) <= 1e-4)
      return;
    this.view = { ...view };
    this.dirty = true;
    this.request();
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.opts.dprCap ?? 2);
    const bw = Math.round(w * dpr);
    const bh = Math.round(h * dpr);
    if (bw === this.canvas.width && bh === this.canvas.height && w === this.vp.w && h === this.vp.h) return;
    this.canvas.width = bw;
    this.canvas.height = bh;
    this.vp = { w, h };
    this.dpr = dpr;
    this.dirty = true;
    this.request();
  }

  draw() {
    const ctx = this.ctx;
    const view = this.view;
    if (!this.dirty || !ctx || !view || !this.vp.w || !this.vp.h) return;
    this.dirty = false;
    const { cal, vp, dpr } = this;
    const sy = (iy: number) => toScreen(cal, view, vp, 0, iy)[1];
    const sx = (ix: number) => toScreen(cal, view, vp, ix, 0)[0];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Fondo: cielo, mar y abismo. El degradado repite sus extremos fuera de la imagen.
    const top = sy(0);
    const bottom = sy(cal.height);
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    for (const [y, color] of backgroundStops(cal)) gradient.addColorStop(y / cal.height, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, vp.w, vp.h);

    // 2. La imagen general, siempre debajo.
    if (this.overview) ctx.drawImage(this.overview, sx(0), top, sx(cal.width) - sx(0), bottom - top);

    // 3. Las tiras que ya han llegado, con los bordes en píxeles enteros del canvas: sin costuras.
    if (!overviewIsEnough(cal, view)) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const x0 = Math.round(sx(0) * dpr);
      const x1 = Math.round(sx(cal.width) * dpr);
      for (const i of visibleStrips(cal, view, vp, false)) {
        const img = this.strips.get(i);
        if (!img) continue;
        const strip = cal.strips[i];
        const y0 = Math.round(sy(strip.top) * dpr);
        const y1 = Math.round(sy(strip.top + strip.height) * dpr);
        ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // 4. La línea de flotación y un brillo justo debajo.
    const water = sy(cal.waterline);
    if (water > -WATERLINE_GLOW && water < vp.h + 1) {
      const glow = ctx.createLinearGradient(0, water, 0, water + WATERLINE_GLOW);
      glow.addColorStop(0, "rgba(255,255,255,.12)");
      glow.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, water, vp.w, WATERLINE_GLOW);
      ctx.fillStyle = WATERLINE;
      ctx.fillRect(0, Math.round(water * dpr) / dpr, vp.w, 1);
    }
  }

  dispose() {
    this.disposed = true;
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    for (const img of this.strips.values()) img.src = "";
    this.strips.clear();
    this.overview = null;
  }

  /** Pide las tiras que necesita la vista actual. */
  private request() {
    if (!this.view || !this.vp.w) return;
    for (const i of visibleStrips(this.cal, this.view, this.vp, this.opts.prefetch)) {
      if (this.requested.has(i)) continue;
      this.requested.add(i);
      this.load(this.cal.strips[i].file, (img) => this.strips.set(i, img));
    }
  }

  /** Carga una imagen; si falla se ignora (queda la general). */
  private load(file: string, done: (img: HTMLImageElement) => void) {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (this.disposed) return;
      done(img);
      this.invalidate();
    };
    img.src = this.opts.src(file);
  }

  /** Algo nuevo que pintar: se pinta en el siguiente frame aunque nadie haga scroll. */
  private invalidate() {
    this.dirty = true;
    if (this.raf !== null) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = null;
      this.draw();
    });
  }
}
