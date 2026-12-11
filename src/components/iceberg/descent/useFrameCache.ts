import { DESCENT_CALIBRATION, FPS, coverFit } from "@/lib/iceberg-descent";

interface FrameCacheOptions {
  src: string;
  /** 1 = todos los frames; 2 = uno de cada dos (más los de estación). */
  step: number;
  /** Tope del DPR del canvas visible. */
  dprCap: number;
  /** El vídeo no arranca: la web pasa a modo plates. */
  onFail: () => void;
}

/**
 * Caché de frames del descenso.
 *
 * El vídeo no se busca en vivo (`seek` por scroll da tirones en todos los
 * navegadores): se reproduce una vez al cargar, cada frame se guarda como JPEG
 * en memoria y el canvas pinta el que toque. Los huecos que deja la
 * reproducción se rellenan después buscando frame a frame.
 */
export class FrameCache {
  /** Último frame pintado en el canvas (-1 = ninguno todavía). */
  shown = -1;
  private frames: (Blob | undefined)[] = [];
  private pending = new Set<number>();
  private nf = 0;
  private want = 0;
  private focusX = DESCENT_CALIBRATION.frameW / 2;
  private drawnKey = "";
  private drawing = false;
  private disposed = false;
  private rvfc: number | null = null;
  private timeout: ReturnType<typeof setTimeout> | null = null;
  private capture: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private needed: (i: number) => boolean = () => true;
  private video: HTMLVideoElement;
  private canvas: HTMLCanvasElement;
  private opts: FrameCacheOptions;

  constructor(video: HTMLVideoElement, canvas: HTMLCanvasElement, opts: FrameCacheOptions) {
    this.video = video;
    this.canvas = canvas;
    this.opts = opts;
    this.capture = document.createElement("canvas");
    this.ctx = canvas.getContext("2d");
  }

  start() {
    const v = this.video;
    // Por propiedad: React no refleja `muted` en el DOM y sin él falla el autoplay.
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.preload = "auto";
    this.timeout = setTimeout(() => {
      if (!this.nf) this.fail();
    }, 5000);
    const onLoaded = () => {
      if (this.disposed || this.nf) return;
      if (this.timeout) clearTimeout(this.timeout);
      this.nf = Math.max(2, Math.round(v.duration * FPS));
      this.frames = new Array(this.nf);
      const stations = new Set(DESCENT_CALIBRATION.stationFrames);
      this.needed = (i) => i % this.opts.step === 0 || i === this.nf - 1 || stations.has(i);
      this.capture.width = v.videoWidth;
      this.capture.height = v.videoHeight;
      // El frame 0 primero: de él depende el relevo del hero.
      this.grab(0, 0.9).then(() => this.drawWant());
      this.play();
    };
    v.addEventListener("loadeddata", onLoaded, { once: true });
    // Un fallo de descodificación a mitad de la carga (pasa con decodificadores por
    // hardware de algunos Android) deja el vídeo parado y el descenso en negro: mejor
    // las plates. dispose() marca `disposed` antes de vaciar el src, así que no cuenta.
    v.addEventListener("error", () => this.fail(), { once: true });
    v.src = this.opts.src;
    if (v.readyState >= 2) onLoaded();
  }

  private fail() {
    if (this.disposed) return;
    this.opts.onFail();
  }

  private play() {
    const v = this.video;
    v.playbackRate = 2;
    const hasRvfc = typeof v.requestVideoFrameCallback === "function";
    v.play().then(
      () => {
        if (!hasRvfc) return;
        const onFrame = (_: number, meta: VideoFrameCallbackMetadata) => {
          if (this.disposed) return;
          const i = Math.min(this.nf - 1, Math.round(meta.mediaTime * FPS));
          if (i > 0 && this.needed(i) && !this.frames[i]) this.grab(i, 0.86);
          if (!v.ended) this.rvfc = v.requestVideoFrameCallback(onFrame);
        };
        this.rvfc = v.requestVideoFrameCallback(onFrame);
      },
      () => this.fail(),
    );
    v.addEventListener("ended", () => this.fillGaps(), { once: true });
    if (!hasRvfc) v.addEventListener("playing", () => v.pause(), { once: true });
    if (!hasRvfc) v.addEventListener("pause", () => this.fillGaps(), { once: true });
  }

