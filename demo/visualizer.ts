const palette = [
  "#ffcb65",
  "#6ce0cb",
  "#96b5ff",
  "#ff8c98",
  "#c7f289",
  "#c1a0ff",
];
export const color = (i: number) => palette[i % palette.length];
const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
export const noteName = (n: number) => names[n % 12] + (Math.floor(n / 12) - 1);

interface Bar {
  pitch: number;
  trigger: number;
  start: number;
  end: number;
  level: number;
}
const historyFrames = 360;
export class PianoRoll {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tracks: Bar[][] = [];
  private frame = 0;
  private pending = false;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    new ResizeObserver(() => {
      const ratio = Math.min(devicePixelRatio, 2);
      canvas.width = canvas.clientWidth * ratio;
      canvas.height = canvas.clientHeight * ratio;
      this.ctx.scale(ratio, ratio);
      this.draw();
    }).observe(canvas);
  }
  reset(count: number) {
    this.tracks = Array.from({ length: count }, () => []);
    this.frame = 0;
    this.draw();
  }
  add(notes: Uint8Array, muted: boolean[]) {
    const count = this.tracks.length;
    for (let j = 0; j < notes.length; j += 3 * count) {
      this.frame++;
      for (let i = 0; i < count; i++) {
        const bars = this.tracks[i],
          k = j + i * 3;
        while (bars.length && bars[0].end <= this.frame - historyFrames)
          bars.shift();
        const level = notes[k + 1];
        if (!level || muted[i]) continue;
        const pitch = count === 4 && i === 3 ? -1 : notes[k],
          trigger = notes[k + 2];
        const last = bars.at(-1);
        if (
          last &&
          last.end === this.frame - 1 &&
          last.pitch === pitch &&
          last.trigger === trigger
        ) {
          last.end = this.frame;
        } else
          bars.push({
            pitch,
            trigger,
            level,
            start: this.frame - 1,
            end: this.frame,
          });
      }
    }
    if (!this.pending) {
      this.pending = true;
      requestAnimationFrame(() => {
        this.pending = false;
        this.draw();
      });
    }
  }
  private draw() {
    const c = this.ctx,
      w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    const left = 40,
      px = (w - left) / historyFrames,
      drums = this.tracks.length === 4;
    let low = 36,
      high = 84;
    for (const bars of this.tracks)
      for (const b of bars)
        if (b.pitch >= 0) {
          low = Math.min(low, b.pitch);
          high = Math.max(high, b.pitch);
        }
    const bottom = h - (drums ? 26 : 8),
      step = (bottom - 10) / (high - low + 1);
    const y = (pitch: number) =>
      pitch < 0 ? h - 11 : bottom - (pitch - low) * step;
    c.clearRect(0, 0, w, h);
    c.textBaseline = "middle";
    c.font = "11px system-ui";
    for (let i = low; i <= high; i++) {
      const line = i % 12 === 0;
      c.fillStyle = line ? "#303843" : "#171c23";
      c.fillRect(left, y(i), w - left, 1);
      if (line) {
        c.fillStyle = "#a2adbd";
        c.fillText(noteName(i), 10, y(i));
      }
    }
    if (drums) {
      c.fillStyle = "#a2adbd";
      c.fillText("FX", 10, h - 11);
    }
    c.fillStyle = "#28303a";
    for (let i = 0; i < historyFrames; i += 60)
      c.fillRect(left + i * px, 0, 1, h);
    this.tracks.forEach((bars, i) => {
      c.fillStyle = color(i);
      for (const b of bars) {
        const begin = Math.max(0, historyFrames - this.frame + b.start);
        const width = (historyFrames - this.frame + b.end - begin) * px;
        c.globalAlpha = 0.5 + b.level / 30;
        c.fillRect(
          left + begin * px,
          y(b.pitch) - step / 2,
          Math.max(1, width - 1),
          Math.max(2, step - 0.5),
        );
      }
    });
    c.globalAlpha = 1;
  }
}
