#!/usr/bin/env node
/**
 * cuentas (LUI-TSK-0143): aplica ~/.config/cuentas/cuentas.conf.
 *
 *   cuentas generar [--config <fichero>]   crea o rehace los lanzadores claude-X y sus atajos
 */

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { findRealBin, generate } from './generate.js';

const home = homedir();
const USAGE = 'uso: cuentas generar [--config <fichero>]';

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

const COMMANDS = new Map([['generar', generar]]);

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
