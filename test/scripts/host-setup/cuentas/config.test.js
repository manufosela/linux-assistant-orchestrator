import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ConfigError, parseConfig } from '../../../../scripts/host-setup/cuentas/config.js';

const HOME = '/home/user';
const parse = (text) => parseConfig(text, { home: HOME });
const errorsOf = (text) => {
  try {
    parse(text);
  } catch (error) {
    assert.ok(error instanceof ConfigError);
    return error.errors;
  }
  assert.fail('se esperaba un ConfigError');
};

const VALID = `
# cuentas
cuenta claude personal default
cuenta claude tribbu   ~/.claude-tribbu
cuenta codex  tribbu   /home/user/.codex-tribbu   # absoluta
cuenta agy    tribbu   ~/.agy-tribbu

lanzador claude-tribbu claude=tribbu codex=tribbu agy=tribbu
lanzador claude-personal claude=personal
`;

describe('parseConfig', () => {
  it('resolves each launcher to the dir of every account it uses', () => {
    const { launchers } = parse(VALID);

    assert.deepEqual(launchers, [
      {
        name: 'claude-tribbu',
        uses: {
          claude: { account: 'tribbu', dir: '/home/user/.claude-tribbu' },
          codex: { account: 'tribbu', dir: '/home/user/.codex-tribbu' },
          agy: { account: 'tribbu', dir: '/home/user/.agy-tribbu' },
        },
      },
      { name: 'claude-personal', uses: { claude: { account: 'personal', dir: null } } },
    ]);
  });

  it('keeps the declared accounts by tool, with null for the native dir', () => {
    const { accounts } = parse(VALID);

    assert.deepEqual(accounts.claude, { personal: { dir: null }, tribbu: { dir: '/home/user/.claude-tribbu' } });
    assert.deepEqual(accounts.gh, {});
  });

  it('reports every error with its line number', () => {
    const errors = errorsOf([
      'cuenta claude a ~/.a',
      'cuenta vim x ~/.x',
      'cuenta codex b relativa',
      'cuenta claude a ~/.otra',
      'cuenta agy',
      'lanzador claude-x claude=a codex=nadie',
      'lanzador claude-x claude=a',
      'perfil foo',
    ].join('\n'));

    assert.deepEqual(errors, [
      'línea 2: herramienta desconocida «vim» (valen: claude, codex, agy, gh, gcloud)',
      'línea 3: la carpeta «relativa» debe ser absoluta, empezar por ~/ o ser «default»',
      'línea 4: la cuenta claude «a» ya está declarada',
      'línea 5: «cuenta» lleva herramienta, nombre y carpeta',
      'línea 6: la cuenta codex «nadie» no está declarada (declárala antes con una línea «cuenta»)',
      'línea 8: directiva desconocida «perfil» (valen: cuenta, lanzador)',
    ]);
  });

  it('rejects duplicate launchers, repeated tools and malformed assignments', () => {
    const errors = errorsOf([
      'cuenta claude a ~/.a',
      'lanzador claude-x claude=a',
      'lanzador claude-x claude=a',
      'lanzador claude-y claude=a claude=a',
      'lanzador claude-z claude',
      'lanzador claude-w claude=a=b',
    ].join('\n'));

    assert.deepEqual(errors, [
      'línea 3: el lanzador «claude-x» ya está declarado',
      'línea 4: claude aparece dos veces en el lanzador',
      'línea 5: «claude» debe ser herramienta=cuenta',
      'línea 6: «claude=a=b» debe ser herramienta=cuenta',
    ]);
  });

  it('rejects the real binary name and invalid names', () => {
    const errors = errorsOf(['lanzador claude', 'lanzador Claude-X', 'lanzador', 'cuenta gh ../x ~/.x'].join('\n'));

    assert.deepEqual(errors, [
      'línea 1: «claude» es el binario real; usa otro nombre (p. ej. claude-personal)',
      'línea 2: nombre de lanzador no válido «Claude-X»',
      'línea 3: «lanzador» lleva un nombre',
      'línea 4: nombre de cuenta no válido «../x»',
    ]);
  });

  it('treats inherited object keys as unknown directives', () => {
    assert.deepEqual(errorsOf('toString x\n__proto__ y'), [
      'línea 1: directiva desconocida «toString» (valen: cuenta, lanzador)',
      'línea 2: directiva desconocida «__proto__» (valen: cuenta, lanzador)',
    ]);
  });

  it('accepts a launcher without accounts: every tool uses its native dir', () => {
    assert.deepEqual(parse('lanzador claude-limpio').launchers, [{ name: 'claude-limpio', uses: {} }]);
  });

  it('requires an absolute home', () => {
    assert.throws(() => parseConfig('', { home: 'relativo' }), TypeError);
  });

  it('accepts the example shipped next to the code', () => {
    const example = readFileSync(new URL('../../../../scripts/host-setup/cuentas/cuentas.example.conf', import.meta.url), 'utf8');

    assert.deepEqual(parse(example).launchers.map(({ name }) => name), ['claude-empresa', 'claude-empresa2', 'claude-casa']);
  });
});
