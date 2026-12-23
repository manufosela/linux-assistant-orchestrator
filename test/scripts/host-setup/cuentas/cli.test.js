import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../../../../scripts/host-setup/cuentas/cuentas.js', import.meta.url));
const run = (args, home) => spawnSync(process.execPath, [CLI, ...args], {
  env: { HOME: home, PATH: process.env.PATH },
  encoding: 'utf8',
});

describe('cuentas CLI', () => {
  it('rejects any argument form other than none or --config <file>, without writing', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-cli-'));

    for (const args of [['generar', '--config=x'], ['generar', '--conifg', 'x'], ['generar', '--config'],
      ['generar', '--config', 'a', '--config', 'b'], ['otra']]) {
      const result = run(args, home);
      assert.notEqual(result.status, 0, args.join(' '));
      assert.match(result.stderr, /uso: cuentas generar/);
    }
    assert.deepEqual(readdirSync(home), []);
  });

  it('generates from the default config with the real binaries found on PATH', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-cli-'));
    mkdirSync(`${home}/real`, { mode: 0o755 });
    for (const name of ['claude', 'agy']) writeFileSync(`${home}/real/${name}`, '#!/bin/sh\n', { mode: 0o755 });
    mkdirSync(`${home}/.config/cuentas`, { recursive: true });
    writeFileSync(`${home}/.config/cuentas/cuentas.conf`, 'cuenta agy t ~/.agy-t\nlanzador claude-t agy=t\n');

    const result = spawnSync(process.execPath, [CLI, 'generar'], {
      env: { HOME: home, PATH: `${home}/real:/usr/bin:/bin` },
      encoding: 'utf8',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, new RegExp(`escrito ${home}/.local/bin/claude-t`));
    assert.match(readFileSync(`${home}/.local/bin/claude-t`, 'utf8'), new RegExp(`${home}/real/claude`));
  });

  it('reports a bad config with its line and exits 1', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-cli-'));
    writeFileSync(`${home}/mala.conf`, 'lanzador claude\n');

    const result = run(['generar', '--config', `${home}/mala.conf`], home);

    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /^cuentas: .*línea 1/s);
  });
});
