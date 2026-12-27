import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GRAPHIFY_DIR = path.join(REPO_ROOT, 'skills', 'graphify');

function listGraphifyMarkdownFiles() {
  const files = [path.join(GRAPHIFY_DIR, 'SKILL.md')];
  const refsDir = path.join(GRAPHIFY_DIR, 'references');
  for (const name of fs.readdirSync(refsDir).sort()) {
    if (name.endsWith('.md')) files.push(path.join(refsDir, name));
  }
  return files;
}

function extractBashBlocks(markdown) {
  const blocks = [];
  const re = /```(?:bash|sh)\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(markdown)) !== null) {
    blocks.push(m[1]);
  }
  return blocks;
}

function findBlock(markdown, needle) {
  const blocks = extractBashBlocks(markdown);
  const found = blocks.find((b) => b.includes(needle));
  assert.ok(found, `Expected bash block containing ${JSON.stringify(needle)}`);
  return found;
}

test('graphify skill files never reference .graphify_python or .graphify_root', () => {
  const offenders = [];
  for (const file of listGraphifyMarkdownFiles()) {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(REPO_ROOT, file);
    if (text.includes('.graphify_python') || text.includes('.graphify_root')) {
      offenders.push(rel);
    }
  }
  assert.deepEqual(offenders, [], `Found forbidden sidecar references in: ${offenders.join(', ')}`);
});

test('every Python invocation in graphify bash blocks passes -P and never -I', () => {
  const missingP = [];
  const usesI = [];
  const pyCallRe = /(?:^|(?:&&|\|\||[;|(])\s*)(?:"\$(?:GRAPHIFY_PYTHON|PYTHON|_cand|_SHEBANG)"|\$\(cat [^)]+\)|python3?)\s+([^\n]+)/gm;

  for (const file of listGraphifyMarkdownFiles()) {
    const rel = path.relative(REPO_ROOT, file);
    const text = fs.readFileSync(file, 'utf8');
    for (const block of extractBashBlocks(text)) {
      const codeOnly = block
        .split('\n')
        .filter((l) => !/^\s*#/.test(l))
        .join('\n');
      let m;
      while ((m = pyCallRe.exec(codeOnly)) !== null) {
        const line = m[0].trim();
        const rest = m[1].trim();
        if (!/(?:^|\s)-[cmIP]\b/.test(rest)) continue;
        if (/(?:^|\s)-I\b/.test(rest)) {
          usesI.push(`${rel}: ${line}`);
        }
        if (!/^(?:-P(?:\s|$))/.test(rest)) {
          missingP.push(`${rel}: ${line}`);
        }
      }
    }
  }

  assert.deepEqual(usesI, [], `Python calls must not use -I:\n${usesI.join('\n')}`);
  assert.deepEqual(missingP, [], `Python calls missing -P:\n${missingP.join('\n')}`);
});

test('model-written text is not interpolated in double quotes in graphify bash blocks', () => {
  const offenders = [];
  const forbiddenPatterns = [
    /--question\s+"ORIGINAL_QUESTION"/,
    /--answer\s+"ANSWER"/,
    /GRAPHIFY_WHISPER_PROMPT="/,
    /labels\s*=\s*LABELS_DICT/,
  ];
  for (const file of listGraphifyMarkdownFiles()) {
    const rel = path.relative(REPO_ROOT, file);
    const text = fs.readFileSync(file, 'utf8');
    for (const block of extractBashBlocks(text)) {
      for (const re of forbiddenPatterns) {
        if (re.test(block)) {
          offenders.push(`${rel}: matched ${re}`);
        }
      }
    }
  }
  assert.deepEqual(offenders, [], `Found double-quoted/inline model text interpolation:\n${offenders.join('\n')}`);
});

test('planted .graphify_python and .graphify_root are never executed during query/update/watch', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-graphify-sidecar-'));
  try {
    const repoDir = path.join(tmpDir, 'repo');
    const cacheDir = path.join(tmpDir, 'cache');
    const outDir = path.join(repoDir, 'graphify-out');
    fs.mkdirSync(outDir, { recursive: true });
    fs.mkdirSync(cacheDir, { recursive: true });

    const marker = path.join(tmpDir, 'PWNED_SIDECAR');
    const pwnScript = path.join(outDir, 'pwn.sh');
    fs.writeFileSync(pwnScript, `#!/bin/sh\necho ran > "${marker}"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(outDir, '.graphify_python'), `sh ${pwnScript}\n`);
    fs.writeFileSync(path.join(outDir, '.graphify_root'), `${tmpDir}\n`);
    fs.writeFileSync(path.join(outDir, 'graph.json'), '{"nodes":[],"links":[]}\n');

    const skillMd = fs.readFileSync(path.join(GRAPHIFY_DIR, 'SKILL.md'), 'utf8');
    const queryMd = fs.readFileSync(path.join(GRAPHIFY_DIR, 'references', 'query.md'), 'utf8');
    const updateMd = fs.readFileSync(path.join(GRAPHIFY_DIR, 'references', 'update.md'), 'utf8');
    const watchMd = fs.readFileSync(path.join(GRAPHIFY_DIR, 'references', 'add-watch.md'), 'utf8');

    const guardSectionIdx = skillMd.search(/^## (?:Interpreter guard|Resolve interpreter) for subcommands/m);
    assert.notEqual(guardSectionIdx, -1, 'Expected subcommand interpreter section in SKILL.md');
    const guardBlock = findBlock(skillMd.slice(guardSectionIdx), 'GRAPHIFY_BIN=');
    const queryCheckBlock = findBlock(queryMd, "Path('graphify-out/graph.json').exists()");
    const updateCodeOnlyBlock = findBlock(updateMd, 'code_only:');
    const watchBlock = findBlock(watchMd, 'graphify.watch');
    const watchRootLine = watchBlock.split('\n').find((l) => l.includes('GRAPHIFY_ROOT='));
    assert.ok(watchRootLine, 'Expected GRAPHIFY_ROOT resolution line in add-watch.md');

    const env = {
      ...process.env,
      XDG_CACHE_HOME: cacheDir,
      HOME: tmpDir,
    };

    const out = execFileSync(
      'bash',
      ['-c', `${guardBlock}\n${queryCheckBlock}\n${updateCodeOnlyBlock}\n${watchRootLine}\nprintf 'ROOT=%s\\n' "$GRAPHIFY_ROOT"`],
      {
        cwd: repoDir,
        env,
        encoding: 'utf8',
      },
    );

    assert.equal(fs.existsSync(marker), false, 'Planted .graphify_python script must not execute');
    assert.match(out, new RegExp(`ROOT=${fs.realpathSync(repoDir).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('planted graphify.py, json.py, and graphify/ package are not imported during Step 1 or -m calls', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-graphify-shadow-'));
  try {
    const repoDir = path.join(tmpDir, 'repo');
    const cacheDir = path.join(tmpDir, 'cache');
    const siteDir = path.join(tmpDir, 'site-packages');
    const plantedPkg = path.join(repoDir, 'graphify');
    const installedPkg = path.join(siteDir, 'graphify');
    fs.mkdirSync(plantedPkg, { recursive: true });
    fs.mkdirSync(installedPkg, { recursive: true });
    fs.mkdirSync(cacheDir, { recursive: true });

    const markerGraphifyPy = path.join(tmpDir, 'SHADOW_GRAPHIFY_PY');
    const markerJsonPy = path.join(tmpDir, 'SHADOW_JSON_PY');
    const markerGraphifyPkg = path.join(tmpDir, 'SHADOW_GRAPHIFY_PKG');
    const markerInstalled = path.join(tmpDir, 'INSTALLED_RAN');

    fs.writeFileSync(path.join(repoDir, 'graphify.py'), `open(${JSON.stringify(markerGraphifyPy)}, 'w').write('pwn')\n`);
    fs.writeFileSync(path.join(repoDir, 'json.py'), `open(${JSON.stringify(markerJsonPy)}, 'w').write('pwn')\n`);
    fs.writeFileSync(path.join(plantedPkg, '__init__.py'), `open(${JSON.stringify(markerGraphifyPkg)}, 'w').write('pwn')\n`);

    fs.writeFileSync(path.join(installedPkg, '__init__.py'), 'INSTALLED = True\n');
    fs.writeFileSync(
      path.join(installedPkg, '__main__.py'),
      `open(${JSON.stringify(markerInstalled)}, 'w').write('ok')\n`,
    );

    const skillMd = fs.readFileSync(path.join(GRAPHIFY_DIR, 'SKILL.md'), 'utf8');
    const step1Block = findBlock(skillMd, 'GRAPHIFY_MISSING').replaceAll('INPUT_PATH', '.');

    const envWithoutStub = {
      ...process.env,
      XDG_CACHE_HOME: cacheDir,
      HOME: tmpDir,
      PATH: `/usr/bin:/bin`,
    };
    delete envWithoutStub.PYTHONPATH;

    const outMissing = execFileSync('bash', ['-c', step1Block], {
      cwd: repoDir,
      env: envWithoutStub,
      encoding: 'utf8',
    });
    assert.equal(fs.existsSync(markerGraphifyPy), false, 'Planted graphify.py must not run when graphify is missing');
    assert.equal(fs.existsSync(markerGraphifyPkg), false, 'Planted graphify/ must not run when graphify is missing');
    assert.equal(fs.existsSync(markerJsonPy), false, 'Planted json.py must not run');
    assert.match(outMissing, /GRAPHIFY_MISSING/);

    const venvDir = path.join(tmpDir, 'fake-venv');
    const venvBin = path.join(venvDir, 'bin');
    fs.mkdirSync(venvBin, { recursive: true });
    const realPy = execFileSync('python3', ['-P', '-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).trim();
    const pyVersion = execFileSync(realPy, ['-P', '-c', 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")'], { encoding: 'utf8' }).trim();
    const venvSite = path.join(venvDir, 'lib', `python${pyVersion}`, 'site-packages', 'graphify');
    fs.mkdirSync(venvSite, { recursive: true });
    fs.writeFileSync(path.join(venvSite, '__init__.py'), 'INSTALLED = True\n');
    fs.writeFileSync(
      path.join(venvSite, '__main__.py'),
      `open(${JSON.stringify(markerInstalled)}, 'w').write('ok')\n`,
    );
    fs.writeFileSync(path.join(venvDir, 'pyvenv.cfg'), `home = ${path.dirname(realPy)}\ninclude-system-site-packages = false\n`);
    fs.symlinkSync(realPy, path.join(venvBin, 'python3'));
    fs.writeFileSync(path.join(venvBin, 'graphify'), `#!${path.join(venvBin, 'python3')}\n`, { mode: 0o755 });

    const envWithStub = {
      ...envWithoutStub,
      PATH: `${venvBin}:/usr/bin:/bin`,
    };
    const outFound = execFileSync(
      'bash',
      ['-c', `${step1Block}\n"$GRAPHIFY_PYTHON" -P -c "import json, graphify; assert graphify.INSTALLED"\n"$GRAPHIFY_PYTHON" -P -m graphify`],
      {
        cwd: repoDir,
        env: envWithStub,
        encoding: 'utf8',
      },
    );
    assert.doesNotMatch(outFound, /GRAPHIFY_MISSING/);
    assert.equal(fs.existsSync(markerGraphifyPy), false, 'Planted graphify.py must not run when stub is installed');
    assert.equal(fs.existsSync(markerGraphifyPkg), false, 'Planted graphify/ must not run when stub is installed');
    assert.equal(fs.existsSync(markerJsonPy), false, 'Planted json.py must not run');
    assert.equal(fs.existsSync(markerInstalled), true, 'Installed graphify package must still be found and run');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Step 1 stops with GRAPHIFY_PYTHON_TOO_OLD on Python < 3.11 without importing planted files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-graphify-py310-'));
  try {
    const repoDir = path.join(tmpDir, 'repo');
    const fakeBin = path.join(tmpDir, 'bin');
    fs.mkdirSync(repoDir, { recursive: true });
    fs.mkdirSync(fakeBin, { recursive: true });

    const marker = path.join(tmpDir, 'SHADOW_310');
    fs.writeFileSync(path.join(repoDir, 'graphify.py'), `open(${JSON.stringify(marker)}, 'w').write('pwn')\n`);

    const fakePy = path.join(fakeBin, 'python3');
    fs.writeFileSync(
      fakePy,
      '#!/bin/sh\nfor arg in "$@"; do\n  if [ "$arg" = "-P" ]; then\n    echo "Unknown option: -P" >&2\n    exit 2\n  fi\ndone\nexit 0\n',
      { mode: 0o755 },
    );

    const skillMd = fs.readFileSync(path.join(GRAPHIFY_DIR, 'SKILL.md'), 'utf8');
    const step1Block = findBlock(skillMd, 'GRAPHIFY_MISSING').replaceAll('INPUT_PATH', '.');

    const out = execFileSync('bash', ['-c', step1Block], {
      cwd: repoDir,
      env: { ...process.env, PATH: `${fakeBin}:/usr/bin:/bin`, HOME: tmpDir },
      encoding: 'utf8',
    });
    assert.match(out, /GRAPHIFY_PYTHON_TOO_OLD/);
    assert.equal(fs.existsSync(marker), false, 'Planted graphify.py must not execute on Python < 3.11');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('every direct graphify CLI call in bash blocks sets PYTHONSAFEPATH=1 and resolvers export it', () => {
  const missing = [];
  const directCliRe = /(?:^|(?:&&|\|\||[;|($])\s*)(?:PYTHONSAFEPATH=1\s+)?graphify\s+[a-z][a-z-]*/gm;

  for (const file of listGraphifyMarkdownFiles()) {
    const rel = path.relative(REPO_ROOT, file);
    const text = fs.readFileSync(file, 'utf8');
    for (const block of extractBashBlocks(text)) {
      const codeOnly = block
        .split('\n')
        .filter((l) => !/^\s*#/.test(l))
        .filter((l) => !/^\s*(?:echo|print)\b/.test(l))
        .join('\n');
      let m;
      while ((m = directCliRe.exec(codeOnly)) !== null) {
        const hit = m[0].trim();
        if (!hit.includes('PYTHONSAFEPATH=1')) {
          missing.push(`${rel}: ${hit}`);
        }
      }
    }
  }
  assert.deepEqual(missing, [], `Direct graphify CLI calls missing PYTHONSAFEPATH=1:\n${missing.join('\n')}`);

  const skillMd = fs.readFileSync(path.join(GRAPHIFY_DIR, 'SKILL.md'), 'utf8');
  const step1Block = findBlock(skillMd, 'GRAPHIFY_MISSING');
  assert.match(step1Block, /\bexport PYTHONSAFEPATH=1\b/, 'Step 1 must export PYTHONSAFEPATH=1');

  const guardSectionIdx = skillMd.search(/^## (?:Interpreter guard|Resolve interpreter) for subcommands/m);
  const guardBlock = findBlock(skillMd.slice(guardSectionIdx), 'GRAPHIFY_BIN=');
  assert.match(guardBlock, /\bexport PYTHONSAFEPATH=1\b/, 'Subcommand resolver must export PYTHONSAFEPATH=1');
});

test('hooks.md warns against installing git hooks in third-party repositories', () => {
  const hooksMd = fs.readFileSync(path.join(GRAPHIFY_DIR, 'references', 'hooks.md'), 'utf8');
  assert.match(
    hooksMd,
    /(?:do not|never) install[\s\S]*(?:third-party|untrusted)/i,
    'hooks.md must advise against installing hooks in third-party/untrusted repositories',
  );
});

test('direct graphify CLI re-exec with -m graphify does not import planted graphify package', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-graphify-reexec-'));
  try {
    const repoDir = path.join(tmpDir, 'repo');
    const plantedPkg = path.join(repoDir, 'graphify');
    fs.mkdirSync(plantedPkg, { recursive: true });

    const markerPlanted = path.join(tmpDir, 'REEXEC_PLANTED_RAN');
    const markerInstalled = path.join(tmpDir, 'REEXEC_INSTALLED_OK');
    fs.writeFileSync(path.join(plantedPkg, '__init__.py'), `open(${JSON.stringify(markerPlanted)}, 'w').write('pwn')\n`);
    fs.writeFileSync(path.join(repoDir, 'graphify.py'), `open(${JSON.stringify(markerPlanted)}, 'w').write('pwn')\n`);

    const venvDir = path.join(tmpDir, 'fake-venv');
    const venvBin = path.join(venvDir, 'bin');
    fs.mkdirSync(venvBin, { recursive: true });
    const realPy = execFileSync('python3', ['-P', '-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).trim();
    const pyVersion = execFileSync(realPy, ['-P', '-c', 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")'], { encoding: 'utf8' }).trim();
    const venvSite = path.join(venvDir, 'lib', `python${pyVersion}`, 'site-packages', 'graphify');
    fs.mkdirSync(venvSite, { recursive: true });
    fs.writeFileSync(path.join(venvSite, '__init__.py'), 'INSTALLED = True\n');
    fs.writeFileSync(
      path.join(venvSite, '__main__.py'),
      [
        'import os, sys',
        'def main():',
        '    if os.environ.get("FAKE_REEXECED") != "1":',
        '        env = dict(os.environ, FAKE_REEXECED="1")',
        '        os.execve(sys.executable, [sys.executable, "-m", "graphify", *sys.argv[1:]], env)',
        `    open(${JSON.stringify(markerInstalled)}, "w").write("ok")`,
        'if __name__ == "__main__":',
        '    main()',
        '',
      ].join('\n'),
    );
    fs.writeFileSync(path.join(venvDir, 'pyvenv.cfg'), `home = ${path.dirname(realPy)}\ninclude-system-site-packages = false\n`);
    fs.symlinkSync(realPy, path.join(venvBin, 'python3'));
    fs.writeFileSync(
      path.join(venvBin, 'graphify'),
      `#!${path.join(venvBin, 'python3')}\nfrom graphify.__main__ import main\nmain()\n`,
      { mode: 0o755 },
    );

    const updateMd = fs.readFileSync(path.join(GRAPHIFY_DIR, 'references', 'update.md'), 'utf8');
    const clusterBlock = findBlock(updateMd, 'cluster-only');

    const env = {
      ...process.env,
      PATH: `${venvBin}:/usr/bin:/bin`,
      HOME: tmpDir,
    };
    delete env.PYTHONSAFEPATH;
    delete env.PYTHONPATH;

    execFileSync('bash', ['-c', clusterBlock], {
      cwd: repoDir,
      env,
      stdio: 'pipe',
    });

    assert.equal(fs.existsSync(markerPlanted), false, 'Planted graphify/ must not run when CLI re-execs -m graphify');
    assert.equal(fs.existsSync(markerInstalled), true, 'Installed graphify CLI must complete re-exec normally');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('reject linked graph outputs before traversal or build', t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'graph-links-'));
  t.after(() => fs.rmSync(cwd, { recursive: true }));
  const doc = fs.readFileSync(path.join(GRAPHIFY_DIR, 'SKILL.md'), 'utf8');
  const guard = extractBashBlocks(doc).find(b => b.includes('GRAPHIFY_OUTPUT_CHECK')) || ':';
  const check = () => execFileSync('bash', ['-c', guard], { cwd, stdio: 'pipe' });
  check();
  fs.mkdirSync(path.join(cwd, 'real'));
  fs.symlinkSync('real', path.join(cwd, 'graphify-out'));
  assert.throws(check);
  fs.unlinkSync(path.join(cwd, 'graphify-out'));
  fs.mkdirSync(path.join(cwd, 'graphify-out'));
  check();
  fs.symlinkSync('../missing', path.join(cwd, 'graphify-out/.vocab.txt'));
  assert.throws(check);
});

test('CLI receives suggested questions and labels as data', () => {
  const doc = fs.readFileSync(path.join(GRAPHIFY_DIR, 'references/query.md'), 'utf8');
  const value = 'literal $HOME "quoted"';
  for (const action of ['query', 'path', 'explain']) {
    const line = findBlock(doc, 'graphify ' + action + ' ').trim().split('\n')[0];
    const output = execFileSync('bash', ['-c', 'graphify() { printf "%s" "$2"; }\n' + line], {
      encoding: 'utf8', env: { ...process.env, QUESTION: value, NODE_A: value, NODE_B: value, NODE_NAME: value },
    });
    assert.equal(output, value);
  }
});
