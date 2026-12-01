import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RuntimeInventory, planHints } from '../lib/discovery.js'

/** In-memory filesystem: `files` maps absolute paths to contents. */
function fakeFs(files) {
  const directories = new Set(['/'])
  for (const path of Object.keys(files)) {
    const parts = path.split('/').filter(Boolean)
    for (let index = 1; index <= parts.length; index += 1) directories.add(`/${parts.slice(0, index).join('/')}`)
  }
  return {
    statSync(path) {
      if (files[path] !== undefined) return { isFile: () => true, isDirectory: () => false }
      if (directories.has(path)) return { isFile: () => false, isDirectory: () => true }
      throw Object.assign(new Error(`ENOENT ${path}`), { code: 'ENOENT' })
    },
    readFileSync(path) {
      if (files[path] === undefined) throw Object.assign(new Error(`ENOENT ${path}`), { code: 'ENOENT' })
      return files[path]
    },
    readdirSync(directory) {
      const prefix = directory.endsWith('/') ? directory : `${directory}/`
      const entries = []
      for (const path of directories) {
        if (path.startsWith(prefix) === false) continue
        const rest = path.slice(prefix.length)
        if (rest === '' || rest.includes('/')) continue
        entries.push({ name: rest, isDirectory: () => true, isFile: () => false })
      }
      return entries
    },
    realpathSync(path) {
      return path
    },
  }
}

/** A monolithic `rea-agents` install under `root`. */
function reaInstall(root, version) {
  return {
    [`${root}/package.json`]: JSON.stringify({ name: 'rea-agents', version }),
    [`${root}/scripts/rea.mjs`]: '',
  }
}

function inventory(files, versions, { env = {}, platform = 'darwin', home = '/Users/tester', links = {} } = {}) {
  const base = fakeFs(files)
  return new RuntimeInventory({
    fs: { ...base, realpathSync: (path) => links[path] ?? base.realpathSync(path) },
    env: { PATH: '/opt/homebrew/bin:/usr/bin', HOME: home, ...env },
    platform,
    home,
    spawnSync(executable) {
      const version = versions[executable]
      if (version === undefined) return { error: new Error('ENOENT'), status: 1, stdout: '', stderr: '' }
      return { status: 0, stdout: `${version}\n`, stderr: '' }
    },
  })
}

const NODE_HOMEBREW = '/opt/homebrew/bin/node'
const NODE_USR_LOCAL = '/usr/local/bin/node'
const NODE_NVM = '/Users/tester/.nvm/versions/node/v22.30.0/bin/node'

test('selects the highest supported release and ignores unsupported ones', () => {
  const files = { [NODE_HOMEBREW]: '', [NODE_USR_LOCAL]: '', [NODE_NVM]: '' }
  const found = inventory(files, { [NODE_HOMEBREW]: '24.21.0', [NODE_USR_LOCAL]: '26.13.1', [NODE_NVM]: '22.30.0' }).nodes()
  assert.deepEqual(found.map((node) => node.version), ['26.13.1', '22.30.0', '24.21.0'])
  assert.deepEqual(found[0], { path: NODE_USR_LOCAL, source: 'known install dir', version: '26.13.1', supported: true })
  assert.equal(found.at(-1).supported, false)
})

test('honours an explicit REA_NODE even when REA rejects it', () => {
  const files = { '/custom/node': '', [NODE_USR_LOCAL]: '' }
  const plan = inventory(files, { '/custom/node': '24.21.0', [NODE_USR_LOCAL]: '26.13.1' }, { env: { REA_NODE: '/custom/node' } }).plan()
  assert.equal(plan.ok, false)
  assert.equal(plan.failure.code, 'configured-node-unsupported')
  assert.equal(plan.nodes.find((node) => node.path === '/custom/node')?.supported, false)
  assert.match(planHints(plan)[0], /REA_NODE/)
})

