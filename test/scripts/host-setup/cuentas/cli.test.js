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

  it('shows per launcher the account of each tool and whether it has a session', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-cli-'));
    mkdirSync(`${home}/.claude-t`);
    writeFileSync(`${home}/.claude-t/.credentials.json`, '{}');
    mkdirSync(`${home}/real`);
    writeFileSync(`${home}/real/gh`, '#!/bin/sh\n[ "$GH_CONFIG_DIR" = "$HOME/.gh-t" ] && [ "$6" = manu-t ] && [ -z "$GH_TOKEN" ]\n', { mode: 0o755 });
    writeFileSync(`${home}/c.conf`, 'cuenta claude t ~/.claude-t\ncuenta gh manu-t ~/.gh-t\nlanzador claude-t claude=t gh=manu-t\n');

    const result = spawnSync(process.execPath, [CLI, 'estado', '--config', `${home}/c.conf`], {
      env: { HOME: home, PATH: `${home}/real:/usr/bin:/bin`, GH_TOKEN: 'heredado' },
      encoding: 'utf8',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^claude-t\n {2}claude +t +sesión: sí\n {2}codex +\(nativa\) +sesión: no\n/);
    assert.match(result.stdout, / {2}gh +manu-t +sesión: sí\n/);
  });

  it('lets gh resolve its native dir, XDG_CONFIG_HOME included, for a launcher on native gh', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-cli-'));
    mkdirSync(`${home}/real`);
    writeFileSync(`${home}/real/gh`, '#!/bin/sh\n[ -z "${GH_CONFIG_DIR+x}" ] && [ "$XDG_CONFIG_HOME" = /xdg ] && [ $# = 4 ]\n', { mode: 0o755 });
    writeFileSync(`${home}/c.conf`, 'lanzador claude-n\n');

    const result = spawnSync(process.execPath, [CLI, 'estado', '--config', `${home}/c.conf`], {
      env: { HOME: home, PATH: `${home}/real:/usr/bin:/bin`, XDG_CONFIG_HOME: '/xdg', GH_CONFIG_DIR: '/otra' },
      encoding: 'utf8',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, / {2}gh +\(nativa\) +sesión: sí\n/);
  });

  it('runs the login of that tool in the dir of that account and exits with its status', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-cli-'));
    mkdirSync(`${home}/real`);
    writeFileSync(`${home}/real/codex`, '#!/bin/sh\necho "$CODEX_HOME $*"\nexit 3\n', { mode: 0o755 });
    writeFileSync(`${home}/c.conf`, 'cuenta codex t ~/.codex-t\n');

    const result = spawnSync(process.execPath, [CLI, 'login', 'codex', 't', '--config', `${home}/c.conf`], {
      env: { HOME: home, PATH: `${home}/real:/usr/bin:/bin`, CODEX_HOME: '/otra' },
      encoding: 'utf8',
    });

    assert.equal(result.status, 3, result.stderr);
    assert.equal(result.stdout, `${home}/.codex-t login\n`);
    assert.match(run(['login', 'codex'], home).stderr, /uso: cuentas/);
  });

  it('reports a bad config with its line and exits 1', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-cli-'));
    writeFileSync(`${home}/mala.conf`, 'lanzador claude\n');

    const result = run(['generar', '--config', `${home}/mala.conf`], home);

    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /^cuentas: .*línea 1/s);
  });
});
