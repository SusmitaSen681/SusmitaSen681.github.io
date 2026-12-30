import { createWorld } from './scene.js';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, calm ? Math.min(ms, 60) : ms));
const root = document.documentElement;
const secs = $$('.stop'), panels = secs.map(s => s.querySelector('.panel'));
let world = null, here = 0, play = 0;

/* scroll position -> which stop, 0 to 7 */
let tops = [], vh = innerHeight;
const measure = () => { vh = innerHeight; tops = secs.map(s => [s.offsetTop, s.offsetHeight]); };
function spot() {
  const y = scrollY; let i = 0; while (i < 7 && y >= tops[i + 1][0]) i++;
  if (i === 7) return 7;
  const f = Math.min(1, Math.max(0, (y - tops[i][0]) / tops[i][1])), k = Math.min(1, Math.max(0, (f - 0.42) / 0.58));
  return i + k * k * (3 - 2 * k);
}
function showPanels(u) {
  panels.forEach((p, i) => { const o = Math.min(1, Math.max(0, 1.55 - Math.abs(u - i) * 4.6)); p.style.opacity = o; p.style.visibility = o < 0.02 ? 'hidden' : 'visible'; p.style.transform = calm ? '' : `translate3d(0,${((i - u) * 90).toFixed(1)}px,0)`; });
  const n = Math.round(u); if (n !== here) { if (here === 1) { play++; world?.light(null); world?.speed(1); world?.home(); world?.mood('ok'); } here = n; } $$('.nav a[data-n]').forEach(a => { const [x, y] = a.dataset.n.split('-').map(Number); a.classList.toggle('on', n >= x && n <= (y ?? x)); });
}

async function start() {
  const okGL = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
  if (!okGL) { root.classList.add('flat'); root.classList.remove('loading'); return; }
  try {
    await Promise.all([document.fonts.load('60px Anton'), document.fonts.load('600 26px Bricolage')]);
    world = createWorld($('#world'), { calm });
  } catch (e) { console.error(e); root.classList.add('flat'); root.classList.remove('loading'); return; }
  measure(); addEventListener('resize', measure); document.fonts.ready.then(measure);
  world.jump(spot());
  let last = performance.now(), n = 0, slow = 0;
  const tick = t => {
    const dt = (t - last) / 1000; last = t;
    if (!document.hidden) {
      world.target = spot(); world.frame(dt); showPanels(world.at);
      document.body.style.cursor = world.hot ? 'pointer' : '';
      if (++n > 40 && !window.__still) { if (dt > 0.034 && dt < 0.4) slow++; if (n % 60 === 0) { if (slow > 26) world.downgrade(); slow = 0; } }
      if (n === 3) root.classList.remove('loading');
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.__world = world;
  const pt = e => world.pointer(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2, true);
  addEventListener('pointermove', pt, { passive: true }); addEventListener('pointerdown', pt, { passive: true });
  addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') setTimeout(() => world.pointer(0, 0, false), 500); });
  document.addEventListener('pointerleave', () => world.pointer(0, 0, false));
  addEventListener('click', e => {
    if (e.target.closest('a,button,input,label')) return;
    const h = world.click();
    if (h === 'yes') { $('#val-say').textContent = 'Knew it.'; }
    if (h === 'mail') setTimeout(() => { location.href = mail; }, 500);
    if (h === 'robot') toast('Hi! I am Susmita’s robot. Ask me something.');
  });
}

/* ---------- toast: what the robot says ---------- */
let tt; function toast(s, ms = 4200) { const el = $('#toast'); el.textContent = s; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), ms); }

