// The read-only `rea_status` tool: the agent's way to learn why REA is not
// answering, without spawning a second analysis process or guessing at a repair.

import { STATUS_TOOL_NAME, SERVER_NAME } from './constants.js'
import { collectStatus, renderStatus } from './status.js'

const NODE_PROPERTIES = {
  path: { type: 'string' },
  version: { type: 'string' },
  supported: { type: 'boolean' },
  source: { type: 'string' },
}

const PROVIDER_PROPERTIES = {
  id: { type: 'string' },
  configured: { type: 'boolean' },
  available: { type: 'boolean' },
  remediation: { type: 'string' },
}

const REGISTRATION_PROPERTIES = {
  client: { type: 'string' },
  state: { type: 'string' },
  configPath: { type: 'string' },
}

/** JSON schema of the value `collectStatus` returns. */
export const STATUS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    checkedAt: { type: 'string' },
    healthy: { type: 'boolean' },
    skills: {
      type: 'object',
      additionalProperties: false,
      properties: {
        complete: { type: 'boolean' },
        error: { type: 'string' },
        'reverse-engineer-anything': { type: 'boolean' },
      },
    },
    node: {
      type: 'object',
      additionalProperties: false,
      properties: {
        found: { type: 'array', items: { type: 'object', additionalProperties: false, properties: NODE_PROPERTIES } },
        selected: { type: 'object', additionalProperties: false, properties: NODE_PROPERTIES },
      },
    },
    rea: {
      type: 'object',
      additionalProperties: false,
      properties: { entry: { type: 'string' }, version: { type: 'string' }, source: { type: 'string' } },
    },
    mcp: {
      type: 'object',
      additionalProperties: false,
      properties: {
        serverName: { type: 'string' },
        prefix: { type: 'string' },
        registeredTools: { type: 'number' },
        toolFamilies: { type: 'array', items: { type: 'string' } },
      },
    },
    providers: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ready: { type: 'array', items: { type: 'string' } },
        inspected: { type: 'array', items: { type: 'object', additionalProperties: false, properties: PROVIDER_PROPERTIES } },
      },
    },
    doctor: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ok: { type: 'boolean' },
        error: { type: 'string' },
        environmentHealthy: { type: 'boolean' },
        catalog: {
          type: 'object',
          additionalProperties: false,
          properties: { mcpTools: { type: 'number' }, cliCommands: { type: 'number' } },
        },
        providers: { type: 'array', items: { type: 'object', additionalProperties: false, properties: PROVIDER_PROPERTIES } },
        registrations: { type: 'array', items: { type: 'object', additionalProperties: false, properties: REGISTRATION_PROPERTIES } },
        node: {
          type: 'object',
          additionalProperties: false,
          properties: { ok: { type: 'boolean' }, value: { type: 'string' } },
        },
        host: {
          type: 'object',
          additionalProperties: false,
          properties: { ok: { type: 'boolean' }, value: { type: 'string' } },
        },
      },
    },
    conflicts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          path: { type: 'string' },
          layer: { type: 'string' },
          ids: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    failure: {
      type: 'object',
      additionalProperties: false,
      properties: { code: { type: 'string' }, message: { type: 'string' } },
    },
    hints: { type: 'array', items: { type: 'string' } },
  },
}

/** Tool definition for `ctx.tools.register`. */
export function createStatusTool(ctx, config = {}) {
  return {
    name: STATUS_TOOL_NAME,
    description: `Report whether the dsh-rea kit is ready right now: whether the bundled \`reverse-engineer-anything\` skill is registered and discovery completed, whether any \`mcp__${SERVER_NAME}__*\` tools are registered in this DSH, which Node.js release and REA install the stdio launcher would use, and what \`rea doctor\` says about providers and the dsh registration. Also reports a duplicate \`${SERVER_NAME}\` registration from \`rea setup --client dsh\` that would collide with this bundle's row. Read-only: starts no analysis, opens no target, and runs \`rea doctor\` only when a runnable install exists.`,
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: { schema: STATUS_SCHEMA, render: renderStatus },
    timeoutMs: 60000,
    presentCall() {
      return { card: 'generic', title: 'REA readiness', kind: 'read' }
    },
    async execute(_args, exec) {
      return await collectStatus(ctx, config, { signal: exec.signal })
    },
  }
}
