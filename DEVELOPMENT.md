# Development

**English** · [Español](DEVELOPMENT.es.md)

How to run, build and deploy [StoryGraph → Goodreads](README.md) yourself.

## Run it locally

Requirements: [Node.js](https://nodejs.org) 22.18+ (the tests run TypeScript directly) and npm.

```sh
git clone https://github.com/rinsdoc/storygraph_to_goodreads.git
cd storygraph_to_goodreads
npm install
npm start
```

Then open <http://localhost:4200>.

## Scripts

| Command                  | Description                                                                     |
| ------------------------ | ------------------------------------------------------------------------------- |
| `npm start`              | Development server with live reload at `localhost:4200`                         |
| `npm run build`          | Production build into `dist/storygraph-converter/browser/`                      |
| `npm run watch`          | Development build in watch mode                                                 |
| `npm test`               | Unit tests of the conversion logic (`tests/`), with Node's built-in test runner |
| `npm run test:coverage`  | Same tests, with a coverage report of `src/`                                    |
| `npm run typecheck:test` | Type-checks the tests                                                           |
| `npm run format`         | Formats the whole repo with Prettier                                            |
| `npm run format:check`   | Checks the formatting without changing files                                    |

## Project structure

```
src/
├── app/
│   ├── app.ts            # Root component: flow state, theme and language (signals)
│   ├── app.html          # Home index and step-by-step flow (translation keys only)
│   ├── app.css           # Component styles
│   ├── app.config.ts     # Application providers (ngx-translate)
│   ├── app.config.server.ts  # Extra providers and pages (/ and /es/) to prerender
│   ├── conversion.ts     # Conversion, comparison and splitting logic
│   ├── csv.ts            # RFC 4180 CSV parser and serializer
│   └── i18n/             # Translations (es.json, en.json)
├── styles.css            # Palette (light-dark), fonts and global styles
├── main.server.ts        # Entry point for prerendering (build time only)
└── index.html            # Search and link-preview metadata
public/                   # Icons, link-preview images and sitemap
scripts/                  # Post-build step: inlines the global CSS
docs/screenshots/         # Images used in these READMEs
.github/workflows/        # GitHub Pages deployment
```

The conversion logic is plain TypeScript with no Angular dependencies. It was ported from the original Python scripts (`storygraph_to_goodreads.py`, `compare_csv.py`, `split.py`, `year_splitter.py`) and is easy to test or reuse.

## Translations

The UI uses [`@ngx-translate/core`](https://github.com/ngx-translate/core) with translation keys and the `translate` pipe. Translations are plain JSON files in `src/app/i18n/`, bundled at build time: no HTTP loader and no requests at runtime. Each language has its own page: English at the root and Spanish in `es/`, where an inline script of `index.html` sends Spanish readers. To add a language:

1. Add its JSON file and register it in `TRANSLATIONS`, `languages`, `langFromUrl` and `updateMetadata` (`app.ts`).
2. Add its route in `app.config.server.ts` and its page in `scripts/inline-css.mjs`.
3. Add its `hreflang` link and its redirect in `index.html`, its URL in `public/sitemap.xml` and its preview image, `public/og-image-<language>.png`.

## Deployment

[`deploy.yml`](.github/workflows/deploy.yml) builds the app and publishes it on GitHub Pages on every push to `main`; it can also be run by hand from the _Actions_ tab. The base path comes from the repository name, so a fork only needs to enable Pages with _GitHub Actions_ as the source in _Settings → Pages_.

The build prerenders the home screen in English (`index.html`) and Spanish (`es/index.html`), so search engines and link previews get real content without running JavaScript; the app then hydrates it in the browser. There is still no server. After the build, `scripts/inline-css.mjs` puts the global stylesheet inside both pages, so use `npm run build` rather than `ng build`. The URLs in `src/index.html` and `public/sitemap.xml` are absolute, so a fork should change them to its own address.

Search engines only read `robots.txt` at the root of the domain, so the sitemap is announced in the one of the [`rinsdoc.github.io`](https://github.com/rinsdoc/rinsdoc.github.io) repository.

## Tech stack

- [Angular 21](https://angular.dev): standalone components, signals and the built-in control flow (`@if`, `@for`, `@switch`).
- [@ngx-translate/core](https://github.com/ngx-translate/core) for translations.
- [Fontsource](https://fontsource.org) to bundle Young Serif and Kalam with the app.
- Modern CSS with no framework: `light-dark()`, `color-mix()`, masks, scroll-driven animations and scroll-state container queries. Browsers without the newest features get the same layout without those animations.
