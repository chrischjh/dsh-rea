// Where Node.js and global npm packages live on each platform.
//
// The DSH app is normally launched from Finder/Explorer, so its PATH is minimal
// and the `node` it reaches is whatever a package manager installed — possibly
// older than REA's floor. These tables describe the usual install locations; the
// filesystem calls are injected so the rules can be tested on any host.

import { join, sep } from 'node:path'

/** Executable file name of Node.js on this platform. */
export function nodeExecutableName(platform = process.platform) {
  return platform === 'win32' ? 'node.exe' : 'node'
}

/** PATH list delimiter of this platform. */
export function pathDelimiter(platform = process.platform) {
  return platform === 'win32' ? ';' : ':'
}

/** Split a PATH value into its non-empty entries, preserving their order. */
export function pathEntries(platform = process.platform, value = process.env.PATH) {
  if (typeof value !== 'string') return []
  return value
    .split(pathDelimiter(platform))
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
}

/** `join` that tolerates undefined segments and normalizes to forward slashes:
 * libuv and child_process accept them on Windows, and candidate paths stay
 * identical across hosts, which the tests rely on. */
export function joinPath(...parts) {
  const usable = parts.filter((part) => typeof part === 'string' && part !== '')
  if (usable.length === 0) return ''
  return join(...usable).split(sep).join('/')
}

/** Directories that may hold a Node.js executable, per platform. */
export function knownNodeDirectories({ platform = process.platform, env = process.env } = {}) {
  const directories = []
  if (platform === 'win32') {
    directories.push(joinPath(env.ProgramFiles, 'nodejs'), joinPath(env['ProgramFiles(x86)'], 'nodejs'))
    directories.push(joinPath(env.APPDATA, 'npm'))
    directories.push(joinPath(env.APPDATA, 'nvm'))
    directories.push(joinPath(env.LOCALAPPDATA, 'Volta', 'bin'))
    directories.push(joinPath(env.LOCALAPPDATA, 'Programs', 'nodejs'))
  } else {
    directories.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/opt/local/bin')
  }
  return directories.filter((directory) => directory !== '')
}

function directoriesIn(fs, directory) {
  if (directory === '') return []
  try {
    return fs.readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  } catch {
    return []
  }
}

/** Wildcard install roots: version managers, Homebrew kegs, DSH's portable runtimes. */
export function expandInstallRoots({ platform = process.platform, env = process.env, fs, home }) {
  const roots = []
  const push = (directory) => {
    const usable = typeof directory === 'string' && directory !== ''
    if (usable && roots.includes(directory) === false) roots.push(directory)
  }

  const runtimes = joinPath(env.DSH_HOME ?? joinPath(home, '.dsh'), 'dsh-runtimes')
  for (const entry of directoriesIn(fs, runtimes)) push(joinPath(runtimes, entry.name, 'dependencies', 'node', 'bin'))

  if (platform === 'win32') {
    const nvm = joinPath(env.APPDATA, 'nvm')
    for (const entry of directoriesIn(fs, nvm)) push(joinPath(nvm, entry.name))
    const fnm = joinPath(env.LOCALAPPDATA, 'fnm', 'node-versions')
    for (const entry of directoriesIn(fs, fnm)) push(joinPath(fnm, entry.name, 'installation'))
    return roots
  }

  for (const base of ['/opt/homebrew/opt', '/usr/local/opt']) {
    for (const entry of directoriesIn(fs, base)) {
      if (entry.name.startsWith('node@')) push(joinPath(base, entry.name, 'bin'))
    }
    push(joinPath(base, 'node', 'bin'))
  }
  const nvm = joinPath(home, '.nvm', 'versions', 'node')
  for (const entry of directoriesIn(fs, nvm)) push(joinPath(nvm, entry.name, 'bin'))
  const fnm = joinPath(home, '.local', 'share', 'fnm', 'node-versions')
  for (const entry of directoriesIn(fs, fnm)) push(joinPath(fnm, entry.name, 'installation', 'bin'))
  push(joinPath(home, '.volta', 'bin'))
  push(joinPath(home, '.asdf', 'shims'))
  push(joinPath(home, '.local', 'bin'))
  return roots
}

/** Global npm/bun/pnpm roots that may contain `rea-agents`. */
export function globalModuleRoots({ platform = process.platform, env = process.env, fs, home }) {
  const roots = []
  const push = (root) => {
    if (typeof root === 'string' && root !== '' && roots.includes(root) === false) roots.push(root)
  }
  if (platform === 'win32') {
    push(joinPath(env.APPDATA, 'npm', 'node_modules'))
    push(joinPath(env.ProgramFiles, 'nodejs', 'node_modules'))
    return roots
  }
  push('/opt/homebrew/lib/node_modules')
  push('/usr/local/lib/node_modules')
  push(joinPath(home, '.npm-global', 'lib', 'node_modules'))
  push(joinPath(home, '.bun', 'install', 'global', 'node_modules'))
  const pnpm = joinPath(home, 'Library', 'pnpm', 'global')
  for (const entry of directoriesIn(fs, pnpm)) push(joinPath(pnpm, entry.name, 'node_modules'))
  return roots
}

/** npx caches that hold packages downloaded by `npx <pkg>`. */
export function npxCacheRoots({ platform = process.platform, env = process.env, fs, home }) {
  const roots = []
  const caches = platform === 'win32'
    ? [joinPath(env.LOCALAPPDATA, 'npm-cache', '_npx')]
    : [joinPath(home, '.npm', '_npx'), joinPath(home, '.cache', 'npm', '_npx')]
  for (const cache of caches) {
    for (const entry of directoriesIn(fs, cache)) roots.push(joinPath(cache, entry.name, 'node_modules'))
  }
  return roots
}
