/** Shared identifiers for the dsh-rea bundle. */

/** npm package that provides the `rea` CLI and MCP server. */
export const REA_NPM_NAME = 'rea-agents'

/** REA release this bundle vendors its skill from and recommends when none is installed. */
export const REA_PINNED_VERSION = '6.10.1'

/** Node.js releases REA accepts (`package.json#engines.node` of rea-agents). */
export const REA_NODE_RANGE = '^22.23.4 || ^24.22.1 || >=26.12.1'

/** Public namespace of the bridged tools: `mcp__rea__<tool>`. */
export const SERVER_NAME = 'rea'

/** Prompt/tool/locale identifiers. */
export const PACKAGE_NAME = 'dsh-rea'
export const MCP_ROW_ID = 'dsh-rea-mcp'
export const PLUGIN_ROW_ID = 'dsh-rea'
export const STATUS_TOOL_NAME = 'rea_status'
export const STATUS_ROUTE = '/rea/status'
export const UPDATE_TOOL_NAME = 'rea_update_check'
export const UPDATE_ROUTE = '/rea/update-check'
export const LOCALE_NAMESPACE = 'dsh-rea'
export const PROMPT_SECTION_NAME = 'dsh-rea:workflow'
/** Right after the MCP_SERVERS section (3100) that lists the bridged tools. */
export const PROMPT_SECTION_ORDER = 3102
export const SKILL_NAMES = ['reverse-engineer-anything']
