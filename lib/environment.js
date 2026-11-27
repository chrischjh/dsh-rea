// Environment handling for launcher-owned child processes.

/**
 * A private copy of an environment object.
 *
 * DSH's MCP client already spawns the launcher with a scrubbed environment
 * (ambient `KEY|PASSWORD|SECRET|TOKEN` names and `DSH_*` variables removed), so
 * this module only has to avoid mutating the parent's object. Secrets are never
 * added here: REA inherits exactly what the launcher received, minus nothing.
 */
export function createChildEnvironment(env = process.env) {
  const copy = {}
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string') copy[key] = value
  }
  return copy
}
