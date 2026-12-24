const filter = document.querySelector<HTMLInputElement>("[data-docs-filter]");
const links = [
  ...document.querySelectorAll<HTMLAnchorElement>("[data-docs-link]"),
];
const groups = [...document.querySelectorAll<HTMLElement>("[data-docs-group]")];
const empty = document.querySelector<HTMLElement>("[data-docs-empty]");

const browse = document.querySelector<HTMLButtonElement>(".browse-docs")!;
const sidebar = document.querySelector<HTMLElement>(".docs-sidebar")!;
function openGuides(open: boolean) {
  browse.setAttribute("aria-expanded", String(open));
  sidebar.classList.toggle("visible", open);
}
function findGuide() {
  openGuides(true);
  filter?.focus();
  filter?.select();
}
document.querySelector<HTMLAnchorElement>(".find-guide")!.onclick = (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  findGuide();
};
if (location.hash === "#find-guide") findGuide();
browse.onclick = () => openGuides(!sidebar.classList.contains("visible"));
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "/" && document.activeElement !== filter) {
    e.preventDefault();
    findGuide();
  }
  if (e.key === "Escape" && sidebar.contains(document.activeElement)) {
    if (filter?.value) {
      filter.value = "";
      filter.dispatchEvent(new Event("input"));
      filter.focus();
    } else {
      openGuides(false);
      if (browse.offsetWidth) browse.focus();
      else filter?.blur();
    }
  }
});
filter?.addEventListener("keydown", (e) => {
  const first =
    links.find(
      (link) =>
        link.textContent?.trim().toLowerCase() ===
        filter.value.trim().toLowerCase(),
    ) ?? links.find((link) => !link.hidden);
  if (e.key === "Enter") first?.click();
  if (e.key === "ArrowDown") {
    e.preventDefault();
    first?.focus();
  }
});
const active = sidebar.querySelector<HTMLElement>(".is-active");
if (active && active.offsetTop > sidebar.clientHeight - 80)
  sidebar.scrollTop = active.offsetTop - 100;
const toc = Array.from(
  document.querySelectorAll<HTMLAnchorElement>(".docs-toc a"),
);
const targets = toc.map((a) =>
  document.getElementById(decodeURIComponent(a.hash.slice(1))),
);
function markHeading() {
  const selected = targets.findLastIndex(
    (el) => el && el.getBoundingClientRect().top < 135,
  );
  toc.forEach((link, i) => {
    if (selected === i) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}
addEventListener("scroll", markHeading, { passive: true });
markHeading();
for (const block of document.querySelectorAll<HTMLElement>(
  "pre:not(.mermaid)",
)) {
  const button = document.createElement("button");
  button.textContent = "Copy";
  button.className = "copy-code";
  button.setAttribute("aria-live", "polite");
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(
        block.querySelector("code")?.textContent ?? "",
      );
      button.textContent = "Copied";
    } catch {
      button.textContent = "Copy failed";
    }
    setTimeout(() => (button.textContent = "Copy"), 1600);
  };
  const language = block.dataset.language || "text";
  const shell = [
    "sh",
    "bash",
    "zsh",
    "shell",
    "shellscript",
    "console",
  ].includes(language);
  const frame = document.createElement("div");
  frame.className = "code-window";
  if (shell) {
    frame.classList.add("shell");
    for (const last of block.querySelectorAll(
      ".line > span:last-child:not(:first-child)",
    )) {
      if (/^\s+#/.test(last.textContent ?? ""))
        last.classList.add("inline-comment");
    }
  }
  const bar = document.createElement("div");
  bar.className = "code-toolbar";
  const name = document.createElement("span");
  name.textContent = shell
    ? "Terminal"
    : language === "text"
      ? "Plain text"
      : language.toUpperCase();
  bar.append(name, button);
  block.replaceWith(frame);
  frame.append(bar, block);
}

filter?.addEventListener("input", () => {
  const query = filter.value.trim().toLocaleLowerCase();
  sidebar.scrollTop = 0;
  let visibleCount = 0;
  for (const link of links) {
    const visible = [link.textContent, link.dataset.headings]
      .join(" ")
      .toLowerCase()
      .includes(query);
    link.hidden = !visible;
    if (visible) visibleCount += 1;
  }
  for (const group of groups) {
    group.hidden = !group.querySelector("a:not([hidden])");
  }
  if (empty) empty.style.display = visibleCount === 0 ? "block" : "none";
});

const diagrams = document.querySelectorAll(".mermaid");
if (diagrams.length > 0) {
  for (const diagram of diagrams) {
    diagram.setAttribute("tabindex", "0");
    diagram.setAttribute(
      "aria-label",
      "Diagram. Scroll horizontally to view on smaller screens.",
    );
  }

  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "neutral",
    fontFamily: "system-ui, sans-serif",
    themeVariables: {
      primaryColor: "#eaf3ff",
      primaryBorderColor: "#86baff",
      lineColor: "#0060bf",
    },
  });
  await mermaid.run({ querySelector: ".mermaid" });
}

export {};
