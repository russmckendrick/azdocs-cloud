// The cover of each PDF, and the pages of it that the homepage turns to.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const plain = (text) => text.replace(/\s/g, "");

/** `wanted` holds how each page begins, since a page's number moves with the estate. */
export async function pages(pdf, folder, wanted, width = 920) {
  const name = path.basename(pdf, ".pdf");
  const task = getDocument({
    data: new Uint8Array(await readFile(pdf)),
    verbosity: 0,
  });
  const document = await task.promise;
  try {
    const starts = [];
    for (let number = 1; number <= document.numPages; number++) {
      const { items } = await (await document.getPage(number)).getTextContent();
      starts.push(plain(items.slice(0, 40).map(({ str }) => str).join("")));
    }
    const numbers = wanted.map((words) => {
      const at = starts.findIndex((start) => start.startsWith(plain(words)));
      if (at < 0)
        throw new Error(`${name}.pdf has no page that begins "${words}". Change src/data/story.json.`);
      return at + 1;
    });
    for (const [i, number] of [1, ...numbers].entries()) {
      const page = await document.getPage(number);
      const scale = width / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale });
      const { canvas, context } = document.canvasFactory.create(
        Math.round(viewport.width),
        Math.round(viewport.height),
      );
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      await writeFile(path.join(folder, `${name}-${i}.png`), canvas.toBuffer("image/png"));
    }
    return document.numPages;
  } finally {
    await task.destroy();
  }
}
