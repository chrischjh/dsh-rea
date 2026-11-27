// Minimal version handling: enough to enforce REA's `engines.node` policy and
// to rank the Node.js releases found on a machine.

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)/

/**
 * Parse an `x.y.z`, `vx.y.z` or `vx.y.z-pre` version string.
 * @param {unknown} text
 * @returns {{major: number, minor: number, patch: number, version: string} | undefined}
 */
export function parseVersion(text) {
  if (typeof text !== 'string') return undefined
  const match = text.trim().match(VERSION)
  if (match === null) return undefined
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    version: `${match[1]}.${match[2]}.${match[3]}`,
  }
}

/** Compare two parsed or textual versions; `undefined` for unparsable text. */
export function compareVersions(left, right) {
  const a = typeof left === 'string' ? parseVersion(left) : left
  const b = typeof right === 'string' ? parseVersion(right) : right
  if (a === undefined || b === undefined) return undefined
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch
}

/** Whether a version satisfies one `>=` floor. */
function atLeast(version, major, minor, patch) {
  const difference = version.major - major || version.minor - minor || version.patch - patch
  return difference >= 0
}

/**
 * Whether REA accepts this Node.js release (`^22.23.4 || ^24.22.1 || >=26.12.1`).
 * Derived by hand from REA's published range: 22.x and 24.x have patch floors,
 * 26.x has a floor, and 27+ is unbounded. Odd majors (23, 25) are never accepted.
 * @param {unknown} version - `x.y.z`, `vx.y.z`, or `process.versions.node`.
 */
export function isSupportedNode(version) {
  const parsed = typeof version === 'string' ? parseVersion(version) : version
  if (parsed === undefined || parsed === null) return false
  if (parsed.major === 22) return atLeast(parsed, 22, 23, 4)
  if (parsed.major === 24) return atLeast(parsed, 24, 22, 1)
  if (parsed.major === 26) return atLeast(parsed, 26, 12, 1)
  return parsed.major >= 27
}

/** Highest version first, unparsable last. */
export function byVersionDescending(left, right) {
  const compared = compareVersions(left, right)
  if (compared === undefined) return 0
  return -compared
}
