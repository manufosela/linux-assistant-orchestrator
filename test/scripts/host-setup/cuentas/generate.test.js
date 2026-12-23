import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  chmodSync, lstatSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmdirSync, statSync, symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findRealBin, generate } from '../../../../scripts/host-setup/cuentas/generate.js';
import { MARKER } from '../../../../scripts/host-setup/cuentas/render.js';

const makeHome = () => {
  const home = mkdtempSync(join(tmpdir(), 'cuentas-gen-'));
  mkdirSync(`${home}/.local/bin`, { recursive: true, mode: 0o755 });
  return home;
};
const writeExec = (path, content) => {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, content);
  chmodSync(path, 0o755);
};
const CONFIG = 'cuenta agy t ~/.agy-t\nlanzador claude-t agy=t\nlanzador claude-p\n';
const BINS = (home) => ({ claude: `${home}/real/claude`, agy: `${home}/real/agy` });

describe('generate', () => {
  it('writes the launchers and shims, executable, and says what it wrote', () => {
    const home = makeHome();

    const { written } = generate(CONFIG, { home, realBins: BINS(home) });

    assert.deepEqual(written, [
      `${home}/.local/bin/claude-t`,
      `${home}/.local/share/cuentas/bin/claude-t/agy`,
      `${home}/.local/bin/claude-p`,
    ]);
    assert.equal(statSync(`${home}/.local/bin/claude-t`).mode & 0o777, 0o755);
  });

  it('rewrites its own files but never a file it did not generate, and then writes nothing', () => {
    const home = makeHome();
    generate(CONFIG, { home, realBins: BINS(home) });
    writeFileSync(`${home}/.local/bin/claude-p`, '#!/bin/sh\necho mío\n');
    writeFileSync(`${home}/.local/bin/claude-t`, `#!/bin/sh\n# ${MARKER} (viejo)\n`);

    assert.throws(() => generate(CONFIG, { home, realBins: BINS(home) }), /claude-p no lo generó cuentas/);
    assert.match(readFileSync(`${home}/.local/bin/claude-t`, 'utf8'), /viejo/);
    assert.match(readFileSync(`${home}/.local/bin/claude-p`, 'utf8'), /mío/);
  });

  it('never writes through a symlink, even a dangling one', () => {
    const home = makeHome();
    symlinkSync(`${home}/fuera`, `${home}/.local/bin/claude-p`);

    assert.throws(() => generate(CONFIG, { home, realBins: BINS(home) }), /claude-p no lo generó cuentas/);
    assert.throws(() => lstatSync(`${home}/fuera`), /ENOENT/);
  });

  it('removes a shim the launcher no longer uses, and refuses foreign files in its shim dir', () => {
    const home = makeHome();
    const both = 'cuenta agy t ~/.agy-t\ncuenta gh u ~/.gh-u\nlanzador claude-t agy=t gh=u\n';
    const bins = { ...BINS(home), gh: `${home}/real/gh` };
    generate(both, { home, realBins: bins });

    generate(CONFIG, { home, realBins: bins });
    assert.deepEqual(readdirSync(`${home}/.local/share/cuentas/bin/claude-t`), ['agy']);

    writeFileSync(`${home}/.local/share/cuentas/bin/claude-t/codex`, 'mío');
    assert.throws(() => generate(CONFIG, { home, realBins: bins }), /claude-t\/codex no lo generó cuentas/);
  });

  it('removes what it generated for a launcher no longer configured, and nothing else', () => {
    const home = makeHome();
    generate(CONFIG, { home, realBins: BINS(home) });
    writeFileSync(`${home}/.local/bin/otro`, `#!/bin/sh\n# habla de ${MARKER} (pero no es nuestro)\n`);

    const { removed } = generate('lanzador claude-p\n', { home, realBins: BINS(home) });

    assert.deepEqual(removed.toSorted(), [
      `${home}/.local/bin/claude-t`,
      `${home}/.local/share/cuentas/bin/claude-t/agy`,
    ]);
    assert.deepEqual(readdirSync(`${home}/.local/bin`).toSorted(), ['claude-p', 'otro']);
    assert.deepEqual(readdirSync(`${home}/.local/share/cuentas/bin/claude-t`), []);
  });

  it('refuses a symlinked dir on the way to any file it would write or delete', () => {
    const home = makeHome();
    mkdirSync(`${home}/fuera`);
    mkdirSync(`${home}/.local/share/cuentas/bin`, { recursive: true, mode: 0o755 });
    symlinkSync(`${home}/fuera`, `${home}/.local/share/cuentas/bin/claude-t`);

    assert.throws(() => generate(CONFIG, { home, realBins: BINS(home) }), /bin\/claude-t es un enlace/);
    assert.deepEqual(readdirSync(`${home}/fuera`), []);
    assert.throws(() => lstatSync(`${home}/.local/bin/claude-t`), /ENOENT/);
  });

  it('runs one generation at a time per home, and frees the lock even when it fails', () => {
    const home = makeHome();
    mkdirSync(`${home}/.cuentas-generar.lock`);

    assert.throws(() => generate(CONFIG, { home, realBins: BINS(home) }), /otro «cuentas generar» en marcha/);
    assert.throws(() => lstatSync(`${home}/.local/bin/claude-t`), /ENOENT/);

    rmdirSync(`${home}/.cuentas-generar.lock`);
    assert.throws(() => generate('lanzador claude', { home, realBins: BINS(home) }), /línea 1/);
    assert.equal(generate(CONFIG, { home, realBins: BINS(home) }).written.length, 3);
  });

  it('fails on an invalid config before writing anything', () => {
    const home = makeHome();

    assert.throws(() => generate('lanzador claude-x codex=nadie', { home, realBins: BINS(home) }), /línea 1/);
    assert.throws(() => statSync(`${home}/.local/bin/claude-x`), /ENOENT/);
    assert.throws(() => lstatSync(`${home}/.local/share`), /ENOENT/, 'not even the lock dir');
  });

  it('refuses a dir on the way that other users can write to', () => {
    const home = makeHome();
    for (const mode of [0o777, 0o775]) {
      chmodSync(`${home}/.local/bin`, mode);
      assert.throws(() => generate(CONFIG, { home, realBins: BINS(home) }), /bin es un enlace.*otro usuario/);
      assert.deepEqual(readdirSync(`${home}/.local/bin`), []);
    }
  });

  it('refuses a home other users can write to, before touching anything', () => {
    const home = makeHome();
    chmodSync(home, 0o777);

    assert.throws(() => generate(CONFIG, { home, realBins: BINS(home) }), /otro usuario/);
    assert.deepEqual(readdirSync(home), ['.local']);
  });

  it('refuses a home inside a dir other users can rename entries of, but not under a sticky one', () => {
    const parent = mkdtempSync(join(tmpdir(), 'cuentas-padre-'));
    const home = `${parent}/casa`;
    mkdirSync(`${home}/.local/bin`, { recursive: true, mode: 0o755 });
    chmodSync(home, 0o755);
    chmodSync(parent, 0o777);

    assert.throws(() => generate(CONFIG, { home, realBins: BINS(home) }), /otro usuario/);
    assert.deepEqual(readdirSync(home), ['.local']);

    chmodSync(parent, 0o1777);
    assert.equal(generate(CONFIG, { home, realBins: BINS(home) }).written.length, 3);
  });

  it('creates its dirs closed to other users, so the next run accepts them', () => {
    const home = makeHome();
    generate(CONFIG, { home, realBins: BINS(home) });

    assert.equal(statSync(`${home}/.local/share/cuentas/bin/claude-t`).mode & 0o777, 0o755);
    assert.equal(generate(CONFIG, { home, realBins: BINS(home) }).written.length, 3);
  });

  it('never blocks on a named pipe in its dirs, and leaves no temporary files', () => {
    const home = makeHome();
    execFileSync('mkfifo', [`${home}/.local/bin/tuberia`]);

    assert.equal(generate(CONFIG, { home, realBins: BINS(home) }).written.length, 3);
    assert.equal(generate(CONFIG, { home, realBins: BINS(home) }).written.length, 3);
    assert.deepEqual(readdirSync(`${home}/.local/bin`).filter((name) => name.includes('.cuentas-')), []);
  });

  it('skips unreadable files while looking for its leftovers', () => {
    const home = makeHome();
    writeExec(`${home}/.local/bin/solo-ejecutable`, '#!/bin/sh\n');
    chmodSync(`${home}/.local/bin/solo-ejecutable`, 0o111);

    assert.equal(generate(CONFIG, { home, realBins: BINS(home) }).removed.length, 0);
  });

  it('leaves a fresh home exactly as it was when it rejects the run', () => {
    const home = makeHome();
    writeFileSync(`${home}/.local/bin/claude-p`, '#!/bin/sh\necho mío\n');

    assert.throws(() => generate(CONFIG, { home, realBins: BINS(home) }), /no lo generó cuentas/);
    assert.deepEqual(readdirSync(home).toSorted(), ['.local']);
    assert.deepEqual(readdirSync(`${home}/.local`), ['bin']);
  });

  it('refuses a symlinked dir on the way to its lock', () => {
    const home = makeHome();
    mkdirSync(`${home}/fuera`);
    symlinkSync(`${home}/fuera`, `${home}/.local/share`);

    assert.throws(() => generate(CONFIG, { home, realBins: BINS(home) }), /\.local\/share es un enlace/);
    assert.deepEqual(readdirSync(`${home}/fuera`), []);
  });
});