/* ---------- ask the robot: hand-written rules, no AI model ---------- */
const mail = 'mailto:sensusmita681@gmail.com';
const RULES = [
  { when: /break|what.*agent|agent.*(kya|what|work)|\bagents?\b|\bllm|\brag\b|\bmcp\b|learn|seekh|samjh/i, think: 'You want to understand agents.', act: 'fly_to("lesson")', observe: 'Found one you can break.', say: 'An agent is a loop: think, act, observe, until the job is done. Come, break one.', go: '#lesson' },
  { when: /valentine|flutter|\bapps?\b/i, think: 'You want to see her apps.', act: 'fly_to("apps")', observe: 'A button is running away.', say: 'Susmita builds Flutter apps. Try catching the No button.', go: '#apps' },
  { when: /college|campus|workshop|speak|session|teach|class|padha/i, think: 'Someone needs a teacher.', act: 'fly_to("contact")', observe: 'She speaks at colleges.', say: 'Yes, she teaches AI agents and system design live, in Hinglish. Send her your dates.', go: '#contact' },
  { when: /book|guide|kitab/i, think: 'You want something to read.', act: 'fly_to("books")', observe: '4 books found.', say: 'Four books for students, from DSA to AI/ML to the resume.', go: '#books' },
  { when: /placement|zero ?to|interview|dsa|job|resume|naukri/i, think: 'This is about getting placed.', act: 'fly_to("zerotoplaced")', observe: 'Found the way through.', say: 'That is what ZeroToPlaced is for. The first modules are free.', go: '#zerotoplaced' },
  { when: /reel|tiny|didi|video/i, think: 'You want the reels.', act: 'fly_to("tinydidi")', observe: 'Phone found, playing.', say: 'Tiny Didi explains one hard AI idea per reel.', go: '#tinydidi' },
  { when: /ribhu|instagram|follow/i, think: 'You are asking about the two of them.', act: 'fly_to("instagram")', observe: '172K people there.', say: 'Susmita and Ribhu run @ribhu_susmita and ZeroToPlaced together.', go: '#instagram' },
  { when: /contact|mail|hire|collab|reach|message|talk/i, think: 'You want to get in touch.', act: 'fly_to("contact")', observe: 'Envelope ready.', say: 'Email is best. She reads it herself.', go: '#contact' },
  { when: /built|build|made|work|project|portfolio|banaya/i, think: 'You want to see her work.', act: 'fly_to("work")', observe: '5 things found.', say: 'ZeroToPlaced, Tiny Didi, books, a family of 172K, and apps. Scroll on, I will come along.', go: '#zerotoplaced' },
  { when: /who|about|kaun|susmita|yourself|robot/i, think: 'You want an introduction.', act: 'read("susmita")', observe: 'Got it.', say: 'Susmita teaches AI agents and system design in Hinglish. I am the robot she explains things with.' },
  { when: /^(hi|hey|hello|namaste|yo|hii+)\b/i, think: 'A hello. No tool needed.', say: 'Namaste! Ask me what she has built, or whether she can teach at your college.' }
];
const LOST = { think: 'I have no rule for this one.', act: 'look_up(question)', observe: 'Nothing found.', say: 'I don’t know, and I’d rather say so than make something up.', lost: true };
const trace = $('#trace'); let turn = 0;
function line(label, text, cls) { const li = document.createElement('li'); if (label) { const b = document.createElement('b'); b.textContent = label; li.append(b); } li.append(text); if (cls) li.className = cls; trace.append(li); }
async function ask(q) {
  q = q.trim(); if (!q) return; const me = ++turn, r = RULES.find(r => r.when.test(q)) || LOST; trace.replaceChildren(); root.classList.add('asked'); world?.sit(-0.96);
  world?.mood('think');
  for (const s of ['think', 'act', 'observe']) { if (!r[s]) continue; await wait(480); if (me !== turn) return; if (s === 'act') { world?.spin(); world?.mood('ok'); } line(s[0].toUpperCase() + s.slice(1), r[s]); }
  await wait(520); if (me !== turn) return;
  line('', r.say, 'ans'); world?.mood(r.lost ? 'dead' : 'happy'); if (!r.lost) world?.wave();
  if (r.go) { await wait(1700); if (me !== turn) return; if (world) toast(r.say, 6500); $(r.go).scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); }
  await wait(2600); if (me === turn) world?.mood('ok');
}
$('#ask-form').addEventListener('submit', e => { e.preventDefault(); const i = $('#q'); ask(i.value || i.placeholder); i.blur(); });
$('#chips').addEventListener('click', e => { if (e.target.matches('button')) { $('#q').value = e.target.textContent; ask(e.target.textContent); } });

