// `rea doctor --json` through the selected runtime, normalized to the few facts
// the readiness tool and the detail page show.

import { execFile } from 'node:child_process'

const MAX_BUFFER = 8 * 1024 * 1024

/** Run the doctor command and parse its JSON document. */
export async function runReaDoctor({ nodePath, entry, timeoutMs = 15000, signal, execFile: execute = execFile } = {}) {
  if (nodePath === undefined || entry === undefined) return { ok: false, error: 'no runnable REA install' }
  return await new Promise((resolve) => {
    execute(nodePath, [entry, 'doctor', '--json'], { timeout: timeoutMs, maxBuffer: MAX_BUFFER, encoding: 'utf8', windowsHide: true, signal }, (error, stdout) => {
      if (error !== undefined && error !== null && stdout === '') {
        resolve({ ok: false, error: describe(error) })
        return
      }
      try {
        resolve({ ok: true, data: normalizeDoctor(JSON.parse(stdout)) })
      } catch {
        resolve({ ok: false, error: 'doctor output was not JSON' })
      }
    })
  })
}

/** Reduce REA's doctor document to the fields worth showing a reader. */
export function normalizeDoctor(data) {
  const catalog = data?.identity?.catalog?.counts ?? {}
  const checks = Array.isArray(data?.scope_checks) ? data.scope_checks : []
  return {
    environmentHealthy: data?.environment_healthy === true,
    node: pickCheck(checks, 'node'),
    host: pickCheck(checks, 'host'),
    providers: (Array.isArray(data?.providerInspections) ? data.providerInspections : []).map((provider) => ({
      id: provider.id,
      configured: provider.configured === true,
      available: provider.available === true,
      remediation: provider.checks?.find((check) => check.ok === false)?.remediation,
    })),
    catalog: { mcpTools: catalog.mcp_tools, cliCommands: catalog.cli_commands },
    registrations: (Array.isArray(data?.identity?.registrations) ? data.identity.registrations : []).map((registration) => ({
      client: registration.client,
      state: registration.state,
      configPath: registration.config_path,
    })),
    skill: data?.identity?.skill?.state,
    checks: checks.map((check) => ({
      name: check.name,
      ok: check.ok === true,
      classification: check.classification,
      detail: check.detail,
      remediation: check.remediation,
    })),
  }
}

function pickCheck(checks, name) {
  const check = checks.find((candidate) => candidate.name === name)
  return check === undefined ? undefined : { ok: check.ok === true, value: check.detail ?? check.details?.version }
}

function describe(error) {
  if (error?.code === 'ETIMEDOUT' || error?.killed === true) return 'rea doctor timed out'
  return error?.message ?? String(error)
}
