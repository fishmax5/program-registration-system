// THE DOOR APP MOVES ITSELF ON TO A NEW DAY (16g, December 2026).
//
// The office computer and the tablets are left open overnight. The page used
// to keep the date it was opened on — OPTS.todayKey is written in by the
// server, and the past-day snap in readSetup() only runs at boot — so the
// morning showed yesterday's list until somebody reloaded. This pins:
//
//   1. A re-read that reports a later SERVER day (doorDay's `today`) moves the
//      page to it: today updated, a past setup day snapped to it and stored,
//      and the new day read — not yesterday's again.
//   2. Never under somebody mid-answer: a half-typed name holds it until the
//      screen is idle, and the next re-read does it then.
//   3. A tablet set up for a day still AHEAD keeps that day.
//   4. A full load (boot, Try again) rolls straight away.
//   5. The list is re-read at once when the screen comes back (visibility,
//      focus), at most once every ten seconds — the first thing seen in the
//      morning on a computer that slept.
//
// The page's script is RUN against the small fake DOM door_app_keyboard uses,
// with a google.script.run that answers at once from a server date this test
// controls.
const vm = require('vm');

const src = require('./helpers/source').readSource();

const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: () => '9:00 AM', getUuid: () => 'x' },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null },
  ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/AKfyTEST/exec' }) },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: {
    getScriptTimeZone: () => 'America/New_York',
    getEffectiveUser: () => ({ getEmail: () => 'a@b.c' })
  },
  MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, CacheService: {}
};
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'program.gs' });

let fail = 0;
function ok(name, cond) {
  if (cond) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name); }
}

const html = sandbox.buildDoorAppHtml({
  location: '', pinRequired: false, locations: ['Narberth'], todayKey: '2025-09-02'
});
const open = html.indexOf('<script>');
const close = html.indexOf('</script>', open);
const script = html.substring(open + '<script>'.length, close);


// The fake DOM (copied from door_app_keyboard.test.js): just enough of one
// for the page to draw its screens.
class ClassList {
  constructor(node) { this.node = node; }
  get set() { return new Set(String(this.node.className || '').split(/\s+/).filter(Boolean)); }
  write(s) { this.node.className = Array.from(s).join(' '); }
  add(...c) { const s = this.set; c.forEach(x => s.add(x)); this.write(s); }
  remove(...c) { const s = this.set; c.forEach(x => s.delete(x)); this.write(s); }
  contains(c) { return this.set.has(c); }
  toggle(c, on) {
    const s = this.set;
    const want = on === undefined ? !s.has(c) : !!on;
    if (want) s.add(c); else s.delete(c);
    this.write(s);
    return want;
  }
}

let doc = null;
class Node {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attrs = {};
    this.style = {};
    this.className = '';
    this.classList = new ClassList(this);
    this._text = '';
    this.value = '';
    this.listeners = {};
  }
  set id(v) { this.attrs.id = v; }
  get id() { return this.attrs.id || ''; }
  set type(v) { this.attrs.type = v; }
  get type() { return this.attrs.type || ''; }
  set autocomplete(v) { this.attrs.autocomplete = v; }
  set name(v) { this.attrs.name = v; }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set innerHTML(v) { this.children = []; this._text = ''; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c, ref) {
    c.parentNode = this;
    const i = this.children.indexOf(ref);
    if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
    return c;
  }
  get firstChild() { return this.children[0] || null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  dispatchEvent() { return true; }
  getBoundingClientRect() { return { top: 0, bottom: 40, height: 40, left: 0, right: 100, width: 100 }; }
  focus() { doc.activeElement = this; }
  blur() { doc.activeElement = doc.body; }
  scrollIntoView() {}
  contains(n) {
    for (let p = n; p; p = p.parentNode) if (p === this) return true;
    return false;
  }
  walk(fn) { fn(this); this.children.forEach(c => c.walk(fn)); }
  querySelectorAll() { return []; }
  querySelector() { return null; }
}

function all(root) { const out = []; root.walk(n => out.push(n)); return out; }

const body = new Node('body');
['header', 'pinbox', 'app', 'status', 'done', 'okb', 'heading', 'subheading', 'setupbtn', 'pin']
  .forEach(id => {
    const n = new Node(id === 'pin' ? 'input' : 'div');
    n.id = id;
    body.appendChild(n);
  });
doc = {
  body,
  activeElement: body,
  listeners: {},
  createElement: tag => new Node(tag),
  createTextNode: text => { const n = new Node('#text'); n._text = String(text); return n; },
  getElementById: id => all(body).find(n => n.id === id) || null,
  querySelector: sel => (sel === 'header' ? all(body).find(n => n.id === 'header') : null),
  querySelectorAll: () => [],
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
};


