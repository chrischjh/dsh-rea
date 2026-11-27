// A small npm-range evaluator for the fields this bundle actually reads:
// REA's `engines.node` in published manifests. Unsupported syntax returns
// `undefined` so callers report "unknown" instead of a invented verdict.
//
// Supported: `||` alternatives, space-separated AND, `^x[.y[.z]]`, `~x[.y[.z]]`,
// `>=`/`<=`/`>`/`<`/`=` with full versions, bare `x.y.z`, and bare `x` / `x.y`
// (major / minor ranges, as npm engines treats them).

import { compareVersions, parseVersion } from './semver.js'

/** Partial versions are legal in ranges (`18`, `24.2`), unlike releases. */
function parsePartial(text) {
  const match = String(text).trim().match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/)
  if (match === null) return undefined
  const parsed = { major: Number(match[1]) }
  if (match[2] !== undefined) parsed.minor = Number(match[2])
  if (match[3] !== undefined) parsed.patch = Number(match[3])
  return parsed
}

function fill(version, missingValue) {
  const parsed = typeof version === 'string' ? parsePartial(version) ?? parseVersion(version) : version
  if (parsed === undefined) return undefined
  return {
    major: parsed.major,
    minor: parsed.minor ?? missingValue,
    patch: parsed.patch ?? missingValue,
  }
}

function caretBounds(version) {
  const base = fill(version, 0)
  if (base === undefined) return undefined
  if (base.major > 0) return { min: base, max: { major: base.major + 1, minor: 0, patch: 0 } }
  if (base.minor > 0) return { min: base, max: { major: 0, minor: base.minor + 1, patch: 0 } }
  return { min: base, max: { major: 0, minor: 0, patch: base.patch + 1 } }
}

function tildeBounds(version) {
  const base = fill(version, 0)
  if (base === undefined) return undefined
  return { min: base, max: { major: base.major, minor: base.minor + 1, patch: 0 } }
}

function bareBounds(version) {
  const parsed = typeof version === 'string' ? parsePartial(version) : version
  if (parsed === undefined) return undefined
  if (parsed.patch !== undefined) return { min: fill(parsed, 0), max: fill(parsed, 0), exact: true }
  const base = fill(parsed, 0)
  if (parsed.minor !== undefined) return { min: base, max: { major: parsed.major, minor: parsed.minor + 1, patch: 0 } }
  return { min: base, max: { major: parsed.major + 1, minor: 0, patch: 0 } }
}

const COMPARATOR = /^(>=|<=|>|<|=|\^|~)\s*(\d+(?:\.\d+){0,2})$/

/** One clause of a range: `undefined` marks syntax this evaluator does not know. */
function parseClause(text) {
  const bounds = []
  for (const token of text.trim().split(/\s+/).filter((part) => part !== '')) {
    if (token === '*' || token === 'x' || token === 'X') continue
    const match = token.match(COMPARATOR)
    const operator = match === null ? '' : match[1]
    const value = match === null ? token : match[2]
    let bound
    if (operator === '^') bound = caretBounds(value)
    else if (operator === '~') bound = tildeBounds(value)
    else if (operator === '' ) bound = bareBounds(value)
    else if (operator === '=') bound = bareBounds(value)
    else {
      const parsed = fill(value, 0)
      if (parsed === undefined) return undefined
      bound = { op: operator, version: parsed }
    }
    if (bound === undefined) return undefined
    bounds.push(bound)
  }
  return bounds
}

function compareBound(version, bound) {
  const value = compareVersions(version, bound.version)
  if (value === undefined) return false
  if (bound.op === '>=') return value >= 0
  if (bound.op === '<=') return value <= 0
  if (bound.op === '>') return value > 0
  if (bound.op === '<') return value < 0
  return false
}

function withinBounds(version, bound) {
  const comparison = compareVersions(version, bound.min)
  if (comparison === undefined) return false
  if (bound.exact === true) return comparison === 0
  if (comparison < 0) return false
  return compareVersions(version, bound.max) < 0
}

/**
 * Whether `version` satisfies `range`; `undefined` when the range uses syntax
 * this module does not support.
 */
export function satisfies(version, range) {
  if (typeof range !== 'string' || range.trim() === '' || range.trim() === '*') return true
  const parsed = typeof version === 'string' ? parseVersion(version) : version
  if (parsed === undefined) return false
  for (const clause of range.split('||')) {
    const bounds = parseClause(clause)
    if (bounds === undefined) return undefined
    if (bounds.length === 0) return true
    const matched = bounds.every((bound) => (bound.op !== undefined ? compareBound(parsed, bound) : withinBounds(parsed, bound)))
    if (matched) return true
  }
  return false
}
