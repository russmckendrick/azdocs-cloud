import data from "../generated/network.json";
import sheet from "../generated/icons.webp?url";
import { fit, mix, phase, reducedMotion, ticker, unit } from "./pictures";

type Point = { x: number; y: number };
type Box = { x: number; y: number; w: number; h: number };
/** A picture of the network: what is lit, where it stands and how close we are. */
type Scene = {
  lit: Map<number, number>;
  stand: Map<number, Point>;
  focus: number;
  middle: Point;
  zoom: number;
  names: Set<number>;
  aside?: boolean;
};

const nodes = data.resources.map(([name, kind, icon, region, x, y], index) => ({
  index,
  name: String(name),
  kind: String(kind),
  icon: Number(icon),
  region: String(region),
  home: { x: Number(x), y: Number(y) },
  near: new Map<number, string>(),
  // What it looks like now, where it came from, and where it is going.
  x: Number(x),
  y: Number(y),
  light: 0,
  size: 1,
  was: { x: Number(x), y: Number(y), light: 0, size: 1 },
  goal: { x: Number(x), y: Number(y), light: 0, size: 1 },
  wait: 0,
}));
const links = data.links.map(([a, b, word]) => ({
  a: Number(a),
  b: Number(b),
  word: String(word),
}));
for (const { a, b, word } of links) {
  nodes[a].near.set(b, word);
  nodes[b].near.set(a, word);
}

const MOVE = 1150;
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const settle = (t: number) => 1 - (1 - t) ** 4;
const extent = (points: Point[]) => {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  return { middle: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, w: x1 - x0 + 1.4, h: y1 - y0 + 1.4 };
};

/** Every icon on its white tile, at three sizes, so small ones stay clean. */
function tiles(icons: HTMLImageElement) {
  const { cell, columns } = data;
  const count = Math.max(...nodes.map(({ icon }) => icon)) + 1;
  const sizes = [cell, cell / 2, cell / 4].map((size) => {
    const canvas = document.createElement("canvas");
    canvas.width = columns * size;
    canvas.height = Math.ceil(count / columns) * size;
    return { canvas, size };
  });
  const [full] = sizes;
  const pen = full.canvas.getContext("2d")!;
  for (let i = 0; i < count; i++) {
    const [x, y] = [(i % columns) * cell, Math.floor(i / columns) * cell];
    pen.fillStyle = "#fff";
    pen.beginPath();
    pen.roundRect(x + 1, y + 1, cell - 2, cell - 2, cell * 0.24);
    pen.fill();
    const pad = cell * 0.19;
    pen.drawImage(icons, x, y, cell, cell, x + pad, y + pad, cell - 2 * pad, cell - 2 * pad);
  }
  sizes.slice(1).forEach(({ canvas }, i) => {
    const smaller = canvas.getContext("2d")!;
    smaller.imageSmoothingQuality = "high";
    smaller.drawImage(sizes[i].canvas, 0, 0, canvas.width, canvas.height);
  });
  return (pen: CanvasRenderingContext2D, icon: number, x: number, y: number, wide: number, ratio: number) => {
    const { canvas, size } =
      sizes.findLast(({ size }) => size >= wide * ratio * 0.9) ?? full;
    pen.drawImage(
      canvas,
      (icon % columns) * size,
      Math.floor(icon / columns) * size,
      size,
      size,
      x - wide / 2,
      y - wide / 2,
      wide,
      wide,
    );
  };
}

