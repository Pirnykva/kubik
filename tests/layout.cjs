'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { chromium } = require('playwright');

const sizes = [
  [540, 320], [768, 651], [821, 660], [320, 480], [320, 568], [360, 640], [375, 667], [390, 844], [393, 852],
  [414, 896], [430, 932], [480, 320], [568, 320], [640, 360], [667, 375],
  [812, 375], [844, 390], [932, 430], [600, 960], [768, 1024], [820, 1180],
  [1024, 768], [1024, 600], [1024, 1366], [1280, 720], [1280, 800],
  [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1440]
];

// Serve the same relative paths a GitHub Pages project uses.
function testServer() {
  const files = [
    'index.html', 'style.css', 'game.js', 'sound.js', 'sky.webp', 'sky-tall.webp', 'die.svg',
    'fonts/inter-cyrillic-wght-normal.woff2', 'fonts/inter-latin-wght-normal.woff2'
  ];
  const assets = new Map(files.map(name => ['/kubik/' + name, readFileSync(join(__dirname, '..', name))]));
  const types = {
    html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript',
    webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2'
  };
  return createServer((req, res) => {
    if (!assets.has(req.url)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': types[req.url.split('.').pop()] });
    res.end(assets.get(req.url));
  });
}

function checkLayout() {
  const rect = selector => document.querySelector(selector).getBoundingClientRect();
  const elements = ['h1', '.tools', '#quantity', '.score', '.die', '.die + .die', '#roll'].filter(selector => rect(selector).width);
  const errors = [];
  for (const [i, selector] of elements.entries()) {
    const a = rect(selector);
    if (a.left < -0.5 || a.right > innerWidth + 0.5 || a.top < -0.5 || a.bottom > innerHeight + 0.5) {
      errors.push(selector + ' exceeds viewport');
    }
    for (const other of elements.slice(i + 1)) {
      const b = rect(other);
      if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
        errors.push(selector + ' overlaps ' + other);
      }
    }
  }
  if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) {
    errors.push('Unexpected scroll');
  }
  return errors;
}

async function test() {
  const server = testServer();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (!response.ok()) errors.push(response.status() + ' ' + response.url());
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/kubik/index.html');
    await page.evaluate(async () => { await document.fonts.ready; });
    for (const count of [2, 1]) {
      await page.locator('#quantity input[value="' + count + '"]').check();
      assert.equal(await page.locator('.die:visible').count(), count);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        assert.deepEqual(await page.evaluate(checkLayout), [], width + ' × ' + height);
        if (process.env.UPDATE_SCREENSHOTS && count === 2 &&
          ((width === 390 && height === 844) || (width === 1366 && height === 768))) {
          await page.mouse.move(0, 0);
          await page.waitForTimeout(400);
          await page.screenshot({path: 'design/' + (width === 390 ? 'mobile' : 'desktop') + '.png'});
        }
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [i, selector] of ['#roll', '.dice'].entries()) {
      await page.locator(selector).click();
      await page.locator('body.rolling').waitFor({ state: 'detached' });
      await page.locator('#history').click();
      assert.equal(await page.locator('.entries li').count(), i + 1);
      assert.equal(await page.locator('.entries li').first().locator('.mini-pair > *').count(), i + 1);
      await page.locator('#close').click();
      if (i === 0) {
        const value = await page.locator('.die:visible').getAttribute('data-value');
        assert.equal(await page.locator('#sum').textContent(), value);
        await page.reload();
        assert.equal(await page.locator('.die:visible').count(), 1);
        assert.equal(await page.locator('#sum').textContent(), value);
        await page.locator('#quantity input[value="2"]').check();
        assert.equal(await page.locator('#sum').textContent(), '8');
      }
      await page.locator('#theme').click();
      assert.equal(await page.locator('#theme').getAttribute('aria-pressed'), String(i === 0));
    }
    assert.deepEqual(errors, []);
    console.log('✓ Chromium layout at ' + sizes.length + ' sizes, rolls, history and theme');
  } finally {
    server.close();
    await browser.close();
  }
}

test().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
