'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const filename = process.argv[2] || require('node:path').join(__dirname, '..', 'game.js');
const source = fs.readFileSync(filename === '-' ? 0 : filename, 'utf8');
const marker = source.search(/^\s*\/\/ UI\b/m);
assert.ok(marker > 0, 'Expected a // UI line after the game logic');
let stream = [], cursor = 0, storageValue = null;
const env = {
  Uint8Array,
  crypto: {
    getRandomValues(bytes) {
      assert.ok(bytes instanceof Uint8Array);
      assert.equal(bytes.length, 1);
      assert.ok(cursor < stream.length, 'Unexpected request for another byte');
      bytes[0] = stream[cursor++];
      return bytes;
    }
  },
  localStorage: {
    getItem(key) {
      assert.equal(key, 'kub.history');
      if (storageValue instanceof Error) throw storageValue;
      return storageValue;
    }
  }
};
env.window = env;
const {rollDie, validRoll, readHistory} = vm.runInNewContext(
  source.slice(0, marker) + '\n;({rollDie, validRoll, readHistory});', env, { filename, timeout: 1000 }
);

function result(...bytes) {
  stream = bytes;
  cursor = 0;
  const n = rollDie();
  assert.equal(cursor, bytes.length, 'Wrong byte consumption for ' + bytes);
  return n;
}
const counts = [0, 0, 0, 0, 0, 0];
for (let b = 0; b < 252; b++) {
  const n = result(b);
  assert.equal(n, b % 6 + 1, 'Wrong result for byte ' + b);
  counts[n - 1]++;
}
assert.deepEqual(counts, Array(6).fill(42));
for (let b = 252; b <= 255; b++) assert.equal(result(b, 251), 6);
assert.equal(result(255, 252, 253, 254, 255, 0), 1);
console.log('✓ All 256 input bytes, uniform mapping, repeated rejection');

const good = { a: 1, b: 6, time: 0 };
for (let a = 1; a <= 6; a++) {
  for (let b = 1; b <= 6; b++) assert.ok(validRoll({ a, b, time: Date.now() }));
}
assert.ok(validRoll(good));
assert.ok(validRoll({ a: 6, count: 1, time: 0 }));
assert.ok(!validRoll({ a: 0, count: 1, time: 0 }));
assert.ok(!validRoll({ a: 1, b: 2, count: 1, time: 0 }));
const invalid = [null, false, '', 0, [], {}, { a: 1, b: 2 }, { time: 42 }];
for (const key of ['a','b']) {
  for (const v of [0, -1, 7, 2.5, '3', true, null, undefined, {}, [], NaN, Infinity])
    invalid.push({ ...good, [key]: v });
}
for (const time of [-1, '0', true, null, undefined, NaN, Infinity, -Infinity])
  invalid.push({ ...good, time });
for (const item of invalid) assert.ok(!validRoll(item), 'Accepted ' + JSON.stringify(item));
console.log('✓ All 36 outcomes, timestamp zero, ' + invalid.length + ' bad roll records');

function history(value, expected) {
  storageValue = value;
  const records = readHistory();
  assert.ok(Array.isArray(records));
  assert.deepEqual(structuredClone(records), expected);
}
for (const value of [null, '', '{', 'not JSON', 'null', '[]', '"hello"', '123',
                     '{}', JSON.stringify(good), new Error('Access refused')]) history(value, []);
history(JSON.stringify(invalid), []);
const rolls = Array.from({length: 65}, (_, i) => ({a: (i % 6) + 1, b: 3, time: 100 - i}));
history(JSON.stringify([good, good]), [good, good]);
history(JSON.stringify(rolls.flatMap(r => [null, r, { a: 3 }])), rolls.slice(0, 50));
console.log('✓ Missing, corrupt, unavailable and mixed history, duplicate rolls, first 50 valid records in order');
