// The three reports as books, on a lit stage. Each is a stack of real pages that bend
// as they turn, so the one that is chosen can be leafed through.
import { fit, mix, phase, reducedMotion, ticker, unit } from "./pictures";

/** An A4 page is one wide and this tall. */
const TALL = Math.SQRT2;
/** How far the camera stands back, in page widths. */
const FAR = 7;
/** The floor, below the middle of a book. */
const FLOOR = -TALL / 2 - 0.13;
const TURN = 1250;

const VERTEX = `#version 300 es
precision highp float;
in vec2 grid;
uniform vec2 size;
uniform vec2 centre;
uniform float unit;
uniform mat3 look;
uniform vec4 place;
uniform vec2 turn;
uniform int part;
uniform float angle;
uniform float stiff;
uniform float gutter;
uniform float lift;
uniform float thick;
uniform float mirror;
out vec2 at;
out vec3 normal;
out vec3 world;
out float along;

mat3 spin(vec2 t) {
  float a = cos(t.x), b = sin(t.x), c = cos(t.y), d = sin(t.y);
  return mat3(a, 0., -b, 0., 1., 0., b, 0., a) * mat3(1., 0., 0., 0., c, d, 0., -d, c);
}

void main() {
  float tall = ${TALL.toFixed(5)};
  vec3 p; vec3 n;
  at = grid;
  along = grid.x;
  if (part == 0) {
    // A page is walked from its spine outwards. Its free edge leads as it is picked up
    // and trails as it falls, and near the spine it curves into the binding.
    vec2 q = vec2(0.);
    float a = angle;
    const int STEPS = 28;
    float walk = grid.x * float(STEPS);
    for (int i = 0; i <= STEPS; i++) {
      float s = (float(i) + .5) / float(STEPS);
      float bend = .5 * sin(2. * angle) * (2. * s - 1.) + gutter * exp(-s * 9.) * cos(angle);
      a = angle + bend * (1. - stiff);
      float portion = clamp(walk - float(i), 0., 1.);
      if (portion <= 0.) break;
      q += vec2(cos(a), sin(a)) * portion / float(STEPS);
    }
    p = vec3(q.x, (.5 - grid.y) * tall, q.y + lift);
    n = vec3(-sin(a), 0., cos(a));
  } else if (part == 1) {
    p = vec3(1., (.5 - grid.y) * tall, -grid.x * thick); n = vec3(1., 0., 0.);
  } else if (part == 2) {
    p = vec3(grid.x, .5 * tall, -grid.y * thick); n = vec3(0., 1., 0.);
  } else if (part == 3) {
    p = vec3(grid.x, -.5 * tall, -grid.y * thick); n = vec3(0., -1., 0.);
  } else if (part == 4) {
    p = vec3(0., (.5 - grid.y) * tall, -grid.x * thick); n = vec3(-1., 0., 0.);
  } else {
    p = vec3(grid.x, (.5 - grid.y) * tall, -thick); n = vec3(0., 0., -1.);
  }
  mat3 r = spin(turn);
  // A closed book turns about its middle, and an open one about its spine.
  p = r * (p - vec3(place.w, 0., -thick * .5)) + place.xyz;
  n = r * n;
  world = p;
  if (mirror > 0.) { p.y = 2. * (${FLOOR.toFixed(4)}) - p.y; n.y = -n.y; }
  p = look * p;
  normal = look * n;
  float near = ${FAR.toFixed(1)} - p.z;
  vec2 screen = centre + vec2(p.x, -p.y) * unit * ${FAR.toFixed(1)} / near;
  vec2 clip = screen / size * 2. - 1.;
  gl_Position = vec4(clip.x * near, -clip.y * near, (near - 4.5) / 6. * near * 2. - near, near);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
in vec2 at;
in vec3 normal;
in vec3 world;
in float along;
uniform sampler2D front;
uniform sampler2D back;
uniform int part;
uniform vec3 tint;
uniform vec3 glow;
uniform float gloss;
uniform float shade;
uniform float open;
uniform float mirror;
uniform float bright;
uniform float sweep;
uniform float inside;
out vec4 colour;

void main() {
  vec3 n = normalize(normal);
  vec3 base;
  bool face = n.z >= 0.;
  float shine = gloss;
  if (part == 0) {
    if (face) base = texture(front, at, -.6).rgb;
    else if (inside > 0.) { base = mix(tint, vec3(1.), .06); shine = .25; }
    else { base = texture(back, vec2(1. - at.x, at.y), -.6).rgb; }
    if (!face) n = -n;
    // The fold is in shadow while the book is open, and so is what a page passes over.
    base *= 1. - open * .3 * exp(-along * 15.) - open * .1 * exp(-along * 3.5);
    base *= 1. - shade * (.2 + .55 * exp(-along * 2.4));
  } else if (part == 4 || part == 5) {
    base = tint;
  } else {
    float line = part == 1 ? at.x : at.y;
    base = vec3(.93) - .16 * step(.5, fract(line * 14.));
    shine = 0.;
  }
  vec3 light = normalize(vec3(-.42, .5, .9));
  float lit = .5 + .64 * max(dot(n, light), 0.);
  vec3 c = base * lit;
  // A long soft light over the stage, seen in the covers as they move.
  vec3 r = reflect(vec3(0., 0., -1.), n);
  float band = r.x * 1.5 + (at.x - .5) * .5 - (at.y - .5) * .34 + sweep;
  c += shine * (exp(-pow(band / .16, 2.)) * .2 + exp(-pow((band - .52) / .3, 2.)) * .07);
  c += glow * pow(1. - abs(n.z), 2.5) * .5;
  float alpha = bright;
  if (mirror > 0.) alpha *= mirror * (1. - smoothstep(0., .3, world.y - (${FLOOR.toFixed(4)})));
  colour = vec4(c * alpha, alpha);
}`;

