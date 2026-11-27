import assert from 'assert/strict'
import { test } from 'node:test'
import { collectStatus, projectDoctor, renderStatus } from '../lib/status.js'
import { STATUS_SCHEMA } from '../lib/tool.js'

/** Shape of a real `rea doctor --json` document, trimmed to the reported facts. */
const DOCTOR_FIXTURE = {
  healthy: false,
  environment_healthy: false,
  identity: {
    cli_package_version: '6.10.1',
    catalog: { counts: { cli_commands: 204, mcp_tools: 263 } },
    registrations: [{ client: 'dsh', config_path: '/Users/tester/.dsh/cordis.patch.yml', state: 'missing' }],
  },
  providerInspections: [
    { id: 'ghidra', configured: false, available: false, checks: [{ name: 'configuration', ok: false, remediation: 'Set GHIDRA_INSTALL_DIR' }] },
  ],
  scope_checks: [
    { name: 'node', ok: true, detail: '26.13.1' },
    { name: 'host', ok: true, detail: '15.0' },
  ],
}

function fakeCtx({ tools = ['mcp__rea__binary_session', 'read'], skills = { skills: [{ name: 'reverse-engineer-anything' }], complete: true } } = {}) {
  return {
    get(service) {
      if (service === 'tools') return { definitions: () => tools.map((name) => ({ name })) }
      if (service === 'skills') return { snapshot: async () => skills }
      return undefined
    },
  }
}

function fakeInventory({ ok = true, supported = true } = {}) {
  const nodes = [{ path: '/opt/homebrew/bin/node', source: 'PATH', version: supported ? '26.13.1' : '24.21.0', supported }]
  return {
    plan() {
      if (ok === false) {
        return { ok: false, nodes, failure: { code: 'no-supported-node', message: 'No Node.js release REA accepts was found.' }, hints: ['Install a Node.js release REA accepts.'] }
      }
      return { ok: true, nodes, node: nodes[0], entry: '/opt/homebrew/lib/node_modules/rea-agents/scripts/rea.mjs', reaVersion: '6.10.1', reaSource: 'global npm root', hints: [] }
    },
  }
}

/** Shape of a real `rea mcp doctor --json` report (adapter self-check). */
const ADAPTER_FIXTURE = {
  healthy: true,
  adapter: 'production-stdio',
  server: { name: 'rea', version: '6.10.1', protocol_version: '2025-11-25' },
  inventory: { tools: { expected: 263, observed: 263, missing: [] }, prompts: { expected: 6, observed: 6 } },
  identity: { expected_catalog_digest: 'abc', observed_catalog_digest: 'abc' },
  checks: [{ name: 'initialize', ok: true, detail: 'rea@6.10.1' }, { name: 'request-flow', ok: true, detail: 'binary_session' }],
}

const bothDoctorsExec = (_command, args, _options, callback) => {
  const report = args.includes('mcp') ? ADAPTER_FIXTURE : DOCTOR_FIXTURE
  callback(null, JSON.stringify(report))
}

test('reports healthy when the skill, the tools, a runtime and doctor agree', async () => {
  const report = await collectStatus(fakeCtx(), {}, { inventory: fakeInventory(), conflicts: [], execFile: bothDoctorsExec })
  assert.equal(report.healthy, true)
  assert.equal(report.mcp.registeredTools, 1)
  assert.equal(report.rea.version, '6.10.1')
  assert.equal(report.doctor.catalog.mcpTools, 263)
  assert.equal(report.adapter.ok, true)
  assert.equal(report.adapter.healthy, true)
  assert.equal(report.adapter.inventory.tools.observed, 263)
  assert.deepEqual(report.providers.ready, [])
  assert.equal(report.failure, undefined)
})

test('stays degraded without a runnable runtime or a bridged tool', async () => {
  const noRuntime = await collectStatus(fakeCtx(), {}, { inventory: fakeInventory({ ok: false }), conflicts: [], execFile: bothDoctorsExec })
  assert.equal(noRuntime.healthy, false)
  assert.equal(noRuntime.failure.code, 'no-supported-node')
  assert.equal(noRuntime.doctor.ok, false)
  assert.equal(noRuntime.adapter.ok, false)

  const noTools = await collectStatus(fakeCtx({ tools: ['read'] }), {}, { inventory: fakeInventory(), conflicts: [], execFile: bothDoctorsExec })
  assert.equal(noTools.healthy, false)
  assert.match(noTools.hints.join('\n'), /dsh-rea-mcp/)
})

test('reports a setup-owned registration as a collision', async () => {
  const conflicts = [{ path: '/Users/tester/.dsh/cordis.patch.yml', layer: 'home', ids: ['rea-mcp'] }]
  const report = await collectStatus(fakeCtx(), {}, { inventory: fakeInventory(), conflicts, execFile: bothDoctorsExec })
  assert.equal(report.healthy, false)
  assert.match(report.hints.join('\n'), /rea-mcp/)
})

test('an unhealthy adapter or drifted skill degrades the verdict with a fix', async () => {
  const brokenAdapter = { ...ADAPTER_FIXTURE, healthy: false, checks: [{ name: 'inventory:tools', ok: false, detail: 'expected=263 observed=260' }] }
  const exec = (_command, args, _options, callback) => callback(null, JSON.stringify(args.includes('mcp') ? brokenAdapter : DOCTOR_FIXTURE))
  const report = await collectStatus(fakeCtx(), {}, { inventory: fakeInventory(), conflicts: [], execFile: exec })
  assert.equal(report.healthy, false)
  assert.match(report.hints.join('\n'), /inventory:tools/)

  const drifted = await collectStatus(fakeCtx(), { skillRoot: '/nonexistent-skills', skillLockPath: '/nonexistent/skills.lock.json' }, { inventory: fakeInventory(), conflicts: [], execFile: bothDoctorsExec })
  assert.equal(drifted.healthy, false)
  assert.match(drifted.hints.join('\n'), /skills\.lock\.json/)
})

test('projectDoctor keeps a failed doctor reportable', () => {
  assert.deepEqual(projectDoctor({ ok: false, error: 'timeout' }), { ok: false, error: 'timeout' })
})

test('the reported value matches the advertised output schema', async () => {
  const report = await collectStatus(fakeCtx(), { toolFamilies: 'direct, session' }, { inventory: fakeInventory(), conflicts: [], execFile: bothDoctorsExec })
  assertSchemaCovers(report, STATUS_SCHEMA, 'status')
  assert.deepEqual(report.mcp.toolFamilies, ['direct', 'session'])
})

test('rendering leads with the verdict and lists the fixes', () => {
  const value = {
    healthy: false,
    skills: { 'reverse-engineer-anything': false, complete: false },
    mcp: { registeredTools: 0, prefix: 'mcp__rea__' },
    node: { found: [], selected: undefined },
    doctor: { ok: false, error: 'REA is not runnable yet' },
    conflicts: [],
    hints: ['install a node'],
  }
  const blocks = renderStatus({}, value)
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].type, 'text')
  assert.match(blocks[0].text, /^Degraded: rea_status/)
  assert.match(blocks[0].text, /MISSING/)
  assert.match(blocks[0].text, /- install a node/)
})

/** Every property in `value` must be declared by the schema, with a matching type. */
function assertSchemaCovers(value, schema, path) {
  if (value === null || value === undefined) return
  if (schema.type === 'object') {
    assert.deepEqual(Object.getOwnPropertyNames(schema.properties ?? {}).includes('__proto__'), false)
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
