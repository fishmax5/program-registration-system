#!/usr/bin/env node
// =============================================================================
// APPS SCRIPT PUSH CHECK — what a `clasp push` would change, said before it does
// =============================================================================
//
// `.github/workflows/push-to-apps-script.yml` pushes this repo into the live
// Apps Script project after every merge to main. `clasp push` is a FULL
// REPLACE: the project ends up holding exactly the files pushed, so any script
// file that lives in the project but not in this repo is DELETED, and the
// project's appsscript.json is overwritten with this repo's.
//
// The GitHub-sync browser extension this replaced only ever added and updated
// files, so the live project can hold things this repo does not: a file
// renamed or removed here long ago, or one somebody made by hand in the
// editor. Deleting one of those silently is the failure this guards against.
//
// So before the push, the workflow pulls the live project into a scratch
// folder and runs this against it:
//
//   - files in the project but not in the repo  -> stop, list them, unless
//     --allow-removals (a person ticked the box on a manual run);
//   - appsscript.json differs from the repo's   -> stop, show both, unless
//     --allow-manifest-change;
//   - nothing differs at all                    -> say so; the push is skipped.
//
// Usage:
//   node tools/apps_script_push_check.js <pulled-project-dir> <repo-dir>
//        [--allow-removals] [--allow-manifest-change]
//
// Exit 0 = safe to push (or nothing to push). Exit 1 = stopped, and why is
// printed. When GITHUB_OUTPUT is set it also writes `changed=true|false`.
// No dependencies; plain Node, like the tests.

const fs = require('fs');
const path = require('path');

const SCRIPT_EXTENSIONS = ['.gs', '.js'];
const HTML_EXTENSIONS = ['.html'];
const MANIFEST = 'appsscript';

// Project-relative name without extension, the way Apps Script names a file.
function projectName_(relPath) {
  const ext = path.extname(relPath);
  return relPath.slice(0, relPath.length - ext.length).split(path.sep).join('/');
}

function kindOf_(relPath) {
  const ext = path.extname(relPath).toLowerCase();
  if (path.basename(relPath, ext) === MANIFEST && ext === '.json') return 'manifest';
  if (SCRIPT_EXTENSIONS.indexOf(ext) !== -1) return 'script';
  if (HTML_EXTENSIONS.indexOf(ext) !== -1) return 'html';
  return null;
}

// The pulled project: every script/html file under the folder, any depth
// (a project file named "a/b" is pulled into a subfolder).
function readPulledProject(dir) {
  const files = {};
  (function walk(sub) {
    fs.readdirSync(path.join(dir, sub), { withFileTypes: true }).forEach(function (ent) {
      const rel = sub ? path.join(sub, ent.name) : ent.name;
      if (ent.isDirectory()) { walk(rel); return; }
      if (ent.name === '.clasp.json') return;
      const kind = kindOf_(rel);
      if (!kind) return;
      files[projectName_(rel)] = { kind: kind, text: fs.readFileSync(path.join(dir, rel), 'utf8') };
    });
  })('');
  return files;
}

// What this repo pushes: the root .gs files and the manifest (.claspignore
// says the same). Code.bundle.gs is build output and never pushed.
function readRepoPushSet(dir) {
  const files = {};
  fs.readdirSync(dir).forEach(function (name) {
    if (name === 'Code.bundle.gs') return;
    const full = path.join(dir, name);
    if (!fs.statSync(full).isFile()) return;
    if (path.extname(name) === '.gs') files[projectName_(name)] = { kind: 'script', text: fs.readFileSync(full, 'utf8') };
    else if (name === MANIFEST + '.json') files[MANIFEST] = { kind: 'manifest', text: fs.readFileSync(full, 'utf8') };
  });
  return files;
}

function sameJson_(a, b) {
  try { return JSON.stringify(sortKeys_(JSON.parse(a))) === JSON.stringify(sortKeys_(JSON.parse(b))); }
  catch (e) { return a.trim() === b.trim(); }
}
function sortKeys_(v) {
  if (Array.isArray(v)) return v.map(sortKeys_);
  if (v && typeof v === 'object') {
    const out = {};
    Object.keys(v).sort().forEach(function (k) { out[k] = sortKeys_(v[k]); });
    return out;
  }
  return v;
}
// Apps Script may hand a file back with different line endings or a missing
// final newline; neither is a change worth a push.
function sameText_(a, b) {
  const norm = function (s) { return s.replace(/\r\n/g, '\n').replace(/\s+$/, ''); };
  return norm(a) === norm(b);
}

