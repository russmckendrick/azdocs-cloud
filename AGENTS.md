# azdocs.cloud

The website for [azdocs](../azdocs). [README.md](README.md) has the details.

- A push to `main` deploys the live site. Work on a branch and open a pull request.
- Contoso is exported and photographed on a Mac, never on GitHub: its Macs have no
  Retina screen. The `pre-push` hook (`git config core.hooksPath .githooks`) runs
  `pnpm publish:contoso`, which uploads the export to the `contoso-export` release.
  GitHub only downloads it and builds, on Linux. Do not add an export step to the workflow.
- After releasing azdocs: check the release out in `../azdocs`, run
  `pnpm publish:contoso`, then run the **Build and deploy** workflow.
- Nothing on the site is typed in by hand or drawn as a mockup: figures and pictures
  come from the export.
- Banners come from `node scripts/build-banners.mjs`.
