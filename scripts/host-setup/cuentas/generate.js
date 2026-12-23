/**
 * Escribe los lanzadores y atajos de cuentas.conf (LUI-TSK-0143). Comprueba todo antes de escribir:
 * si la configuración no vale o algún destino es un fichero que no generó cuentas, no escribe nada.
 */

import {
  accessSync, chmodSync, closeSync, constants, lstatSync, mkdirSync, openSync, readdirSync, readSync, renameSync,
  rmdirSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, dirname } from 'node:path';
import { parseConfig } from './config.js';
import { MARKER, renderFiles, shimRoot } from './render.js';

const HEAD_BYTES = 512;

// Solo la cabecera: los binarios reales pueden pesar cientos de MB. Sin bloquear (una tubería con
// nombre no deja el cerrojo cogido) y, salvo al buscar binarios reales, sin seguir enlaces.
const readHead = (path, { follow = false } = {}) => {
  const flags = constants.O_RDONLY | constants.O_NONBLOCK | (follow ? 0 : constants.O_NOFOLLOW);
  const fd = openSync(path, flags);
  try {
    const buffer = Buffer.alloc(HEAD_BYTES);
    return buffer.subarray(0, readSync(fd, buffer, 0, HEAD_BYTES, 0)).toString('latin1');
  } finally {
    closeSync(fd);
  }
};

