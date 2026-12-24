// Load the renderer, its worker and the viewer styles only on first open.
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentLoadingTask,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  EventBus,
  PDFLinkService,
  PDFViewer,
  LinkTarget,
} from "pdfjs-dist/web/pdf_viewer.mjs";
import "pdfjs-dist/web/pdf_viewer.css";

GlobalWorkerOptions.workerSrc = workerUrl;

function createReader(dialog: HTMLDialogElement) {
  const container = dialog.querySelector<HTMLDivElement>(".reader-scroll")!;
  const eventBus = new EventBus();
  const linkService = new PDFLinkService({
    eventBus,
    externalLinkTarget: LinkTarget.BLANK,
  });
  const viewer = new PDFViewer({ container, eventBus, linkService });
  linkService.setViewer(viewer);
  const status = dialog.querySelector<HTMLElement>("[role=status]")!;
  const controls = dialog.querySelector("fieldset")!;
  const previous = dialog.querySelector<HTMLButtonElement>("[data-previous]")!;
  const next = dialog.querySelector<HTMLButtonElement>("[data-next]")!;
  const page = dialog.querySelector("output")!;
  let task: PDFDocumentLoadingTask | undefined;
  function update() {
    page.value = viewer.currentPageNumber + " / " + viewer.pagesCount;
    previous.disabled = viewer.currentPageNumber === 1;
    next.disabled = viewer.currentPageNumber === viewer.pagesCount;
  }
  const size = dialog.querySelector<HTMLButtonElement>("[data-width]")!;
  function fit() {
    viewer.currentScaleValue = "page-fit";
  }
  eventBus.on("scalechanging", ({ presetValue }: { presetValue?: string }) => {
    const full = presetValue === "page-fit";
    size.textContent = full ? "Width" : "Fit";
    size.setAttribute("aria-label", full ? "Fit page width" : "Fit whole page");
  });
  previous.onclick = () => viewer.previousPage();
  next.onclick = () => viewer.nextPage();
  size.onclick = () =>
    (viewer.currentScaleValue =
      viewer.currentScaleValue === "page-fit" ? "page-width" : "page-fit");
  dialog.querySelector<HTMLButtonElement>("[data-smaller]")!.onclick = () =>
    viewer.decreaseScale();
  dialog.querySelector<HTMLButtonElement>("[data-larger]")!.onclick = () =>
    viewer.increaseScale();
  dialog.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || controls.disabled) return;
    switch (e.key) {
      case "ArrowRight":
      case "PageDown":
        viewer.nextPage();
        break;
      case "ArrowLeft":
      case "PageUp":
        viewer.previousPage();
        break;
      case "Home":
        viewer.currentPageNumber = 1;
        break;
      case "End":
        viewer.currentPageNumber = viewer.pagesCount;
        break;
      case "+":
      case "=":
        viewer.increaseScale();
        break;
      case "-":
        viewer.decreaseScale();
        break;
      case "0":
        fit();
        break;
      default:
        return;
    }
    e.preventDefault();
  });
  eventBus.on("pagesinit", () => {
    fit();
    update();
    controls.disabled = false;
    container.focus({ preventScroll: true });
  });
  eventBus.on("pagerendered", ({ error }: { error?: Error }) => {
    status.hidden = !error;
    if (error)
      status.textContent =
        "This page could not be displayed. Download the PDF to read it.";
  });
  eventBus.on("pagechanging", update);
  new ResizeObserver(() => {
    const mode = viewer.currentScaleValue;
    if (dialog.open && (mode === "page-width" || mode === "page-fit"))
      viewer.currentScaleValue = mode;
  }).observe(container);
  dialog.addEventListener("close", () => {
    controls.disabled = true;
    page.value = "";
    viewer.setDocument(null);
    linkService.setDocument(null);
    void task?.destroy();
    task = undefined;
  });
  return async (url: string) => {
    const pending = getDocument({ url });
    task = pending;
    try {
      const pdf = await pending.promise;
      if (task !== pending) return;
      linkService.setDocument(pdf);
      viewer.setDocument(pdf);
    } catch (error) {
      if (task === pending) throw error;
    }
  };
}
let read: ReturnType<typeof createReader>;
export function openReport(dialog: HTMLDialogElement, url: string) {
  read ??= createReader(dialog);
  return read(url);
}
