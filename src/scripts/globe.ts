import type { Place } from "../lib/contoso";
import land from "../generated/land.json";
import { fit, mix, phase, reducedMotion, ticker, unit } from "./pictures";

type Vector = [number, number, number];
const RADIANS = Math.PI / 180;
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const towards = (latitude: number, longitude: number): Vector => {
  const [a, b] = [latitude * RADIANS, longitude * RADIANS];
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
};
/** Part of the way along the shortest path between two points on the globe. */
function between(a: Vector, b: Vector, t: number): Vector {
  const angle = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  if (angle < 1e-4) return b;
  const [p, q] = [Math.sin((1 - t) * angle), Math.sin(t * angle)];
  return a.map((n, i) => (n * p + b[i] * q) / Math.sin(angle)) as Vector;
}

const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0., 1.); }`;

// Everything is worked out for each pixel, so the dots stay sharp all the way down
// into a region.
const FRAGMENT = `#version 300 es
precision highp float;
#define PI 3.14159265
uniform vec2 centre;
uniform float radius;
uniform mat3 turn;
uniform sampler2D land;
uniform vec4 regions[7];
uniform vec3 chosen;
uniform float ripple;
uniform float glow;
uniform float dive;
out vec4 colour;

vec3 facing(float latitude, float longitude) {
  return vec3(cos(latitude) * sin(longitude), sin(latitude), cos(latitude) * cos(longitude));
}
float ashore(float latitude, float longitude) {
  return texture(land, vec2(longitude / (2. * PI) + .5, .5 - latitude / PI)).r;
}