// Pure comparison, so the test can drive it without a filesystem.
function comparePushSets(remote, local, opts) {
  opts = opts || {};
  const removed = [], added = [], changed = [];
  Object.keys(remote).sort().forEach(function (name) {
    if (!local[name]) removed.push(name);
  });
  Object.keys(local).sort().forEach(function (name) {
    if (name === MANIFEST) return;
    if (!remote[name]) added.push(name);
    else if (!sameText_(remote[name].text, local[name].text)) changed.push(name);
  });
  const manifestChanged = !!(remote[MANIFEST] && local[MANIFEST]) && !sameJson_(remote[MANIFEST].text, local[MANIFEST].text);
  const removedOther = removed.filter(function (n) { return n !== MANIFEST; });

  const problems = [];
  if (removedOther.length && !opts.allowRemovals) problems.push('removals');
  if (manifestChanged && !opts.allowManifestChange) problems.push('manifest');

  return {
    removed: removedOther, added: added, changed: changed, manifestChanged: manifestChanged,
    anyChange: removedOther.length + added.length + changed.length > 0 || manifestChanged
      || (!remote[MANIFEST] && !!local[MANIFEST]),
    ok: problems.length === 0, problems: problems,
  };
}

function report_(r, remote, local) {
  const lines = [];
  lines.push('Apps Script project vs this repo:');
  lines.push('  ' + r.changed.length + ' file(s) changed, ' + r.added.length + ' new, '
    + r.removed.length + ' only in Apps Script' + (r.manifestChanged ? ', appsscript.json differs' : ''));
  if (r.changed.length) lines.push('  Changed: ' + r.changed.join(', '));
  if (r.added.length) lines.push('  New: ' + r.added.join(', '));
  if (r.removed.length) {
    lines.push('');
    lines.push('  In Apps Script but NOT in this repo (a push deletes these):');
    r.removed.forEach(function (n) { lines.push('    - ' + n + ' (' + remote[n].kind + ')'); });
  }
  if (r.manifestChanged) {
    lines.push('');
    lines.push('  appsscript.json in Apps Script:');
    lines.push(remote[MANIFEST].text.trim().split('\n').map(function (l) { return '    ' + l; }).join('\n'));
    lines.push('  appsscript.json in this repo (a push writes this one):');
    lines.push(local[MANIFEST].text.trim().split('\n').map(function (l) { return '    ' + l; }).join('\n'));
  }
  if (!r.ok) {
    lines.push('');
    lines.push('STOPPED: nothing was pushed.');
    if (r.problems.indexOf('removals') !== -1) {
      lines.push('  To delete the files listed above, run this workflow by hand (Actions > Push code to Apps Script >');
      lines.push('  Run workflow) with "Also delete files that are only in Apps Script" ticked. To keep one,');
      lines.push('  add it to this repo first.');
    }
    if (r.problems.indexOf('manifest') !== -1) {
      lines.push('  To replace the project\'s appsscript.json with this repo\'s, run it by hand with');
      lines.push('  "Replace appsscript.json" ticked, or copy the live one into this repo first.');
    }
  } else if (!r.anyChange) {
    lines.push('Nothing to push: Apps Script already has this code.');
  }
  return lines.join('\n');
}

function main(argv) {
  const args = argv.filter(function (a) { return a.indexOf('--') !== 0; });
  const flags = argv.filter(function (a) { return a.indexOf('--') === 0; });
  if (args.length !== 2) {
    console.error('usage: apps_script_push_check.js <pulled-project-dir> <repo-dir> [--allow-removals] [--allow-manifest-change]');
    return 2;
  }
  const remote = readPulledProject(args[0]);
  const local = readRepoPushSet(args[1]);
  if (!Object.keys(remote).length) {
    console.error('The pulled Apps Script project is empty, which means the pull did not work. Nothing pushed.');
    return 1;
  }
  const r = comparePushSets(remote, local, {
    allowRemovals: flags.indexOf('--allow-removals') !== -1,
    allowManifestChange: flags.indexOf('--allow-manifest-change') !== -1,
  });
  console.log(report_(r, remote, local));
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'changed=' + (r.ok && r.anyChange ? 'true' : 'false') + '\n');
  }
  return r.ok ? 0 : 1;
}

module.exports = { comparePushSets: comparePushSets, readPulledProject: readPulledProject, readRepoPushSet: readRepoPushSet };

if (require.main === module) process.exit(main(process.argv.slice(2)));
