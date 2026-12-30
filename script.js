const $ = s => document.querySelector(s);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, calm ? 0 : ms));

/* ---------- the loop around the portrait ---------- */
const stage = $('#stage');
const nodes = [...document.querySelectorAll('.node')];
let angle = 0.5, target = null;
let mx = 0, my = 0, tx = 0, ty = 0;

function place() {
  const r = stage.clientWidth * 0.545, tilt = -10 * Math.PI / 180;
  nodes.forEach((n, i) => {
    const a = angle + i * Math.PI * 2 / 3;
    const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.255;
    const px = x * Math.cos(tilt) - y * Math.sin(tilt), py = x * Math.sin(tilt) + y * Math.cos(tilt);
    const front = Math.sin(a) > 0, size = 0.86 + 0.18 * Math.sin(a);
    n.style.zIndex = front ? 4 : 1;
    n.style.transform = `translate(-50%,-50%) translate(${px.toFixed(1)}px,${py.toFixed(1)}px) scale(${size.toFixed(3)})`;
  });
}
function bringToFront(step) {
  const i = nodes.findIndex(n => n.dataset.step === step);
  const goal = Math.PI / 2 - i * Math.PI * 2 / 3;
  let d = (goal - angle) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  target = angle + d;
  nodes.forEach(n => n.classList.toggle('on', n.dataset.step === step));
}
function letGo() { target = null; nodes.forEach(n => n.classList.remove('on')); }

let last = performance.now(), seen = true;
new IntersectionObserver(e => { seen = e[0].isIntersecting; }).observe($('.hero'));
function frame(t) {
  const dt = Math.min(50, t - last); last = t;
  if (seen) {
    if (target === null) angle += dt * 0.00034;
    else angle += (target - angle) * Math.min(1, dt * 0.009);
    mx += (tx - mx) * 0.07; my += (ty - my) * 0.07;
    const st = $('.hero').style;
    st.setProperty('--mx', mx.toFixed(3)); st.setProperty('--my', my.toFixed(3));
    place();
  }
  requestAnimationFrame(frame);
}
place();
addEventListener('resize', place);
if (!calm) {
  requestAnimationFrame(frame);
  if (matchMedia('(hover: hover)').matches)
    addEventListener('pointermove', e => { tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; }, { passive: true });
}

/* ---------- ask the page: hand-written rules, no AI model ---------- */
const mail = 'mailto:sensusmita681@gmail.com';
const RULES = [
  { when: /break|what.*agent|agent.*(kya|what|work)|\bagents?\b|\bllm|\brag\b|\bmcp\b|learn|seekh|samjh/i,
    think: 'They want to understand AI agents.', act: 'open("lesson")', observe: 'Found a lesson they can break.',
    say: 'An agent is a loop: think, act, observe, until the job is done. This answer just went through one.', go: ['#lesson', 'Break an agent'] },
  { when: /college|campus|workshop|speak|session|teach|class|padha/i,
    think: 'Someone needs a teacher.', act: 'check("sessions")', observe: 'Susmita speaks at colleges.',
    say: 'Yes. I teach AI agents and system design, live, in Hinglish. Send me your dates.', go: [mail, 'Write to Susmita'] },
  { when: /book|guide|kitab/i,
    think: 'They want something to read.', act: 'open("books")', observe: '4 books on the shelf.',
    say: 'Four books for students, from DSA to AI/ML to your resume.', go: ['https://www.zerotoplaced.com/books', 'See the books'] },
  { when: /placement|zero ?to|interview|dsa|job|resume|naukri/i,
    think: 'This is about getting placed.', act: 'open("zerotoplaced")', observe: 'Every interview round is there.',
    say: 'That is what ZeroToPlaced is for. The first modules are free.', go: ['https://www.zerotoplaced.com', 'Visit ZeroToPlaced'] },
  { when: /ribhu/i,
    think: 'They are asking about Ribhu.', act: 'look_up("ribhu")', observe: 'Found him.',
    say: 'Ribhu and I run ZeroToPlaced and @ribhu_susmita together.', go: ['https://www.instagram.com/ribhu_susmita', 'See @ribhu_susmita'] },
  { when: /contact|mail|hire|collab|reach|message|talk/i,
    think: 'They want to get in touch.', act: 'find("email")', observe: 'sensusmita681@gmail.com',
    say: 'Email is best. I read it myself.', go: [mail, 'Write to Susmita'] },
  { when: /built|build|made|work|project|app|flutter|portfolio|banaya/i,
    think: 'They want to see my work.', act: 'open("work")', observe: '5 things found.',
    say: 'ZeroToPlaced, Tiny Didi, books, an Instagram family of 172K, and a few Flutter apps.', go: ['#work', 'See the work'] },
  { when: /who|about|kaun|susmita|yourself/i,
    think: 'They want an introduction.', act: 'read("intro")', observe: 'Got it.',
    say: "I'm Susmita. I teach AI agents and system design in Hinglish, and I build Flutter apps.", go: ['#work', 'See the work'] },
  { when: /^(hi|hey|hello|namaste|yo|hii+)\b/i,
    think: 'A hello. No tool needed.', act: null, observe: null,
    say: 'Namaste! Ask me what I have built, or whether I can teach at your college.' }
];
const LOST = { think: 'I have no rule for this one.', act: 'look_up(question)', observe: 'Nothing found.',
  say: "I don't know, and I'd rather say so than make something up. That's lesson one about agents.", go: ['#lesson', 'See lesson two'] };

