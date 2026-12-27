import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { parseTicketFile } from '../skills/setup/scripts/scratch-tickets.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HUB_SCRIPT = path.join(REPO_ROOT, 'skills', 'setup', 'scripts', 'generate-hub.mjs');

function runHub(args, opts = {}) {
  return spawnSync(process.execPath, [HUB_SCRIPT, ...args], {
    encoding: 'utf8',
    timeout: 5000,
    ...opts,
  });
}

test('parseTicketFile rejects symlinks and files outside root', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-ticket-test-'));
  try {
    const secretFile = path.join(tmpDir, 'secret.txt');
    fs.writeFileSync(secretFile, 'SUPER_SECRET_KEY');

    const issuesDir = path.join(tmpDir, 'issues');
    fs.mkdirSync(issuesDir, { recursive: true });

    // 1. Regular valid ticket inside issuesDir
    const validTicket = path.join(issuesDir, '01-valid.md');
    fs.writeFileSync(validTicket, '# 01: Test Valid\n**Status:** ready-for-agent\n- [ ] Task 1');
    const parsedValid = parseTicketFile(validTicket, 'feature', issuesDir, tmpDir);
    assert.ok(parsedValid, 'Valid ticket must be parsed');
    assert.equal(parsedValid.id, '01');

    // 2. Symlink pointing to external secret file
    const symlinkTicket = path.join(issuesDir, '02-symlink.md');
    fs.symlinkSync(secretFile, symlinkTicket);

    const parsedSymlink = parseTicketFile(symlinkTicket, 'feature', issuesDir, tmpDir);
    assert.equal(parsedSymlink, null, 'Symlink ticket must be rejected');

    // 3. Ticket referencing file outside repoRoot
    const outsideTicket = path.join(tmpDir, '03-outside.md');
    fs.writeFileSync(outsideTicket, '# 03: Outside\n**Status:** ready-for-agent');
    const parsedOutside = parseTicketFile(outsideTicket, 'feature', issuesDir, issuesDir);
    assert.equal(parsedOutside, null, 'File outside repoRoot must be rejected');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('generate-hub refuses symlinked output file and output directories', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-hub-write-'));
  try {
    const outsideDir = path.join(tmpDir, 'outside');
    fs.mkdirSync(outsideDir, { recursive: true });

    const repo1 = path.join(tmpDir, 'repo1');
    const victim1 = path.join(outsideDir, 'victim1.txt');
    fs.writeFileSync(victim1, 'ORIGINAL_VICTIM_1');
    fs.mkdirSync(path.join(repo1, '.scratch'), { recursive: true });
    fs.symlinkSync(victim1, path.join(repo1, '.scratch', 'index.html'));

    const res1 = runHub([repo1]);
    assert.notEqual(res1.status, 0, 'Must fail when .scratch/index.html is a symlink');
    assert.match(res1.stderr, /symlink/i);
    assert.equal(fs.readFileSync(victim1, 'utf8'), 'ORIGINAL_VICTIM_1');

    const repo2 = path.join(tmpDir, 'repo2');
    const out2 = path.join(outsideDir, 'out2');
    fs.mkdirSync(out2, { recursive: true });
    fs.writeFileSync(path.join(out2, 'index.html'), 'ORIGINAL_VICTIM_2');
    fs.mkdirSync(repo2, { recursive: true });
    fs.symlinkSync(out2, path.join(repo2, '.scratch'));

    const res2 = runHub([repo2]);
    assert.notEqual(res2.status, 0, 'Must fail when .scratch is a symlink');
    assert.match(res2.stderr, /symlink/i);
    assert.equal(fs.readFileSync(path.join(out2, 'index.html'), 'utf8'), 'ORIGINAL_VICTIM_2');

    const repo3 = path.join(tmpDir, 'repo3');
    const out3 = path.join(outsideDir, 'out3');
    fs.mkdirSync(out3, { recursive: true });
    fs.writeFileSync(path.join(out3, 'index.html'), 'ORIGINAL_VICTIM_3');
    fs.mkdirSync(repo3, { recursive: true });
    fs.symlinkSync(out3, path.join(repo3, 'docs'));

    const res3 = runHub([repo3, '--docs']);
    assert.notEqual(res3.status, 0, 'Must fail when docs is a symlink with --docs');
    assert.match(res3.stderr, /symlink/i);
    assert.equal(fs.readFileSync(path.join(out3, 'index.html'), 'utf8'), 'ORIGINAL_VICTIM_3');

    const repoNormal = path.join(tmpDir, 'repo-normal');
    fs.mkdirSync(repoNormal, { recursive: true });
    const resNormal = runHub([repoNormal]);
    assert.equal(resNormal.status, 0, `Normal repo should succeed: ${resNormal.stderr}`);
    assert.ok(fs.existsSync(path.join(repoNormal, '.scratch', 'index.html')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('generate-hub ignores symlinked GRAPH_REPORT.md, docs/tickets, package.json, theme files, and /dev/zero', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-hub-read-'));
  try {
    const outsideDir = path.join(tmpDir, 'outside');
    const outsideTickets = path.join(outsideDir, 'tickets');
    fs.mkdirSync(outsideTickets, { recursive: true });

    const secretGraph = path.join(outsideDir, 'secret-graph.md');
    fs.writeFileSync(secretGraph, '# Secret\nOUTSIDE_GRAPH_SECRET\n');

    const secretTicket = path.join(outsideTickets, '01-leak.md');
    fs.writeFileSync(secretTicket, '# 01: OUTSIDE_TICKET_SECRET\n**Status:** ready-for-agent\n');

    const secretPkg = path.join(outsideDir, 'secret-pkg.json');
    fs.writeFileSync(secretPkg, JSON.stringify({ name: 'OUTSIDE_PKG_SECRET' }));

    const secretCss = path.join(outsideDir, 'secret.css');
    fs.writeFileSync(secretCss, ':root { --brand: #ff00aa; }\n');

    const repo = path.join(tmpDir, 'repo');
    fs.mkdirSync(path.join(repo, 'graphify-out'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });

    fs.symlinkSync(secretGraph, path.join(repo, 'graphify-out', 'GRAPH_REPORT.md'));
    fs.symlinkSync(outsideTickets, path.join(repo, 'docs', 'tickets'));
    fs.symlinkSync(secretPkg, path.join(repo, 'package.json'));
    fs.symlinkSync(secretCss, path.join(repo, 'styles.css'));

    const res = runHub([repo]);
    assert.equal(res.status, 0, `Hub generation should succeed while skipping symlinks: ${res.stderr}`);

    const html = fs.readFileSync(path.join(repo, '.scratch', 'index.html'), 'utf8');
    assert.equal(html.includes('OUTSIDE_GRAPH_SECRET'), false, 'Symlinked GRAPH_REPORT.md must not be read');
    assert.equal(html.includes('OUTSIDE_TICKET_SECRET'), false, 'Symlinked docs/tickets must not be read');
    assert.equal(html.includes('OUTSIDE_PKG_SECRET'), false, 'Symlinked package.json must not be read');
    assert.equal(html.includes('#ff00aa'), false, 'Symlinked theme file must not be read');

    const repoZero = path.join(tmpDir, 'repo-zero');
    fs.mkdirSync(path.join(repoZero, 'graphify-out'), { recursive: true });
    fs.mkdirSync(path.join(repoZero, 'docs', 'tickets'), { recursive: true });
    fs.symlinkSync('/dev/zero', path.join(repoZero, 'graphify-out', 'GRAPH_REPORT.md'));
    fs.symlinkSync('/dev/zero', path.join(repoZero, 'docs', 'tickets', '01-zero.md'));

    const resZero = runHub([repoZero]);
    assert.equal(resZero.error, undefined, 'Symlink to /dev/zero must not time out');
    assert.equal(resZero.status, 0, `Hub generation with /dev/zero symlink should not hang or crash: ${resZero.stderr}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('reject hardlinked ticket content', async t => {
  const { readSafeTextFile } = await import('../skills/setup/scripts/scratch-tickets.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-links-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  fs.writeFileSync(path.join(root, 'original'), 'sample');
  const ticket = path.join(root, 'ticket.md');
  fs.linkSync(path.join(root, 'original'), ticket);
  assert.equal(readSafeTextFile(ticket, root), null);
});
