// The panels keep their original layout and scroll-snap targets. During a
// handover, place both panels under the mast and scrub their artwork together.
import { phase, unit } from "./pictures";

/** A picture that is drawn live, and only while its panel can be seen. */
export type Scene = {
  /** How far its panel has come in, and how far it has gone out, from 0 to 1. */
  place(entered: number, left: number): void;
  run(on: boolean): void;
};

/** Browsers stop on whole pixels, and the header and panels need not be a whole number. */
const SETTLED = 2;

export function story(panels: HTMLElement[]) {
  const changes = document.querySelector<HTMLElement>(".changes")!;
  const map = document.querySelector<HTMLElement>(".topology")!;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const scenes = new Map<HTMLElement, Scene>();
  const previous = new Map<HTMLElement, number>();
  const progress = new Map<HTMLElement, [number, number]>();
  motion.addEventListener("change", () => previous.clear());

  function direct(panel: HTMLElement) {
    const scene = scenes.get(panel);
    const [entered, left] = progress.get(panel) ?? [0, 0];
    if (!scene) return;
    scene.run(entered > 0 && left < 1);
    if (motion.matches) scene.place(1, 0);
    else scene.place(entered, left);
  }

  return {
    /** A scene has loaded. It takes up wherever its panel has got to. */
    cast(panel: HTMLElement, scene: Scene) {
      scenes.set(panel, scene);
      direct(panel);
    },
    draw(rects: DOMRect[], top: number, height: number, offset: number) {
      panels.forEach((panel, i) => {
        const rect = rects[i];
        const enter =
          rect.top - top < (offset ? 0 : SETTLED) ? 0 : unit((rect.top - top) / height);
        const exit =
          top + height - rect.bottom < (offset ? 0 : SETTLED)
            ? 0
            : unit((top + height - rect.bottom) / height);
        const state = exit - enter;
        // Programmatic navigation uses fixed, subpixel-accurate positions.
        // Native touch scrolling still follows the measured scroll offset.
        if (previous.get(panel) === state) return;
        previous.set(panel, state);
        const active = Math.abs(state) < 1;
        panel.classList.toggle("crossing", active && state !== 0);
        panel.classList.toggle("here", active);
        const prop = (name: string, n: number) =>
          panel.style.setProperty(name, String(n));
        prop("--arrival", phase(1 - enter, 0.06, 0.78));
        prop("--detail", phase(1 - enter, 0.48, 0.98));
        prop("--depart", phase(exit, 0, 0.7));
        const lift =
          state < 0
            ? top - offset - rect.top
            : top - offset + height - rect.bottom;
        panel.style.transform =
          active && state !== 0 && !motion.matches
            ? "translate3d(0," + lift + "px,0)"
            : "";
        // The network comes up out of the region the globe dives into.
        if (panel === map) prop("--surface", phase(1 - enter, 0.3, 0.62));
        if (panel === changes) {
          const compare =
            enter > 0 && !motion.matches ? phase(1 - enter, 0.62, 0.92) : 1;
          prop("--compare", compare);
        }
        progress.set(panel, [1 - enter, exit]);
        direct(panel);
      });
    },
  };
}