/* ---------- break the robot: this loop really runs ---------- */
const chat = $('#chat'), ORDER = { status: 'raste mein', eta: 12 };
function runAgent({ tool, memory, limit }) {
  const log = [], stop = limit ? 5 : 12, notes = [];       // with no limit, the page steps in at 12
  for (let i = 0; i < stop; i++) {
    const known = notes.at(-1);
    if (known) { log.push(['think', 'Jawab mil gaya.'], ['a', `${known.eta} minute mein pahunch raha hai.`]); return { log, end: 'ok' }; }
    if (!tool) { log.push(['think', 'Mere paas tool nahi hai. Andaza lagata hoon.'], ['a', 'Bas 5 minute mein aa jayega!']); return { log, end: 'guess' }; }
    log.push(['think', 'Order ka status chahiye.'], ['act', 'track_order("A17")'], ['observe', `"${ORDER.status}", ${ORDER.eta} min`]);
    if (memory) notes.push(ORDER);
  }
  if (limit) log.push(['a', 'Mujhse nahi hua, kisi insaan ko bulata hoon.']);
  return { log, end: limit ? 'gaveup' : 'endless' };
}
const SAY = {
  ok: ['happy', 'It looked up the order, remembered the result, and answered. That is the whole trick.'],
  guess: ['smug', 'It sounds sure, but it made that up. No tool means no facts. People call this a hallucination.'],
  gaveup: ['dizzy', 'It forgot every result and asked again, 5 times. The step limit saved you and called a human.'],
  endless: ['dead', 'No memory and no limit, so it never stops. I cut it off at 12 calls. In real life you pay for each one.']
};
async function runLesson() {
  const me = ++play, o = { tool: $('#s-tool').checked, memory: $('#s-mem').checked, limit: $('#s-lim').checked }, { log, end } = runAgent(o);
  chat.replaceChildren(); $('#verdict').textContent = ''; chat.className = 'chat ' + end; world?.mood('ok');
  const add = (cls, label, text) => { const li = document.createElement('li'); li.className = cls; if (label) { const b = document.createElement('b'); b.textContent = label; li.append(b); } li.append(text); chat.append(li); while (chat.children.length > 5) chat.children[1].remove(); };
  add('c', '', 'Mera order kahan hai?'); await wait(500);
  let speed = 1; const long = log.length > 9;
  for (const [i, [k, text]] of log.entries()) {
    if (me !== play) return;
    const ms = long ? Math.max(170, 620 - i * 42) : 760; world?.speed(long ? 1 + i * 0.35 : 2);
    if (k === 'a') { world?.light(null); world?.home(); await wait(420); if (me !== play) return; add('a', '', text); }
    else { world?.hop(k, ms / 1000 * 0.72); world?.mood(k === 'think' && !long ? 'think' : long && i > 7 ? 'dizzy' : 'ok'); await wait(ms * 0.68); if (me !== play) return; world?.light(k); add('s', k[0].toUpperCase() + k.slice(1), text); await wait(ms * 0.42); }
  }
  if (me !== play) return; world?.light(null); world?.home(); world?.speed(1); await wait(350); if (me !== play) return;
  world?.mood(SAY[end][0]); if (end === 'ok') world?.wave(); $('#verdict').textContent = SAY[end][1];
}
$('#run').addEventListener('click', runLesson);
[['#s-tool', 'tool'], ['#s-mem', 'memory'], ['#s-lim', 'limit']].forEach(([s, k]) => $(s).addEventListener('change', e => { world?.part(k, e.target.checked); world?.mood(e.target.checked ? 'happy' : 'dead'); setTimeout(() => world?.mood('ok'), 900); }));

const live = $('#live'); if (Date.now() > Date.parse(live.dataset.until)) live.remove();
start();
