// Model-facing rendering of the update and compatibility check.

import { UPDATE_TOOL_NAME } from './constants.js'

const VERDICT = {
  compatible: 'Compatible',
  incompatible: 'Incompatible',
  unknown: 'Unknown (not enough facts)',
}

/** Compact report: verdict first, then registry/runtime/skill facts, then fixes. */
export function renderUpdateCheck(_args, value) {
  const lines = [`${UPDATE_TOOL_NAME}: ${VERDICT[value.compatibility.verdict] ?? value.compatibility.verdict}`, '']
  if (value.registry.ok === true) {
    lines.push(`Latest published REA: ${value.registry.latestVersion}${value.registry.enginesNode === undefined ? '' : ` (needs Node ${value.registry.enginesNode})`}`)
  } else {
    lines.push(`npm registry: unreachable (${value.registry.error})`)
  }
  lines.push(`Local install: ${value.installed === undefined ? 'none found' : `${value.installed.version} (${value.installed.source})`}${value.upToDate === true ? ' — up to date' : ''}`)
  lines.push(`Bundled skill pinned to: REA ${value.skill.pinnedVersion ?? 'unknown'} (${value.skill.current ? 'current' : 'STALE — re-vendor after updating'})`)
  if (value.runtime !== undefined) {
    lines.push(`Runtime requirement: ${value.runtime.rangeKnown ? `Node ${value.runtime.range}` : 'unknown range'} → satisfied by ${value.runtime.satisfying.length === 0 ? 'no release found here' : value.runtime.satisfying.join(', ')}`)
  }
  for (const blocker of value.compatibility.blockers) lines.push(`Blocker: ${blocker}`)
  if (value.compatibility.advisories.length > 0) {
    lines.push('', 'Notes:', ...value.compatibility.advisories.map((advisory) => `- ${advisory}`))
  }
  if (value.hints.length > 0) lines.push('', 'Next:', ...value.hints.map((hint) => `- ${hint}`))
  return [{ type: 'text', text: lines.join('\n') }]
}