export function network() {
  const section = document.querySelector<HTMLElement>(".topology")!;
  const canvas = section.querySelector("canvas")!;
  const pen = canvas.getContext("2d")!;
  const copy = section.querySelector<HTMLElement>(".copy")!;
  const heading = section.querySelector<HTMLElement>("h2")!;
  const journey = section.querySelector<HTMLElement>(".journey")!;
  const stops = [...section.querySelectorAll<HTMLElement>("[data-stop]")];
  const buttons = stops.map((stop) => stop.querySelector("button")!);
  const picked = section.querySelector<HTMLElement>("[data-picked]")!;
  const [regionName, regionText] = section.querySelectorAll<HTMLElement>("[data-here]");
  let region = nodes[0].region;
  let regionWords = "";
  let stop = 0;
  let free = -1;
  let over = -1;
  let stamp: ReturnType<typeof tiles> | undefined;
  let scene: Scene;
  let began = -1e9;
  let camera = { x: 0, y: 0, zoom: 24 };
  let before = { ...camera };
  let entering = 1;
  /** How much larger than usual the page's type is, on a large screen. */
  let scale = 1;
  let area: Box = { x: 0, y: 0, w: 1, h: 1 };

  /** The part of the panel that the words leave clear. */
  function measure(width: number, height: number): Box {
    scale = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
    if (width > 900) {
      // The coloured line of the heading can be wider than the column it is in.
      const words = heading.querySelector("em")!.getBoundingClientRect().right;
      const edge = section.getBoundingClientRect().left;
      const x = Math.max(copy.offsetLeft + copy.offsetWidth, words - edge) + 34 * scale;
      return { x, y: 26, w: width - x - 64 * scale, h: height - 52 };
    }
    const top = heading.offsetTop + heading.offsetHeight + 14;
    const bottom = journey.offsetTop - 14;
    return { x: 10, y: top, w: width - 20, h: Math.max(180, bottom - top) };
  }

  const whole = (members: number[], most: number): Pick<Scene, "middle" | "zoom"> => {
    const { middle, w, h } = extent(members.map((i) => nodes[i].home));
    return { middle, zoom: Math.min(most, area.w / w, area.h / h) };
  };

  function regionScene(): Scene {
    const members = nodes.filter((node) => node.region === region).map(({ index }) => index);
    return {
      lit: new Map(members.map((i) => [i, 1])),
      stand: new Map(),
      focus: -1,
      names: new Set(),
      ...whole(members, 74 * scale),
    };
  }

  /** One resource, with everything it is linked to drawn up around it. */
  function around(focus: number): Scene {
    const { home, near } = nodes[focus];
    const ring = [...near.keys()].sort(
      (a, b) =>
        Math.atan2(nodes[a].home.y - home.y, nodes[a].home.x - home.x) -
        Math.atan2(nodes[b].home.y - home.y, nodes[b].home.x - home.x),
    );
    const few = ring.length <= 9;
    const narrow = area.w < 480;
    const zoom = few
      ? Math.min(100 * scale, area.w / 6.2, area.h / 5.2)
      : Math.min(66 * scale, area.w / 9.4, area.h / 8.4);
    const wide = Math.min(few ? 3.3 : 5.2, (area.w / 2 - (narrow ? 44 : 84 * scale)) / zoom);
    // A narrow screen has height to spare, which the names under the middle need.
    const tall = Math.min(few ? (narrow ? 3.7 : 2.45) : 4.1, (area.h / 2 - (narrow ? 50 : 66 * scale)) / zoom);
    const stand = new Map([[focus, { ...home }]]);
    // Start where the first neighbour already is, but not straight up or down, where
    // two names would meet.
    const start = few ? -Math.PI / 2 + Math.PI / Math.max(2, ring.length) : -Math.PI / 2;
    const inner = few ? 0 : Math.round(ring.length * 0.36);
    ring.forEach((index, i) => {
      const within = i % Math.max(1, Math.round(ring.length / Math.max(1, inner))) === 0;
      const close = !few && within;
      const angle = start + (i / ring.length) * Math.PI * 2;
      const reach = close ? 0.58 : 1;
      stand.set(index, {
        x: home.x + Math.cos(angle) * wide * reach,
        y: home.y + Math.sin(angle) * tall * reach,
      });
    });
    return {
      lit: new Map([...stand.keys()].map((i) => [i, 1])),
      stand,
      focus,
      middle: { ...home },
      zoom,
      names: new Set(few ? stand.keys() : [focus]),
    };
  }

  /** Resources in the order they connect, in a line that can be read along. */
  function along(route: number[]): Scene {
    const { middle } = extent(route.map((i) => nodes[i].home));
    const upright = area.w < 560;
    const zoom = upright
      ? Math.min(74, area.h / (route.length * 1.32))
      : Math.min(104 * scale, area.w / (route.length * 1.72));
    const stand = new Map(
      route.map((index, i) => {
        const step = i - (route.length - 1) / 2;
        const sway = i % 2 ? 1 : -1;
        return [
          index,
          upright
            ? { x: middle.x + sway * 1.05, y: middle.y + step * 1.26 }
            : { x: middle.x + step * 1.66, y: middle.y + sway * 0.95 },
        ];
      }),
    );
    return {
      lit: new Map(route.map((i) => [i, 1])),
      stand,
      focus: -1,
      middle,
      zoom,
      names: new Set(route),
      aside: upright,
    };
  }

  /** Lights what one resource reaches, and what those reach in turn. */
  function reach(focus: number): Scene {
    const lit = new Map([[focus, 1]]);
    let edge = [focus];
    for (const strength of [0.92, 0.55]) {
      edge = edge.flatMap((i) => [...nodes[i].near.keys()]).filter((i) => !lit.has(i));
      for (const i of edge) lit.set(i, strength);
    }
    const close = [focus, ...nodes[focus].near.keys()];
    return {
      lit,
      stand: new Map(),
      focus,
      names: new Set([focus]),
      ...whole(close, 60 * scale),
    };
  }

  function compose(): Scene {
    if (free >= 0) return around(free);
    if (stop === 0) return regionScene();
    const members = data.journey[stop - 1].nodes;
    if (!members.length) {
      const all = nodes.map(({ index }) => index);
      return {
        lit: new Map(all.map((i) => [i, 1])),
        stand: new Map(),
        focus: -1,
        names: new Set(),
        ...whole(all, 60 * scale),
      };
    }
    if (members.length > 1) return along(members);
    return nodes[members[0]].near.size > 9 ? reach(members[0]) : around(members[0]);
  }

  function show(at = performance.now()) {
    area = measure(canvas.clientWidth, canvas.clientHeight);
    scene = compose();
    before = { ...camera };
    began = at;
    const { stand, lit, middle, focus } = scene;
    // What is not in the picture steps back from what is.
    const clear = stand.size ? Math.max(area.w, area.h) / scene.zoom / 2 + 0.6 : 0;
    for (const node of nodes) {
      const { x, y, light, size } = node;
      node.was = { x, y, light, size };
      const placed = stand.get(node.index);
      const strength = lit.get(node.index) ?? 0;
      let to = placed ?? node.home;
      if (!placed && clear) {
        const dx = node.home.x - middle.x;
        const dy = node.home.y - middle.y;
        const far = Math.hypot(dx, dy) || 0.1;
        const out = far + clear * 0.75 * Math.exp(-far / clear);
        to = { x: middle.x + (dx / far) * out, y: middle.y + (dy / far) * out };
      }
      node.goal = {
        ...to,
        light: strength,
        size: node.index === focus ? 1.3 : strength ? 1 : stand.size ? 0.62 : 0.86,
      };
      const from = focus >= 0 ? nodes[focus].home : middle;
      node.wait = strength
        ? Math.min(520, Math.hypot(to.x - from.x, to.y - from.y) * (stand.size ? 60 : 24))
        : 0;
    }
    refresh();
  }

  function draw(now: number) {
    const { width, height, ratio } = fit(canvas);
    if (!width || !scene) return;
    const still = reducedMotion();
    const time = still ? 1e9 : now - began;
    const glide = ease(unit(time / (MOVE + 150)));
    const far =
      Math.hypot(scene.middle.x - before.x, scene.middle.y - before.y) / 26;
    camera = {
      x: mix(before.x, scene.middle.x, glide),
      y: mix(before.y, scene.middle.y, glide),
      zoom:
        Math.exp(mix(Math.log(before.zoom), Math.log(scene.zoom), glide)) *
        (1 - Math.sin(Math.PI * glide) * Math.min(0.42, far)),
    };
    const come = phase(entering, 0.3, 0.96);
    const zoom = camera.zoom * (0.5 + 0.5 * come);
    const centre = { x: area.x + area.w / 2, y: area.y + area.h / 2 };
    for (const node of nodes) {
      const t = settle(unit((time - node.wait) / MOVE));
      const { was, goal } = node;
      node.x = mix(was.x, goal.x, t);
      node.y = mix(was.y, goal.y, t);
      node.light = mix(was.light, goal.light, t);
      node.size = mix(was.size, goal.size, t);
    }
    const drift = still ? 0 : 0.035;
    const spot = ({ index, x, y }: (typeof nodes)[number]) => ({
      x:
        centre.x +
        (x - camera.x + Math.sin(now / 2300 + index * 1.7) * drift) * zoom * (0.25 + 0.75 * come),
      y:
        centre.y +
        (y - camera.y + Math.cos(now / 2700 + index * 2.3) * drift) * zoom * (0.25 + 0.75 * come),
    });
    const spots = nodes.map(spot);

    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.lineCap = "round";
    const busy = scene.lit.size > 40;
    links.forEach(({ a, b }, i) => {
      const [p, q] = [spots[a], spots[b]];
      const both = Math.min(nodes[a].light, nodes[b].light);
      const joined =
        scene.focus < 0 || busy || a === scene.focus || b === scene.focus ? both : both * 0.25;
      pen.strokeStyle = `rgba(${mix(112, 92, joined)},${mix(140, 182, joined)},${mix(190, 255, joined)},${(0.12 + joined * (busy ? 0.5 : 0.75)) * come})`;
      pen.lineWidth = mix(1, busy ? 1.4 : 2.2, joined);
      pen.beginPath();
      pen.moveTo(p.x, p.y);
      pen.lineTo(q.x, q.y);
      pen.stroke();
      if (still || joined < 0.4 || (busy && i % 3)) return;
      // Something travelling the link, from one end to the other and round again.
      const t = (now / (busy ? 2900 : 1900) + i * 0.37) % 1.35;
      if (t > 1) return;
      const at = { x: mix(p.x, q.x, t), y: mix(p.y, q.y, t) };
      const reach = busy ? 6 : 11;
      const shine = pen.createRadialGradient(at.x, at.y, 0, at.x, at.y, reach);
      const strength = Math.sin(Math.PI * t) * joined * come;
      shine.addColorStop(0, `rgba(214,244,255,${strength})`);
      shine.addColorStop(0.3, `rgba(110,205,255,${strength * 0.6})`);
      shine.addColorStop(1, "rgba(60,150,255,0)");
      pen.fillStyle = shine;
      pen.fillRect(at.x - reach, at.y - reach, reach * 2, reach * 2);
    });

    const order = [...nodes].sort((a, b) => a.light - b.light);
    for (const node of order) {
      const { x, y } = spots[node.index];
      const wide = Math.max(5, zoom * 0.8 * node.size);
      if (x < -wide || y < -wide || x > width + wide || y > height + wide) continue;
      const alpha = mix(scene.stand.size ? 0.1 : 0.2, 1, node.light) * come;
      if (node.index === scene.focus && node.light > 0.5) {
        const shine = pen.createRadialGradient(x, y, wide * 0.3, x, y, wide * 1.5);
        shine.addColorStop(0, "rgba(60,150,255,.55)");
        shine.addColorStop(1, "rgba(40,120,255,0)");
        pen.fillStyle = shine;
        pen.fillRect(x - wide * 1.5, y - wide * 1.5, wide * 3, wide * 3);
      }
      pen.globalAlpha = alpha;
      if (stamp) stamp(pen, node.icon, x, y, wide, ratio);
      else {
        pen.fillStyle = "#fff";
        pen.beginPath();
        pen.roundRect(x - wide / 2, y - wide / 2, wide, wide, wide * 0.24);
        pen.fill();
      }
      if (node.index === over || node.index === scene.focus) {
        pen.strokeStyle = "#57b6ff";
        pen.lineWidth = Math.max(2, wide * 0.035);
        pen.beginPath();
        pen.roundRect(x - wide / 2 - 4, y - wide / 2 - 4, wide + 8, wide + 8, wide * 0.24 + 4);
        pen.stroke();
      }
      pen.globalAlpha = 1;
    }
    if (come > 0.9) write(spots, zoom, unit((time - 520) / 420), width);
  }

  const font = (size: number, weight: number) =>
    `${weight} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
  /** Names beside the resources in the picture, and what joins them. */
  function write(spots: Point[], zoom: number, shown: number, width: number) {
    const tight = area.w < 480;
    pen.textBaseline = "middle";
    pen.textAlign = "center";
    if (shown > 0 && scene.stand.size && scene.names.size > 1) {
      pen.globalAlpha = shown;
      pen.font = font(tight ? 11 : 13 * scale, 600);
      for (const { a, b, word } of links) {
        const told =
          scene.focus < 0
            ? Math.abs([...scene.stand.keys()].indexOf(a) - [...scene.stand.keys()].indexOf(b)) === 1
            : a === scene.focus || b === scene.focus;
        if (!told || !scene.stand.has(a) || !scene.stand.has(b)) continue;
        const [p, q] = [spots[a], spots[b]];
        // Below the resource in the middle is its name, so go further along there.
        const below = Math.max(p.y, q.y) > spots[Math.max(0, scene.focus)].y + 12;
        const away = below ? (tight ? 0.73 : 0.63) : 0.5;
        const t = scene.focus < 0 ? 0.5 : a === scene.focus ? away : 1 - away;
        const at = { x: mix(p.x, q.x, t), y: mix(p.y, q.y, t) };
        const wide = pen.measureText(word).width + (tight ? 14 : 20 * scale);
        const high = tight ? 20 : 25 * scale;
        pen.fillStyle = "#0b1a33";
        pen.strokeStyle = "#4f9dffa6";
        pen.lineWidth = 1;
        pen.beginPath();
        pen.roundRect(at.x - wide / 2, at.y - high / 2, wide, high, high / 2);
        pen.fill();
        pen.stroke();
        pen.fillStyle = "#cfe7ff";
        pen.fillText(word, at.x, at.y + 0.5);
      }
    }
    const named = new Set(shown > 0 ? scene.names : []);
    if (over >= 0) named.add(over);
    for (const index of named) {
      const node = nodes[index];
      const { x, y } = spots[index];
      const main = index === scene.focus;
      const half = (zoom * 0.8 * node.size) / 2;
      const size = tight ? 12 : (main ? 17 : 14) * scale;
      pen.globalAlpha = index === over ? 1 : shown * node.light;
      pen.font = font(size, 650);
      const long = pen.measureText(node.name).width;
      pen.font = font(tight ? 11 : 13 * scale, 500);
      const kind = pen.measureText(node.kind).width;
      const wide = Math.max(long, kind);
      let [left, top] = [x, y + half + size * 1.05 + (main ? 7 : 3)];
      // In a picture that has been arranged, names go on the outside of it.
      if (scene.stand.has(index) && !main && y < area.y + area.h / 2 - half)
        top = y - half - size * 1.95;
      if (scene.aside && index !== over) {
        const outward = x < width / 2 ? 1 : -1;
        left = x + outward * (half + 10 + wide / 2);
        top = y - size * 0.55;
      }
      left = Math.max(wide / 2 + 6, Math.min(width - wide / 2 - 6, left));
      if ((index === over && !scene.names.has(index)) || !scene.stand.size) {
        pen.fillStyle = "#0a1831f5";
        pen.strokeStyle = "#4f9dff66";
        pen.lineWidth = 1;
        pen.beginPath();
        pen.roundRect(left - wide / 2 - 15, top - size, wide + 30, size * 3.3, 13);
        pen.fill();
        pen.stroke();
      }
      pen.fillStyle = "#fff";
      pen.font = font(size, 650);
      pen.fillText(node.name, left, top);
      pen.fillStyle = "#a9bdd8";
      pen.font = font(tight ? 11 : 13 * scale, 500);
      pen.fillText(node.kind, left, top + size * 1.25);
    }
    pen.globalAlpha = 1;
  }

  const loop = ticker(draw);
  function refresh() {
    if (!loop.running || reducedMotion()) requestAnimationFrame(draw);
  }

  function describe() {
    regionName.textContent = region;
    regionText.textContent = regionWords;
    stops.forEach((item, i) => {
      const open = free < 0 && i === stop;
      item.classList.toggle("open", open);
      buttons[i].setAttribute("aria-expanded", String(open));
    });
    picked.hidden = free < 0;
    journey.classList.toggle("wandering", free >= 0);
    if (free >= 0) {
      const node = nodes[free];
      const count = node.near.size;
      picked.querySelector("strong")!.textContent = node.name;
      picked.querySelector("span")!.textContent =
        `${node.kind}. ${count} ${count === 1 ? "connection" : "connections"}.`;
    }
  }
  function go(to: number) {
    stop = (to + stops.length) % stops.length;
    free = -1;
    over = -1;
    describe();
    show();
  }
  function select(index: number) {
    free = index;
    over = -1;
    describe();
    show();
  }
  buttons.forEach((button, i) => (button.onclick = () => go(i)));
  section
    .querySelectorAll<HTMLButtonElement>("[data-walk]")
    .forEach((button) => (button.onclick = () => go(stop + Number(button.dataset.walk))));
  picked.querySelector("button")!.onclick = () => {
    go(stop);
    buttons[stop].focus({ preventScroll: true });
  };

  function under(event: PointerEvent | MouseEvent) {
    const box = canvas.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    const centre = { x: area.x + area.w / 2, y: area.y + area.h / 2 };
    let best = -1;
    let least = Infinity;
    for (const node of nodes) {
      const away = Math.max(
        Math.abs(centre.x + (node.x - camera.x) * camera.zoom - x),
        Math.abs(centre.y + (node.y - camera.y) * camera.zoom - y),
      );
      const half = Math.max(13, camera.zoom * 0.42 * node.size);
      const score = away - node.light * 6;
      if (away < half && score < least) [best, least] = [node.index, score];
    }
    return best;
  }
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const next = under(event);
    if (next === over) return;
    over = next;
    canvas.style.cursor = over < 0 ? "" : "pointer";
    refresh();
  });
  canvas.addEventListener("pointerleave", () => {
    over = -1;
    refresh();
  });
  canvas.addEventListener("click", (event) => {
    const index = under(event);
    if (index >= 0 && index !== scene.focus) select(index);
  });

  const icons = new Image();
  icons.onload = () => {
    stamp = tiles(icons);
    refresh();
  };
  icons.src = sheet;
  new ResizeObserver(() => show(-1e9)).observe(section);

  return {
    /** The region the globe is turned to is where the journey starts. */
    region(name: string, words: string) {
      region = name;
      regionWords = words;
      stop = 0;
      free = -1;
      describe();
      show(-1e9);
    },
    find(name: string) {
      const node = nodes.find((node) => node.name === name);
      if (node) select(node.index);
    },
    cycle: (delta: number) => {
      go(stop + delta);
      if (document.activeElement?.closest(".journey")) buttons[stop].focus({ preventScroll: true });
    },
    /** How much of the network has arrived out of the dive. */
    place(enter: number) {
      entering = enter;
      refresh();
    },
    run(on: boolean) {
      loop.run(on && !reducedMotion());
      refresh();
    },
  };
}
