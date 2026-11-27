// Readiness of the whole kit: the bundled skill, the bridged tools, the
// runtime the launcher would use, REA's own doctor report, and duplicate
// registrations that would collide with this bundle's row.
//
// Everything here is read-only. `rea doctor` is the only process started, and
// only when a runnable REA install was found.

import { RuntimeInventory } from './discovery.js'
import { runReaDoctor } from './doctor.js'
import { runAdapterCheck } from './adapter.js'
import { skillLockDrift } from './skills.js'
import { scanRegistrationConflicts } from './registration-scan.js'
import { SKILL_NAMES, SERVER_NAME, STATUS_TOOL_NAME } from './constants.js'

export const DEFAULT_STATUS_CONFIG = { doctorTimeoutMs: 15000, adapterTimeoutMs: 25000 }

/** Count the bridged tools currently visible to this agent. */
export function countRegisteredTools(ctx) {
  const tools = ctx.get('tools')
  if (tools === undefined || typeof tools.definitions !== 'function') return 0
  try {
    const prefix = `mcp__${SERVER_NAME}__`
    return tools.definitions().filter((definition) => definition.name.startsWith(prefix)).length
  } catch {
    return 0
  }
}

/** Skill presence from the registry snapshot; an incomplete provider never reads as healthy. */
export async function collectSkills(ctx, signal) {
  const skills = ctx.get('skills')
  const result = {}
  for (const name of SKILL_NAMES) result[name] = false
  if (skills === undefined || typeof skills.snapshot !== 'function') return { ...result, complete: false, error: 'ctx.skills is unavailable' }
  try {
    const snapshot = await skills.snapshot({ signal })
    const names = new Set((snapshot.skills ?? []).map((skill) => skill.name))
    for (const name of SKILL_NAMES) result[name] = names.has(name)
    return { ...result, complete: snapshot.complete === true }
  } catch (error) {
    return { ...result, complete: false, error: error?.message ?? String(error) }
  }
}

/**
 * Collect the readiness report.
 * @param ctx - Host context of the bundle plugin
 * @param config - `dsh-rea` row config (`nodePath`, `entry`, `doctorTimeoutMs`)
 * @param options - `{ signal, inventory, conflicts, execFile }` for cancellation and tests
 */
export async function collectStatus(ctx, config = {}, options = {}) {
  const inventory = options.inventory ?? new RuntimeInventory(config.nodePath === undefined ? {} : { env: { ...process.env, REA_NODE: config.nodePath } })
  const plan = inventory.plan()
  const registeredTools = countRegisteredTools(ctx)
  const skills = await collectSkills(ctx, options.signal)
  const conflicts = options.conflicts ?? scanRegistrationConflicts()
  const drift = config.skillRoot === undefined ? undefined : skillLockDrift(config.skillRoot, config.skillLockPath)
  const [doctor, adapter] = plan.ok ? await Promise.all([
    runReaDoctor({ nodePath: plan.node.path, entry: plan.entry, timeoutMs: config.doctorTimeoutMs ?? DEFAULT_STATUS_CONFIG.doctorTimeoutMs, signal: options.signal, execFile: options.execFile }),
    runAdapterCheck({ nodePath: plan.node.path, entry: plan.entry, timeoutMs: config.adapterTimeoutMs ?? DEFAULT_STATUS_CONFIG.adapterTimeoutMs, signal: options.signal, execFile: options.execFile }),
  ]) : [{ ok: false, error: 'REA is not runnable yet' }, { ok: false, error: 'REA is not runnable yet' }]

  const skillsPresent = SKILL_NAMES.every((name) => skills[name] === true)
  const healthy = plan.ok && registeredTools > 0 && conflicts.length === 0 && skillsPresent && skills.complete === true && drift === undefined && doctor.ok && adapter.ok === true && adapter.data?.healthy === true
  const hints = buildHints({ plan, registeredTools, conflicts, skillsPresent, skills, drift, doctor, adapter })
  const doctorView = projectDoctor(doctor)
  const ready = (doctorView.providers ?? []).filter((provider) => provider.available === true).map((provider) => provider.id)

  return {
    checkedAt: new Date().toISOString(),
    healthy,
    skills: drift === undefined ? skills : { ...skills, drift },
    node: plan.nodes.find((node) => node.supported) === undefined
      ? { found: plan.nodes }
      : { found: plan.nodes, selected: plan.nodes.find((node) => node.supported) },
    mcp: {
      serverName: SERVER_NAME,
      prefix: `mcp__${SERVER_NAME}__`,
      registeredTools,
      ...toolFamilies(config),
    },
    providers: { ready, inspected: doctorView.providers ?? [] },
    doctor: doctorView,
    adapter: projectAdapter(adapter),
    conflicts,
    hints,
    ...(plan.ok ? { rea: { entry: plan.entry, version: plan.reaVersion, source: plan.reaSource } } : {}),
    ...(plan.ok ? {} : { failure: { code: plan.failure.code, message: plan.failure.message } }),
  }
}