  /** Recorre los frames que faltan buscando uno a uno. */
  private async fillGaps() {
    const v = this.video;
    // Chrome codifica los JPEG en tiempo ocioso y van con retraso respecto a la
    // reproducción: hay que esperarlos antes de decidir qué falta, o se busca
    // frame a frame lo que ya estaba en cola.
    while (this.pending.size && !this.disposed) await new Promise((r) => setTimeout(r, 100));
    for (let i = 0; i < this.nf && !this.disposed; i++) {
      if (!this.needed(i) || this.frames[i]) continue;
      // A mitad del intervalo del frame: en el borde exacto algunos navegadores muestran el anterior.
      const t = Math.min((i + 0.3) / FPS, v.duration - 0.01);
      await new Promise<void>((resolve) => {
        v.addEventListener("seeked", () => resolve(), { once: true });
        v.currentTime = t;
      });
      // Un servidor sin peticiones Range deja el vídeo sin `seekable` y la búsqueda
      // vuelve a 0: guardar ese frame como `i` pintaría el hero en mitad del abismo.
      // Sin el frame, `nearest()` usa el vecino cacheado más próximo.
      if (Math.abs(v.currentTime - t) > 0.5 / FPS) continue;
      await this.grab(i, 0.86);
    }
  }

  private async grab(i: number, quality: number) {
    if (this.pending.has(i)) return;
    this.pending.add(i);
    const ctx = this.capture.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(this.video, 0, 0, this.capture.width, this.capture.height);
    // toBlob toma la instantánea al llamarlo: el vídeo puede seguir avanzando.
    const blob = await new Promise<Blob | null>((resolve) => this.capture.toBlob(resolve, "image/jpeg", quality));
    this.pending.delete(i);
    if (!blob || this.disposed) return;
    this.frames[i] = blob;
    if (Math.abs(i - this.want) <= Math.abs(this.shown - this.want) || this.shown < 0) this.drawWant();
  }

  /** Frame que pide el scroll. */
  setWant(i: number) {
    if (i === this.want) return;
    this.want = i;
    this.drawWant();
  }

  /** Encuadre (x de interés) o tamaño nuevos: hay que repintar aunque el frame sea el mismo. */
  setFocus(focusX: number) {
    const fx = Math.round(focusX);
    if (fx === Math.round(this.focusX) && this.drawnKey === this.layoutKey()) return;
    this.focusX = fx;
    this.drawWant();
  }

  private layoutKey() {
    return `${this.canvas.clientWidth}x${this.canvas.clientHeight}@${Math.round(this.focusX)}`;
  }

  private nearest(target: number): number {
    for (let k = 0; k < this.nf; k++) {
      if (this.frames[target - k]) return target - k;
      if (this.frames[target + k]) return target + k;
    }
    return -1;
  }

  private async drawWant() {
    if (this.drawing || this.disposed || !this.ctx) return;
    this.drawing = true;
    try {
      for (;;) {
        const index = this.nearest(this.want);
        const key = this.layoutKey();
        if (index < 0 || (index === this.shown && key === this.drawnKey)) break;
        const bitmap = await createImageBitmap(this.frames[index]!);
        if (this.disposed) {
          bitmap.close();
          break;
        }
        this.paint(bitmap);
        bitmap.close();
        this.shown = index;
        this.drawnKey = key;
      }
    } finally {
      this.drawing = false;
    }
  }

  private paint(bitmap: ImageBitmap) {
    const c = this.canvas;
    const w = c.clientWidth;
    const h = c.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.opts.dprCap);
    const bw = Math.round(w * dpr);
    const bh = Math.round(h * dpr);
    if (c.width !== bw || c.height !== bh) {
      c.width = bw;
      c.height = bh;
    }
    const fit = coverFit(w, h, this.focusX);
    this.ctx!.drawImage(bitmap, fit.dx * dpr, fit.dy * dpr, fit.dw * dpr, fit.dh * dpr);
  }

  dispose() {
    this.disposed = true;
    if (this.timeout) clearTimeout(this.timeout);
    const v = this.video;
    if (this.rvfc !== null && "cancelVideoFrameCallback" in v) v.cancelVideoFrameCallback(this.rvfc);
    v.pause();
    v.removeAttribute("src");
    v.load();
    this.frames.fill(undefined);
  }
}
