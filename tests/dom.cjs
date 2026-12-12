'use strict';

const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const cssTree = require('css-tree');
const { JSDOM } = require('jsdom');

const asset = name => join(__dirname, '..', name);
const read = name => readFileSync(asset(name), 'utf8');
const css = read('style.css');
const stylesheet = cssTree.parse(css, {
  onParseError(error) { throw error; }
});
const { window } = new JSDOM(read('index.html'), {
  url: 'https://example.org/',
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
const { document, localStorage } = window;
const $ = selector => document.querySelector(selector);
const history = () => JSON.parse(localStorage.getItem('kub.history'));

function checkAsset(name) {
  assert.ok(existsSync(asset(name)), 'Missing asset: ' + name);
}

for (const link of document.querySelectorAll('[href], [src]')) {
  checkAsset(link.getAttribute('href') || link.getAttribute('src'));
}
cssTree.walk(stylesheet, {
  visit: 'Url',
  enter(node) { checkAsset(node.value); }
});

// Feed the real stylesheet to jsdom without fetching external resources.
$('link[rel=stylesheet]').remove();
const style = document.createElement('style');
style.textContent = css;
document.head.append(style);
window.matchMedia = () => ({ matches: true });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };
window.eval(read('sound.js'));
window.eval(read('game.js'));

const dice = [...document.querySelectorAll('.die')];
assert.equal(dice.length, 2);

function countPips(face) {
  return [...face.querySelectorAll('i')].filter(pip =>
    window.getComputedStyle(pip).display !== 'none'
  ).length;
}

function checkResult() {
  const { a, b } = history()[0];
  assert.deepEqual(dice.map(die => Number(die.dataset.value)), [a, b]);
  assert.deepEqual(dice.map(countPips), [a, b]);
  assert.equal(Number($('#sum').textContent), a + b);
}

function pressSpace(options = {}) {
  document.body.dispatchEvent(new window.KeyboardEvent('keydown', {
    code: 'Space', bubbles: true, cancelable: true, ...options
  }));
}

const initial = dice[0].dataset.value;
for (let n = 1; n <= 6; n++) {
  dice[0].dataset.value = n;
  assert.equal(countPips(dice[0]), n, 'Visible pips on face ' + n);
}
dice[0].dataset.value = initial;

$('#history').click();
assert.ok($('#journal').open);
assert.equal($('.empty').hidden, false);
pressSpace();
assert.equal(history(), null);
$('#close').click();
assert.equal($('#journal').open, false);
pressSpace({ repeat: true });
pressSpace({ ctrlKey: true });
assert.equal(history(), null);

$('#sound').click();
assert.equal($('#sound').getAttribute('aria-pressed'), 'false');
assert.equal(localStorage.getItem('kub.sound'), 'false');
$('#theme').click();
assert.ok(document.body.classList.contains('night'));
assert.equal(localStorage.getItem('kub.theme'), 'true');

$('#roll').click();
checkResult();
$('.dice').click();
checkResult();
pressSpace();
checkResult();
assert.equal(history().length, 3);
for (let i = 0; i < 52; i++) $('#roll').click();
checkResult();

$('#history').click();
assert.equal($('.empty').hidden, true);
const records = history();
assert.equal(records.length, 50);
const rows = [...$('.entries').children];
assert.equal(rows.length, records.length);
rows.forEach((row, index) => {
  const { a, b } = records[index];
  assert.deepEqual([...row.querySelectorAll('.face')].map(countPips), [a, b]);
  assert.equal(Number(row.querySelector('strong').textContent), a + b);
});

$('#clear').click();
$('#cancel').click();
assert.equal($('.entries').children.length, 50);
assert.deepEqual(history(), records);
$('#clear').click();
$('#delete').click();
assert.equal($('.entries').children.length, 0);
assert.equal($('.empty').hidden, false);
assert.deepEqual(history(), []);
window.close();
console.log('✓ CSS, assets, pips, inputs, preferences, sums, last 50 of 55 rolls, cancel and clear');
