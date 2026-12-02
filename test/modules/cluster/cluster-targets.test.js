import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { buildClusterTargets } from '../../../src/modules/cluster/cluster-targets.js';

describe('buildClusterTargets', () => {
  it('exige la IP de n2 (no hay LAN hardcodeada)', () => {
    assert.throws(() => buildClusterTargets(), /requires n2Ip/);
  });

  it('construye solo los 3 targets de n2 (n3 y n4 dados de baja)', () => {
    const targets = buildClusterTargets({ n2Ip: '10.0.0.1' });
    assert.deepEqual(targets.map((t) => t.id), ['n2:litellm', 'n2:ollama', 'n2:webui']);

    const litellm = targets.find((t) => t.id === 'n2:litellm');
    assert.equal(litellm.host, '10.0.0.1');
    assert.equal(litellm.path, '/health/liveliness');

    // Ninguna IP del autor (192.168.1.x) debe filtrarse por defecto.
    assert.ok(targets.every((t) => !t.host.startsWith('192.168.1.')));
  });

  it('ignora IPs de n3 y n4 que sigan en un .env antiguo', () => {
    const targets = buildClusterTargets({ n2Ip: '10.0.0.1', n3Ip: '10.0.0.2', n4Ip: '10.0.0.3' });
    assert.ok(targets.every((t) => t.node === 'n2'));
  });

  it('mutedNodes es case/space-insensitive (" N2 " silencia n2)', () => {
    assert.deepEqual(buildClusterTargets({ n2Ip: '10.0.0.1', mutedNodes: [' N2 '] }), []);
  });

  it('mutedNodes con nodos que ya no existen no altera nada', () => {
    const targets = buildClusterTargets({ n2Ip: '10.0.0.1', mutedNodes: ['n4', 'n3'] });
    assert.equal(targets.length, 3);
  });
});