const winListeners = {};
const stored = {};
const server = { today: '2025-09-02', calls: [] };
function dayFor(dateKey) {
  return { location: 'Narberth', dateKey, dateLabel: dateKey, programs: [], people: [], past: [],
    members: [{ name: 'Mary Cohen', key: 'mary cohen', search: 'mary cohen' }] };
}
function runner() {
  let ok = null;
  const proxy = new Proxy({}, {
    get(t, name) {
      if (name === 'withSuccessHandler') return f => { ok = f; return proxy; };
      if (name === 'withFailureHandler') return () => proxy;
      return payload => {
        const args = JSON.parse(payload);
        server.calls.push({ name, args });
        if (name === 'doorDay' && ok) ok({ ok: true, day: dayFor(args.dateKey || server.today), today: server.today });
      };
    }
  });
  return proxy;
}
let clock = 1000000;
const win = {
  innerHeight: 800,
  localStorage: {
    getItem: k => (Object.prototype.hasOwnProperty.call(stored, k) ? stored[k] : null),
    setItem: (k, v) => { stored[k] = String(v); },
    removeItem: k => { delete stored[k]; }
  },
  visualViewport: { height: 800, offsetTop: 0, addEventListener() {} },
  scrollBy: () => {}, scrollTo: () => {},
  setTimeout: () => 0, clearTimeout: () => {},
  requestAnimationFrame: fn => { fn(); return 1; },
  addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); }
};
doc.hidden = false;
const page = {
  document: doc,
  window: win,
  google: { script: { get run() { return runner(); } } },
  Event: function Event(type) { this.type = type; },
  JSON, Math, Object, Array, String, Set, console,
  Date: Object.assign(function (...a) { return new Date(...a); }, { now: () => clock })
};
page.window.document = doc;
stored['doorSetup:v1'] = JSON.stringify({ location: 'Narberth', dateKey: '2025-09-02' });
vm.createContext(page);
let runError = '';
try { vm.runInContext(script, page, { filename: 'door-app.js' }); } catch (err) { runError = String(err.stack || err); }
ok('the door app script runs against a page' + (runError ? ' — ' + runError : ''), !runError);

const get = expr => vm.runInContext(expr, page);
const dayCalls = () => server.calls.filter(c => c.name === 'doorDay');

if (!runError) {
  ok('it boots on the stored setup and reads that day',
    get('SETUP.dateKey') === '2025-09-02' && get('DAY && DAY.dateKey') === '2025-09-02');

  // 1. Midnight passes; the next half-minute re-read finds the server on Wednesday.
  server.today = '2025-09-03';
  get('syncDay()');
  ok('a re-read that finds a later server day moves today on', get('OPTS.todayKey') === '2025-09-03');
  ok('and the setup day with it', get('SETUP.dateKey') === '2025-09-03');
  ok('and stores it, so a reload agrees', JSON.parse(stored['doorSetup:v1']).dateKey === '2025-09-03');
  ok('and reads the new day rather than yesterday',
    dayCalls()[dayCalls().length - 1].args.dateKey === '2025-09-03' && get('DAY.dateKey') === '2025-09-03');
  ok('and starts on the first question', get('STEP') === 'events');

  // 2. Not under somebody typing.
  get(`STEP = 'names'; SHOW_ALL = true; draw();`);
  const search = doc.getElementById('search');
  search.value = 'Ma';
  server.today = '2025-09-04';
  get('syncDay()');
  ok('the day does not turn over while a name is being typed',
    get('OPTS.todayKey') === '2025-09-03' && search.value === 'Ma');
  search.value = '';
  search.blur();
  get('syncDay()');
  ok('and does on the next re-read once the screen is idle',
    get('OPTS.todayKey') === '2025-09-04' && get('SETUP.dateKey') === '2025-09-04');

  // 3. A tablet set up ahead keeps its day.
  get(`SETUP = { location: 'Narberth', dateKey: '2025-09-10' }; loadDay();`);
  server.today = '2025-09-05';
  get('syncDay()');
  ok('a tablet set up for a later day keeps it when the date turns over',
    get('OPTS.todayKey') === '2025-09-05' && get('SETUP.dateKey') === '2025-09-10');

  // 4. A full load rolls straight away, even off a half-answered screen.
  get(`SETUP = { location: 'Narberth', dateKey: '2025-09-05' }; loadDay(); PERSON = { name: 'x' };`);
  server.today = '2025-09-06';
  get('loadDay()');
  ok('a full load moves to the new day at once',
    get('OPTS.todayKey') === '2025-09-06' && get('SETUP.dateKey') === '2025-09-06' && get('PERSON') === null);

  // 5. Back on screen: read at once, at most every ten seconds.
  const listeners = (doc.listeners.visibilitychange || []);
  ok('the page listens for the screen coming back',
    listeners.length > 0 && (winListeners.focus || []).length > 0 && (winListeners.pageshow || []).length > 0);
  clock += 60000;
  let before = dayCalls().length;
  listeners.forEach(fn => fn({}));
  ok('and re-reads the list at once when it does', dayCalls().length === before + 1);
  before = dayCalls().length;
  (winListeners.focus || []).forEach(fn => fn({}));
  ok('but not again within ten seconds', dayCalls().length === before);
  clock += 11000;
  doc.hidden = true;
  listeners.forEach(fn => fn({}));
  ok('and not while the screen is hidden', dayCalls().length === before);
  doc.hidden = false;
  get('DAY = null;');
  listeners.forEach(fn => fn({}));
  ok('a list that never loaded is tried again when the screen comes back',
    dayCalls().length === before + 1 && get('DAY') !== null);
}

if (fail) {
  console.log(`\n${fail} failure(s)`);
  process.exit(1);
}
console.log('\nall door app new-day checks passed');
