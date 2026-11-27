// REA's own adapter self-check, run through the runtime the launcher selected:
// `rea mcp doctor` starts the stdio adapter, negotiates initialize, compares the
// tool/prompt inventory against the build-time catalog, and performs one real
// target-free request (`binary_session`). It proves the server runs; DSH-side
// registration is checked separately on ctx.tools.

import { execFile } from 'node:child_process'

const MAX_BUFFER = 8 * 1024 * 1024

/** Run the adapter check and reduce it to the reported facts. */
export async function runAdapterCheck({ nodePath, entry, timeoutMs = 25000, signal, execFile: execute = execFile } = {}) {
  if (nodePath === undefined || entry === undefined) return { ok: false, error: 'no runnable REA install' }
  return await new Promise((resolve) => {
    execute(nodePath, [entry, 'mcp', 'doctor', '--json'], { timeout: timeoutMs, maxBuffer: MAX_BUFFER, encoding: 'utf8', windowsHide: true, signal }, (error, stdout) => {
      if ((error !== undefined && error !== null) && stdout === '') {
        resolve({ ok: false, error: describe(error) })
        return
      }
      try {
        resolve({ ok: true, data: normalize(JSON.parse(stdout)) })
      } catch {
        resolve({ ok: false, error: 'mcp doctor output was not JSON' })
      }
    })
  })
}

export function normalize(data) {
  return {
    healthy: data?.healthy === true,
    server: { name: data?.server?.name, version: data?.server?.version, protocolVersion: data?.server?.protocol_version },
    inventory: {
      tools: {
        expected: data?.inventory?.tools?.expected,
        observed: data?.inventory?.tools?.observed,
        missing: data?.inventory?.tools?.missing ?? [],
      },
      prompts: {
        expected: data?.inventory?.prompts?.expected,
        observed: data?.inventory?.prompts?.observed,
      },
    },
    catalogMatches: data?.identity?.expected_catalog_digest === undefined || data?.identity?.expected_catalog_digest === data?.identity?.observed_catalog_digest,
    requestFlow: data?.checks?.find((check) => check.name === 'request-flow')?.ok === true,
    checks: (Array.isArray(data?.checks) ? data.checks : []).map((check) => ({ name: check.name, ok: check.ok === true, detail: check.detail })),
  }
}

function describe(error) {
  if (error?.code === 'ETIMEDOUT' || error?.killed === true) return 'rea mcp doctor timed out'
  return error?.message ?? String(error)
}