test('reports no-supported-node with remediation when every release is too old', () => {
  const plan = inventory({ [NODE_HOMEBREW]: '' }, { [NODE_HOMEBREW]: '20.11.0' }).plan()
  assert.equal(plan.ok, false)
  assert.equal(plan.failure.code, 'no-supported-node')
  assert.match(planHints(plan)[0], /22\.23\.4\+/)
})

test('finds the newest global REA install', () => {
  const files = {
    [NODE_HOMEBREW]: '',
    ...reaInstall('/opt/homebrew/lib/node_modules/rea-agents', '6.10.1'),
    ...reaInstall('/usr/local/lib/node_modules/rea-agents', '6.9.0'),
  }
  const plan = inventory(files, { [NODE_HOMEBREW]: '24.22.1' }).plan()
  assert.equal(plan.ok, true)
  assert.equal(plan.reaVersion, '6.10.1')
  assert.equal(plan.entry, '/opt/homebrew/lib/node_modules/rea-agents/scripts/rea.mjs')
})

test('prefers REA_ENTRY over discovered installs', () => {
  const entry = '/Users/tester/repo/node_modules/rea-agents/scripts/rea.mjs'
  const files = {
    [NODE_HOMEBREW]: '',
    ...reaInstall('/usr/local/lib/node_modules/rea-agents', '6.10.1'),
    [entry]: '',
    '/Users/tester/repo/node_modules/rea-agents/package.json': JSON.stringify({ name: 'rea-agents', version: '7.0.0' }),
  }
  const plan = inventory(files, { [NODE_HOMEBREW]: '26.13.1' }, { env: { REA_ENTRY: entry } }).plan()
  assert.equal(plan.reaSource, 'REA_ENTRY')
  assert.equal(plan.reaVersion, '7.0.0')
  assert.equal(plan.entry, entry)
})

test('reports a missing install with an install hint', () => {
  const plan = inventory({ [NODE_HOMEBREW]: '' }, { [NODE_HOMEBREW]: '26.13.1' }).plan()
  assert.equal(plan.failure.code, 'no-rea-install')
  assert.match(planHints(plan).join('\n'), /npm install -g rea-agents/)
})

test('leads the REA child PATH with the selected release', () => {
  const child = inventory({}, {}, { env: { PATH: '/usr/bin:/bin' } }).childEnvironment({ path: NODE_HOMEBREW })
  assert.equal(child.PATH, '/opt/homebrew/bin:/usr/bin:/bin')
  assert.equal(child.HOME, '/Users/tester')
})

test('resolves Windows install roots and executables', () => {
  const windowsInventory = new RuntimeInventory({
    fs: {
      statSync: () => ({ isFile: () => true, isDirectory: () => false }),
      readFileSync: () => '',
      readdirSync: () => [],
      realpathSync: (path) => path,
    },
    env: { PATH: 'C:\\Program Files\\nodejs', ProgramFiles: 'C:\\Program Files', APPDATA: 'C:\\Users\\tester\\AppData\\Roaming' },
    platform: 'win32',
    home: 'C:\\Users\\tester',
    spawnSync: () => ({ status: 0, stdout: '24.22.1\n', stderr: '' }),
  })
  const found = windowsInventory.nodes()
  assert.equal(found.length >= 1, true)
  assert.equal(found[0].supported, true)
  assert.match(found[0].path, /node\.exe$/)
})

test('finds a global install behind a symlinked node prefix', () => {
  const resolvedPrefix = '/opt/homebrew/lib/nodejs/node-v26.13.1-darwin-arm64'
  const files = {
    '/opt/homebrew/bin/node': '',
    ...reaInstall(`${resolvedPrefix}/lib/node_modules/rea-agents`, '7.0.0'),
  }
  const rea = inventory(files, { '/opt/homebrew/bin/node': '26.13.1' }, {
    links: { '/opt/homebrew/bin/node': `${resolvedPrefix}/bin/node` },
  }).reaInstall()
  assert.equal(rea.version, '7.0.0')
  assert.equal(rea.source, 'node prefix')
  assert.match(rea.entry, /node-v26\.13\.1-darwin-arm64\/lib\/node_modules\/rea-agents\/scripts\/rea\.mjs$/)
})
