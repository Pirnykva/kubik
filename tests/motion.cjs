'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const read = name => readFileSync(join(__dirname, '..', name), 'utf8');
const { window } = new JSDOM(read('index.html'), {
  runScripts: 'outside-only',
  url: 'https://example.org/'
});
const { document } = window;
const $ = selector => document.querySelector(selector);
const dice = [...document.querySelectorAll('.die')];
const frames = [];
const animations = [];
let sounds = 0;

window.matchMedia = () => ({ matches: false });
window.diceSound = { play() { sounds++; } };
window.requestAnimationFrame = callback => frames.push(callback);

// Advance both dice manually so the checks do not depend on real-time timers.
window.Element.prototype.animate = function (keyframes, options) {
  if (this.id === 'sum') return {};
  assert.ok(dice.includes(this));
  assert.ok(options.duration > 0);
  assert.equal(keyframes[0].offset, 0);
  assert.equal(keyframes.at(-1).offset, 1);
  keyframes.forEach((frame, index) => {
    if (index) assert.ok(frame.offset > keyframes[index - 1].offset);
    assert.doesNotMatch(frame.transform, /NaN|Infinity/);
  });

  const animation = { currentTime: 0, playState: 'running', duration: options.duration };
  animation.finished = new Promise(resolve => {
    animation.finish = () => {
      animation.playState = 'finished';
      resolve();
    };
  });
  animations.push(animation);
  return animation;
};
window.eval(read('game.js'));

async function checkRoll(number) {
  $('#roll').click();
  $('.dice').click();
  $('#roll').click();
  assert.equal(sounds, number);
  assert.ok(document.body.classList.contains('rolling'));
  assert.equal(animations.length, 2);

  for (let step = 1; step <= 15; step++) {
    for (const animation of animations) {
      animation.currentTime = animation.duration * step / 15;
    }
    for (const callback of frames.splice(0)) callback();
    for (const die of dice) assert.match(die.dataset.value, /^[1-6]$/);
  }
  for (const animation of animations.splice(0)) animation.finish();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(document.body.classList.contains('rolling'), false);
  const records = JSON.parse(window.localStorage.getItem('kub.history'));
  assert.equal(records.length, number);
  const { a, b } = records[0];
  assert.deepEqual(dice.map(die => Number(die.dataset.value)), [a, b]);
  assert.equal(Number($('#sum').textContent), a + b);
}

async function run() {
  for (let i = 1; i <= 12; i++) await checkRoll(i);
  console.log('✓ Simulated animations, 12 rolls, 24 ignored inputs, faces, history, sound and sum');
}

run().finally(() => window.close()).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
