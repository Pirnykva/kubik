'use strict';

const MAX_HISTORY = 50;

function rollDie() {
  // 252 is a multiple of six, so every face has exactly 42 possible bytes.
  const byte = new Uint8Array(1);
  do {
    crypto.getRandomValues(byte);
  } while (byte[0] >= 252);
  return 1 + byte[0] % 6;
}

function validRoll(entry) {
  const face = n => Number.isInteger(n) && n >= 1 && n <= 6;
  return !!entry && face(entry.a) && (entry.count === 1 ? entry.b === undefined : face(entry.b)) &&
    Number.isFinite(entry.time) && entry.time >= 0 && entry.time <= 8.64e15;
}

function readHistory() {
  try {
    const data = JSON.parse(localStorage.getItem('kub.history'));
    return Array.isArray(data) ? data.filter(validRoll).slice(0, MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

// UI
const $ = selector => document.querySelector(selector);
const dice = [...document.querySelectorAll('.die')];
const rollButton = $('#roll');
const journal = $('#journal');
const sum = $('#sum');
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
let rolls = readHistory();
let rolling = false;
let rollNumber = 0;

function save(key, value) {
  try { localStorage.setItem('kub.' + key, JSON.stringify(value)); }
  catch { /* Private browsing can disable storage. Keep playing in memory. */ }
}

function toggleSetting(key, defaultOn, title, update) {
  const button = $('#' + key);
  let on = defaultOn;
  try {
    const saved = JSON.parse(localStorage.getItem('kub.' + key));
    if (typeof saved === 'boolean') on = saved;
  } catch { /* Use the default setting. */ }
  function render() {
    button.setAttribute('aria-pressed', String(on));
    button.title = (on ? 'Выключить ' : 'Включить ') + title;
    update(on);
  }
  button.addEventListener('click', () => {
    on = !on;
    save(key, on);
    render();
  });
  render();
  return () => on;
}

const soundOn = toggleSetting('sound', true, 'звук', on => {
  if (!on) window.diceSound?.stop();
});
toggleSetting('theme', false, 'ночную тему', night => {
  document.body.classList.toggle('night', night);
  $('meta[name="theme-color"]').content = night ? '#081836' : '#277ce4';
});

const quantity = $('#quantity');
let count = 2;
try {
  if (localStorage.getItem('kub.count') === '1') count = 1;
} catch { /* Storage is optional. */ }

function showResult({ a, b }, announceRoll = false) {
  dice[0].dataset.value = a;
  if (b !== undefined) dice[1].dataset.value = b;
  sum.textContent = a + (b ?? 0);
  const prefix = announceRoll ? 'Бросок ' + rollNumber + '. ' : '';
  $('#result').textContent = prefix + (count === 1 ? 'Выпало ' + a + '.' :
    'Выпало ' + a + ' и ' + b + '. Сумма ' + (a + b) + '.');
}

function renderMode() {
  const single = count === 1;
  quantity.querySelector('input[value="' + count + '"]').checked = true;
  document.body.classList.toggle('single', single);
  dice[1].hidden = single;
  $('.score span').textContent = single ? 'Выпало' : 'Сумма';
  $('#roll-label').textContent = single ? 'Бросить кубик' : 'Бросить кубики';
  $('.dice').setAttribute('aria-label', single ? 'Бросить кубик' : 'Бросить оба кубика');
  // Records saved before the mode selector always contain two dice.
  showResult(rolls.find(r => (r.count ?? 2) === count) ?? (single ? { a: 3 } : { a: 3, b: 5 }));
}

quantity.addEventListener('change', event => {
  count = Number(event.target.value);
  save('count', count);
  renderMode();
});
renderMode();

function toss(die, side, value) {
  const sign = side ? 1 : -1;
  const start = parseFloat(die.style.getPropertyValue('--angle')) || 11 * sign;
  const end = sign * (7 + Math.random() * 7);
  const duration = side ? 745 : 690;
  // The two dice travel on separate arcs, then rebound with diminishing energy.
  function frame(offset, x, y, angle, tilt, scale) {
    return {
      offset,
      transform: 'perspective(760px) translate(' + sign*x + '%, ' + y + '%) ' +
        'rotate(' + (start + (end-start)*offset + angle*sign) + 'deg) ' +
        'rotateX(' + tilt + 'deg) rotateY(' + sign*tilt*0.5 + 'deg) scale(' + scale + ')'
    };
  }
  const animation = die.animate([
    frame(0, 0, 0, 0, 0, 1),
    frame(.08, 0, 3, -5, 0, .94),
    frame(.23, 9, -22, 75, -28, 1.05),
    frame(.32, 13, -25, 134, -12, 1.08),
    frame(.42, 15, -18, 198, 26, 1.05),
    frame(.55, 12, 4, 282, 10, .95),
    frame(.67, 7, -8, 336, -12, 1.04),
    frame(.79, 2, 1.7, 362, 1, .98),
    frame(.9, .4, -2, 364, 0, 1.01),
    frame(1, 0, 0, 360, 0, 1)
  ], { duration, easing: 'ease-out' });
  die.style.setProperty('--angle', end + 'deg');
  let lastStep = -1;
  function flip() {
    const progress = animation.currentTime / duration;
    const step = Math.floor(progress * 12);
    if (progress >= .61 || animation.playState !== 'running') {
      die.dataset.value = value;
      return;
    }
    if (step !== lastStep) {
      if (step > 0) die.dataset.value = ((Number(die.dataset.value) + step % 4) % 6) + 1;
      lastStep = step;
    }
    requestAnimationFrame(flip);
  }
  requestAnimationFrame(flip);
  return animation.finished.catch(() => {});
}

async function roll() {
  if (rolling || journal.open) return;
  const entry = { a: rollDie(), time: Date.now() };
  if (count === 1) entry.count = 1;
  else entry.b = rollDie();
  quantity.disabled = true;
  rolling = true;
  rollNumber++;
  if (soundOn()) window.diceSound?.play(count);
  const motion = !reduce.matches && typeof dice[0].animate === 'function';
  if (motion) {
    document.body.classList.add('rolling');
    const throws = [toss(dice[0], 0, entry.a)];
    if (count === 2) throws.push(toss(dice[1], 1, entry.b));
    await Promise.all(throws);
    document.body.classList.remove('rolling');
    sum.animate([{ opacity: .4, transform: 'scale(.8)' },
      { opacity: 1, transform: 'scale(1.06)', offset: .65 }, { transform: 'scale(1)' }],
      { duration: 235, easing: 'ease-out' });
  }
  showResult(entry, true);
  rolls.unshift(entry);
  rolls.length = Math.min(MAX_HISTORY, rolls.length);
  save('history', rolls);
  if (journal.open) renderHistory();
  rolling = false;
  quantity.disabled = false;
}

rollButton.addEventListener('click', roll);
$('.dice').addEventListener('click', roll);
document.addEventListener('keydown', event => {
  if (journal.open || event.altKey || event.ctrlKey || event.metaKey || event.code !== 'Space') return;
  const target = event.target;
  if (target.closest('button') && target !== rollButton && !target.closest('.dice') &&
      target.matches(':focus-visible')) return;
  event.preventDefault();
  if (!event.repeat) roll();
});

function confirmClear(open) {
  $('#clear').hidden = open;
  $('#confirmation').hidden = !open;
}

function renderHistory() {
  const list = $('.entries');
  list.replaceChildren();
  list.hidden = !rolls.length;
  $('.empty').hidden = !!rolls.length;
  $('.sheet-foot').hidden = !rolls.length;
  const clock = new Intl.DateTimeFormat('ru', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
  for (const {a,b,time} of rolls) {
    const row = document.createElement('li');
    const stamp = document.createElement('time');
    const date = new Date(time);
    stamp.dateTime = date.toISOString();
    stamp.title = date.toLocaleDateString('ru');
    stamp.textContent = clock.format(date);
    row.append(stamp);
    const pair = document.createElement('span');
    pair.className = 'mini-pair';
    for (const n of b === undefined ? [a] : [a, b]) {
      const mini = dice[0].firstElementChild.cloneNode(true);
      mini.dataset.value = n;
      mini.setAttribute('role', 'img');
      mini.setAttribute('aria-label', 'Кубик ' + n);
      pair.append(mini);
    }
    const total = document.createElement('strong');
    total.textContent = a + (b ?? 0);
    row.append(pair, total);
    list.append(row);
  }
}

$('#history').addEventListener('click', () => {
  confirmClear(false);
  renderHistory();
  journal.showModal();
  $('.entries').scrollTop = 0;
});
$('#close').addEventListener('click', () => journal.close());
journal.addEventListener('click', e => {
  if (e.target === journal) journal.close();
});
$('#clear').addEventListener('click', () => {
  confirmClear(true);
  $('#cancel').focus();
});
$('#cancel').addEventListener('click', () => {
  confirmClear(false);
  $('#clear').focus();
});
$('#delete').addEventListener('click', () => {
  rolls = [];
  save('history', rolls);
  renderHistory();
  $('#close').focus();
});
