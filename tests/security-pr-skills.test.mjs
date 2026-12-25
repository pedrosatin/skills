import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readSkill(name) {
  return fs.readFileSync(path.join(REPO_ROOT, 'skills', name, 'SKILL.md'), 'utf8');
}

test('pr-description only adopts PRs from the same repository and pushed HEAD commit', () => {
  const text = readSkill('pr-description');
  assert.match(text, /head\.repo\.full_name[\s\S]*base\.repo\.full_name/, 'Must check head.repo.full_name against base.repo.full_name');
  assert.match(text, /head\.sha[\s\S]*git rev-parse HEAD|git rev-parse HEAD[\s\S]*head\.sha/, 'Must compare head.sha against local pushed HEAD');
  assert.match(text, /fork[\s\S]*(stop|warn|refuse)/i, 'Must stop and warn when a fork PR matches the branch name');
});

test('pr-loop verifies same-repo origin and local HEAD SHA before merging', () => {
  const text = readSkill('pr-loop');
  assert.match(text, /head\.repo\.full_name[\s\S]*base\.repo\.full_name/, 'pr-loop must verify PR comes from the same repository');
  assert.match(text, /(?:headRefOid|head\.sha)[\s\S]*git rev-parse HEAD|git rev-parse HEAD[\s\S]*(?:headRefOid|head\.sha)/, 'pr-loop must compare PR head commit against local HEAD before merge');
});

test('pr-loop restricts actionable review comments to OWNER, MEMBER, COLLABORATOR, and named bots', () => {
  const text = readSkill('pr-loop');
  assert.match(text, /author_association/, 'pr-loop must check author_association on review comments');
  assert.match(text, /OWNER/, 'pr-loop must list OWNER as accepted author');
  assert.match(text, /MEMBER/, 'pr-loop must list MEMBER as accepted author');
  assert.match(text, /COLLABORATOR/, 'pr-loop must list COLLABORATOR as accepted author');
  assert.match(text, /\[bot\]/, 'pr-loop must name accepted review bots');
  assert.match(text, /(?:other|untrusted|outside)[\s\S]*(?:report|operator)[\s\S]*(?:never|not)[\s\S]*code/i, 'pr-loop must report other authors to the operator without turning comments into code');
});

test('pull-backlog enforces the same review-comment author rule and PR origin check as pr-loop', () => {
  const text = readSkill('pull-backlog');
  assert.match(text, /OWNER[\s\S]*MEMBER[\s\S]*COLLABORATOR/, 'pull-backlog must enforce the same accepted author list');
  assert.match(text, /\[bot\]|named.*bot/i, 'pull-backlog must cover named review bots');
  assert.match(text, /fork|head\.repo\.full_name/i, 'pull-backlog must enforce the same-repo PR origin check');
});
