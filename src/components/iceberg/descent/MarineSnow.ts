/**
 * Nieve marina en un canvas 2D a DPR 1: el sedimento que sube al bajar.
 *
 * Mientras la estación está congelada es lo único que se mueve dentro del
 * agua, así que mantiene vivo el plano. Sin React: lo pinta el bucle del
 * descenso.
 */
interface Mote {
  x: number;
  y: number;
  r: number;
  a: number;
  vx: number;
  vy: number;
}

export class MarineSnow {
  private ctx: CanvasRenderingContext2D | null;
  private motes: Mote[] = [];
  private w = 0;
  private h = 0;
  private visible = false;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
  }

  resize() {
    this.w = this.canvas.width = this.canvas.clientWidth;
    this.h = this.canvas.height = this.canvas.clientHeight;
  }

  private spawn(anywhere: boolean): Mote {
    return {
      x: Math.random() * this.w,
      y: anywhere ? Math.random() * this.h : this.h + 4,
      r: 0.6 + Math.random() * 1.2,
      a: 0.15 + Math.random() * 0.35,
      vx: (Math.random() - 0.5) * 8,
      vy: -(6 + Math.random() * 8),
    };
  }

  /** Avanza `dt` ms; `rise` son los px que sube todo por el avance del vídeo. */
  update(dt: number, count: number, rise: number, visible: boolean) {
    if (!this.ctx) return;
    if (!visible) {
      if (this.visible) this.ctx.clearRect(0, 0, this.w, this.h);
      this.visible = false;
      return;
    }
    this.visible = true;
    while (this.motes.length < count) this.motes.push(this.spawn(true));
    if (this.motes.length > count) this.motes.length = count;

    const s = dt / 1000;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      m.x += m.vx * s;
      m.y += m.vy * s - rise;
      if (m.y < -4 || m.y > this.h + 8 || m.x < -4 || m.x > this.w + 4) {
        this.motes[i] = this.spawn(m.y > this.h + 8);
        continue;
      }
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(220,235,255,${m.a})`;
      ctx.fill();
    }
  }
}
