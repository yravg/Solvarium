import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [capture, font] = process.argv.slice(2);
assert(font, 'Usage: node build.mjs CAPTURE_DIR INTER_WOFF2');
const here = new URL('./', import.meta.url);
const sourceCss = await readFile(new URL('../../../app/src/workspace/nav/nav-option-e.css', here), 'utf8');
const appCss = (sourceCss.split('.oe-pop-card {')[0] + sourceCss.slice(sourceCss.indexOf('.oe-menu-scroll {')))
  .replace('z-index: 140', 'z-index: 24')
  .replace('z-index: 142', 'z-index: 25')
  .replace('100vh - 64px', '100dvh - 64px');
const previewCss = await readFile(new URL('preview.css', here), 'utf8');
const previewScript = await readFile(new URL('preview.js', here), 'utf8');
const inter = (await readFile(font)).toString('base64');
const viewports = [
  ['2040', 2040, 1000], ['2040x946', 2040, 946], ['1440', 1440, 900], ['390', 390, 844],
];
const commands = JSON.parse(await readFile(join(capture, 'commands-2040.json'), 'utf8'));

async function stagesFree(key, name) {
  const path = join(capture, key + '-' + name);
  const geometry = JSON.parse(await readFile(path + '.json', 'utf8'));
  assert(!geometry.some(item => item.id === 'workflow-bar'), path + ' contains workflow stages');
  return 'data:image/png;base64,' + (await readFile(path + '.png')).toString('base64');
}

for (const board of ['placement', 'coexistence']) {
  const captures = {};
  for (const [key, width, height] of viewports) {
    const modes = width === 390 ? ['old', 'new'] : board === 'placement'
      ? ['old', 'new', 'classic-old', 'classic-new']
      : ['sdpm-old', 'sdpm-new', 'classic-old', 'classic-new'];
    const view = captures[key] = { width, height };
    for (const mode of modes) {
      const name = key + '-' + mode;
      const geometry = JSON.parse(await readFile(join(capture, name + '.json'), 'utf8'));
      const top = geometry.find(item => ['option-e-nav', 'sp-menu-btn-project'].includes(item.id))?.b.y;
      const png = (await readFile(join(capture, name + '.png'))).toString('base64');
      view[mode] = { top, src: 'data:image/png;base64,' + png };
    }
    if (board === 'coexistence') {
      view.existingAfter = await stagesFree(key, 'sdpm-existing-after');
      if (width !== 390) view.expanded = await stagesFree(key, 'sdpm-split-after');
    }
    if (board === 'placement') {
      view.placementBody = await stagesFree(key, 'placement-after');
      if (width !== 390) {
        const groups = JSON.parse(await readFile(join(capture, key + '-ribbons.json'), 'utf8'));
        view.ribbons = Object.fromEntries(await Promise.all(groups.map(async ({ id }) => {
          const stem = join(capture, key + '-ribbon-' + id);
          const geometry = JSON.parse(await readFile(stem + '.json', 'utf8'));
          const image = 'data:image/png;base64,' + (await readFile(stem + '.png')).toString('base64');
          return [id, { ...geometry, image }];
        })));
      }
    }
  }
  const title = board === 'placement' ? 'Solvarium · Compact menu tools and ribbon' : 'SDPM Layout · Existing and split toolbars';
  const payload = JSON.stringify({ board, title, captures, commands }).replaceAll('<', '\\u003c');
  await writeFile(new URL(board + '.html', here), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,${inter}) format('woff2');font-weight:100 900}
${appCss}
${previewCss}</style>
<header class="review">
  <h1>${title}</h1>
  <div class="controls" aria-label="Preview controls">
    <div class="choices" id="design" aria-label="Design"></div>
    <div class="choices" id="size" aria-label="Viewport"></div>
    <div class="choices" id="ui" aria-label="Interface"></div>
  </div>
  <p id="rationale"></p>
</header>
<div class="scroller" aria-label="True-scale app preview">
  <section id="frame" aria-label="Workspace preview"></section>
</div>
<script type="application/json" id="data">${payload}</script>
<script>${previewScript}</script>
</html>\n`);
}
