// Exports Contoso on this Mac and uploads it for the build to use. GitHub's machines
// have no Retina screen, so the pictures of the app are only taken here. The pre-push
// hook runs this; run it by hand after releasing azdocs.
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const site = path.resolve(import.meta.dirname, "..");
const TAG = "contoso-export";
const BUNDLE = "contoso.tar.gz";
const run = (command, args, options = {}) =>
  execFileSync(command, args, { cwd: site, encoding: "utf8", ...options });

run("node", ["scripts/export-contoso.mjs"], { stdio: "inherit" });
const { key, version, commit } = JSON.parse(
  await readFile(path.join(site, "public/contoso/manifest.json"), "utf8"),
);
const notes = `The Contoso export the site is built from: azdocs ${version} (${commit}).\n\nkey: ${key}`;

let published = "";
try {
  published = run("gh", ["release", "view", TAG, "--json", "body", "--jq", ".body"], { stdio: "pipe" });
} catch (error) {
  if (!String(error.stderr).includes("release not found")) throw error;
  run("gh", ["release", "create", TAG, "--title", "Contoso export", "--notes", "Not uploaded yet.", "--latest=false"]);
}
if (published.includes(key)) {
  console.log("The uploaded export is already this one.");
} else {
  const work = await mkdtemp(path.join(tmpdir(), "azdocs-publish-"));
  try {
    const bundle = path.join(work, BUNDLE);
    // Without the ._ files macOS would add.
    run("tar", ["-czf", bundle, "public/contoso", "src/generated"], { env: { ...process.env, COPYFILE_DISABLE: "1" } });
    run("gh", ["release", "upload", TAG, bundle, "--clobber"]);
    // Only now, so a failed upload is tried again.
    run("gh", ["release", "edit", TAG, "--notes", notes]);
    console.log(`Uploaded Contoso from azdocs ${version} (${commit}).`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