describe('findRealBin', () => {
  it('skips shim dirs, legacy bin- dirs and generated files', () => {
    const home = makeHome();
    writeExec(`${home}/.local/share/cuentas/bin/claude-t/agy`, '#!/bin/sh\n');
    writeExec(`${home}/.local/bin-tribbu/agy`, '#!/bin/sh\n');
    writeExec(`${home}/gen/agy`, `#!/bin/sh\n# ${MARKER} (LUI-TSK-0143): atajo\n`);
    writeExec(`${home}/real/agy`, '#!/bin/sh\n');
    writeFileSync(`${home}/gen/claude`, 'no ejecutable');
    writeExec(`${home}/gen/gh`, '#!/bin/sh\n');
    chmodSync(`${home}/gen/gh`, 0o111);
    writeExec(`${home}/real/gh`, '#!/bin/sh\n');
    const path = [
      `${home}/.local/share/cuentas/bin/claude-t`, `${home}/.local/bin-tribbu`, `${home}/gen`, `${home}/real`,
    ].join(':');

    assert.equal(findRealBin('agy', { home, path }), `${home}/real/agy`);
    assert.equal(findRealBin('claude', { home, path }), undefined);
    assert.equal(findRealBin('gh', { home, path }), `${home}/real/gh`, 'skips an execute-only file');
  });
});
