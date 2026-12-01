// One inventory of the runtimes this bundle can use: Node.js releases and REA
// installs. The launcher uses it to pick the process it execs, and `rea_status`
// uses the same object to explain, without side effects, why nothing started.

import { homedir } from 'node:os'
import { spawnSync as nodeSpawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { createChildEnvironment } from './environment.js'
import {
  expandInstallRoots,
  globalModuleRoots,
  joinPath,
  knownNodeDirectories,
  nodeExecutableName,
  npxCacheRoots,
  pathDelimiter,
  pathEntries,
} from './install-paths.js'
import { byVersionDescending, isSupportedNode, parseVersion } from './semver.js'
import { REA_NPM_NAME } from './constants.js'

const REA_ENTRY_SEGMENTS = ['scripts', 'rea.mjs']
const PROBE_TIMEOUT_MS = 5000

/** `realpathSync` that returns undefined instead of throwing. */

/** Explain a failed plan as fixed remediation lines rather than prose. */
export function planHints(plan) {
  const hints = []
  if (plan.failure?.code === 'no-supported-node') {
    hints.push('Install a Node.js release REA accepts: 22.23.4+, 24.22.1+ or 26.12.1+ (for example `brew upgrade node`, or a version manager), then restart the `dsh-rea-mcp` row.')
    hints.push('Or point the row at an existing release: add `REA_NODE: /absolute/path/to/node` to the `dsh-rea-mcp` row environment and restart DSH.')
  }
  if (plan.failure?.code === 'configured-node-missing') {
    hints.push('`REA_NODE` in the row environment does not name a runnable Node.js executable. Fix the absolute path, or remove the variable so discovery chooses.')
  }
  if (plan.failure?.code === 'configured-node-unsupported') {
    hints.push('The row environment names a Node.js release REA rejects. Point `REA_NODE` at an accepted release (22.23.4+, 24.22.1+, 26.12.1+) or remove it to let discovery choose.')
  }
  if (plan.failure?.code === 'no-rea-install') {
    hints.push(`Install REA on this machine: \`npm install -g ${REA_NPM_NAME}\` (or run it once with \`npx ${REA_NPM_NAME} --version\` so npx caches it), then restart the \`dsh-rea-mcp\` row.`)
    hints.push('Or set `REA_ENTRY` in the row environment to the absolute path of `<rea-agents>/scripts/rea.mjs`.')
  }
  return hints
}

export class RuntimeInventory {
  #fs
  #env
  #platform
  #home
  #spawnSync
  #nodes
  #rea

  constructor({
    fs = { existsSync, readFileSync, readdirSync, realpathSync, statSync },
    env = process.env,
    platform = process.platform,
    home = homedir(),
    spawnSync = nodeSpawnSync,
  } = {}) {
    this.#fs = fs
    this.#env = env
    this.#platform = platform
    this.#home = home
    this.#spawnSync = spawnSync
  }

  /** Every Node.js executable found, probed; the highest supported one first. */
  nodes() {
    if (this.#nodes !== undefined) return this.#nodes
    const probes = []
    const seen = new Set()
    for (const candidate of this.#nodeCandidates()) {
      if (this.#isMissing(candidate.path)) continue
      const real = this.#realPath(candidate.path)
      if (seen.has(real)) continue
      seen.add(real)
      const version = this.#probeVersion(candidate.path)
      if (version === undefined) continue
      probes.push({ path: candidate.path, source: candidate.source, version, supported: isSupportedNode(version) })
    }
    probes.sort((left, right) => Number(right.supported) - Number(left.supported) || byVersionDescending(parseVersion(left.version), parseVersion(right.version)))
    this.#nodes = probes
    return probes
  }

  /** The Node.js release REA should run under, or undefined. */
  bestNode() {
    return this.nodes().find((probe) => probe.supported)
  }

  /** The newest installed REA, or undefined. */
  reaInstall() {
    if (this.#rea !== undefined) return this.#rea
    const found = []
    for (const candidate of this.#reaCandidates()) {
      if (this.#isMissing(candidate.entry)) continue
      const pkg = this.#readPackage(candidate.root)
      if (pkg === undefined) continue
      found.push({ ...candidate, version: pkg.version })
    }
    found.sort((left, right) => {
      const byVersion = byVersionDescending(parseVersion(left.version), parseVersion(right.version))
      if (byVersion !== 0) return byVersion
      return left.source === 'REA_ENTRY' ? -1 : right.source === 'REA_ENTRY' ? 1 : 0
    })
    this.#rea = found[0]
    return this.#rea
  }

  /**
   * Decide the exact process the launcher should start.
   * @returns {{ok: boolean, node?: object, entry?: string, reaVersion?: string, nodes: object[], hints: string[]}}
   */
  plan() {
    const nodes = this.nodes()
    const request = this.#nodeOverride()
    const configured = this.#configuredNode()
    const node = configured ?? this.bestNode()
    const failure = this.#planFailure({ request, configured, node })
    if (failure !== undefined) {
      const plan = { ok: false, nodes, failure }
      return { ...plan, hints: planHints(plan) }
    }
    const rea = this.reaInstall()
    return { ok: true, nodes, node, entry: rea.entry, reaVersion: rea.version, reaSource: rea.source, hints: [] }
  }

  #planFailure({ request, configured, node }) {
    if (request !== undefined && configured === undefined) {
      return { code: 'configured-node-missing', message: `REA_NODE names ${request}, which is not a runnable Node.js executable.` }
    }
    if (configured !== undefined && configured.supported === false) {
      return { code: 'configured-node-unsupported', message: `${configured.path} is Node ${configured.version}; REA needs 22.23.4+, 24.22.1+ or 26.12.1+.` }
    }
    if (node === undefined) return { code: 'no-supported-node', message: 'No Node.js release REA accepts was found.' }
    if (this.reaInstall() === undefined) return { code: 'no-rea-install', message: `No installed ${REA_NPM_NAME} was found.` }
    return undefined
  }

  /** The row-level override, when it names one. */
  #nodeOverride() {
    for (const name of ['REA_NODE', 'DSH_REA_NODE']) {
      const value = this.#env[name]
      if (typeof value === 'string' && value.trim() !== '') return value.trim()
    }
    return undefined
  }

  /** Environment for the REA process: PATH leads with the chosen release's bin. */
  childEnvironment(node) {
    const child = createChildEnvironment(this.#env)
    if (node?.path !== undefined) {
      const bin = node.path.replace(/[/\\]node(\.exe)?$/, '')
      child.PATH = [bin, child.PATH ?? ''].filter((part) => part !== '').join(pathDelimiter(this.#platform))
    }
    return child
  }

  #configuredNode() {
    return this.nodes().find((node) => node.source === 'REA_NODE' || node.source === 'DSH_REA_NODE')
  }

  #nodeCandidates() {
    const candidates = []
    const add = (path, source) => {
      if (typeof path !== 'string' || path === '') return
      if (candidates.some((candidate) => candidate.path === path)) return
      candidates.push({ path, source })
    }
    const name = nodeExecutableName(this.#platform)
    for (const variable of ['REA_NODE', 'DSH_REA_NODE']) {
      const value = this.#env[variable]
      if (typeof value === 'string' && value.trim() !== '') add(value.trim(), variable)
    }
    for (const entry of pathEntries(this.#platform, this.#env.PATH)) add(joinPath(entry, name), 'PATH')
    for (const directory of knownNodeDirectories({ platform: this.#platform, env: this.#env })) add(joinPath(directory, name), 'known install dir')
    for (const directory of expandInstallRoots({ platform: this.#platform, env: this.#env, fs: this.#fs, home: this.#home })) add(joinPath(directory, name), 'install root')
    return candidates
  }

  #reaCandidates() {
    const candidates = []
    const add = (root, source) => {
      if (typeof root !== 'string' || root === '') return
      const entry = joinPath(root, REA_NPM_NAME, ...REA_ENTRY_SEGMENTS)
      const packageRoot = joinPath(root, REA_NPM_NAME)
      if (candidates.some((candidate) => candidate.entry === entry)) return
      candidates.push({ entry, root: packageRoot, source })
    }
    const override = this.#env.REA_ENTRY
    if (typeof override === 'string' && override.trim() !== '') {
      const entry = override.trim()
      candidates.push({ entry, root: entry.replace(/[/\\]scripts[/\\]rea\.mjs$/, ''), source: 'REA_ENTRY' })
    }
    for (const probe of this.nodes()) {
      // Derive both the literal and the resolved prefix: a version manager or
      // Homebrew often exposes node as a symlink whose target owns the global
      // module root (`.../lib/nodejs/node-vX/lib/node_modules`), which the
      // literal path misses.
      for (const path of [probe.path, this.#resolvedPath(probe.path)].filter(Boolean)) {
        const prefix = path.replace(/[/\\]bin[/\\]node(\.exe)?$/, '')
        if (prefix !== path) add(joinPath(prefix, 'lib', 'node_modules'), 'node prefix')
      }
    }
    for (const root of globalModuleRoots({ platform: this.#platform, env: this.#env, fs: this.#fs, home: this.#home })) add(root, 'global npm root')
    for (const root of npxCacheRoots({ platform: this.#platform, env: this.#env, fs: this.#fs, home: this.#home })) add(root, 'npx cache')
    return candidates
  }

  #resolvedPath(path) {
    try {
      return typeof this.#fs.realpathSync === 'function' ? this.#fs.realpathSync(path) : undefined
    } catch {
      return undefined
    }
  }

  #probeVersion(path) {
    try {
      const result = this.#spawnSync(path, ['--version'], { timeout: PROBE_TIMEOUT_MS, encoding: 'utf8', windowsHide: true })
      if (result?.error !== undefined && result?.error !== null) return undefined
      return parseVersion(`${result?.stdout ?? ''}${result?.stderr ?? ''}`)?.version
    } catch {
      return undefined
    }
  }

  #readPackage(root) {
    try {
      const parsed = JSON.parse(this.#fs.readFileSync(joinPath(root, 'package.json'), 'utf8'))
      if (parsed?.name !== REA_NPM_NAME || typeof parsed.version !== 'string') return undefined
      return { version: parsed.version }
    } catch {
      return undefined
    }
  }

  #isMissing(path) {
    try {
      return !this.#fs.statSync(path).isFile()
    } catch {
      return true
    }
  }

  #realPath(path) {
    try {
      return this.#fs.realpathSync(path)
    } catch {
      return path
    }
  }
}
