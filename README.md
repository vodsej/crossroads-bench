# Crossroads

One benchmark prompt (`prompt`: a self-contained four-way intersection simulation in a single HTML file), run across models, harnesses and effort levels.

Runs live at `<model>/<harness>/<effort>/intersection.html` (or `index.html`); runs without an effort level sit directly in `<model>/<harness>/`. The landing page (`index.html`) lists every run that has a final HTML file — add a folder and it shows up on the next build.

## Preview locally

```sh
node scripts/build-manifest.mjs && python3 -m http.server
```

Open http://localhost:8000. The page loads `manifest.json` with `fetch`, so opening `index.html` straight from disk won't work.

## Publish on GitHub Pages (one-time setup)

1. Push this folder to a GitHub repository, branch `main`.
2. In the repo: **Settings → Pages → Source: GitHub Actions**.

Every push to `main` rebuilds `manifest.json` and redeploys (`.github/workflows/pages.yml`). Empty run folders aren't tracked by git, so pending runs never appear.
