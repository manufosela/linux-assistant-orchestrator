/**
 * Builds the static cluster topology.
 *
 * The service layout (ports, paths, check kind) is fixed infrastructure and lives
 * here in code. Only the node IPs are configurable via env, so the physical
 * addresses can change without a code change.
 *
 * The node IP is deployment-specific and must be supplied (via the
 * `CLUSTER_N2_IP` env var, surfaced through config). No LAN address is
 * hardcoded so the repo is environment-agnostic. n3 and n4 were
 * decommissioned (LUI-TSK-0140): only n2 is left.
 *
 * `mutedNodes` silencia por completo uno o más nodos: sus targets no se
 * construyen, así que el watcher ni los sondea ni alerta de ellos. La
 * coincidencia es case/space-insensitive.
 *
 * @param {{ n2Ip: string, mutedNodes?: string[] }} ips
 * @returns {ClusterTarget[]}
 */
export function buildClusterTargets({ n2Ip, mutedNodes = [] } = {}) {
  if (!n2Ip) {
    throw new Error('buildClusterTargets requires n2Ip. Set CLUSTER_N2_IP (see DEPLOYMENT.md).');
  }

  const ipN2 = n2Ip;

  const muted = new Set(
    (mutedNodes ?? []).map((n) => String(n).trim().toLowerCase()).filter(Boolean),
  );

  const targets = [
    // LiteLLM's /health requires the API key (401 without it). /health/liveliness
    // is the unauthenticated liveness probe meant exactly for monitoring.
    { id: 'n2:litellm', node: 'n2', service: 'LiteLLM', host: ipN2, port: 8080, kind: 'http', path: '/health/liveliness' },
    { id: 'n2:ollama', node: 'n2', service: 'Ollama', host: ipN2, port: 11434, kind: 'http', path: '/api/tags' },
    { id: 'n2:webui', node: 'n2', service: 'Open WebUI', host: ipN2, port: 3000, kind: 'http', path: '/' },
  ];

  return muted.size ? targets.filter((t) => !muted.has(t.node)) : targets;
}

/**
 * @typedef {Object} ClusterTarget
 * @property {string} id - stable identifier, e.g. "n2:ollama"
 * @property {string} node - logical node name (n2)
 * @property {string} service - human-readable service name
 * @property {string} host - IP address
 * @property {number} port
 * @property {'http'|'tcp'} kind - probe strategy
 * @property {string} [path] - HTTP path expected to answer 200 (http kind only)
 */
