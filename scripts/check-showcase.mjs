// Compares every Contoso file with the manifest the export wrote: the copies in this
// folder, or with an address (`check-showcase.mjs https://azdocs.cloud`) the live ones.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const origin = process.argv[2];

async function read(file) {
  if (!origin) return readFile("public/contoso/" + file);
  const reply = await fetch(new URL("/contoso/" + file, origin));
  if (!reply.ok) throw new Error(`${reply.url}: ${reply.status}`);
  return Buffer.from(await reply.arrayBuffer());
}

const manifest = JSON.parse(await read("manifest.json"));
const wrong = [];
await Promise.all(
  manifest.files.map(async ({ file, bytes, sha256 }) => {
    const content = await read(file).catch((error) => error);
    if (content instanceof Error) wrong.push(`${file}: ${content.message}`);
    else if (createHash("sha256").update(content).digest("hex") !== sha256)
      wrong.push(`${file}: ${content.length} bytes, expected ${bytes}`);
  }),
);
if (wrong.length) {
  console.error("These Contoso files are missing or altered:\n" + wrong.join("\n"));
  process.exit(1);
}
console.log(
  `Checked ${manifest.files.length} Contoso files from azdocs ${manifest.version} (${manifest.commit})${origin ? " at " + origin : ""}.`,
);