type Leaf = { from: number; to: number; began: number; took: number };
type Sheet = { texture: WebGLTexture; ready: boolean };
export type Report = { cover: string; pages: string[]; count: number; tint: string };

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const TINTS: Record<string, [number, number, number]> = {
  blue: [0.02, 0.19, 0.62],
  black: [0.09, 0.1, 0.13],
  red: [0.55, 0.01, 0.07],
};

/** Returns nothing where the browser has no WebGL. The covers in the page stay. */
export function books(section: HTMLElement, reports: Report[], choose: (index: number) => void, read: () => void) {
  const canvas = section.querySelector("canvas")!;
  const stage = section.querySelector<HTMLElement>(".stage")!;
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    return console.warn("The books could not be drawn.", gl.getProgramInfoLog(program));
  gl.useProgram(program);

  const COLUMNS = 40;
  const strip: number[] = [];
  for (let i = 0; i <= COLUMNS; i++) strip.push(i / COLUMNS, 0, i / COLUMNS, 1);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(strip), gl.STATIC_DRAW);
  const grid = gl.getAttribLocation(program, "grid");
  gl.enableVertexAttribArray(grid);
  gl.vertexAttribPointer(grid, 2, gl.FLOAT, false, 0, 0);
  const names = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!names.has(name)) names.set(name, gl.getUniformLocation(program, name));
    return names.get(name)!;
  };
  gl.uniform1i(at("front"), 0);
  gl.uniform1i(at("back"), 1);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const sharpen = gl.getExtension("EXT_texture_filter_anisotropic");
  /** A sheet of paper, until its picture has arrived. */
  function sheet(): Sheet {
    const texture = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, 1, 1, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, new Uint8Array([250, 250, 252, 255]));
    return { texture, ready: false };
  }
  async function print(on: Sheet, src: string) {
    if (on.ready) return;
    on.ready = true;
    const picture = new Image();
    picture.src = src;
    await picture.decode();
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, on.texture);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, picture);
    gl!.generateMipmap(gl!.TEXTURE_2D);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    if (sharpen) gl!.texParameterf(gl!.TEXTURE_2D, sharpen.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    refresh();
  }

  const shelf = reports.map((report, i) => ({
    ...report,
    cover: { ...sheet(), src: report.cover },
    pages: report.pages.map((src) => ({ ...sheet(), src })),
    // A longer report is a thicker book.
    thick: 0.025 + report.count * 0.00062,
    leaves: [0, 1, 2].map((): Leaf => ({ from: 0, to: 0, began: -1e9, took: 1 })),
    slot: i - 1,
    near: 0,
    /** Where it was last drawn, to find it under the pointer. */
    box: { x: 0, y: 0, w: 0, h: 0, z: 0 },
  }));
  for (const book of shelf) void print(book.cover, book.cover.src);

  let chosen = reports.findIndex((_, i) => i === 1);
  let entering = 1;
  let leaving = 0;
  let opened = false;
  let last = 0;
  let over = -1;
  let aim = { x: 0, y: 0 };
  let lean = { x: 0, y: 0 };
  let press: { x: number; y: number; id: number } | undefined;

  const turned = ({ from, to, began, took }: Leaf, now: number) =>
    mix(from, to, ease(unit((now - began) / took)));
  /** Sends one leaf over, from wherever it has got to. */
  function send(leaf: Leaf, to: number, now: number, wait: number, took = TURN) {
    leaf.from = turned(leaf, now);
    leaf.to = to;
    leaf.began = now + wait;
    leaf.took = took;
  }
  function load(index: number) {
    for (const page of shelf[index].pages) void print(page, page.src);
  }

  /** Opens the chosen book and turns through it once. The others close. */
  function open(now = performance.now(), wait = 260) {
    opened = true;
    const still = reducedMotion();
    shelf.forEach(({ leaves }, i) => {
      if (i !== chosen)
        leaves.forEach((leaf, j) => {
          if (leaf.to) send(leaf, 0, now, (2 - j) * 70, still ? 1 : 620);
        });
    });
    load(chosen);
    if (still) shelf[chosen].leaves.slice(0, 2).forEach((leaf) => send(leaf, 1, now, -1e4, 1));
    else
      shelf[chosen].leaves.forEach((leaf, j) =>
        send(leaf, 1, now, wait + [0, 1500, 2850][j], j ? TURN : 1150),
      );
  }
  function shut() {
    opened = false;
    for (const { leaves } of shelf) for (const leaf of leaves) Object.assign(leaf, { from: 0, to: 0 });
  }

  function set(name: string, ...n: number[]) {
    if (n.length === 1) gl!.uniform1f(at(name), n[0]);
    else if (n.length === 2) gl!.uniform2f(at(name), n[0], n[1]);
    else if (n.length === 3) gl!.uniform3f(at(name), n[0], n[1], n[2]);
    else gl!.uniform4f(at(name), n[0], n[1], n[2], n[3]);
  }
  function bind(front: WebGLTexture, back: WebGLTexture) {
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, front);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, back);
  }

  function draw(now: number) {
    const { width, height } = fit(canvas, 9e6);
    if (!width) return;
    const still = reducedMotion();
    const step = still ? 1 : 1 - Math.exp(-Math.min(60, now - last) / 210);
    last = now;
    lean = { x: mix(lean.x, aim.x, step * 0.5), y: mix(lean.y, aim.y, step * 0.5) };
    const box = stage.getBoundingClientRect();
    const edge = canvas.getBoundingClientRect();
    const narrow = width < 901;
    // The open book has to fit across the stage, and with room for its floor.
    const size = Math.min(box.height / (TALL + 0.42), box.width * (narrow ? 0.45 : 0.25));
    const zoom = size * (1 + leaving * 0.5);
    const centre = {
      x: box.left - edge.left + box.width / 2,
      y: box.top - edge.top + box.height * 0.48,
    };
    const fan = still ? 1 : phase(entering, 0.42, 1);
    const rise = still ? 1 : phase(entering, 0.1, 0.9);

    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    const yaw = still ? 0 : -lean.x * 0.2 + Math.sin(now / 4300) * 0.018 + (1 - rise) * 0.9;
    const pitch = 0.1 + (still ? 0 : lean.y * 0.11 + (1 - rise) * 0.35 - leaving * 0.5);
    const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    // Columns of: tilt towards the viewer, after turning on the spot.
    const look = [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy];
    gl!.uniformMatrix3fv(at("look"), false, look);
    set("size", width, height);
    set("centre", centre.x, centre.y);
    set("unit", zoom);
    set("sweep", still ? -0.35 : lean.x * 0.5 - 0.35 + (1 - rise) * 1.4);

    const poses = shelf.map((book, i) => {
      // Round the ring the short way, so a book passes behind and never through.
      const want = ((i - chosen + 4) % 3) - 1;
      let gap = want - book.slot;
      if (gap > 1.5) gap -= 3;
      if (gap < -1.5) gap += 3;
      book.slot += gap * (still ? 1 : step * 0.62);
      if (book.slot > 1.5) book.slot -= 3;
      if (book.slot < -1.5) book.slot += 3;
      book.near = mix(book.near, over === i ? 1 : 0, step * 0.8);
      const ring = (book.slot * 2 * Math.PI) / 3;
      const angles = book.leaves.map((leaf) => turned(leaf, now));
      const cover = angles[0];
      const beside = Math.min(1, Math.abs(book.slot));
      const reach = (narrow ? 1.35 : 1.64) / Math.sin((2 * Math.PI) / 3);
      return {
        book,
        angles,
        cover,
        // The middle a book turns about moves from its cover to its spine as it opens.
        hinge: mix(0.5, 0, cover),
        x: Math.sin(ring) * reach * fan,
        y: (1 - rise) * -1.5 + (still ? 0 : Math.sin(now / 1700 + i * 2.1) * 0.012) + book.near * 0.03,
        z:
          (Math.cos(ring) - 1) * 0.42 * fan +
          (1 - beside) * 0.5 +
          book.near * beside * 0.3 -
          (1 - fan) * Math.abs(i - 1) * 0.2,
        yaw:
          -Math.sign(book.slot) * beside * mix(0.62, 0.34, book.near) * fan +
          (1 - beside) * (1 - cover) * -0.2,
        bright: 1 - leaving * leaving,
      };
    });

    for (const mirror of [0.24, 0]) {
      set("mirror", mirror);
      if (!mirror) gl!.clear(gl!.DEPTH_BUFFER_BIT);
      for (const pose of poses) paint(pose);
    }
    for (const { book, x, y, z, yaw: angle, cover } of poses) {
      const near = FAR / (FAR - z);
      const half = (mix(0.5, 1, cover) * Math.cos(angle) + 0.03) * zoom * near;
      book.box = {
        x: centre.x + (x * cy + z * sy) * zoom * near - half,
        y: centre.y - (y * cp + TALL / 2) * zoom * near,
        w: half * 2,
        h: TALL * zoom * near,
        z,
      };
    }
  }

  type Pose = {
    book: (typeof shelf)[number];
    angles: number[];
    cover: number;
    hinge: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    bright: number;
  };
  function paint({ book, angles, cover, hinge, x, y, z, yaw, bright }: Pose) {
    const tint = TINTS[book.tint];
    const part = (n: number) => gl!.uniform1i(at("part"), n);
    const sheetOf = () => gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, strip.length / 2);
    set("place", x, y, z, hinge);
    set("turn", yaw, 0);
    set("thick", book.thick);
    set("tint", ...tint);
    set("glow", tint[0] * 1.4, tint[1] * 1.4, tint[2] * 1.4);
    set("bright", bright);
    set("gloss", 0);
    set("shade", 0);
    set("open", 0);
    set("inside", 0);
    for (const side of [5, 4, 3, 2, 1]) {
      part(side);
      sheetOf();
    }
    part(0);
    const { pages } = book;
    // What each page faces while one is passing over it.
    const over = Math.max(...angles.map((angle) => Math.sin(Math.PI * angle)));
    set("open", unit(cover * 1.6));
    set("gutter", 0.5 * unit(cover * 1.4));
    // The rest of the book, under the pages that turn.
    if (cover > 0.001) {
      set("shade", over * 0.34);
      set("stiff", 0);
      set("angle", 0.05 * cover);
      set("lift", 0.001);
      bind(pages[4].texture, pages[4].texture);
      sheetOf();
    }
    for (const j of [2, 1, 0]) {
      const angle = angles[j];
      if (j && cover < 0.001) continue;
      const rigid = j === 0;
      // An open book is never quite flat: both sides lean in a little.
      set("angle", mix(rigid ? 0 : 0.05 * cover, Math.PI - 0.09 - j * 0.012, angle));
      set("stiff", rigid ? 1 : 0);
      set("lift", mix((3 - j) * 0.005, (j + 1) * 0.005, angle));
      set("inside", rigid ? 1 : 0);
      set("gloss", rigid ? 1 : 0.12);
      set("shade", rigid ? 0 : (over - Math.sin(Math.PI * angle)) * 0.3);
      if (rigid) bind(book.cover.texture, book.cover.texture);
      else bind(pages[j * 2 - 2].texture, pages[j * 2 - 1].texture);
      if (rigid) set("open", 0);
      sheetOf();
    }
  }

  const loop = ticker(draw);
  const refresh = () => {
    if (!loop.running || reducedMotion()) requestAnimationFrame(draw);
  };

  function under(event: PointerEvent | MouseEvent) {
    const edge = canvas.getBoundingClientRect();
    const [x, y] = [event.clientX - edge.left, event.clientY - edge.top];
    let best = -1;
    shelf.forEach(({ box }, i) => {
      if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) return;
      if (best < 0 || box.z > shelf[best].box.z) best = i;
    });
    return best;
  }
  section.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const edge = section.getBoundingClientRect();
    aim = {
      x: ((event.clientX - edge.left) / edge.width - 0.5) * 2,
      y: ((event.clientY - edge.top) / edge.height - 0.5) * 2,
    };
  });
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    over = under(event);
    canvas.style.cursor = over < 0 ? "" : "pointer";
    refresh();
  });
  section.addEventListener("pointerleave", () => {
    aim = { x: 0, y: 0 };
    over = -1;
  });
  canvas.addEventListener("pointerdown", (event) => {
    press = { x: event.clientX, y: event.clientY, id: event.pointerId };
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!press || press.id !== event.pointerId) return;
    const across = event.clientX - press.x;
    const down = event.clientY - press.y;
    press = undefined;
    // A swipe brings the next book round. A tap picks a book, or reads the open one.
    if (Math.abs(across) > 44 && Math.abs(across) > Math.abs(down))
      return choose((chosen + (across < 0 ? 1 : 2)) % 3);
    if (Math.hypot(across, down) > 9) return;
    const index = under(event);
    if (index === chosen) read();
    else if (index >= 0) choose(index);
  });
  canvas.addEventListener("pointercancel", () => (press = undefined));
  new ResizeObserver(refresh).observe(section);
  section.classList.add("live");

  return {
    show(index: number) {
      if (index === chosen && opened) return;
      chosen = index;
      over = -1;
      if (entering === 1) open();
      refresh();
    },
    place(enter: number, left: number) {
      entering = enter;
      leaving = left;
      if (enter > 0.4) load(chosen);
      if (enter === 1 && !left && !opened) open();
      refresh();
    },
    run(on: boolean) {
      loop.run(on && !reducedMotion());
      // It is closed again out of sight, ready for the next visit.
      if (!on) shut();
      else refresh();
    },
  };
}