const isExecutableFile = (path) => {
  try {
    // También legible: sin leer la cabecera no se sabe si es uno de los nuestros, y se salta.
    accessSync(path, constants.X_OK | constants.R_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

// Nuestro solo si empieza exactamente como empieza lo que escribe render.js, no si cita la marca.
const GENERATED_HEADER = `#!/bin/sh\n# ${MARKER} (`;
const isGenerated = (path, options) => readHead(path, options).startsWith(GENERATED_HEADER);

export const findRealBin = (name, { home, path }) => path.split(':')
  .filter((dir) => dir.startsWith('/'))
  .filter((dir) => !`${dir}/`.startsWith(`${shimRoot(home)}/`) && !dir.startsWith(`${home}/.local/bin-`))
  .map((dir) => `${dir}/${name}`)
  .find((candidate) => isExecutableFile(candidate) && !isGenerated(candidate, { follow: true }));

const lstatOrNull = (path) => {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

// Un enlace nunca es nuestro: escribir a través de él tocaría su destino.
const isForeign = (path) => {
  const stat = lstatOrNull(path);
  return stat !== null && (!stat.isFile() || !isGenerated(path));
};

// Una carpeta se lista solo después de comprobar que ni ella ni las de encima puede cambiarlas otro.
const listDir = (dir, home) => {
  if (lstatOrNull(dir) === null) return [];
  const unsafe = symlinkedAncestor(`${dir}/.`, home);
  if (unsafe !== null) throw new UnsafeDirError(unsafe);
  return readdirSync(dir).map((name) => `${dir}/${name}`);
};

// Se escribe aparte con un nombre único y se renombra encima: rename sustituye la entrada, no
// sigue enlaces. Si algo falla, el temporal no se queda.
const writeAtomic = ({ path, content, mode }) => {
  mkdirSync(dirname(path), { recursive: true, mode: 0o755 });
  const temporary = `${path}.cuentas-${randomUUID()}`;
  try {
    writeFileSync(temporary, content, { mode, flag: 'wx' });
    chmodSync(temporary, mode);
    renameSync(temporary, path);
  } finally {
    if (lstatOrNull(temporary) !== null) unlinkSync(temporary);
  }
};

// Para buscar restos: un fichero que no se puede leer no se sabe de quién es, así que no es nuestro.
const isOwnFile = (path) => {
  if (lstatOrNull(path)?.isFile() !== true) return false;
  try {
    return isGenerated(path);
  } catch (error) {
    if (error.code === 'EACCES') return false;
    throw error;
  }
};

// Ninguna carpeta entre home y el destino puede ser un enlace (se escribiría o borraría fuera) ni
// poder cambiarla otro usuario (podría cambiarla entre la comprobación y la escritura).
// Tampoco escritura de grupo: no hay forma fiable de saber que el grupo es solo del usuario.
const GROUP_OR_OTHER_WRITE = 0o022;
const isUnsafeDir = (stat) => !stat.isDirectory() || stat.uid !== process.getuid()
  || (stat.mode & GROUP_OR_OTHER_WRITE) !== 0;
// Por encima de home basta lo que exige OpenSSH (safe_path): de root o del usuario, y sin escritura
// ajena salvo con el bit sticky (/tmp), que impide a otro renombrar lo que no es suyo.
const STICKY = 0o1000;
const isUnsafeParent = (stat) => !stat.isDirectory() || ![0, process.getuid()].includes(stat.uid)
  || ((stat.mode & GROUP_OR_OTHER_WRITE) !== 0 && (stat.mode & STICKY) === 0);
const unsafeAboveHome = (home) => {
  for (let dir = dirname(home); ; dir = dirname(dir)) {
    if (isUnsafeParent(lstatSync(dir))) return dir;
    if (dir === '/') return null;
  }
};
// Home incluida: si otro usuario pudiera cambiarla, podría sustituir .local tras la comprobación.
const symlinkedAncestor = (path, home) => {
  if (isUnsafeDir(lstatSync(home))) return home;
  const above = unsafeAboveHome(home);
  if (above !== null) return above;
  let current = home;
  for (const part of dirname(path).slice(home.length + 1).split('/')) {
    current = `${current}/${part}`;
    const stat = lstatOrNull(current);
    if (stat === null) return null;
    if (isUnsafeDir(stat)) return current;
  }
  return null;
};

class UnsafeDirError extends Error {
  constructor(dirs) {
    super(`no escribo nada: ${[dirs].flat().join(', ')} es un enlace, no es una carpeta o la puede cambiar otro usuario`);
    this.name = 'UnsafeDirError';
  }
}

// Lo que generó cuentas y ya no se usa. En la carpeta de atajos de un lanzador vivo todo es de
// cuentas (lo que haya iría delante en su PATH); en la de un lanzador quitado, solo lo marcado.
const findStale = (config, home, wanted) => {
  const live = new Set(config.launchers.map(({ name }) => name));
  const list = (dir) => listDir(dir, home);
  const launchers = list(`${home}/.local/bin`).filter((path) => !wanted.has(path) && isOwnFile(path));
  const shimDirs = list(shimRoot(home)).filter((dir) => lstatOrNull(dir).isDirectory());
  const liveShims = shimDirs.filter((dir) => live.has(basename(dir)))
    .flatMap(list).filter((path) => !wanted.has(path));
  const deadShims = shimDirs.filter((dir) => !live.has(basename(dir))).flatMap(list).filter(isOwnFile);
  // Las carpetas se dejan: vacías no hacen nada y no hay forma segura de saber que son nuestras.
  return { files: [...launchers, ...liveShims, ...deadShims], mustBeOwn: liveShims };
};

// Dos generar a la vez se borrarían los lanzadores el uno al otro: mkdir es atómico y hace de cerrojo.
// Vive directamente en home: no hay que crear ninguna carpeta para cogerlo, y si se rechaza la
// ejecución el disco queda como estaba.
const withLock = (home, work) => {
  const lock = `${home}/.cuentas-generar.lock`;
  if (symlinkedAncestor(lock, home) !== null) throw new UnsafeDirError(home);
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`hay otro «cuentas generar» en marcha (si no lo hay, borra ${lock})`);
  }
  try {
    return work();
  } finally {
    rmdirSync(lock);
  }
};

// La configuración se valida antes de tocar el disco; todo lo que lee o cambia el disco va con el cerrojo.
export const generate = (text, { home, realBins }) => {
  const config = parseConfig(text, { home });
  const files = renderFiles(config, { home, realBins });
  return withLock(home, () => apply(config, files, home));
};

const apply = (config, files, home) => {
  const wanted = new Set(files.map(({ path }) => path));
  const stale = findStale(config, home, wanted);
  const touched = [...wanted, ...stale.files];
  const linked = [...new Set(touched.map((path) => symlinkedAncestor(path, home)).filter(Boolean))];
  if (linked.length > 0) throw new UnsafeDirError(linked);
  const foreign = [...wanted, ...stale.mustBeOwn].filter(isForeign);
  if (foreign.length > 0) {
    throw new Error(`no escribo nada: ${foreign.join(', ')} no lo generó cuentas (muévelo o cambia el nombre del lanzador)`);
  }
  files.forEach(writeAtomic);
  // Se vuelve a mirar justo antes de borrar: solo se borra lo que sigue siendo nuestro.
  const removed = stale.files.filter(isOwnFile);
  removed.forEach((path) => unlinkSync(path));
  return { written: files.map(({ path }) => path), removed };
};
