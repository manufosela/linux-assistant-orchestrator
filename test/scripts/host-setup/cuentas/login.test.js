import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig } from '../../../../scripts/host-setup/cuentas/config.js';
import { loginCommand } from '../../../../scripts/host-setup/cuentas/login.js';

const HOME = '/casa';
const CONFIG = parseConfig([
  'cuenta claude t ~/.claude-t',
  'cuenta codex t ~/.codex-t',
  'cuenta agy t ~/.agy-t',
  'cuenta gh manu-t ~/.gh-t',
  'cuenta gcloud t ~/.gcloud-t',
  'cuenta codex p default',
].join('\n'), { home: HOME });
const BINS = { claude: '/r/claude', codex: '/r/codex', agy: '/r/agy', gh: '/r/gh', gcloud: '/r/gcloud' };
const LEAKED = {
  PATH: '/usr/bin', CLAUDE_CONFIG_DIR: '/otra', CODEX_HOME: '/otra', GH_CONFIG_DIR: '/otra', GH_TOKEN: 'x',
  OPENAI_API_KEY: 'x', CLOUDSDK_CORE_ACCOUNT: 'otro', GOOGLE_APPLICATION_CREDENTIALS: '/otra', CUENTAS_LANZADOR: 'claude-x',
};
const login = (tool, account) => loginCommand(CONFIG, tool, account, { home: HOME, realBins: BINS, env: LEAKED });

describe('loginCommand', () => {
  it('opens each tool login in the dir of that account', () => {
    assert.deepEqual([login('claude', 't'), login('codex', 't'), login('gh', 'manu-t'), login('gcloud', 't')]
      .map(({ file, args }) => [file, ...args]), [
      ['/r/claude', 'auth', 'login'],
      ['/r/codex', 'login'],
      ['/r/gh', 'auth', 'login', '--hostname', 'github.com'],
      ['/r/gcloud', 'auth', 'login', '--update-adc'],
    ]);
    assert.equal(login('claude', 't').env.CLAUDE_CONFIG_DIR, `${HOME}/.claude-t`);
    assert.equal(login('codex', 't').env.CODEX_HOME, `${HOME}/.codex-t`);
    assert.equal(login('gh', 'manu-t').env.GH_CONFIG_DIR, `${HOME}/.gh-t`);
    assert.equal(login('gcloud', 't').env.CLOUDSDK_CONFIG, `${HOME}/.gcloud-t`);
  });

  it('runs agy with that account as its HOME and without the system keyring', () => {
    const { file, args, env, dir } = login('agy', 't');

    assert.deepEqual([file, args, env.HOME, env.DBUS_SESSION_BUS_ADDRESS, dir], ['/r/agy', [], `${HOME}/.agy-t`, 'disabled:', `${HOME}/.agy-t`]);
  });

  it('never passes another profile account or credential through', () => {
    const { env } = login('gh', 'manu-t');

    for (const name of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'GH_TOKEN', 'OPENAI_API_KEY', 'CLOUDSDK_CORE_ACCOUNT', 'GOOGLE_APPLICATION_CREDENTIALS', 'CUENTAS_LANZADOR']) {
      assert.equal(Object.hasOwn(env, name), false, name);
    }
    assert.equal(env.PATH, '/usr/bin');
    assert.equal(Object.hasOwn(login('codex', 'p').env, 'CODEX_HOME'), false, 'native account: no variable');
  });

  it('refuses an account or tool that is not declared, and a missing binary', () => {
    assert.throws(() => login('codex', 'nadie'), /no hay ninguna cuenta «nadie» de codex/);
    assert.throws(() => login('codex', 'toString'), /no hay ninguna cuenta «toString» de codex/);
    assert.throws(() => login('vim', 't'), /herramienta «vim» no existe/);
    assert.throws(() => loginCommand(CONFIG, 'codex', 't', { home: HOME, realBins: {}, env: {} }), /no encuentro codex/);
  });
});
