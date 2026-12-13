// The check the push workflow runs before `clasp push`
// (tools/apps_script_push_check.js, .github/workflows/push-to-apps-script.yml).
//
// `clasp push` replaces the whole Apps Script project, so the one thing this
// must never do is wave through a push that would delete a file living only in
// Apps Script, or overwrite its manifest, without a person having said so.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { comparePushSets, readPulledProject, readRepoPushSet } = require('../tools/apps_script_push_check');

let fail = 0;
function ok(name, cond) {
  if (cond) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name); }
}

const MANIFEST = '{"timeZone":"America/New_York","runtimeVersion":"V8"}';
function s(text) { return { kind: 'script', text: text }; }
function m(text) { return { kind: 'manifest', text: text }; }

// ---- pure comparison --------------------------------------------------------
let r = comparePushSets(
  { '00_a': s('one'), '01_b': s('two'), appsscript: m(MANIFEST) },
  { '00_a': s('one'), '01_b': s('two'), appsscript: m(MANIFEST) });
ok('identical project: ok, nothing to push', r.ok && !r.anyChange);

r = comparePushSets(
  { '00_a': s('one\r\n'), appsscript: m(MANIFEST) },
  { '00_a': s('one\n\n'), appsscript: m(JSON.stringify(JSON.parse(MANIFEST), null, 2)) });
ok('line endings, trailing space and JSON layout are not changes', r.ok && !r.anyChange);

r = comparePushSets(
  { '00_a': s('one'), appsscript: m(MANIFEST) },
  { '00_a': s('one!'), '02_c': s('new'), appsscript: m(MANIFEST) });
ok('changed and new files: ok to push', r.ok && r.anyChange
  && r.changed.join() === '00_a' && r.added.join() === '02_c' && !r.removed.length);

r = comparePushSets(
  { '00_a': s('one'), 'Old helper': s('x'), Sidebar: { kind: 'html', text: '<p>' }, appsscript: m(MANIFEST) },
  { '00_a': s('one'), appsscript: m(MANIFEST) });
ok('files only in Apps Script STOP the push', !r.ok && r.problems.join() === 'removals'
  && r.removed.join() === 'Old helper,Sidebar');

r = comparePushSets(
  { '00_a': s('one'), 'Old helper': s('x'), appsscript: m(MANIFEST) },
  { '00_a': s('one'), appsscript: m(MANIFEST) }, { allowRemovals: true });
ok('...unless removals were allowed by hand', r.ok && r.anyChange);

const live = '{"timeZone":"America/New_York","runtimeVersion":"V8","webapp":{"access":"ANYONE_ANONYMOUS"}}';
r = comparePushSets({ '00_a': s('one'), appsscript: m(live) }, { '00_a': s('one'), appsscript: m(MANIFEST) });
ok('a different manifest STOPS the push', !r.ok && r.problems.join() === 'manifest' && r.manifestChanged);

r = comparePushSets({ '00_a': s('one'), appsscript: m(live) }, { '00_a': s('one'), appsscript: m(MANIFEST) },
  { allowManifestChange: true });
ok('...unless the manifest change was allowed by hand', r.ok && r.anyChange);

// ---- reading real folders, and the command itself --------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'push-check-'));
const pulled = path.join(tmp, 'pulled');
const repo = path.join(tmp, 'repo');
fs.mkdirSync(path.join(pulled, 'sub'), { recursive: true });
fs.mkdirSync(repo);
fs.writeFileSync(path.join(pulled, '.clasp.json'), '{}');
fs.writeFileSync(path.join(pulled, '00_a.gs'), 'one');
fs.writeFileSync(path.join(pulled, 'appsscript.json'), MANIFEST);
fs.writeFileSync(path.join(repo, '00_a.gs'), 'one');
fs.writeFileSync(path.join(repo, 'appsscript.json'), MANIFEST);
fs.writeFileSync(path.join(repo, 'Code.bundle.gs'), 'bundle');
fs.writeFileSync(path.join(repo, 'README.md'), 'readme');

ok('repo push set is root .gs + manifest, never Code.bundle.gs',
  Object.keys(readRepoPushSet(repo)).sort().join() === '00_a,appsscript');
ok('pulled project skips .clasp.json', Object.keys(readPulledProject(pulled)).sort().join() === '00_a,appsscript');

const tool = path.join(__dirname, '..', 'tools', 'apps_script_push_check.js');
function run(args, outFile) {
  try {
    execFileSync(process.execPath, [tool].concat(args),
      { stdio: 'pipe', env: Object.assign({}, process.env, { GITHUB_OUTPUT: outFile }) });
    return 0;
  } catch (e) { return e.status; }
}
const out1 = path.join(tmp, 'out1');
ok('command: same code exits 0 with changed=false',
  run([pulled, repo], out1) === 0 && fs.readFileSync(out1, 'utf8').trim() === 'changed=false');

fs.writeFileSync(path.join(pulled, 'sub', 'Hand made.gs'), 'x');
ok('pulled project reads a file in a subfolder by its project name',
  Object.keys(readPulledProject(pulled)).indexOf('sub/Hand made') !== -1);
const out2 = path.join(tmp, 'out2');
ok('command: a file only in Apps Script exits 1 with changed=false',
  run([pulled, repo], out2) === 1 && fs.readFileSync(out2, 'utf8').trim() === 'changed=false');
const out3 = path.join(tmp, 'out3');
ok('command: --allow-removals exits 0 with changed=true',
  run([pulled, repo, '--allow-removals'], out3) === 0 && fs.readFileSync(out3, 'utf8').trim() === 'changed=true');

const empty = path.join(tmp, 'empty');
fs.mkdirSync(empty);
ok('command: an empty pull (the pull failed) never pushes', run([empty, repo], path.join(tmp, 'out4')) === 1);

fs.rmSync(tmp, { recursive: true, force: true });

console.log(fail ? `\n${fail} failure(s)` : '\nall passed');
process.exit(fail ? 1 : 0);
