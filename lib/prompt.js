// The model-facing section contributed to the system prompt.
//
// Skills are selected only when their catalog entry matches the task, so this
// short section makes the "evidence over source" rule explicit every session
// and scopes itself away when no shipped artifact is involved. Each fact appears
// once per tool-design guidance; the detailed workflow lives in the skill.

import { PROMPT_SECTION_NAME, PROMPT_SECTION_ORDER, SERVER_NAME, STATUS_TOOL_NAME } from './constants.js'

export const SECTION_NAME = PROMPT_SECTION_NAME
export const SECTION_ORDER = PROMPT_SECTION_ORDER

export const SECTION_TEXT = [
  'When a claim about behavior depends on a shipped artifact rather than on this repository — a native binary, an Electron/JavaScript bundle, a .NET assembly, an Android package, firmware, or recorded runtime and network evidence — load the `reverse-engineer-anything` skill and investigate through the `mcp__rea__*` tools (configured by the dsh-rea bundle) before explaining or reimplementing the behavior. Ordinary source-repository analysis does not need REA.',
  `If the \`mcp__${SERVER_NAME}__*\` tools are absent, call \`${STATUS_TOOL_NAME}\` for the reason instead of guessing at a repair; this bundle owns REA's registration, so \`rea setup --client dsh\` would duplicate it. Static JavaScript, .NET and artifact inspection need no decompiler; native pseudocode needs Hopper, Ghidra, IDA or Kuna.`,
].join('\n\n')
