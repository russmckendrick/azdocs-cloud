// Everything the site shows of Contoso comes from here. It builds azdocs from the
// checkout, renders the sample estate to a database, and runs the program over it:
// reports, workbooks, diagrams, code, the network, and photographs of the app itself.
//
//   pnpm export:contoso            only when azdocs or the story has changed
//   pnpm export:contoso --force    always
//   pnpm export:contoso --key      print what the export depends on, and stop
import { createHash } from "node:crypto";
import {
  access,
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { photograph } from "./contoso/app.mjs";
import { pages as readPages } from "./contoso/pages.mjs";
import { readEvidence } from "./contoso/evidence.mjs";
import { drawNetwork } from "./contoso/network.mjs";
import { need, run } from "./contoso/tools.mjs";

const site = path.resolve(import.meta.dirname, "..");
const source = path.resolve(site, process.env.AZDOCS_SOURCE ?? "../azdocs");
const published = path.join(site, "public/contoso");
const generated = path.join(site, "src/generated");
const storyFile = path.join(site, "src/data/story.json");

const exists = (file) =>
  access(file).then(
    () => true,
    () => false,
  );
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const git = (...args) => run("git", ["-C", source, ...args]);
/** What the exports are made from. A change to azdocs' guides needs no new build. */
const ingredients = [
  ...["Cargo.toml", "Cargo.lock", "src", "cli", "desktop"],
  ...["data", "queries", "templates"],
];

/** Changes when azdocs, the story or this script does. */
async function fingerprint() {
  const hash = createHash("sha256");
  for (const name of ingredients)
    hash.update(await git("rev-parse", "HEAD:" + name));
  hash.update(await git("diff", "HEAD", "--", ...ingredients));
  const extra = await git(
    ...["ls-files", "--others", "--exclude-standard", "--"],
    ...ingredients,
  );
  for (const file of extra.split("\n").filter(Boolean))
    hash.update(file).update(await readFile(path.join(source, file)));
  const own = path.join(import.meta.dirname, "contoso");
  for (const file of [
    storyFile,
    import.meta.filename,
    ...(await readdir(own)).sort().map((name) => path.join(own, name)),
  ])
    hash.update(await readFile(file));
  return hash.digest("hex");
}

async function build() {
  // Apart from the usual target folder, so a program that can be driven never sits
  // where a release or a bundle is made from.
  const target = path.join(source, "target/website");
  await run(
    "cargo",
    [
      ...["build", "--locked", "-p", "azdocs-cli", "-p", "azdocs-gpui"],
      ...["--features", "azdocs-cli/app,azdocs-gpui/driver"],
      ...["--bin", "azdocs", "--example", "network"],
    ],
    {
      cwd: source,
      show: true,
      env: { CARGO_TARGET_DIR: target, CARGO_PROFILE_DEV_DEBUG: "0" },
    },
  );
  return {
    azdocs: path.join(target, "debug/azdocs"),
    network: path.join(target, "debug/examples/network"),
  };
}

async function readCode(folder, printed) {
  const count = (pattern) => Number(need(printed.match(pattern)?.[1], pattern));
  const formats = [
    {
      key: "bicep",
      name: "Bicep",
      resources: count(/bicep \(\d+ files, (\d+) resources/),
      fallback: Number(printed.match(/(\d+) resource\(s\) used the fallback API/)?.[1] ?? 0),
    },
    {
      key: "terraform",
      name: "Terraform",
      resources: count(/terraform \(\d+ files, (\d+) resources/),
      fallback: count(/\d+ native, (\d+) azapi/),
    },
    {
      key: "azcli",
      name: "Azure CLI",
      resources: count(/azcli \(\d+ files, (\d+) resources/),
      fallback: count(/\d+ native, (\d+) generic/),
    },
  ];
  return Promise.all(
    formats.map(async (format) => {
      const files = (
        await readdir(path.join(folder, format.key), { recursive: true, withFileTypes: true })
      ).filter((entry) => entry.isFile());
      const texts = await Promise.all(
        files.map((file) => readFile(path.join(file.parentPath, file.name), "utf8")),
      );
      return {
        ...format,
        files: files.length,
        // As the app counts them, since both figures can be on the page at once.
        lines: texts.reduce((n, text) => n + text.replace(/\n$/, "").split("\n").length, 0),
        download: `contoso-${format.key}.zip`,
      };
    }),
  );
}

async function main() {
  const manifestFile = path.join(published, "manifest.json");
  // The build on GitHub uses the export uploaded by publish-contoso.mjs as it is.
  if (process.env.CONTOSO_PREBUILT && !process.argv.includes("--key")) {
    const { version, commit } = JSON.parse(await readFile(manifestFile, "utf8"));
    return console.log(`Using the uploaded Contoso export (azdocs ${version}, ${commit}).`);
  }
  if (!(await exists(path.join(source, "desktop/gpui/examples/network.rs"))))
    throw new Error(
      `The sample exports need an azdocs checkout that has desktop/gpui/examples/network.rs. ${source} does not. Set AZDOCS_SOURCE.`,
    );
  const key = await fingerprint();
  if (process.argv.includes("--key")) return console.log(key);
  if (!process.argv.includes("--force") && (await exists(manifestFile))) {
    const last = JSON.parse(await readFile(manifestFile, "utf8"));
    if (last.key === key && (await exists(path.join(generated, "contoso.json")))) {
      console.log(`Contoso is up to date (azdocs ${last.version}, ${last.commit}).`);
      return;
    }
  }

  const story = JSON.parse(await readFile(storyFile, "utf8"));
  const { azdocs, network } = await build();
  const version = (await run(azdocs, ["--version"])).trim().split(" ")[1];
  // Dated by the commit, so building the same azdocs twice gives the same estate.
  const [commit, date] = (
    await git("log", "-1", "--format=%h %cs", "--", ...ingredients)
  )
    .trim()
    .split(" ");

  const work = await mkdtemp(path.join(os.tmpdir(), "azdocs-contoso-"));
  try {
    const database = path.join(work, "contoso.db");
    const config = path.join(work, "azdocs.toml");
    const output = path.join(work, "output");
    const files = path.join(work, "files");
    const drawn = path.join(work, "network");
    const data = path.join(work, "generated");
    await mkdir(files);
    await mkdir(path.join(data, "reports"), { recursive: true });

    // The site shows these commands and what they printed. They run in a folder whose
    // azdocs.toml names the sample. No credential in it is real, and none is used.
    // `extra` holds what the site leaves out: the date that keeps the sample the same.
    const shell = async (command, extra = "") => ({
      command,
      output: (
        await run("sh", ["-c", `${command.replace("|", `${extra} |`)}${command.includes("|") ? "" : extra} 2>&1`], {
          cwd: work,
          env: { PATH: `${path.dirname(azdocs)}:${process.env.PATH}` },
        })
      ).trimEnd(),
    });
    const sample = await shell("azdocs sample contoso.db", ` --date ${date}`);
    const tenant = need(sample.output.match(/--tenant ([0-9a-f-]{36})/)?.[1], "The tenant id");
    await writeFile(
      config,
      `schema_version = 2
default_tenant = "contoso"

[tenants.contoso]
name = "Contoso"
tenant_id = "${tenant}"
client_id = "00000000-0000-4000-8000-000000000000"
secret_env = "AZDOCS_CONTOSO_SECRET"

[storage]
db_path = "contoso.db"

[branding]
company = "Contoso"
`,
    );
    const flags = ["--config", config];
    const evidence = await readEvidence(azdocs, flags, story);
    const previous = evidence.snapshots.at(-2).id;

    const started = Date.now();
    const [history, compare, report, code] = await Promise.all([
      shell("azdocs snapshots list"),
      shell(`azdocs snapshots diff ${previous} latest | head -1`),
      shell("azdocs report --format all"),
      shell("azdocs iac"),
      shell("azdocs report --format pdf --report infrastructure"),
      shell("azdocs report --format pdf --report findings"),
      shell("azdocs diagram --type workbook"),
      photograph(azdocs, {
        config,
        database,
        home: path.join(work, "home"),
        out: path.join(data, "shots"),
        story,
        evidence,
      }),
      run(network, [database, drawn]),
    ]);
    console.log(`Exported and photographed in ${Math.round((Date.now() - started) / 1000)}s.`);

    for (const [from, to] of [
      ["infrastructure-report.pdf", "infrastructure-report.pdf"],
      ["findings-report.pdf", "findings-report.pdf"],
      ["report.pdf", "full-report.pdf"],
      ["report.docx", "contoso-report.docx"],
      ["summary.pptx", "contoso-summary.pptx"],
      ["azdocs.xlsx", "contoso-inventory.xlsx"],
      ["azdocs-workbook.drawio", "contoso-architecture.drawio"],
    ])
      await cp(path.join(output, from), path.join(files, to));
    const zip = (cwd, name, what) =>
      run("zip", ["-qr", "-X", path.join(files, name), what], { cwd });
    const reports = Object.keys(story.reports);
    const [formats, estate, pages] = await Promise.all([
      readCode(output, code.output),
      drawNetwork(drawn, story, data),
      Promise.all(
        reports.map((name) =>
          readPages(
            path.join(files, name + ".pdf"),
            path.join(data, "reports"),
            story.reports[name].pages,
          ),
        ),
      ),
      zip(work, "contoso-database.zip", "contoso.db"),
      ...["bicep", "terraform", "azcli"].map((format) =>
        zip(output, `contoso-${format}.zip`, format),
      ),
    ]);

    // The globe on the page is drawn from the outline azdocs draws its own with.
    await cp(path.join(source, "data/land_outline.json"), path.join(data, "land.json"));

    await writeFile(
      path.join(data, "contoso.json"),
      JSON.stringify(
        {
          azdocs: { version, commit },
          ...evidence,
          ...estate,
          code: formats,
          pages: Object.fromEntries(reports.map((name, i) => [name, pages[i]])),
          transcripts: { sample, history, compare, report },
        },
        null,
        1,
      ),
    );

    const listed = (await readdir(files, { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name))
      .sort();
    const manifest = { key, version, commit, files: [] };
    for (const file of listed)
      manifest.files.push({
        file: path.relative(files, file).split(path.sep).join("/"),
        bytes: (await stat(file)).size,
        sha256: sha256(await readFile(file)),
      });
    await writeFile(path.join(files, "manifest.json"), JSON.stringify(manifest, null, 1));

    // Only now, so a failed export leaves the last good one in place.
    for (const [from, to] of [
      [files, published],
      [data, generated],
    ]) {
      await rm(to, { recursive: true, force: true });
      await cp(from, to, { recursive: true });
    }
    console.log(
      `Contoso: ${evidence.summary.resources} resources, ${manifest.files.length} files, from azdocs ${version} (${commit}).`,
    );
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

await main();
