#!/usr/bin/env node
'use strict';
// Finds leaked credentials in a project: in files that are (or could be) committed, and optionally in
// every commit of the git history. Prints redacted matches only - never the full secret.
//
//   node scan-secrets.js [project-dir] [--history] [--json]
//
// Exit code: 0 = nothing found, 1 = findings, 2 = error.

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const { findSecrets } = require(path.join(ROOT, 'hooks', 'lib', 'secret-patterns'));
const { makeMatcher } = require(path.join(ROOT, 'hooks', 'protect-secrets'));
const { loadConfig, globToRegExp } = require(path.join(ROOT, 'hooks', 'lib', 'common'));

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'out', 'vendor', '.venv', 'venv', '__pycache__', 'coverage', '.next', 'target']);
const MAX_BYTES = 1024 * 1024;

function git(dir, args) {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
}

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), base, out); }
    else if (e.isFile()) out.push(path.relative(base, path.join(dir, e.name)).replace(/\\/g, '/'));
  }
  return out;
}

function readText(file) {
  try {
    const st = fs.statSync(file);
    if (st.size > MAX_BYTES) return null;
    const buf = fs.readFileSync(file);
    if (buf.includes(0)) return null; // binary
    return buf.toString('utf8');
  } catch { return null; }
}

function scanTree(dir, config, isSecretFile, ignored) {
  const findings = [];
  const isRepo = git(dir, ['rev-parse', '--is-inside-work-tree']) !== null;
  const tracked = isRepo ? (git(dir, ['ls-files', '-z']) || '').split('\0').filter(Boolean) : [];
  const files = isRepo
    ? [...new Set([...tracked, ...(git(dir, ['ls-files', '-z', '--others', '--exclude-standard']) || '').split('\0').filter(Boolean)])]
    : walk(dir);
  const trackedSet = new Set(tracked);

  for (const rel of files) {
    if (ignored(rel)) continue;
    if (isSecretFile(rel)) {
      if (trackedSet.has(rel)) findings.push({ where: 'tree', file: rel, line: 0, type: 'Secret file is committed to git', match: '' });
      else if (isRepo) findings.push({ where: 'tree', file: rel, line: 0, type: 'Secret file is not git-ignored (could be committed by accident)', match: '' });
      continue; // its contents belong there; don't print them
    }
    const text = readText(path.join(dir, rel));
    if (!text) continue;
    for (const f of findSecrets(text)) findings.push({ where: 'tree', file: rel, line: f.line, type: f.type, match: f.match });
  }

  if (isRepo && !fs.existsSync(path.join(dir, '.gitignore'))) {
    findings.push({ where: 'tree', file: '.gitignore', line: 0, type: 'No .gitignore: .env and key files can be committed by accident', match: '' });
  }
  return { findings, isRepo, fileCount: files.length };
}

function scanHistory(dir, isSecretFile, ignored) {
  return new Promise((resolve) => {
    const findings = [];
    const seen = new Set();
    const repoRoot = (git(dir, ['rev-parse', '--show-toplevel']) || '').trim();
    if (!repoRoot) { resolve(findings); return; }
    // Ask git for the subfolder prefix: comparing paths breaks when git and Node spell the same folder
    // differently (macOS /var vs /private/var, Windows 8.3 short names like RUNNER~1).
    const prefix = (git(dir, ['rev-parse', '--show-prefix']) || '').trim().replace(/\/$/, '');
    const scope = prefix ? `${prefix}/` : '.';
    const relativeFile = (file) => !prefix ? file : file.startsWith(`${prefix}/`) ? file.slice(prefix.length + 1) : null;
    // Secret files that were ever added in any commit.
    const added = git(repoRoot, ['-c', 'core.quotePath=false', 'log', '--all', '--diff-filter=A', '--name-only', '--format=commit:%h', '--', scope]) || '';
    let commit = '';
    for (const line of added.split('\n')) {
      if (line.startsWith('commit:')) { commit = line.slice(7); continue; }
      const rel = relativeFile(line);
      if (rel && isSecretFile(rel) && !ignored(rel)) {
        findings.push({ where: 'history', commit, file: rel, line: 0, type: 'Secret file was committed at some point', match: '' });
      }
    }
    // Credentials in added lines of every commit.
    const p = spawn('git', ['-c', 'core.quotePath=false', 'log', '--all', '-p', '-U0', '--no-color', '--no-ext-diff', '--format=commit:%h', '--', scope], { cwd: repoRoot });
    const rl = readline.createInterface({ input: p.stdout });
    let file = '';
    commit = '';
    rl.on('line', (line) => {
      if (line.startsWith('commit:')) { commit = line.slice(7); return; }
      if (line.startsWith('+++ ')) { file = relativeFile(line.replace(/^\+\+\+ (b\/)?/, '')); return; }
      if (!file || !line.startsWith('+') || line.length > 2000 || ignored(file) || isSecretFile(file)) return;
      for (const f of findSecrets(line.slice(1))) {
        const key = `${file}|${f.type}|${f.match}`;
        if (seen.has(key)) continue; // report each secret once, at its newest commit (log is newest first)
        seen.add(key);
        findings.push({ where: 'history', commit, file, line: 0, type: f.type, match: f.match });
      }
    });
    p.on('error', () => resolve(findings));
    p.on('close', () => resolve(findings));
  });
}

async function main() {
  const args = process.argv.slice(2);
  const dir = path.resolve(args.find((a) => !a.startsWith('--')) || process.cwd());
  const history = args.includes('--history');
  const json = args.includes('--json');
  const config = loadConfig(dir);
  const isSecretFile = makeMatcher(config);
  const ignoreRes = (config.secretScanIgnore || []).map(globToRegExp);
  const ignored = (rel) => ignoreRes.some((r) => r.test(rel));

  const tree = scanTree(dir, config, isSecretFile, ignored);
  const hist = history && tree.isRepo ? await scanHistory(dir, isSecretFile, ignored) : [];
  const all = [...tree.findings, ...hist];

  if (json) {
    process.stdout.write(JSON.stringify({ dir, filesScanned: tree.fileCount, historyScanned: history && tree.isRepo, findings: all }, null, 2) + '\n');
  } else {
    console.log(`Scanned ${tree.fileCount} files${history && tree.isRepo ? ' and the full git history' : ''} in ${dir}`);
    if (!all.length) console.log('No leaked credentials found.');
    for (const f of all) {
      const loc = f.where === 'history' ? `history ${f.commit} ${f.file}` : `${f.file}${f.line ? ':' + f.line : ''}`;
      console.log(`- ${loc}  ${f.type}${f.match ? '  ' + f.match : ''}`);
    }
    if (hist.length) {
      console.log('\nSecrets in history stay readable to anyone with a clone. Rotate (revoke and reissue) each one at its provider first; rewriting history comes second and only with the team\'s agreement.');
    }
  }
  process.exit(all.length ? 1 : 0);
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(2); });
module.exports = { scanTree, scanHistory };
