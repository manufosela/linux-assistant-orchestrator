#!/usr/bin/env node
/**
 * cuentas (LUI-TSK-0143): aplica ~/.config/cuentas/cuentas.conf.
 *
 *   cuentas generar [--config <fichero>]   crea o rehace los lanzadores claude-X y sus atajos
 *   cuentas estado  [--config <fichero>]   qué cuenta usa cada lanzador y si tiene sesión
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { parseConfig } from './config.js';
import { findRealBin, generate } from './generate.js';
import { formatStatus, statusRows } from './status.js';

const home = homedir();
const USAGE = 'uso: cuentas generar|estado [--config <fichero>]';

// Solo dos formas: sin argumentos o «--config <fichero>». Cualquier otra cosa se rechaza, para no
// aplicar sin querer la configuración por defecto.
const configPath = (args) => {
  if (args.length === 0) return `${home}/.config/cuentas/cuentas.conf`;
  if (args.length === 2 && args[0] === '--config' && args[1] !== '') return args[1];
  throw new Error(USAGE);
};

const generar = (args) => {
  const path = process.env.PATH ?? '';
  const realBins = Object.fromEntries(['claude', 'agy', 'gh'].map((name) => [name, findRealBin(name, { home, path })]));
  const { written, removed } = generate(readFileSync(configPath(args), 'utf8'), { home, realBins });
  written.forEach((file) => console.log(`escrito ${file}`));
  removed.forEach((file) => console.log(`borrado ${file} (ya no está en la configuración)`));
};

// gh dice si su llavero tiene token para ese usuario sin enseñarlo; sin tokens heredados del entorno.
const ghHasToken = (realGh, dir, account) => {
  // Sin carpeta, la nativa: la que gh resuelva (XDG_CONFIG_HOME incluido), como en el lanzador.
  const env = { ...process.env };
  ['GH_CONFIG_DIR', 'GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN', 'GH_HOST']
    .forEach((name) => delete env[name]);
  if (dir !== null) env.GH_CONFIG_DIR = dir;
  const user = account === null ? [] : ['--user', account];
  return spawnSync(realGh, ['auth', 'token', '--hostname', 'github.com', ...user], { env, stdio: 'ignore' }).status === 0;
};

const estado = (args) => {
  const config = parseConfig(readFileSync(configPath(args), 'utf8'), { home });
  const realGh = findRealBin('gh', { home, path: process.env.PATH ?? '' });
  const probes = {
    home,
    exists: existsSync,
    ghHasToken: (dir, account) => realGh !== undefined && ghHasToken(realGh, dir, account),
  };
  console.log(formatStatus(statusRows(config, probes)));
};

const COMMANDS = new Map([['generar', generar], ['estado', estado]]);

const [command, ...args] = process.argv.slice(2);
const run = COMMANDS.get(command);
if (run === undefined) {
  console.error(USAGE);
  process.exit(2);
}
try {
  run(args);
} catch (error) {
  console.error(`cuentas: ${error.message}`);
  process.exit(1);
}
