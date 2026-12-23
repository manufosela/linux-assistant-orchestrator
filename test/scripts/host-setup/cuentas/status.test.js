import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig } from '../../../../scripts/host-setup/cuentas/config.js';
import { formatStatus, statusRows } from '../../../../scripts/host-setup/cuentas/status.js';

const HOME = '/casa';
const CONFIG = [
  'cuenta claude t ~/.claude-t',
  'cuenta codex t ~/.codex-t',
  'cuenta agy t ~/.agy-t',
  'cuenta agy p default',
  'cuenta gh manu-t ~/.gh-t',
  'cuenta gcloud t ~/.gcloud-t',
  'lanzador claude-t claude=t codex=t agy=t gh=manu-t gcloud=t',
  'cuenta gh manu default',
  'lanzador claude-p agy=p',
  'lanzador claude-n gh=manu',
].join('\n');

const probes = (files, ghTokens = new Set()) => ({
  exists: (path) => files.has(path),
  ghHasToken: (dir, account) => ghTokens.has(`${dir}|${account}`),
});

describe('statusRows', () => {
  it('says per launcher and tool which account it uses and whether it has a session', () => {
    const config = parseConfig(CONFIG, { home: HOME });
    const files = new Set([`${HOME}/.claude-t/.credentials.json`, `${HOME}/.agy-t/.gemini/antigravity-cli/antigravity-oauth-token`]);

    const rows = statusRows(config, { home: HOME, ...probes(files, new Set([`${HOME}/.gh-t|manu-t`])) });

    assert.deepEqual(rows.filter(({ launcher }) => launcher === 'claude-t'), [
      { launcher: 'claude-t', tool: 'claude', account: 't', session: 'sí' },
      { launcher: 'claude-t', tool: 'codex', account: 't', session: 'no' },
      { launcher: 'claude-t', tool: 'agy', account: 't', session: 'sí' },
      { launcher: 'claude-t', tool: 'gh', account: 'manu-t', session: 'sí' },
      { launcher: 'claude-t', tool: 'gcloud', account: 't', session: 'no' },
    ]);
  });

  it('checks the native dirs for tools on their native account, and cannot tell for native agy', () => {
    const config = parseConfig(CONFIG, { home: HOME });
    const files = new Set([`${HOME}/.claude/.credentials.json`, `${HOME}/.config/gcloud/credentials.db`]);

    const rows = statusRows(config, { home: HOME, ...probes(files, new Set(['null|null'])) });

    assert.deepEqual(rows.filter(({ launcher }) => launcher === 'claude-p'), [
      { launcher: 'claude-p', tool: 'claude', account: '(nativa)', session: 'sí' },
      { launcher: 'claude-p', tool: 'codex', account: '(nativa)', session: 'no' },
      { launcher: 'claude-p', tool: 'agy', account: 'p', session: 'no se sabe (llavero del sistema)' },
      { launcher: 'claude-p', tool: 'gh', account: '(nativa)', session: 'sí' },
      { launcher: 'claude-p', tool: 'gcloud', account: '(nativa)', session: 'sí' },
    ]);
    // Una cuenta de gh con carpeta nativa no tiene atajo: cuenta el usuario activo, no el nombre.
    assert.deepEqual(rows.find(({ launcher, tool }) => launcher === 'claude-n' && tool === 'gh'),
      { launcher: 'claude-n', tool: 'gh', account: 'manu', session: 'sí' });
  });
});

describe('formatStatus', () => {
  it('groups the rows by launcher in aligned columns', () => {
    const text = formatStatus([
      { launcher: 'claude-t', tool: 'claude', account: 't', session: 'sí' },
      { launcher: 'claude-t', tool: 'gcloud', account: 'tribbu', session: 'no' },
      { launcher: 'claude-p', tool: 'claude', account: '(nativa)', session: 'sí' },
    ]);

    assert.equal(text, [
      'claude-t',
      '  claude  t         sesión: sí',
      '  gcloud  tribbu    sesión: no',
      'claude-p',
      '  claude  (nativa)  sesión: sí',
    ].join('\n'));
  });
});
