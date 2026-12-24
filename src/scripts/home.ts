import type { Place } from "../lib/contoso";
import type { Report } from "./books";
import { ribbons } from "./ribbons";
import { story } from "./story";
import { initCopy, initDemo, shots } from "./demos";
const sections = Array.from(
  document.querySelectorAll<HTMLElement>("main > section"),
);
const places: Place[] = JSON.parse(
  document.getElementById("places")!.textContent!,
);
// The live scenes are fetched once the page has settled. Each works from what it was
// last asked for, so nothing pressed before then is lost.
let showReport = (_index: number) => {};
let report = 1;
const demos = new Map([
  ...["timeline", "code", "cli", "mcp", "workflow"].map((id) => [id, initDemo(id)] as const),
  [
    "exports",
    initDemo("exports", (index) => {
      report = index;
      showReport(index);
    }),
  ] as const,
]);
initCopy();
// The install steps start at the visitor's own system, where it is one of the three.
const system = /Windows/.test(navigator.userAgent)
  ? "windows"
  : /Android|iPhone|iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 1
    ? ""
    : /Linux/.test(navigator.userAgent)
      ? "linux"
      : "mac";
const card = system && document.querySelector<HTMLElement>(`[data-os="${system}"]`);
if (card) {
  card.classList.add("yours");
  demos.get("workflow")!([...card.parentElement!.children].indexOf(card));
}
const rail = document.querySelector<HTMLElement>(".rail")!;
const dots = rail.querySelectorAll("a");
const examples = document.querySelectorAll<HTMLButtonElement>("[data-example]");
const evidence = document.querySelectorAll<HTMLElement>("[data-evidence]");
const comparisons = document.querySelectorAll<HTMLElement>("[data-comparison]");
const showFinding = shots(document.getElementById("review")!);
let example = 0;
function selectExample(index: number) {
  example = (index + evidence.length) % evidence.length;
  examples.forEach((button) => {
    const selected = Number(button.dataset.example) === example;
    button.setAttribute("aria-pressed", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  evidence.forEach(
    (article, i) => (article.hidden = comparisons[i].hidden = i !== example),
  );
  showFinding(example);
}
examples.forEach(
  (button) =>
    (button.onclick = () => selectExample(Number(button.dataset.example))),
);
const reader = document.querySelector<HTMLDialogElement>("#report-reader")!;
const shortcuts = document.querySelector<HTMLDialogElement>("#shortcuts")!;
const preview = document.querySelector<HTMLDialogElement>("#preview")!;
const tabs = Array.from(
  document.querySelectorAll<HTMLButtonElement>("[data-view]"),
);
const screens = document.querySelectorAll<HTMLAnchorElement>("[data-screen]");
const captions = document.querySelectorAll<HTMLElement>(".caption span");
const reports = Array.from(
  document.querySelectorAll<HTMLAnchorElement>("[data-read]"),
);
let view = 0,
  chapter = 0;

function showView(index: number) {
  view = (index + tabs.length) % tabs.length;
  tabs.forEach((button, i) => {
    button.tabIndex = i === view ? 0 : -1;
    button.setAttribute("aria-pressed", String(i === view));
    const screen = screens[i];
    const half = Math.floor(tabs.length / 2);
    const slot = ((i - view + tabs.length + half) % tabs.length) - half;
    screen.dataset.slot = String(slot);
    screen.tabIndex = slot === 0 ? 0 : -1;
    screen.setAttribute("aria-hidden", String(slot !== 0));
    screen.setAttribute(
      "aria-label",
      (slot ? "Show " : "Enlarge ") + button.textContent + " preview",
    );
    captions[i].hidden = i !== view;
  });
  const image = preview.querySelector("img")!;
  image.src = screens[view].href;
  image.alt = screens[view].querySelector("img")!.alt;
  preview.querySelector("strong")!.textContent = tabs[view].textContent;
}
tabs.forEach((button, i) => (button.onclick = () => showView(i)));
screens.forEach(
  (screen, i) =>
    (screen.onclick = (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      const enlarge = i === view;
      showView(i);
      if (enlarge) preview.showModal();
    }),
);
preview.onclose = () => {
  if (document.activeElement === document.body)
    screens[view].focus({ preventScroll: true });
};
preview
  .querySelectorAll<HTMLButtonElement>("div > button")
  .forEach((b, i) => (b.onclick = () => showView(view + (i ? 1 : -1))));
document.querySelector<HTMLButtonElement>(".keys")!.onclick = () =>
  shortcuts.showModal();
for (const dialog of [shortcuts, preview, reader])
  dialog.onclick = (e) => {
    const bounds = dialog.getBoundingClientRect();
    if (
      e.target === dialog &&
      (e.clientX < bounds.left ||
        e.clientX > bounds.right ||
        e.clientY < bounds.top ||
        e.clientY > bounds.bottom)
    )
      dialog.close();
  };

let turn = (_delta: number, _reset?: boolean) => {};
let map: Awaited<ReturnType<typeof stage>> | undefined;
let sought = "";
async function stage() {
  const [{ network }, { globe }, { books }] = await Promise.all([
    import("./network"),
    import("./globe"),
    import("./books"),
  ]);
  const net = network();
  const planet = globe(places, (i) => net.region(places[i].name, places[i].words));
  turn = planet.turn;
  if (sought) net.find(sought);
  artwork.cast(document.querySelector(".regions")!, planet);
  artwork.cast(document.querySelector(".topology")!, net);
  const exports = document.querySelector<HTMLElement>(".exports")!;
  const printed: (Omit<Report, "cover" | "pages"> & Record<"large" | "small", string[]>)[] =
    JSON.parse(document.getElementById("report-pages")!.textContent!);
  const shelf = books(
    exports,
    printed.map(({ large, small, ...rest }) => {
      const [cover, ...pages] = innerWidth < 700 ? small : large;
      return { ...rest, cover, pages };
    }),
    (index) => exports.querySelectorAll<HTMLButtonElement>("[data-choice]")[index].click(),
    () => reports[report].click(),
  );
  if (shelf) {
    showReport = shelf.show;
    shelf.show(report);
    artwork.cast(exports, shelf);
  }
  return net;
}
document
  .querySelectorAll<HTMLButtonElement>("[data-turn]")
  .forEach((b) => (b.onclick = () => turn(Number(b.dataset.turn))));
reports.forEach((link) => {
  link.addEventListener("click", async (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    const title = link.dataset.title!;
    reader.querySelector("strong")!.textContent = title;
    reader.querySelector("a")!.href = link.href;
    const status = reader.querySelector<HTMLElement>("[role=status]")!;
    status.textContent = "Loading PDF…";
    status.hidden = false;
    reader.showModal();
    reader.onclose = () => link.focus({ preventScroll: true });
    try {
      const { openReport } = await import("./report-reader");
      if (reader.open && reader.querySelector("a")!.href === link.href)
        await openReport(reader, link.href);
    } catch {
      if (reader.open)
        status.textContent =
          "Preview unavailable. Download the PDF to read it.";
    }
  });
});

const progress = document.querySelector<HTMLElement>(".progress")!;
const mast = document.querySelector<HTMLElement>(".site-header")!;
const panels = sections.map((section) =>
  section.querySelector<HTMLElement>(".panel")!,
);
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const artwork = story(panels);
artwork.cast(panels[0], ribbons(panels[0]));
stage().then((net) => (map = net));
const clamp = (value: number) => Math.max(0, Math.min(1, value));

let frame = 0;
let displayed = -1;
let destination = 0;

// Measure before writing any styles. Adjacent chapters keep the same layout
// throughout the animation, including when the browser has fractional zoom.
function measure() {
  const top = mast.getBoundingClientRect().height;
  return {
    top,
    height: Math.max(1, innerHeight - top),
    rects: sections.map((section) => section.getBoundingClientRect()),
    start: scrollY,
    range: Math.max(1, document.documentElement.scrollHeight - innerHeight),
  };
}
function render(layout: ReturnType<typeof measure>, offset = 0) {
  const { top, height, rects, start, range } = layout;
  const viewport = top + offset;
  chapter = Math.max(
    0,
    rects.findLastIndex((rect) => rect.top <= viewport + height / 2),
  );
  artwork.draw(rects, viewport, height, offset);
  progress.style.transform = "scaleX(" + (start + offset) / range + ")";
  if (chapter === displayed) return;
  displayed = chapter;
  const dark = [
    ...["product", "regions", "maps", "changes"],
    ...["exports", "code", "cli", "try", "workflow"],
  ].includes(sections[chapter].id);
  rail.classList.toggle("dark", dark);
  document.documentElement.classList.toggle("day", !dark);
  dots.forEach((dot, i) => {
    if (i === chapter) dot.setAttribute("aria-current", "location");
    else dot.removeAttribute("aria-current");
  });
}
function track() {
  if (!frame) render(measure());
}
track();
addEventListener("scroll", track, { passive: true });
addEventListener("resize", track);
const root = document.documentElement;
function stopMove() {
  if (!frame) return;
  cancelAnimationFrame(frame);
  frame = 0;
  root.classList.remove("story-moving");
  scrollTo({ top: destination, behavior: "instant" });
  track();
}
for (const event of ["touchstart", "pointerdown", "resize"])
  window.addEventListener(event, stopMove, { passive: true });
motion.addEventListener("change", stopMove);
function move(index: number, end: boolean, focus: boolean) {
  const section = sections[index];
  if (!section) return;
  stopMove();
  if (focus) section.focus({ preventScroll: true });
  const layout = measure();
  const rect = layout.rects[index];
  const distance = end ? rect.bottom - innerHeight : rect.top - layout.top;
  if (
    motion.matches ||
    Math.abs(distance) < 2 ||
    Math.abs(distance) > innerHeight * 1.25
  ) {
    section.scrollIntoView({
      behavior: "instant",
      block: end ? "end" : "start",
    });
    if (!motion.matches && Math.abs(distance) > innerHeight) {
      panels[index].animate(
        [
          { opacity: 0.4, scale: 0.96 },
          { opacity: 1, scale: 1 },
        ],
        { duration: 450, easing: "ease-out" },
      );
    }
    return;
  }
  const flight =
    (sections[chapter].id === "regions" && section.id === "maps") ||
    (sections[chapter].id === "maps" && section.id === "regions");
  const duration = flight ? 1750 : 1100;
  // The compositor can scroll ahead of the corresponding scroll event.
  // Keep both panels fixed for the handover, then commit one native scroll.
  destination = layout.start;
  root.classList.add("story-moving");
  let time: number | undefined;
  function tick(now: number) {
    time ??= now;
    const t = clamp((now - time) / duration);
    const eased = t * t * (3 - 2 * t);
    if (t >= 0.5) destination = layout.start + distance;
    if (Math.abs(distance * (1 - eased)) < 1) {
      stopMove();
      return;
    }
    render(layout, distance * eased);
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
}
document
  .querySelectorAll<HTMLAnchorElement>(
    'main a[href^="#"], .site-header a[href^="#"]',
  )
  .forEach((anchor) => {
    const index = sections.findIndex(
      (section) => section.id === anchor.hash.slice(1),
    );
    if (index < 0) return;
    anchor.onclick = (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      if (anchor.dataset.return === "maps") {
        turn(0, true);
        sought = anchor.dataset.find!;
        map?.find(sought);
      }
      if (
        anchor.dataset.return === "changes" ||
        anchor.dataset.return === "review"
      )
        selectExample(0);
      if (location.hash !== anchor.hash)
        history.pushState(null, "", anchor.hash);
      move(index, false, true);
    };
  });

// A small mouse-wheel step otherwise falls short of the native snap threshold.
// Let touch, pinch zoom, dialogs and tall sections retain native scrolling.
let previousWheel = 0,
  distance = 0,
  advanced = false;
window.addEventListener(
  "wheel",
  (e) => {
    if (
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.shiftKey ||
      reader.open ||
      preview.open ||
      shortcuts.open ||
      document.querySelector("#site-nav.expanded") ||
      Math.abs(e.deltaY) <= Math.abs(e.deltaX) ||
      !e.cancelable
    )
      return;
    const direction = Math.sign(e.deltaY);
    if (
      e.timeStamp - previousWheel > 170 ||
      Math.sign(distance) !== direction
    ) {
      distance = 0;
      advanced = false;
    }
    previousWheel = e.timeStamp;
    if (advanced || frame) {
      e.preventDefault();
      return;
    }
    const rect = sections[chapter].getBoundingClientRect();
    if (rect.height > innerHeight - mast.offsetHeight + 2) return;
    e.preventDefault();
    distance +=
      e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    if (Math.abs(distance) < 32) return;
    advanced = true;
    move(chapter + direction, direction < 0, false);
  },
  { passive: false },
);

document.addEventListener("keydown", (e) => {
  if (
    reader.open ||
    e.defaultPrevented ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    shortcuts.open
  )
    return;
  if (document.querySelector("#site-nav.expanded")) return;
  if (
    e.key === " " &&
    e.target instanceof Element &&
    e.target.closest("summary")
  )
    return;
  if (e.key === "?" && !preview.open) {
    e.preventDefault();
    shortcuts.showModal();
    return;
  }
  if (e.shiftKey) return;
  const forward = ["ArrowDown", "PageDown", " "].includes(e.key);
  const backward = ["ArrowUp", "PageUp"].includes(e.key);
  if (e.key === " " && document.activeElement?.matches("button")) return;
  if (
    !preview.open &&
    (forward || backward || e.key === "Home" || e.key === "End")
  ) {
    e.preventDefault();
    if (e.repeat || frame) return;
    track();
    const current = sections[chapter].getBoundingClientRect();
    const step = innerHeight - mast.offsetHeight;
    const behavior = motion.matches ? "instant" : "smooth";
    // Oversized panels have room to scroll before moving to a neighbour.
    if (forward && current.bottom > innerHeight + 2) {
      scrollBy({
        top: Math.min(step * 0.86, current.bottom - innerHeight),
        behavior,
      });
      return;
    }
    if (backward && current.top < mast.offsetHeight - 2) {
      scrollBy({
        top: Math.max(-step * 0.86, current.top - mast.offsetHeight),
        behavior,
      });
      return;
    }
    const index =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? sections.length - 1
          : chapter + (forward ? 1 : -1);
    move(index, backward || e.key === "End", true);
    return;
  }
  const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
  if (!delta) return;
  const active = document.activeElement;
  if (preview.open) {
    e.preventDefault();
    showView(view + delta);
    return;
  }
  if (active?.closest("header,footer,.rail")) return;
  const focused = active?.closest("section");
  const current =
    focused &&
    focused.getBoundingClientRect().bottom > 68 &&
    focused.getBoundingClientRect().top < innerHeight
      ? focused
      : sections[chapter];
  if (current.id === "product") {
    const onScreen = active?.matches("[data-screen]");
    showView(view + delta);
    if (onScreen) screens[view].focus({ preventScroll: true });
    else if (active?.matches("[data-view]")) tabs[view].focus();
  } else if (current.id === "regions") turn(delta);
  else if (current.id === "maps") map?.cycle(delta);
  else if (demos.has(current.id)) demos.get(current.id)!(delta);
  else if (current.id === "review" || current.id === "changes") {
    selectExample(example + delta);
    if (active?.matches("[data-example]"))
      current
        .querySelector<HTMLButtonElement>('[aria-pressed="true"]')
        ?.focus();
  } else return;
  e.preventDefault();
});
