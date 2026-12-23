/**
 * Qué hay que ejecutar para iniciar sesión en una cuenta de una herramienta (LUI-TSK-0145): el
 * login de esa herramienta con la carpeta de esa cuenta y el mismo entorno limpio que pone el
 * lanzador, para que la sesión quede donde luego la buscará.
 */

import { TOOLS } from './config.js';
import { CLEARED_VARS, ENV_BY_TOOL } from './render.js';

const LOGIN_ARGS = {
  claude: ['auth', 'login'],
  codex: ['login'],
  // agy pide la sesión la primera vez que arranca: no tiene orden de login.
  agy: [],
  gh: ['auth', 'login', '--hostname', 'github.com'],
  // --update-adc deja también las credenciales de aplicación donde las busca el lanzador.
  gcloud: ['auth', 'login', '--update-adc'],
};

const cleanEnv = (env) => Object.fromEntries(Object.entries(env)
  .filter(([name]) => !CLEARED_VARS.includes(name) && !name.startsWith('CLOUDSDK_')));

const toolEnv = (tool, dir) => {
  if (dir === null) return {};
  if (tool === 'agy') return { HOME: dir, DBUS_SESSION_BUS_ADDRESS: 'disabled:' };
  return ENV_BY_TOOL[tool](dir);
};

export const loginCommand = (config, tool, account, { realBins, env }) => {
  if (!TOOLS.includes(tool)) throw new Error(`la herramienta «${tool}» no existe (son: ${TOOLS.join(', ')})`);
  const declared = Object.hasOwn(config.accounts[tool], account) ? config.accounts[tool][account] : undefined;
  if (declared === undefined) throw new Error(`no hay ninguna cuenta «${account}» de ${tool} en cuentas.conf`);
  const file = realBins[tool];
  if (file === undefined) throw new Error(`no encuentro ${tool} en el PATH`);
  return {
    file,
    args: LOGIN_ARGS[tool],
    env: { ...cleanEnv(env), ...toolEnv(tool, declared.dir) },
    // agy con HOME propio necesita que la carpeta exista antes de arrancar.
    dir: tool === 'agy' ? declared.dir : null,
  };
};
