/**
 * Runs after `npm run build`: puts the small global stylesheet inside each prerendered page,
 * so that nothing blocks the first paint, and preloads the headline font. Angular's own
 * inlining (inlineCritical) drops the rules that don't match while prerendering, such as the
 * ones of the theme picked by the user.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUTPUT = 'dist/storygraph-converter/browser';
const PAGES = ['index.html', 'es/index.html'];
const STYLESHEET = /<link rel="stylesheet" href="(styles-[^"]+\.css)">/;
const HEADLINE_FONT = /media\/young-serif-latin-400-normal-[^"')]+\.woff2/;

for (const page of PAGES) {
  const file = join(OUTPUT, page);
  const html = readFileSync(file, 'utf8');
  const link = html.match(STYLESHEET);
  if (!link) {
    throw new Error(`${page}: no global stylesheet to inline`);
  }
  // Its relative URLs keep working: the stylesheet sits in the folder <base> points to
  const css = readFileSync(join(OUTPUT, link[1]), 'utf8').trim();
  const font = css.match(HEADLINE_FONT);
  if (!font) {
    throw new Error(`${link[1]}: headline font not found`);
  }
  const preload = `<link rel="preload" href="${font[0]}" as="font" type="font/woff2" crossorigin>`;
  writeFileSync(
    file,
    html.replace(link[0], () => `${preload}<style>${css}</style>`),
  );
}

console.log(`Inlined the global styles into ${PAGES.join(' and ')}`);
