/** Fades between the photographs of the app in one section. */
export function shots(section: HTMLElement) {
  const pictures = section.querySelectorAll<HTMLElement>("[data-shot]");
  return (index: number) =>
    pictures.forEach((picture, i) => {
      picture.classList.toggle("on", i === index);
      picture.setAttribute("aria-hidden", String(i !== index));
    });
}

/** `changed` hears which example is showing, for a section that draws it as well. */
export function initDemo(id: string, changed?: (index: number) => void) {
  const section = document.getElementById(id)!;
  const choices = Array.from(
    section.querySelectorAll<HTMLButtonElement>("[data-choice]"),
  );
  const answers = section.querySelectorAll<HTMLElement>("[data-answer]");
  const display = shots(section);
  let current = choices.findIndex(
    (choice) => choice.getAttribute("aria-pressed") === "true",
  );
  function show(index: number) {
    current = (index + choices.length) % choices.length;
    choices.forEach((b, i) => {
      b.tabIndex = i === current ? 0 : -1;
      b.setAttribute("aria-pressed", String(i === current));
      if (answers[i]) answers[i].hidden = i !== current;
    });
    display(current);
    changed?.(current);
  }
  choices.forEach((button, i) => (button.onclick = () => show(i)));
  if (id === "cli") {
    function play() {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const article = answers[current];
      const lines = article.querySelectorAll<HTMLElement>(
        ".prompt,.line,.cursor",
      );
      const pace = Math.min(340, 1800 / lines.length);
      lines.forEach((line, i) => {
          line.getAnimations().forEach((animation) => animation.cancel());
          line.animate(
            i === 0
              ? [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }]
              : [
                  { opacity: 0, transform: "translateY(4px)" },
                  { opacity: 1, transform: "none" },
                ],
            {
              duration: i ? 240 : 690,
              delay: i ? 480 + i * pace : 0,
              fill: "backwards",
              easing: i ? "ease-out" : "steps(36,end)",
            },
          );
        });
    }
    section.querySelector<HTMLButtonElement>("[data-replay]")!.onclick = play;
    new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) play();
      },
      { threshold: 0.45 },
    ).observe(section.querySelector(".terminal")!);
    for (const button of choices) button.addEventListener("click", play);
  }
  return (delta: number) => {
    const button = choices[(current + delta + choices.length) % choices.length];
    button.click();
    if (document.activeElement?.matches("[data-choice]"))
      button.focus({ preventScroll: true });
  };
}

export function initCopy() {
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-copy]",
  ))
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(button.dataset.copy!);
        button.textContent = "Copied";
      } catch {
        button.textContent = "Select it to copy";
      }
      setTimeout(() => (button.textContent = "Copy"), 2000);
    };
}
