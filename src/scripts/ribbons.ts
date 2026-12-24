// The lines behind the first section, drawn live. They set off from exactly where the
// still drawing in the page has them, so nothing jumps when this takes over.
import { fit, mix, phase, ticker } from "./pictures";
import type { Scene } from "./story";

type Point = [number, number];
type Line = { points: number[]; across: number[]; seat: number; strong: number; width: number };

// Each line runs through seven points: two curves that meet in the middle. The fifth is
// worked out from the third, which keeps the join smooth however the others move.
const upper = Array.from({ length: 48 }, (_, i): Line => {
  const t = i / 47;
  return {
    across: [-40, 280, 315, 815, 1320, 1640],
    points: [220 + t * 290, 270 - t * 100, 750 - t * 220, 520, 125 + t * 355, 335 - t * 175],
    seat: t,
    strong: 0.12 + 0.56 * (1 - t) ** 5,
    width: i ? 1 : 2,
  };
});
const lower = Array.from({ length: 32 }, (_, i): Line => {
  const t = i / 31;
  return {
    across: [-40, 295, 610, 860, 1250, 1640],
    points: [610 + t * 90, 505 - t * 480, 530, 445, 240 + t * 460, 620 - t * 230],
    seat: t + 2,
    strong: 0.08 + 0.32 * (1 - t) ** 4,
    width: 1,
  };
});
const lines = [...upper, ...lower];
/** Sparks that run along a few of them: which line, how long it takes, when it starts. */
const sparks = [
  [0, 9000, 0.1],
  [5, 12500, 0.55],
  [14, 15500, 0.8],
  [48, 11000, 0.35],
  [55, 14000, 0.72],
];

export function ribbons(panel: HTMLElement): Scene {
  const canvas = panel.querySelector<HTMLCanvasElement>("canvas.ribbons")!;
  const pen = canvas.getContext("2d")!;
  let began = 0;

  /** Where the line's seven points are now, in pixels. */
  function lie({ across, points, seat }: Line, now: number, grow: number, w: number, h: number) {
    const [a, b, c, d, e, f] = points.map((y, k): Point => {
      const sway =
        44 * Math.sin(now / 5200 + k * 1.7 + seat * 1.2) +
        20 * Math.sin(now / 3300 + k * 2.9 - seat * 0.8);
      return [(across[k] * w) / 1600, ((y + sway * grow) * h) / 800];
    });
    return [a, b, c, d, [2 * d[0] - c[0], 2 * d[1] - c[1]] as Point, e, f];
  }
  function along(points: Point[], u: number): Point {
    const [half, t] = u < 0.5 ? [0, u * 2] : [3, u * 2 - 1];
    const at = (axis: 0 | 1) => {
      const [p, q, r, s] = points.slice(half, half + 4).map((point) => point[axis]);
      return mix(mix(mix(p, q, t), mix(q, r, t), t), mix(mix(q, r, t), mix(r, s, t), t), t);
    };
    return [at(0), at(1)];
  }

  function draw(now: number) {
    const { width, height, ratio } = fit(canvas, 6e6);
    if (!width) return;
    began ||= now;
    const time = now - began;
    const grow = phase(time, 0, 5000);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    const ink = pen.createLinearGradient(0, 0, width, 0);
    ink.addColorStop(0, "#35caff");
    ink.addColorStop(0.19, "#8aedff");
    ink.addColorStop(0.48, "#176aff");
    ink.addColorStop(0.78, "#777fff");
    ink.addColorStop(1, "#cabaff");
    pen.strokeStyle = ink;
    for (const line of lines) {
      const [a, b, c, d, e, f, g] = lie(line, time, grow, width, height);
      pen.globalAlpha = line.strong;
      pen.lineWidth = line.width;
      pen.beginPath();
      pen.moveTo(...a);
      pen.bezierCurveTo(...b, ...c, ...d);
      pen.bezierCurveTo(...e, ...f, ...g);
      pen.stroke();
    }
    pen.strokeStyle = "#e2f7ff";
    pen.lineCap = "round";
    for (const [index, took, offset] of sparks) {
      const head = (((time / took + offset) % 1) + 1) % 1;
      const points = lie(lines[index], time, grow, width, height);
      const seen = grow * Math.sin(Math.PI * head);
      for (let i = 0; i < 16; i++) {
        const from = head - (0.075 * (16 - i)) / 16;
        if (from < 0) continue;
        pen.globalAlpha = seen * ((i + 1) / 16) ** 2;
        pen.lineWidth = 1 + (i / 16) * 2.2;
        pen.beginPath();
        pen.moveTo(...along(points, from));
        pen.lineTo(...along(points, from + 0.075 / 16));
        pen.stroke();
      }
    }
    pen.globalAlpha = 1;
    panel.classList.add("live");
  }

  const loop = ticker(draw);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let seen = false;
  function decide() {
    loop.run(seen && !still.matches);
    if (still.matches) panel.classList.remove("live");
  }
  still.addEventListener("change", decide);
  return {
    place() {},
    run(on: boolean) {
      seen = on;
      decide();
    },
  };
}
