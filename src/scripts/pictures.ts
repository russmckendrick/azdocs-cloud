const still = matchMedia("(prefers-reduced-motion: reduce)");
export const reducedMotion = () => still.matches;

/** Calls back on every frame while it is wanted, and never when nobody can see it. */
export function ticker(draw: (now: number) => void) {
  let frame = 0;
  let wanted = false;
  const step = (now: number) => {
    draw(now);
    frame = wanted ? requestAnimationFrame(step) : 0;
  };
  return {
    run(on: boolean) {
      wanted = on;
      if (on && !frame) frame = requestAnimationFrame(step);
    },
    get running() {
      return wanted;
    },
  };
}

/** Matches a canvas to the box it fills, sharp but not wastefully so. */
export function fit(canvas: HTMLCanvasElement, most = 5e6) {
  const { clientWidth: width, clientHeight: height } = canvas;
  const ratio = Math.min(
    devicePixelRatio || 1,
    2,
    Math.sqrt(most / Math.max(1, width * height)),
  );
  const wide = Math.round(width * ratio);
  const high = Math.round(height * ratio);
  if (canvas.width !== wide || canvas.height !== high) {
    canvas.width = wide;
    canvas.height = high;
  }
  return { width, height, ratio };
}

export const unit = (n: number) => Math.max(0, Math.min(1, n));
/** Eases in and out between two moments. */
export function phase(t: number, start = 0, end = 1) {
  const x = unit((t - start) / (end - start));
  return x * x * (3 - 2 * x);
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
