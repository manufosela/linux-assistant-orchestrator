import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseConfig } from '../../../../scripts/host-setup/cuentas/config.js';
import { MARKER, renderFiles } from '../../../../scripts/host-setup/cuentas/render.js';

const CONFIG = `
cuenta claude tribbu ~/.claude-tribbu
cuenta codex  tribbu ~/.codex-tribbu
cuenta agy    tribbu ~/.agy-tribbu
cuenta gh     manufosela-tribbu ~/.config/gh-tribbu
cuenta gcloud tribbu ~/.config/gcloud-tribbu
cuenta codex  personal default
lanzador claude-tribbu claude=tribbu codex=tribbu agy=tribbu gh=manufosela-tribbu gcloud=tribbu
lanzador claude-personal codex=personal
`;

const render = (home) => renderFiles(parseConfig(CONFIG, { home }), {
  home,
  realBins: { claude: `${home}/real/claude`, agy: `${home}/real/agy`, gh: `${home}/real/gh` },
});

describe('renderFiles', () => {
  it('writes one executable launcher per launcher, plus agy and gh shims only where needed', () => {
    const files = render('/home/u');

    assert.deepEqual(files.map(({ path, mode }) => [path, mode]), [
      ['/home/u/.local/bin/claude-tribbu', 0o755],
      ['/home/u/.local/share/cuentas/bin/claude-tribbu/agy', 0o755],
      ['/home/u/.local/share/cuentas/bin/claude-tribbu/gh', 0o755],
      ['/home/u/.local/bin/claude-personal', 0o755],
    ]);
    files.forEach(({ content }) => assert.ok(content.includes(MARKER)));
  });

  it('runs each tool with its account and without the env of other profiles', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-'));
    mkdirSync(`${home}/real`);
    const probe = '#!/bin/sh\necho "$(basename "$0") HOME=$HOME DBUS=$DBUS_SESSION_BUS_ADDRESS ARGS=$*"\nenv | sort\n';
    ['claude', 'agy'].forEach((bin) => {
      writeFileSync(`${home}/real/${bin}`, probe);
      chmodSync(`${home}/real/${bin}`, 0o755);
    });
    writeFileSync(`${home}/real/gh`, '#!/bin/sh\n[ "$1" = auth ] && { echo "token-de-$6-en-$4"; exit 0; }\nenv | sort\n');
    chmodSync(`${home}/real/gh`, 0o755);
    render(home).forEach(({ path, content, mode }) => {
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, content, { mode });
    });
    const leaked = {
      PATH: `${home}/.local/share/cuentas/bin/otro:${home}/.local/bin-tribbu:/usr/bin:/bin`,
      HOME: home,
      CODEX_HOME: '/otro/codex',
      GH_TOKEN: 'token-ajeno',
      GITHUB_TOKEN: 'token-ajeno',
      GH_ENTERPRISE_TOKEN: 'token-ajeno',
      GITHUB_ENTERPRISE_TOKEN: 'token-ajeno',
      GH_HOST: 'otro.example',
      ANTHROPIC_API_KEY: 'ajeno',
      ANTHROPIC_AUTH_TOKEN: 'ajeno',
      CLAUDE_CODE_OAUTH_TOKEN: 'ajeno',
      OPENAI_API_KEY: 'ajeno',
      CODEX_API_KEY: 'ajeno',
      GEMINI_API_KEY: 'ajeno',
      GOOGLE_API_KEY: 'ajeno',
      CLOUDSDK_AUTH_ACCESS_TOKEN: 'ajeno',
      CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE: 'ajeno',
      CLOUDSDK_CORE_ACCOUNT: 'ajeno',
      CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT: 'ajeno',
      CLOUDSDK_CONFIG: '/otro/gcloud',
      CLAUDE_CONFIG_DIR: '/otro/claude',
    };

    const tribbu = execFileSync(`${home}/.local/bin/claude-tribbu`, ['--continue'], { env: leaked }).toString();
    assert.match(tribbu, /^claude HOME=.* ARGS=--continue$/m);
    assert.match(tribbu, new RegExp(`^CLAUDE_CONFIG_DIR=${home}/.claude-tribbu$`, 'm'));
    assert.match(tribbu, new RegExp(`^CODEX_HOME=${home}/.codex-tribbu$`, 'm'));
    assert.match(tribbu, new RegExp(`^GH_CONFIG_DIR=${home}/.config/gh-tribbu$`, 'm'));
    assert.match(tribbu, new RegExp(`^CLOUDSDK_CONFIG=${home}/.config/gcloud-tribbu$`, 'm'));
    assert.match(tribbu, /^CUENTAS_LANZADOR=claude-tribbu$/m);
    assert.match(tribbu, new RegExp(`^PATH=${home}/.local/share/cuentas/bin/claude-tribbu:/usr/bin:/bin$`, 'm'));
    assert.doesNotMatch(tribbu, /GH_TOKEN|GITHUB_TOKEN|ENTERPRISE|GH_HOST|otro|ajeno/);

    const shimEnv = { PATH: `${home}/.local/share/cuentas/bin/claude-tribbu:/usr/bin:/bin`, HOME: home };
    const agy = execFileSync('agy', ['usage'], { env: shimEnv }).toString();
    assert.match(agy, new RegExp(`^agy HOME=${home}/.agy-tribbu DBUS=disabled: ARGS=usage$`, 'm'));
    const ghEnv = { ...shimEnv, GH_ENTERPRISE_TOKEN: 'ajeno', GITHUB_TOKEN: 'ajeno', GH_HOST: 'otro.example' };
    const gh = execFileSync('gh', ['pr', 'list'], { env: ghEnv }).toString();
    assert.match(gh, /^GH_TOKEN=token-de-manufosela-tribbu-en-github\.com$/m);
    assert.doesNotMatch(gh, /ajeno|GH_HOST/);

    const personal = execFileSync(`${home}/.local/bin/claude-personal`, [], { env: leaked }).toString();
    assert.doesNotMatch(personal, /CODEX_HOME|CLAUDE_CONFIG_DIR|GH_TOKEN/);
    assert.match(personal, /^PATH=\/usr\/bin:\/bin$/m);
  });

  it('leaves no empty PATH entry when nothing of the inherited PATH survives', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-'));
    const config = parseConfig('cuenta agy t ~/.agy-t\nlanzador claude-t agy=t', { home });
    const [launcher] = renderFiles(config, { home, realBins: { claude: '/usr/bin/env', agy: '/bin/true' } });
    writeFileSync(`${home}/claude-t`, launcher.content, { mode: 0o755 });

    const result = spawnSync('/bin/sh', [`${home}/claude-t`], {
      env: { PATH: `${home}/.local/share/cuentas/bin/otro::${home}/.local/bin-x` },
      encoding: 'utf8',
    });
    assert.equal(result.stderr, '');
    assert.match(result.stdout, new RegExp(`^PATH=${home}/.local/share/cuentas/bin/claude-t$`, 'm'));
  });

  it('drops empty PATH entries anywhere', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-'));
    const [launcher] = renderFiles(parseConfig('lanzador claude-p', { home }), { home, realBins: { claude: '/usr/bin/env' } });
    writeFileSync(`${home}/claude-p`, launcher.content, { mode: 0o755 });

    const output = execFileSync('/bin/sh', [`${home}/claude-p`], { env: { PATH: ':/usr/bin::/bin:' } }).toString();
    assert.match(output, /^PATH=\/usr\/bin:\/bin$/m);
  });

  it('refuses to start with an empty PATH', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-'));
    const [launcher] = renderFiles(parseConfig('lanzador claude-p', { home }), { home, realBins: { claude: '/usr/bin/env' } });
    writeFileSync(`${home}/claude-p`, launcher.content, { mode: 0o755 });

    const result = spawnSync('/bin/sh', [`${home}/claude-p`], {
      env: { PATH: `${home}/.local/bin-tribbu` },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /claude-p: no queda nada en el PATH/);
  });

  it('never runs agy when its HOME cannot be prepared', () => {
    const home = mkdtempSync(join(tmpdir(), 'cuentas-'));
    writeFileSync(`${home}/fichero`, '');
    const config = parseConfig('cuenta agy t ~/fichero/agy\nlanzador claude-t agy=t', { home });
    const shim = renderFiles(config, { home, realBins: { claude: '/bin/true', agy: '/bin/echo' } })
      .find(({ path }) => path.endsWith('/agy'));
    writeFileSync(`${home}/agy`, shim.content, { mode: 0o755 });

    const result = spawnSync(`${home}/agy`, ['ejecutado'], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(result.stdout, /ejecutado/);
  });

  it('quotes paths so a quote in a dir cannot break out of the launcher', () => {
    const config = parseConfig("cuenta codex x /tmp/a'b\nlanzador claude-x codex=x", { home: '/h' });
    const [launcher] = renderFiles(config, { home: '/h', realBins: { claude: '/h/claude' } });

    assert.ok(launcher.content.includes(`export CODEX_HOME='/tmp/a'\\''b'`));
  });

  it('needs the real binaries the launchers call', () => {
    const config = parseConfig(CONFIG, { home: '/h' });

    assert.throws(() => renderFiles(config, { home: '/h', realBins: { claude: '/h/claude' } }), /agy/);
  });
});
