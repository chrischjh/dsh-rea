/**
 * dsh-rea — REA (Reverse Engineer Anything) for DeepSeek Harness.
 *
 * This Host half owns three contributions; the MCP connection is a separate
 * patch row so it can be switched off without losing them:
 *
 *   1. the vendored `reverse-engineer-anything` skill, registered on ctx.skills;
 *   2. one short system-prompt section pointing shipped-artifact work at that
 *      skill and the `mcp__rea__*` tools;
 *   3. a read-only `rea_status` tool plus a same-origin `/rea/status` route for
 *      the detail page — both report the launcher's runtime choice, REA's own
 *      doctor output, registered tools, and duplicate registrations.
 */

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { STATUS_ROUTE, STATUS_TOOL_NAME } from './lib/constants.js'
import { SECTION_NAME, SECTION_ORDER, SECTION_TEXT } from './lib/prompt.js'
import { registerSkillsEffect } from './lib/skills.js'
import { createStatusRoute } from './lib/route.js'
import { createStatusTool } from './lib/tool.js'

export const name = 'dsh-rea'

const here = dirname(fileURLToPath(import.meta.url))

export function apply(ctx, config = {}) {
  const log = (message) => {
    const logger = ctx.logger
    if (logger !== undefined && typeof logger.warn === 'function') logger.warn(`dsh-rea: ${message}`)
  }

  const skillsEffect = registerSkillsEffect(ctx, {
    root: join(here, 'skills'),
    lockPath: join(here, 'skills.lock.json'),
    log,
  })
  if (skillsEffect === undefined) log('ctx.skills is unavailable; the bundled REA skill was not registered')
  else ctx.effect(skillsEffect, 'dsh-rea skills')

  const systemPrompt = ctx.get('systemPrompt')
  if (systemPrompt !== undefined && typeof systemPrompt.section === 'function') {
    ctx.effect(
      () => systemPrompt.section({ name: SECTION_NAME, order: SECTION_ORDER, text: SECTION_TEXT }),
      'dsh-rea prompt section',
    )
  }

  const tools = ctx.get('tools')
  if (tools !== undefined && typeof tools.register === 'function') {
    ctx.effect(() => tools.register(createStatusTool(ctx, config)), 'dsh-rea status tool')
  } else {
    log('ctx.tools is unavailable; the rea_status tool was not registered')
  }

  // The web server belongs to the preset composition, which mounts after bundle
  // rows, so ctx.get('webServer') is routinely undefined at startup.
  const registerRoute = (scoped) => {
    const webServer = scoped.get('webServer')
    if (webServer === undefined || typeof webServer.register !== 'function') {
      log(`ctx.webServer is unavailable; ${STATUS_ROUTE} was not registered`)
      return
    }
    scoped.effect(() => webServer.register(createStatusRoute(scoped, config, log)), 'dsh-rea status route')
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (scoped) => registerRoute(scoped !== null && typeof scoped === 'object' ? scoped : ctx))
  } else {
    registerRoute(ctx)
  }

  return { tools: [STATUS_TOOL_NAME] }
}
