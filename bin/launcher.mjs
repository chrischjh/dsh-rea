#!/usr/bin/env node
// stdio launcher for REA.
//
// DSH's MCP client starts this file; it finds a Node.js release REA accepts and
// a local `rea-agents` install, then execs `<node> <rea> mcp` with its own stdio
// piped byte-for-byte. MCP framing is line-delimited JSON, so a transparent
// proxy is protocol-correct; nothing here writes to stdout except the child.
//
// `--check` prints one JSON line with the plan and exits 0/1 (used by tests and
// by anyone diagnosing a row that will not start). Diagnostics go to stderr.

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { RuntimeInventory } from '../lib/discovery.js'

const plan = new RuntimeInventory().plan()

if (process.argv.includes('--check')) {
  process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`)
  process.exit(plan.ok ? 0 : 1)
}

if (!plan.ok) {
  process.stderr.write(formatFailure(plan))
  process.exit(1)
}

const child = spawn(plan.node.path, [plan.entry, 'mcp'], {
  stdio: ['pipe', 'pipe', 'pipe'],
  env: new RuntimeInventory().childEnvironment(plan.node),
  windowsHide: true,
})

child.on('error', (error) => {
  process.stderr.write(`[dsh-rea] REA could not start: ${error.message}\n`)
  process.exit(1)
})
child.on('exit', (code, signal) => {
  if (signal !== null && signal !== undefined) process.kill(process.pid, signal)
  else process.exit(code ?? 1)
})
// A closed peer is not an error worth reporting: REA treats stdin EOF as shutdown.
child.stdin.on('error', () => {})
process.stdout.on('error', () => {})
process.stdin.on('error', () => {})

process.stdin.pipe(child.stdin)
child.stdout.pipe(process.stdout)
child.stderr.pipe(process.stderr)

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => child.kill(signal))
}

function formatFailure(result) {
  const lines = [
    `[dsh-rea] REA did not start: ${result.failure.message}`,
    '',
    'Node.js candidates:',
    ...(result.nodes.length === 0
      ? ['  none found']
      : result.nodes.map((node) => `  ${node.supported ? 'ok ' : 'no '} ${node.version}  ${node.path} (${node.source})`)),
    '',
    'Fix:',
    ...result.hints.map((hint) => `  - ${hint}`),
    '',
  ]
  return lines.join('\n')
}
