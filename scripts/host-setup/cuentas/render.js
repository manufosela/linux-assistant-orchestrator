/**
 * Convierte la configuración de cuentas en ficheros (LUI-TSK-0143): un lanzador por claude-X en
 * ~/.local/bin y, si hace falta, su carpeta de atajos con agy y gh.
 *
 * El lanzador quita del entorno lo que pudiera arrastrar de otro perfil, pone delante en el PATH
 * su carpeta de atajos y hace exec del claude real: todo lo que corra dentro (Karajan, la línea de
 * estado, los hooks) hereda sus cuentas. Solo cambia su propio proceso, así que conviven sin
 * problema varias sesiones de lanzadores distintos.
 */

export const MARKER = 'cuentas:generado';
const EXEC = 0o755;

// Herramientas que se separan con variables de entorno; agy y gh van además por atajo.
export const ENV_BY_TOOL = {
  claude: (dir) => ({ CLAUDE_CONFIG_DIR: dir }),
  codex: (dir) => ({ CODEX_HOME: dir }),
  gh: (dir) => ({ GH_CONFIG_DIR: dir }),
  gcloud: (dir) => ({
    CLOUDSDK_CONFIG: dir,
    GOOGLE_APPLICATION_CREDENTIALS: `${dir}/application_default_credentials.json`,
  }),
};
const GH_TOKEN_VARS = ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN'];
// Credenciales por variable: pasan por encima de la carpeta de la cuenta, así que tampoco se heredan.
const AUTH_OVERRIDE_VARS = [
  'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY',
  'GEMINI_API_KEY', 'GOOGLE_API_KEY',
];
export const CLEARED_VARS = [
  ...AUTH_OVERRIDE_VARS,
  'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'GH_CONFIG_DIR', 'GH_HOST', ...GH_TOKEN_VARS,
  'GOOGLE_APPLICATION_CREDENTIALS', 'CUENTAS_LANZADOR',
];
// Cualquier CLOUDSDK_* (cuenta, token, impersonación, carpeta...) es una propiedad de gcloud que pisa la
// de la cuenta elegida: se quitan todas, con órdenes internas del shell.
const CLEAR_CLOUDSDK = 'cuentas_vars=$(export -p)\ncuentas_ifs=$IFS\nIFS=\'\n\'\nset -f\n'
  + 'for cuentas_line in $cuentas_vars; do\n'
  + '  cuentas_name=${cuentas_line#export }\n  cuentas_name=${cuentas_name#declare -x }\n'
  + '  cuentas_name=${cuentas_name%%=*}\n'
  + '  case "$cuentas_name" in CLOUDSDK_*) unset "$cuentas_name" ;; esac\ndone\n'
  + 'set +f\nIFS=$cuentas_ifs\nunset cuentas_vars cuentas_ifs cuentas_line cuentas_name\n';

const QUOTED_QUOTE = String.raw`'\''`;
const quote = (value) => `'${value.replaceAll("'", QUOTED_QUOTE)}'`;
const header = (what) => `#!/bin/sh\n# ${MARKER} (LUI-TSK-0143): ${what}. No lo edites: lo rehace «cuentas generar».\n`;

export const shimRoot = (home) => `${home}/.local/share/cuentas/bin`;

const agyShim = (dir, { home, realBins }) => {
  const gitconfig = quote(dir + '/.gitconfig');
  const userGitconfig = quote(home + '/.gitconfig');
  return header('agy con su propio HOME, sin el llavero del sistema')
    + `mkdir -p ${quote(dir)} || exit 1\n`
    // -L también: un enlace roto ya está puesto. Si ln falla, otra sesión pudo crearlo a la vez.
    + `[ -e ${gitconfig} ] || [ -L ${gitconfig} ] || ln -s ${userGitconfig} ${gitconfig} || [ -L ${gitconfig} ]`
    + ' || exit 1\n'
    + `HOME=${quote(dir)} DBUS_SESSION_BUS_ADDRESS=disabled: exec ${quote(realBins.agy)} "$@"\n`;
};

