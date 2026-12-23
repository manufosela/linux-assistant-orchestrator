/**
 * Qué cuenta usa cada lanzador en cada herramienta y si tiene sesión (LUI-TSK-0145).
 *
 * La sesión se mira donde la guarda cada herramienta, sin abrir nada: un fichero de credenciales en
 * la carpeta de la cuenta, y para gh si su llavero tiene token para ese usuario. agy en su cuenta
 * nativa guarda la sesión en el llavero del sistema, y eso no se puede mirar sin abrirlo.
 */

import { TOOLS } from './config.js';

const NATIVE = '(nativa)';
// Las nativas con las variables que el lanzador quita: claude, codex y gcloud no miran XDG_CONFIG_HOME
// (gcloud solo CLOUDSDK_CONFIG). gh sí, así que su carpeta nativa la resuelve el propio gh.
const NATIVE_DIRS = { claude: '.claude', codex: '.codex', gcloud: '.config/gcloud' };
const SESSION_FILES = {
  claude: '.credentials.json',
  codex: 'auth.json',
  agy: '.gemini/antigravity-cli/antigravity-oauth-token',
  gcloud: 'credentials.db',
};
const yesNo = (value) => (value ? 'sí' : 'no');

const sessionOf = (tool, use, { home, exists, ghHasToken }) => {
  if (tool === 'agy' && use.dir === null) return 'no se sabe (llavero del sistema)';
  // En su carpeta nativa no hay atajo y gh usa su usuario activo: no hay usuario que pedir.
  if (tool === 'gh') return yesNo(use.dir === null ? ghHasToken(null, null) : ghHasToken(use.dir, use.account));
  const dir = use.dir ?? `${home}/${NATIVE_DIRS[tool]}`;
  return yesNo(exists(`${dir}/${SESSION_FILES[tool]}`));
};

export const statusRows = (config, probes) => config.launchers.flatMap(({ name, uses }) => TOOLS.map((tool) => {
  const use = uses[tool] ?? { account: NATIVE, dir: null };
  return { launcher: name, tool, account: use.account, session: sessionOf(tool, use, probes) };
}));

export const formatStatus = (rows) => {
  const toolWidth = Math.max(...rows.map(({ tool }) => tool.length));
  const accountWidth = Math.max(...rows.map(({ account }) => account.length));
  const groups = Map.groupBy(rows, ({ launcher }) => launcher);
  return [...groups].flatMap(([launcher, group]) => [
    launcher,
    ...group.map(({ tool, account, session }) => `  ${tool.padEnd(toolWidth)}  ${account.padEnd(accountWidth)}  sesión: ${session}`),
  ]).join('\n');
};