/** The doctor facts this kit reports; everything else stays in REA's own output. */
export function projectDoctor(doctor) {
  if (doctor.ok !== true) return { ok: false, error: doctor.error ?? 'rea doctor failed' }
  const data = doctor.data
  return {
    ok: true,
    environmentHealthy: data.environmentHealthy,
    catalog: data.catalog,
    providers: data.providers.map((provider) => ({
      id: provider.id,
      configured: provider.configured,
      available: provider.available,
      ...(typeof provider.remediation === 'string' ? { remediation: provider.remediation } : {}),
    })),
    registrations: data.registrations,
    ...(data.node === undefined ? {} : { node: data.node }),
    ...(data.host === undefined ? {} : { host: data.host }),
  }
}

/** Configured tool family list, when the row narrowed the catalog. */
function toolFamilies(config) {
  if (typeof config.toolFamilies !== 'string' || config.toolFamilies.trim() === '') return {}
  return { toolFamilies: config.toolFamilies.split(',').map((family) => family.trim()).filter((family) => family !== '') }
}

function buildHints({ plan, registeredTools, conflicts, skillsPresent, skills, drift, doctor, adapter }) {
  const hints = plan.ok ? [] : [...plan.hints]
  if (plan.ok && registeredTools === 0) {
    hints.push('No bridged REA tool is registered: the `dsh-rea-mcp` row is disabled, still starting, or its startup failed. Restart that row in Plugins; the Host log carries the launcher stderr with the exact reason.')
  }
  for (const conflict of conflicts) {
    hints.push(`\`serverName: ${SERVER_NAME}\` is also claimed by ${conflict.ids.join(', ')} in ${conflict.path} (${conflict.layer} layer); one of those rows will fail to load. Remove the setup-owned row, or remove this bundle's \`dsh-rea-mcp\` row, so a single row owns the name.`)
  }
  if (skillsPresent === false) hints.push('The bundled `reverse-engineer-anything` skill is not registered; enable the `dsh-rea` row.')
  else if (skills.complete === false) hints.push('Skill discovery has not completed yet; retry after the next turn.')
  if (drift !== undefined) hints.push(`Vendored skill files differ from skills.lock.json: ${drift.join(', ')}; re-run scripts/sync-skill.mjs or reinstall the bundle.`)
  if (doctor.ok === false) hints.push(`\`rea doctor\` could not run: ${doctor.error}`)
  else if (doctor.data.environmentHealthy === false && doctor.data.providers.every((provider) => provider.available === false)) {
    hints.push('REA runs, but no deep analysis provider is configured (Hopper, Ghidra, IDA or Kuna). Static JavaScript, .NET, artifact and application tools still work; set a provider only if native pseudocode is needed.')
  }
  if (adapter.ok === false) hints.push(`The MCP adapter check failed: ${adapter.error}`)
  else if (adapter.data?.healthy === false) hints.push(`The REA MCP adapter reports unhealthy: ${(adapter.data.checks ?? []).filter((check) => check.ok === false).map((check) => `${check.name} (${check.detail ?? 'failed'})`).join('; ') || 'see rea mcp doctor --json'}.`)
  return hints
}