// gh guarda los tokens en el llavero, con un hueco de «cuenta activa» que comparten todas sus
// configuraciones: el atajo pide siempre el token del usuario de esta cuenta en github.com y no
// deja pasar ningún token heredado (tampoco los de Enterprise). Cualquier otro host solo puede usar
// lo guardado en la carpeta de esta misma cuenta: nunca credenciales de otro perfil.
const ghShim = (dir, account, { realBins }) => header(`gh con la configuración de la cuenta ${account}`)
  + `unset GH_HOST ${GH_TOKEN_VARS.join(' ')}\n`
  + `export GH_CONFIG_DIR=${quote(dir)}\n`
  + `GH_TOKEN="$(${quote(realBins.gh)} auth token --hostname github.com --user ${quote(account)})"`
  + ` || { echo "gh: no hay token guardado para ${account}" >&2; exit 1; }\n`
  + `export GH_TOKEN\nexec ${quote(realBins.gh)} "$@"\n`;

const SHIMS = {
  agy: (use, opts) => agyShim(use.dir, opts),
  gh: (use, opts) => ghShim(use.dir, use.account, opts),
};

const launcherScript = (launcher, shimDir, hasShims, { home, realBins }) => {
  const exports = Object.entries(launcher.uses)
    .filter(([tool, use]) => use.dir !== null && Object.hasOwn(ENV_BY_TOOL, tool))
    .flatMap(([tool, use]) => Object.entries(ENV_BY_TOOL[tool](use.dir)))
    .map(([name, value]) => `export ${name}=${quote(value)}\n`)
    .join('');
  // Solo con órdenes internas del shell: no depende de lo que haya en el PATH heredado. Las entradas
  // vacías se quitan: buscarían ejecutables en el directorio actual.
  const cleanPath = 'cuentas_path=$PATH\nPATH=\ncuentas_ifs=$IFS\nIFS=:\nset -f\n'
    + 'for cuentas_dir in $cuentas_path; do\n'
    + `  case "$cuentas_dir" in ''|${quote(shimRoot(home) + '/')}*|${quote(home + '/.local/bin-')}*) ;;\n`
    + '  *) PATH=${PATH:+$PATH:}$cuentas_dir ;;\n  esac\ndone\n'
    + 'set +f\nIFS=$cuentas_ifs\nunset cuentas_path cuentas_ifs cuentas_dir\n';
  return header(`lanzador ${launcher.name}`)
    + `unset ${CLEARED_VARS.join(' ')}\n`
    + CLEAR_CLOUDSDK
    + cleanPath
    // Sin «:» colgando si no queda nada: una entrada vacía buscaría ejecutables en el directorio actual.
    + (hasShims ? `PATH=${quote(shimDir)}\${PATH:+:$PATH}\n` : '')
    // Un PATH vacío también buscaría en el directorio actual: mejor no arrancar.
    + `[ -n "$PATH" ] || { echo "${launcher.name}: no queda nada en el PATH tras quitar los de otros perfiles" >&2; exit 1; }\n`
    + 'export PATH\n'
    + `export CUENTAS_LANZADOR=${quote(launcher.name)}\n`
    + exports
    + `exec ${quote(realBins.claude)} "$@"\n`;
};

const requireBin = (realBins, tool) => {
  if (!realBins[tool]?.startsWith('/')) throw new Error(`falta la ruta absoluta del ${tool} real`);
};

export const renderFiles = (config, { home, realBins }) => config.launchers.flatMap((launcher) => {
  const shimDir = `${shimRoot(home)}/${launcher.name}`;
  const shims = Object.entries(launcher.uses)
    .filter(([tool, use]) => use.dir !== null && Object.hasOwn(SHIMS, tool))
    .map(([tool, use]) => {
      requireBin(realBins, tool);
      return { path: `${shimDir}/${tool}`, content: SHIMS[tool](use, { home, realBins }), mode: EXEC };
    });
  requireBin(realBins, 'claude');
  const content = launcherScript(launcher, shimDir, shims.length > 0, { home, realBins });
  return [{ path: `${home}/.local/bin/${launcher.name}`, content, mode: EXEC }, ...shims];
});
