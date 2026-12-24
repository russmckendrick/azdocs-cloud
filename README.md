<div align="center">

<a href="https://azdocs.cloud"><img src="public/social/readme.png" alt="azdocs: your Azure estate, in plain sight" width="100%"></a>

# azdocs.cloud

The website for [azdocs](https://github.com/russmckendrick/azdocs), built with Astro.

[Visit the site](https://azdocs.cloud) ·
[Documentation](https://azdocs.cloud/docs/) ·
[Download azdocs](https://github.com/russmckendrick/azdocs/releases/latest)

</div>

## Development

Use Node 22.12 or newer and pnpm 10.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The site imports documentation, fonts and brand assets from the sibling
`../azdocs` checkout, read-only. Set `AZDOCS_SOURCE` to use another checkout.

`src/data/azdocs-ref.mjs` names the azdocs branch that the docs and the links to
GitHub follow. Set `AZDOCS_REF` to use another one. The workflow reads the same
name from a repository variable, so moving to `main` needs that one change here
and one in the repository settings.

## The Contoso sample

Every figure, name, picture and download on the homepage comes from Contoso, the
sample estate built into azdocs. Nothing is typed in by hand or drawn as a mockup.

```sh
pnpm export:contoso            # only when azdocs or the story has changed
pnpm export:contoso --force    # always
```

`pnpm dev` and `pnpm build` run it first. The script builds azdocs from the
checkout, writes the sample to a database, and runs the program over it:

| Where | What |
| --- | --- |
| `public/contoso/` | PDF, Word, PowerPoint, Excel and draw.io exports, and the code and the database as ZIPs |
| `src/generated/contoso.json` | Snapshots, comparisons, findings, regions, every resource and its links, what the commands printed and what the MCP server answered |
| `src/generated/shots/`, `reports/` | The desktop app, photographed while it runs, and six pages of each PDF |

Both folders are ignored by git. An export takes about 40 seconds, plus about a
minute the first time to compile azdocs. It needs:

- a Mac with somebody signed in, because it photographs the real app
- Rust, in the version azdocs asks for
- `zip`, which macOS has

It runs the app with a home folder of its own, so it never reads or changes your
azdocs settings, and it never contacts Azure.

`src/data/story.json` holds the choices that need a person: which subscription
stands for each region, which three findings to show, which report pages to open, and
the words beside them.
If Contoso changes so that something named there has gone, or a value no longer
matches its words, the export stops and says which. It leaves the last good export
in place.

`node scripts/check-showcase.mjs` compares each file with the manifest written by
the export. Add an address to check a deployed site.

## Publishing the export

GitHub builds the site but does not export Contoso: its Macs have no Retina screen,
and the app folds panels away on their small one. Export here and upload instead:

```sh
pnpm publish:contoso
```

It goes to the `contoso-export` release of this repository. To have every push do it,
turn the hook on once in each clone:

```sh
git config core.hooksPath .githooks
```

After releasing azdocs, check out the release in `../azdocs`, run the command, then
run the **Build and deploy** workflow.

## Banners

`public/social/` holds the link preview and the banners for GitHub, X, LinkedIn and
square posts. They are drawn from the brand marks in `../azdocs/docs/marks` and the
Contoso overview. After either changes, run `pnpm export:contoso`, then
`node scripts/build-banners.mjs` (it needs Google Chrome).

GitHub's social preview has no API: upload `public/social/github-*.png` under each
repository's **Settings › General › Social preview**.

## Homepage and documentation

The homepage is `src/pages/index.astro`, with the larger sections in
`src/components/`. A new section needs an entry in `src/data/chapters.ts` for the
dots at the side. `src/lib/contoso.ts` turns the exported data into
the words and dates that the page prints.

Four sections are drawn live, by `ribbons.ts`, `globe.ts`, `network.ts` and `books.ts`
in `src/scripts/`. The globe and the books need WebGL 2 and show a still picture without it.
All of them stand still for a visitor who asks for less motion.

Homepage lengths are in `rem`, and `src/styles/home.css` sets the size of one `rem` from
the window. Use `rem` in a new section, or it stays small on a large screen.

Press **?** on the homepage for keyboard controls. In documentation, **/**
focuses the title and heading filter. **Enter** opens a match and **Esc**
clears the filter. Edit the website navigation in `src/layouts/DocsLayout.astro`.
The Markdown itself is imported on each build.

## Deploy

The GitHub Actions workflow builds on pushes to `main`, on pull requests, on a
nightly schedule, and by manual dispatch with an optional azdocs ref. It builds on
a Mac, and keeps the Contoso export until something it is made from changes. Pull
requests stop after verification; other runs deploy the exact saved `dist`
artifact to Cloudflare. Configure these repository secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

For an authenticated local deployment:

```sh
pnpm deploy
```

## Useful commands

```sh
pnpm check
pnpm build
pnpm preview
```

The production site is configured for `https://azdocs.cloud` in
`astro.config.mjs`; `wrangler.jsonc` serves the generated `dist/` directory as
Cloudflare static assets for the apex and `www` domains.
