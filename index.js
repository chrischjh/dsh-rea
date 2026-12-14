/**
 * dsh-rea — REA (Reverse Engineer Anything) for DeepSeek Harness.
 *
 * This Host half owns four contributions; the MCP connection is a separate
 * patch row so it can be switched off without losing them:
 *
 *   1. the vendored `reverse-engineer-anything` skill, registered on ctx.skills;
 *   2. one short system-prompt section pointing shipped-artifact work at that
 *      skill and the `mcp__rea__*` tools;
 *   3. `rea_status` (self-check): skill registration + lock drift, bridged-tool
 *      count, launcher runtime plan, `rea doctor` providers, REA's own
 *      `rea mcp doctor` adapter check, duplicate registrations;
 *   4. `rea_update_check`: latest published REA vs this bundle's contract —
 *      engines.node satisfiability, skill pin currency, installed version —
 *      with `compatible` / `incompatible` / `unknown` verdicts.
 *
 * Both tools are read-only; the detail page exposes them through the
 * same-origin /rea/status and /rea/update-check routes.
 */

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { STATUS_ROUTE, STATUS_TOOL_NAME, UPDATE_ROUTE, UPDATE_TOOL_NAME } from './lib/constants.js'
import { SECTION_NAME, SECTION_ORDER, SECTION_TEXT } from './lib/prompt.js'
import { registerSkillsEffect } from './lib/skills.js'
import { createStatusRoute, createUpdateRoute } from './lib/route.js'
import { createStatusTool } from './lib/tool.js'
import { createUpdateTool } from './lib/tool.js'

export const name = 'dsh-rea'

const here = dirname(fileURLToPath(import.meta.url))

export function apply(ctx, rowConfig = {}) {
  const log = (message) => {
    const logger = ctx.logger
    if (logger !== undefined && typeof logger.warn === 'function') logger.warn(`dsh-rea: ${message}`)
  }
  // The readiness/update tools need the vendored skill's location to check lock
  // drift and the pin; the row config may override either.
  const config = {
    ...rowConfig,
    skillRoot: rowConfig.skillRoot ?? join(here, 'skills'),
    skillLockPath: rowConfig.skillLockPath ?? join(here, 'skills.lock.json'),
  }

  const skillsEffect = registerSkillsEffect(ctx, {
    root: config.skillRoot,
    lockPath: config.skillLockPath,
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

  // The tool registry also belongs to the preset composition, which can mount
  // after bundle rows: reading it once at apply time lost the two tools on
  // newer hosts. Inject it, and keep the direct read for hosts without inject.
  const registerTools = (scoped) => {
    const tools = scoped.get('tools')
    if (tools === undefined || typeof tools.register !== 'function') {
      log('ctx.tools is unavailable; the rea_status and rea_update_check tools were not registered')
      return
    }
    scoped.effect(() => tools.register(createStatusTool(scoped, config)), 'dsh-rea status tool')
    scoped.effect(() => tools.register(createUpdateTool(scoped, config)), 'dsh-rea update-check tool')
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['tools'], (scoped) => registerTools(scoped !== null && typeof scoped === 'object' ? scoped : ctx))
  } else {
    registerTools(ctx)
  }

  // The web server belongs to the preset composition, which mounts after bundle
  // rows, so ctx.get('webServer') is routinely undefined at startup.
  const registerRoutes = (scoped) => {
    const webServer = scoped.get('webServer')
    if (webServer === undefined || typeof webServer.register !== 'function') {
      log(`ctx.webServer is unavailable; ${STATUS_ROUTE} and ${UPDATE_ROUTE} were not registered`)
      return
    }
    scoped.effect(() => webServer.register(createStatusRoute(scoped, config, log)), 'dsh-rea status route')
    scoped.effect(() => webServer.register(createUpdateRoute(scoped, config, log)), 'dsh-rea update route')
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (scoped) => registerRoutes(scoped !== null && typeof scoped === 'object' ? scoped : ctx))
  } else {
    registerRoutes(ctx)
  }

  return { tools: [STATUS_TOOL_NAME, UPDATE_TOOL_NAME] }
}
