import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkReaUpdate, collectUpdateCheck, pinnedSkillVersion } from '../lib/update-check.js'
import { UPDATE_SCHEMA } from '../lib/tool.js'
import { RuntimeInventory } from '../lib/discovery.js'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LOCK = fileURLToPath(new URL('../skills.lock.json', import.meta.url))

/** An inventory whose plan always succeeds with the given Node.js releases. */
function fakeInventory({ nodes = [{ path: '/opt/homebrew/bin/node', source: 'PATH', version: '26.13.1', supported: true }], installed = { entry: '/rea/scripts/rea.mjs', version: '6.10.1', source: 'global npm root' } } = {}) {
  return {
    nodes: () => nodes,
    reaInstall: () => installed,
  }
}

function registry({ version = '6.11.0', engines = '^22.23.4 || ^24.22.1 || >=26.12.1' } = {}) {
  return async () => ({ ok: true, status: 200, json: async () => ({ version, engines: { node: engines }, dist: { tarball: `https://registry.npmjs.org/rea-agents/-/rea-agents-${version}.tgz` } }) })
}

test('reads the pinned release from skills.lock.json', () => {
  assert.equal(pinnedSkillVersion(LOCK), '6.10.1')
  assert.equal(pinnedSkillVersion(join('nonexistent', 'lock.json')), undefined)
})

test('a newer compatible release is judged compatible with advisories', async () => {
  const report = await checkReaUpdate({ inventory: fakeInventory(), lockPath: LOCK, fetchImpl: registry() })
  assert.equal(report.registry.latestVersion, '6.11.0')
  assert.equal(report.compatibility.verdict, 'compatible')
  assert.equal(report.compatibility.blockers.length, 0)
  assert.equal(report.upToDate, false)
  assert.equal(report.skill.current, false)
  assert.deepEqual(report.runtime.satisfying, ['26.13.1'])
  assert.match(report.hints.join('\n'), /npm install -g rea-agents@6\.11\.0/)
  assert.match(report.compatibility.advisories.join('\n'), /scripts\/sync-skill\.mjs/)
  assert.match(report.compatibility.advisories.join('\n'), /assumed unchanged/)
})

test('a node requirement no local release satisfies is a blocker, not a guess', async () => {
  const report = await checkReaUpdate({ inventory: fakeInventory(), lockPath: LOCK, fetchImpl: registry({ version: '7.0.0', engines: '>=99.0.0' }) })
  assert.equal(report.compatibility.verdict, 'incompatible')
  assert.match(report.compatibility.blockers.join('\n'), /requires Node >=99\.0\.0/)
  assert.match(report.hints.join('\n'), /Resolve before updating/)
})

test('an unmatched range with an unsupported clause keeps the runtime verdict unknown', async () => {
  const report = await checkReaUpdate({
    inventory: fakeInventory({ nodes: [{ path: '/n', source: 'PATH', version: '24.21.0', supported: false }] }),
    lockPath: LOCK,
    fetchImpl: registry({ engines: '>=26 || latest' }),
  })
  assert.equal(report.compatibility.verdict, 'compatible')
  assert.equal(report.runtime.rangeKnown, false)
  assert.match(report.compatibility.advisories.join('\n'), /runtime requirement stays unknown/)
})

test('an unreachable registry is unknown, never incompatible', async () => {
  const report = await checkReaUpdate({ inventory: fakeInventory(), lockPath: LOCK, fetchImpl: async () => { throw Object.assign(new Error('ECONNREFUSED')) } })
  assert.equal(report.compatibility.verdict, 'unknown')
  assert.equal(report.compatibility.blockers.length, 0)
  assert.match(report.compatibility.advisories.join('\n'), /ECONNREFUSED/)
})

test('matching installed, pinned and latest versions are all current', async () => {
  const report = await checkReaUpdate({ inventory: fakeInventory({ installed: { entry: '/rea/scripts/rea.mjs', version: '6.11.0', source: 'global npm root' } }), lockPath: LOCK, fetchImpl: registry() })
  assert.equal(report.upToDate, true)
  assert.equal(report.compatibility.verdict, 'compatible')
  assert.equal(report.hints.length, 1)
  assert.match(report.hints.join('\n'), /sync-skill\.mjs/)
})

test('collectUpdateCheck builds the inventory from row config', async () => {
  const realInventory = new RuntimeInventory({
    fs: { statSync: () => ({ isFile: () => true }), readFileSync: () => '', readdirSync: () => [], realpathSync: (path) => path },
    env: { PATH: '/opt/homebrew/bin' },
    spawnSync: () => ({ status: 0, stdout: '26.13.1\n' }),
  })
  const report = await collectUpdateCheck({ skillLockPath: LOCK.pathname }, { inventory: realInventory, fetchImpl: registry({ version: '6.10.1' }) })
  assert.equal(report.compatibility.verdict, 'compatible')
  assert.equal(report.installed, undefined)
  assert.match(report.compatibility.advisories.join('\n'), /No local REA install was found/)
})

test('the update report matches its advertised schema', async () => {
  const report = await checkReaUpdate({ inventory: fakeInventory(), lockPath: LOCK, fetchImpl: registry() })
  assertSchemaCovers(report, UPDATE_SCHEMA, 'update')
  const failed = await checkReaUpdate({ inventory: fakeInventory(), lockPath: LOCK, fetchImpl: async () => { throw new Error('offline') } })
  assertSchemaCovers(failed, UPDATE_SCHEMA, 'update-offline')
})

/** Every property in `value` must be declared by the schema, with a matching type. */
function assertSchemaCovers(value, schema, path) {
  if (value === null || value === undefined) return
  if (schema.type === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const childSchema = schema.properties?.[key]
      assert.notEqual(childSchema, undefined, `${path}.${key} is not in the schema`)
      assertSchemaCovers(child, childSchema, `${path}.${key}`)
    }
    return
  }
  if (schema.type === 'array') {
    assert.equal(Array.isArray(value), true, `${path} should be an array`)
    for (const item of value) assertSchemaCovers(item, schema.items, `${path}[]`)
    return
  }
  const expected = { string: 'string', number: 'number', boolean: 'boolean' }[schema.type]
  if (expected !== undefined) assert.equal(typeof value, expected, `${path} should be a ${schema.type}`)
}