void main() {
  vec2 p = (gl_FragCoord.xy - centre) / radius;
  float r = length(p);
  float pixel = 1. / radius;
  vec2 lamp = normalize(vec2(-.62, .78));
  // The air around the planet, brightest on the side the light comes from.
  float side = .5 + .5 * dot(p / max(r, .001), lamp);
  float away = max(r - 1., 0.);
  vec3 air = mix(vec3(.05, .28, .78), vec3(.32, .68, 1.), side * side);
  float halo = (exp(-away * 26.) * .62 + exp(-away * 6.5) * .26) * (.22 + .78 * side);
  vec3 outside = air * halo * glow;
  if (r > 1. + pixel) { colour = vec4(outside, 1.); return; }

  float z = sqrt(max(0., 1. - r * r));
  vec3 normal = vec3(p, z);
  vec3 place = turn * normal;
  float light = clamp(dot(normal, normalize(vec3(-.5, .62, .72))), 0., 1.);
  float edge = pow(1. - z, 3.2);
  vec3 sea = mix(vec3(.006, .014, .038), vec3(.022, .072, .175), light);
  vec3 base = sea + air * edge * (.18 + .75 * side);

  float latitude = asin(clamp(place.y, -1., 1.));
  float longitude = atan(place.x, place.z);
  float pitch = .0165;
  float row = (floor(latitude / pitch) + .5) * pitch;
  float across = max(3., floor(2. * PI * cos(row) / pitch));
  float column = (floor((longitude / (2. * PI) + .5) * across) + .5) / across;
  float where = (column - .5) * 2. * PI;
  vec3 middle = facing(row, where);
  float shore = smoothstep(.42, .58, ashore(row, where));

  // Resources light the land around them, more of them light more of it.
  float lit = 0.;
  for (int i = 0; i < 7; i++) {
    float angle = acos(clamp(dot(middle, regions[i].xyz), -1., 1.));
    float reach = .035 + .13 * regions[i].w;
    lit += exp(-angle * angle / (2. * reach * reach)) * (.45 + .55 * regions[i].w);
  }
  lit = min(lit, 1.);
  float far = acos(clamp(dot(middle, chosen), -1., 1.));
  float wave = exp(-pow((far - ripple * 1.25) / .05, 2.)) * max(0., 1. - ripple) * step(.001, ripple);

  float size = pitch * mix(mix(.27, .4, lit) + wave * .1, .16, dive);
  float soft = pixel / max(z, .16);
  float round = 1. - smoothstep(size - soft * .7, size + soft * .7, distance(place, middle));
  vec3 plain = mix(vec3(.1, .2, .38), vec3(.36, .56, .86), light);
  vec3 dots = mix(plain, vec3(.62, .93, 1.), clamp(lit * 1.15 + wave, 0., 1.));
  vec3 surface = base + vec3(.05, .13, .27) * ashore(latitude, longitude) * (.25 + .5 * light);
  surface += vec3(.02, .24, .42) * lit * smoothstep(.3, .7, ashore(latitude, longitude)) * mix(.5, .16, dive);
  surface = mix(surface, dots, round * shore * smoothstep(0., .22, z));
  colour = vec4(mix(surface, outside, smoothstep(1. - pixel, 1. + pixel, r)), 1.);
}`;

/** The outline of the land, as a picture the globe can look places up in. */
function chart() {
  const sheet = document.createElement("canvas");
  sheet.width = 2048;
  sheet.height = 1024;
  const pen = sheet.getContext("2d")!;
  pen.fillRect(0, 0, sheet.width, sheet.height);
  pen.fillStyle = "#fff";
  pen.beginPath();
  for (const ring of land as number[][]) {
    for (let i = 0; i < ring.length; i += 2)
      pen[i ? "lineTo" : "moveTo"](
        ((ring[i] + 180) / 360) * sheet.width,
        ((90 - ring[i + 1]) / 180) * sheet.height,
      );
    pen.closePath();
  }
  pen.fill("evenodd");
  return sheet;
}

/** Returns nothing where the browser has no WebGL. The pins and names still work. */
function planet(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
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
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, chart());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const at = (name: string) => gl.getUniformLocation(program, name);
  return { gl, at };
}

export function globe(places: Place[], onRegion: (index: number) => void) {
  const section = document.querySelector<HTMLElement>(".regions")!;
  const stage = section.querySelector<HTMLElement>(".planet")!;
  const [ball, sky] = stage.querySelectorAll("canvas");
  const pen = sky.getContext("2d")!;
  const pins = [...stage.querySelectorAll<HTMLButtonElement>("[data-pin]")];
  let names: number[] = [];
  const name = section.querySelector<HTMLElement>("[data-region]")!;
  const total = section.querySelector<HTMLElement>("[data-total]")!;
  const peers = section.querySelector<HTMLElement>("[data-peers]")!;
  const explore = section.querySelector<HTMLElement>(".open-region span")!;
  const copy = section.querySelector<HTMLElement>(".copy")!;
  const surface = planet(ball);
  stage.classList.toggle("plain", !surface);

  const spots = places.map(({ latitude, longitude }) => towards(latitude, longitude));
  const most = places[0].resources;
  const routes = places.flatMap((place, a) =>
    place.peers
      .map((peer) => places.findIndex((other) => other.name === peer))
      .filter((b) => b > a)
      .map((b) => [a, b]),
  );
  // Look a little below a northern region, so it sits high and the planet has a pole.
  const view = (i: number) => towards(places[i].latitude * 0.62, places[i].longitude + 4);

  let current = 0;
  let from = view(0);
  let to = from;
  let looking = from;
  let left = 0;
  let took = 1;
  let arrived = 0;
  let shown = places[0].resources;
  let entering = 1;
  let diving = 0;
  let lean: [number, number] = [0, 0];
  let aim: [number, number] = [0, 0];
  let drag: { id: number; x: number; y: number; moved: boolean } | undefined;

  /** Where the globe sits: beside the words, or under them on a narrow screen. */
  function frame(width: number, height: number) {
    const wide = width > 900;
    return wide
      ? { x: width * 0.705, y: height * 0.53, r: Math.min(width * 0.325, height * 0.57) }
      : { x: width * 0.5, y: height * 0.7, r: Math.min(width * 0.56, height * 0.34) };
  }

  function draw(now: number) {
    const { width, height, ratio } = fit(ball);
    fit(sky);
    if (!width) return;
    const still = reducedMotion();
    const progress = still ? 1 : unit((now - left) / took);
    const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
    if (!drag) looking = between(from, to, eased);
    lean = [mix(lean[0], aim[0], 0.05), mix(lean[1], aim[1], 0.05)];
    const travel = Math.acos(Math.max(-1, Math.min(1, dot(from, to))));
    // Pull back in the middle of a long trip, as a camera would.
    const back = Math.sin(Math.PI * eased) * Math.min(0.2, travel * 0.13);
    const place = frame(width, height);
    const sink = phase(diving, 0, 0.72);
    // Line up on the region first, where the network is about to open, or it would
    // slide out of view as it grows.
    const line = phase(diving, 0, 0.3);
    if (width > 900) {
      place.x = mix(place.x, width * 0.677, line);
      place.y = mix(place.y, height * 0.5, line);
    }
    const grow = Math.exp(sink * 2.2);

    let latitude = Math.asin(looking[1]);
    let longitude = Math.atan2(looking[0], looking[2]);
    if (!still && !drag) {
      latitude += (Math.sin(now / 5200) * 0.018 + lean[1] * 0.07) * (1 - line);
      longitude += (Math.sin(now / 7300) * 0.035 + lean[0] * 0.09) * (1 - line);
    }
    latitude = mix(latitude, places[current].latitude * RADIANS, line);
    longitude = mix(longitude, places[current].longitude * RADIANS, line) - (1 - entering) * 1.1;
    const radius = place.r * (1 - back) * (0.72 + entering * 0.28) * grow;
    const [ca, sa, co, so] = [
      Math.cos(latitude),
      Math.sin(latitude),
      Math.cos(longitude),
      Math.sin(longitude),
    ];
    const right: Vector = [co, 0, -so];
    const up: Vector = [-sa * so, ca, -sa * co];
    const out: Vector = [ca * so, sa, ca * co];
    const see = (v: Vector) => {
      const [x, y, z] = [dot(v, right), dot(v, up), dot(v, out)];
      return { x: place.x + x * radius, y: place.y - y * radius, z, r: Math.hypot(x, y) };
    };

    const since = (now - arrived) / 1000;
    if (surface) {
      const { gl, at } = surface;
      gl.viewport(0, 0, ball.width, ball.height);
      gl.uniform2f(at("centre"), place.x * ratio, (height - place.y) * ratio);
      gl.uniform1f(at("radius"), radius * ratio);
      gl.uniformMatrix3fv(at("turn"), false, [...right, ...up, ...out]);
      gl.uniform4fv(
        at("regions"),
        Array.from({ length: 7 }, (_, i) =>
          spots[i] ? [...spots[i], Math.sqrt(places[i].resources / most)] : [0, 0, 0, 0],
        ).flat(),
      );
      gl.uniform3fv(at("chosen"), spots[current]);
      gl.uniform1f(at("ripple"), still || since < 0 ? 0 : unit(since / 2.1));
      gl.uniform1f(at("glow"), 1 - sink);
      gl.uniform1f(at("dive"), sink);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.globalAlpha = 1 - unit(diving * 2.6);
    if (!surface) coast(see, place, radius);
    for (const [a, b] of routes) route(a, b, see, now, still);
    pen.globalAlpha = 1 - unit((diving - 0.4) * 5);
    // The chosen region is named first, then the largest. A name with no room left
    // waits until the globe turns.
    const taken: { x: number; y: number; wide: number }[] = [];
    for (const i of [current, ...spots.keys()].filter((i, at) => !at || i !== current))
      pin(i, see(spots[i]), now, still, place, taken);
    if (still || progress === 1) shown = places[current].resources;
    else shown = mix(shown, places[current].resources, 0.075);
    total.textContent = String(Math.round(shown));
  }

  function coast(
    see: (v: Vector) => { x: number; y: number; z: number },
    { x, y }: { x: number; y: number },
    radius: number,
  ) {
    const air = pen.createRadialGradient(x, y, radius * 0.9, x, y, radius * 1.2);
    air.addColorStop(0, "#2f80ff8c");
    air.addColorStop(1, "#2f80ff00");
    const sea = pen.createRadialGradient(x - radius / 2, y - radius / 2, 0, x, y, radius);
    sea.addColorStop(0, "#123a78");
    sea.addColorStop(1, "#050d22");
    for (const [paint, size] of [[air, 1.2], [sea, 1]] as const) {
      pen.fillStyle = paint;
      pen.beginPath();
      pen.arc(x, y, radius * size, 0, 7);
      pen.fill();
    }
    pen.strokeStyle = "#5c8fd0";
    pen.lineWidth = 1;
    pen.beginPath();
    for (const ring of land as number[][]) {
      let down = false;
      for (let i = 0; i < ring.length; i += 2) {
        const { x, y, z } = see(towards(ring[i + 1], ring[i]));
        if (z > 0) pen[down ? "lineTo" : "moveTo"](x, y);
        down = z > 0;
      }
    }
    pen.stroke();
  }

  /** A link between two regions, over the surface, with something travelling it. */
  function route(
    a: number,
    b: number,
    see: (v: Vector) => { x: number; y: number; z: number; r: number },
    now: number,
    still: boolean,
  ) {
    const angle = Math.acos(dot(spots[a], spots[b]));
    const height = 0.05 + angle * 0.17;
    const point = (t: number) => {
      const lift = 1 + height * Math.sin(Math.PI * t);
      return see(between(spots[a], spots[b], t).map((n) => n * lift) as Vector);
    };
    const busy = a === current || b === current;
    const steps = 64;
    let last = point(0);
    pen.lineCap = "round";
    const comet = ((now / 2600 + a * 0.31 + b * 0.17) % 1.5) - 0.1;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const next = point(t);
      const seen = next.z > 0 || next.r > 1 ? 1 : 0;
      const heat = still ? 0 : Math.exp(-(((t - comet) / 0.055) ** 2));
      const strength = seen * ((busy ? 0.62 : 0.24) + heat * 0.7);
      if (strength > 0) {
        pen.strokeStyle = `rgba(${mix(96, 226, heat)},${mix(190, 250, heat)},255,${Math.min(1, strength)})`;
        pen.lineWidth = (busy ? 2 : 1.3) + heat * 1.8;
        pen.beginPath();
        pen.moveTo(last.x, last.y);
        pen.lineTo(next.x, next.y);
        pen.stroke();
      }
      last = next;
    }
  }

  function pin(
    i: number,
    at: { x: number; y: number; z: number },
    now: number,
    still: boolean,
    place: { x: number; y: number; r: number },
    taken: { x: number; y: number; wide: number }[],
  ) {
    const chosen = i === current;
    const near = unit((at.z - 0.06) * 6);
    const button = pins[i];
    const fade = near * (1 - unit(diving * 4)) * unit(entering * 3 - 2);
    // Names point away from the middle of the globe, so they do not meet there, but
    // never into the words beside it or off the edge.
    const room = names[i] + 20;
    const wide = ball.clientWidth > 900;
    const least = wide ? copy.offsetLeft + copy.offsetWidth * 0.86 : 0;
    const leftward =
      at.x - room > least &&
      (at.x < place.x - (chosen ? 0 : 12) || at.x + room > ball.clientWidth - (wide ? 60 : 0));
    const label = { x: leftward ? at.x - room : at.x, y: at.y, wide: room };
    const meets = taken.some(
      ({ x, y, wide }) =>
        Math.abs(y - label.y) < pins[i].firstElementChild!.clientHeight * 0.8 && x < label.x + label.wide && label.x < x + wide,
    );
    if (near > 0 && !meets) taken.push(label);
    button.classList.toggle("crowded", meets);
    button.style.opacity = String(fade);
    button.style.visibility = fade > 0.02 ? "visible" : "hidden";
    button.classList.toggle("left", leftward);
    button.style.transform = `translate(${at.x}px,${at.y}px)`;
    if (near <= 0) return;
    const before = pen.globalAlpha;
    pen.globalAlpha = before * near;
    if (chosen && !still) {
      const beat = (now / 2300) % 1;
      pen.strokeStyle = `rgba(160,236,255,${(1 - beat) * 0.75})`;
      pen.lineWidth = 1.5;
      pen.beginPath();
      pen.arc(at.x, at.y, 7 + beat * 25, 0, 7);
      pen.stroke();
    }
    const shine = pen.createRadialGradient(at.x, at.y, 0, at.x, at.y, chosen ? 28 : 15);
    shine.addColorStop(0, chosen ? "#c9f6ffcc" : "#8fd8ff99");
    shine.addColorStop(1, "#4bb4ff00");
    pen.fillStyle = shine;
    pen.beginPath();
    pen.arc(at.x, at.y, chosen ? 28 : 15, 0, 7);
    pen.fill();
    pen.fillStyle = "#fff";
    pen.beginPath();
    pen.arc(at.x, at.y, chosen ? 5 : 3, 0, 7);
    pen.fill();
    pen.globalAlpha = before;
  }

  const loop = ticker(draw);
  const refresh = () => {
    if (!loop.running || reducedMotion()) requestAnimationFrame(draw);
  };

  function announce() {
    const place = places[current];
    name.textContent = place.name;
    peers.textContent = place.peers.length
      ? `Linked to ${new Intl.ListFormat("en-GB").format(place.peers)}`
      : "Not linked to another region";
    explore.textContent = place.name;
    pins.forEach((pin, i) => pin.setAttribute("aria-pressed", String(i === current)));
    onRegion(current);
  }

  function turn(delta: number, reset = false) {
    const next = reset ? 0 : (current + delta + places.length) % places.length;
    if (next !== current) {
      current = next;
      announce();
    }
    from = looking;
    to = view(current);
    const angle = Math.acos(Math.max(-1, Math.min(1, dot(from, to))));
    left = performance.now();
    took = 700 + 1100 * Math.sqrt(angle / Math.PI);
    arrived = left + took * 0.72;
    refresh();
  }

  pins.forEach((pin, i) => (pin.onclick = () => turn(i - current)));
  stage.addEventListener("pointermove", (event) => {
    const box = stage.getBoundingClientRect();
    if (event.pointerType === "mouse")
      aim = [
        ((event.clientX - box.left) / box.width - 0.68) * -1,
        ((event.clientY - box.top) / box.height - 0.5) * 1,
      ];
    if (!drag || drag.id !== event.pointerId) return;
    const { r } = frame(box.width, box.height);
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    if (!stage.hasPointerCapture(event.pointerId)) stage.setPointerCapture(event.pointerId);
    const latitude = Math.asin(looking[1]) / RADIANS + (dy / r) * 50;
    const longitude = Math.atan2(looking[0], looking[2]) / RADIANS - (dx / r) * 57;
    looking = towards(Math.max(-60, Math.min(70, latitude)), longitude);
    drag.x = event.clientX;
    drag.y = event.clientY;
    refresh();
  });
  stage.addEventListener("pointerdown", (event) => {
    if (event.button || !event.isPrimary) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  });
  /** Let go, and it settles on the nearest region that is in use. */
  function release() {
    const moved = drag?.moved;
    drag = undefined;
    if (!moved) return;
    const near = places.reduce(
      (best, _, i) => (dot(view(i), looking) > dot(view(best), looking) ? i : best),
      0,
    );
    turn(near - current);
  }
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);
  new ResizeObserver(() => {
    names = pins.map((pin) => pin.querySelector("span")!.offsetWidth);
    refresh();
  }).observe(stage);
  announce();

  return {
    turn,
    /** How far the globe has come in, and how far the page has dived into it. */
    place(enter: number, dive: number) {
      entering = enter;
      diving = dive;
      refresh();
    },
    run(on: boolean) {
      if (on && !loop.running) arrived = performance.now() + 250;
      loop.run(on && !reducedMotion());
      refresh();
    },
  };
}