const trace = $('#trace');
let turn = 0;
function line(label, text, cls) {
  const li = document.createElement('li');
  if (label) { const b = document.createElement('b'); b.textContent = label; li.append(b); }
  li.append(text);
  if (cls) li.className = cls;
  trace.append(li);
  return li;
}
async function ask(q) {
  q = q.trim(); if (!q) { $('#q').focus(); return; }
  const me = ++turn;
  const r = RULES.find(r => r.when.test(q)) || LOST;
  trace.replaceChildren();
  for (const s of ['think', 'act', 'observe']) {
    if (!r[s]) continue;
    bringToFront(s);
    await wait(420); if (me !== turn) return;
    line(s[0].toUpperCase() + s.slice(1), r[s]);
    await wait(620); if (me !== turn) return;
  }
  const li = line('', r.say, 'ans');
  if (r.go) {
    const a = document.createElement('a'); a.href = r.go[0]; a.textContent = r.go[1];
    li.append(document.createElement('br'), a);
  }
  await wait(1200); if (me === turn) letGo();
}
$('#ask-form').addEventListener('submit', e => { e.preventDefault(); ask($('#q').value || $('#q').placeholder); });
$('#chips').addEventListener('click', e => { if (e.target.matches('button')) { $('#q').value = e.target.textContent; ask(e.target.textContent); } });

/* ---------- break this agent: this loop really runs ---------- */
const chat = $('#chat'), verdict = $('#verdict');
const ORDER = { status: 'raste mein', eta: 12 };

function runAgent({ tool, memory, limit }) {
  const log = [], stop = limit ? 5 : 12;     // with no limit, the page itself steps in at 12
  const notes = [];
  for (let i = 0; i < stop; i++) {
    const known = notes.at(-1);
    if (known) { log.push(['Think', 'Jawab mil gaya.'], ['a', `${known.eta} minute mein pahunch raha hai.`]); return { log, end: 'ok' }; }
    if (!tool) { log.push(['Think', 'Mere paas koi tool nahi hai. Andaza lagata hoon.'], ['a', 'Bas 5 minute mein aa jayega!', 'bad']); return { log, end: 'guess' }; }
    log.push(['Think', 'Order ka status chahiye.'], ['Act', 'track_order("A17")'], ['Observe', `"${ORDER.status}", ${ORDER.eta} min`]);
    if (memory) notes.push(ORDER);
  }
  if (limit) log.push(['a', 'Mujhse nahi hua, kisi insaan ko bulata hoon.', 'bad']);
  return { log, end: limit ? 'gaveup' : 'endless', calls: stop };
}
const SAY = {
  ok: 'It looked up the order, remembered the result, and answered. That is the whole trick.',
  guess: 'It sounds sure, but it made that up. No tool means no facts. This is what people call a hallucination.',
  gaveup: 'It forgot every result and asked again, 5 times. The step limit saved you and called a human.',
  endless: 'No memory and no limit, so it never stops. I cut it off at 12 calls. In real life, you pay for each one.'
};
let play = 0;
async function show(animate) {
  const me = ++play;
  const o = { tool: $('#s-tool').checked, memory: $('#s-mem').checked, limit: $('#s-lim').checked };
  const { log, end } = runAgent(o);
  chat.replaceChildren(); verdict.textContent = '';
  const add = (cls, text, label) => {
    const li = document.createElement('li'); li.className = cls;
    if (label) { const b = document.createElement('b'); b.textContent = label; li.append(b); }
    li.append(text); chat.append(li);
  };
  add('c', 'Mera order kahan hai?');
  const long = log.length > 8;
  for (let i = 0; i < log.length; i++) {
    const [k, text, bad] = log[i];
    if (animate) { await wait(long ? 170 : 560); if (me !== play) return; }
    if (k === 'a') add('a' + (bad ? ' bad' : ''), text); else add('s', text, k);
    while (chat.children.length > 9) chat.children[1].remove();   // long runs scroll past
  }
  if (animate) { await wait(300); if (me !== play) return; }
  verdict.textContent = SAY[end];
}
$('#run').addEventListener('click', () => show(true));
show(false);

/* ---------- small things ---------- */
const live = $('#live');
if (Date.now() > Date.parse(live.dataset.until)) live.remove();

const val = $('#val'), no = $('#no'), yes = $('#yes');
let hops = 0;
function flee(e) {
  if (e) e.preventDefault();
  const w = val.clientWidth, h = val.clientHeight;
  const x0 = no.offsetLeft, y0 = no.offsetTop;
  let x, y, t = 0;
  do {
    x = 12 + Math.random() * (w - no.offsetWidth - 24); y = 80 + Math.random() * (h - no.offsetHeight - 92);
  } while (++t < 30 && Math.abs(x - yes.offsetLeft) < yes.offsetWidth + 10 && Math.abs(y - yes.offsetTop) < yes.offsetHeight + 10);
  no.style.transform = `translate(${x - x0}px,${y - y0}px)`;
  yes.style.transform = `scale(${1 + Math.min(++hops, 8) * 0.05})`;
}
no.addEventListener('pointerenter', flee);
no.addEventListener('pointerdown', flee);
no.addEventListener('click', flee);
yes.addEventListener('click', () => { $('#val-q').textContent = 'Knew it.'; no.hidden = true; });
