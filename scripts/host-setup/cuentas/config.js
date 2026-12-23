/**
 * Lee y valida cuentas.conf (LUI-TSK-0143): qué cuenta de cada herramienta usa cada lanzador claude-X.
 *
 *   cuenta   <herramienta> <nombre> <carpeta|default>
 *   lanzador <nombre> <herramienta>=<cuenta> ...
 *
 * «default» es la carpeta nativa de la herramienta (sin variable). Una herramienta que el lanzador
 * no nombra usa también la nativa. Los errores se juntan todos, cada uno con su número de línea,
 * y si hay alguno no se devuelve nada: quien genera no escribe a medias.
 */

export const TOOLS = Object.freeze(['claude', 'codex', 'agy', 'gh', 'gcloud']);
export const DEFAULT_DIR = 'default';
const RESERVED_LAUNCHERS = new Set(['claude']);
const NAME = /^[a-z0-9][a-z0-9._-]*$/;

export class ConfigError extends Error {
  constructor(errors) {
    super(`cuentas.conf no es válido:\n${errors.join('\n')}`);
    this.name = 'ConfigError';
    this.errors = errors;
  }
}

const resolveDir = (raw, home) => {
  if (raw === DEFAULT_DIR) return null;
  if (raw.startsWith('~/')) return `${home}/${raw.slice(2)}`;
  if (raw.startsWith('/')) return raw;
  return undefined;
};

const unknownTool = (tool) => `herramienta desconocida «${tool}» (valen: ${TOOLS.join(', ')})`;

const parseAccount = (args, ctx) => {
  if (args.length !== 3) return ctx.fail('«cuenta» lleva herramienta, nombre y carpeta');
  const [tool, name, rawDir] = args;
  if (!TOOLS.includes(tool)) return ctx.fail(unknownTool(tool));
  if (!NAME.test(name)) return ctx.fail(`nombre de cuenta no válido «${name}»`);
  const dir = resolveDir(rawDir, ctx.home);
  if (dir === undefined) return ctx.fail(`la carpeta «${rawDir}» debe ser absoluta, empezar por ~/ o ser «default»`);
  if (Object.hasOwn(ctx.accounts[tool], name)) return ctx.fail(`la cuenta ${tool} «${name}» ya está declarada`);
  ctx.accounts[tool][name] = { dir };
};

const parseUse = (assignment, uses, ctx) => {
  const [tool, account, extra] = assignment.split('=');
  if (account === undefined || extra !== undefined) return ctx.fail(`«${assignment}» debe ser herramienta=cuenta`);
  if (!TOOLS.includes(tool)) return ctx.fail(unknownTool(tool));
  if (Object.hasOwn(uses, tool)) return ctx.fail(`${tool} aparece dos veces en el lanzador`);
  if (!Object.hasOwn(ctx.accounts[tool], account)) {
    return ctx.fail(`la cuenta ${tool} «${account}» no está declarada (declárala antes con una línea «cuenta»)`);
  }
  uses[tool] = { account, dir: ctx.accounts[tool][account].dir };
};

const parseLauncher = (args, ctx) => {
  const [name, ...assignments] = args;
  if (name === undefined) return ctx.fail('«lanzador» lleva un nombre');
  if (RESERVED_LAUNCHERS.has(name)) return ctx.fail(`«${name}» es el binario real; usa otro nombre (p. ej. claude-personal)`);
  if (!NAME.test(name)) return ctx.fail(`nombre de lanzador no válido «${name}»`);
  if (ctx.launchers.some((launcher) => launcher.name === name)) return ctx.fail(`el lanzador «${name}» ya está declarado`);
  const before = ctx.errors.length;
  const uses = {};
  assignments.forEach((assignment) => parseUse(assignment, uses, ctx));
  if (ctx.errors.length === before) ctx.launchers.push({ name, uses });
};

const DIRECTIVES = new Map([['cuenta', parseAccount], ['lanzador', parseLauncher]]);

export const parseConfig = (text, { home }) => {
  if (!home?.startsWith('/')) throw new TypeError('home debe ser una ruta absoluta');
  const ctx = {
    home,
    accounts: Object.fromEntries(TOOLS.map((tool) => [tool, {}])),
    launchers: [],
    errors: [],
  };
  text.split('\n').forEach((rawLine, index) => {
    const line = rawLine.replace(/#.*/, '').trim();
    if (line === '') return;
    ctx.fail = (message) => { ctx.errors.push(`línea ${index + 1}: ${message}`); };
    const [directive, ...args] = line.split(/\s+/);
    const parse = DIRECTIVES.get(directive);
    if (parse === undefined) {
      ctx.fail(`directiva desconocida «${directive}» (valen: cuenta, lanzador)`);
      return;
    }
    parse(args, ctx);
  });
  if (ctx.errors.length > 0) throw new ConfigError(ctx.errors);
  return { accounts: ctx.accounts, launchers: ctx.launchers };
};