/** The adapter-check facts the readiness tool reports. */
export function projectAdapter(adapter) {
  if (adapter.ok !== true) return { ok: false, error: adapter.error ?? 'rea mcp doctor failed' }
  return {
    ok: true,
    healthy: adapter.data.healthy,
    server: adapter.data.server,
    inventory: adapter.data.inventory,
    catalogMatches: adapter.data.catalogMatches,
    requestFlow: adapter.data.requestFlow,
    checks: adapter.data.checks,
  }
}

/** Model-facing rendering: facts first, then the fixes. */
export function renderStatus(_args, value) {
  const lines = [
    `${value.healthy ? 'Healthy' : 'Degraded'}: ${STATUS_TOOL_NAME}`,
    '',
    `Skill (reverse-engineer-anything): ${value.skills['reverse-engineer-anything'] ? 'registered' : 'MISSING'}${value.skills.complete === true ? '' : ' (discovery INCOMPLETE)'}${value.skills.drift === undefined ? '' : ' (VENDORED FILES DRIFTED)'}`,
    `Bridged tools registered: ${value.mcp.registeredTools} under ${value.mcp.prefix}*`,
  ]
  if (value.rea !== undefined) lines.push(`REA install: ${value.rea.version} (${value.rea.source}) at ${value.rea.entry}`)
  const selected = value.node.selected
  lines.push(`Node.js selected: ${selected === undefined ? 'none supported' : `${selected.version} at ${selected.path}`}`)
  if (value.node.found.length > 0) {
    lines.push(`Node.js found: ${value.node.found.map((node) => `${node.version}${node.supported ? '' : ' (unsupported)'} ${node.path}`).join('; ')}`)
  }
  if (value.doctor.ok === true) {
    const catalog = value.doctor.catalog
    lines.push(`REA catalog: ${catalog.mcpTools ?? '?'} MCP tools, ${catalog.cliCommands ?? '?'} CLI commands`)
    const adapter = value.adapter
    if (adapter?.ok === true) {
      lines.push(`MCP adapter: ${adapter.healthy ? 'healthy' : 'UNHEALTHY'} (${adapter.server?.name ?? '?'} ${adapter.server?.version ?? '?'}, protocol ${adapter.server?.protocolVersion ?? '?'}, tools ${adapter.inventory?.tools?.observed ?? '?'}/${adapter.inventory?.tools?.expected ?? '?'}, request flow ${adapter.requestFlow ? 'ok' : 'FAILED'})`)
    } else if (adapter?.error !== undefined) {
      lines.push(`MCP adapter: not checkable (${adapter.error})`)
    }
    lines.push(`Providers ready: ${value.providers.ready.length === 0 ? 'none' : value.providers.ready.join(', ')}`)
    const dsh = value.doctor.registrations.find((registration) => registration.client === 'dsh')
    if (dsh !== undefined) lines.push(`rea doctor (dsh registration): ${dsh.state}`)
  } else if (value.doctor.error !== undefined) {
    lines.push(`rea doctor: unavailable (${value.doctor.error})`)
  }
  if (value.failure !== undefined) lines.push(`Stop reason: ${value.failure.code}: ${value.failure.message}`)
  for (const conflict of value.conflicts) lines.push(`Duplicate ${SERVER_NAME} registration: ${conflict.ids.join(', ')} in ${conflict.path}`)
  if (value.hints.length > 0) lines.push('', 'Next:', ...value.hints.map((hint) => `- ${hint}`))
  return [{ type: 'text', text: lines.join('\n') }]
}
