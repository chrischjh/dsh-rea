import assert from 'node:assert/strict'
import { test } from 'node:test'
import { satisfies } from '../lib/range.js'

test('evaluates REA-style OR-of-clauses ranges', () => {
  const range = '^22.23.4 || ^24.22.1 || >=26.12.1'
  assert.equal(satisfies('26.13.1', range), true)
  assert.equal(satisfies('26.12.1', range), true)
  assert.equal(satisfies('26.12.0', range), false)
  assert.equal(satisfies('24.22.1', range), true)
  assert.equal(satisfies('24.21.0', range), false)
  assert.equal(satisfies('22.23.4', range), true)
  assert.equal(satisfies('22.23.3', range), false)
  assert.equal(satisfies('23.0.0', range), false)
  assert.equal(satisfies('27.0.0', range), true)
})

test('evaluates caret, tilde, comparators and partial versions', () => {
  assert.equal(satisfies('24.99.0', '^24.22.1'), true)
  assert.equal(satisfies('25.0.0', '^24.22.1'), false)
  assert.equal(satisfies('24.22.1', '~24.22.1'), true)
  assert.equal(satisfies('24.23.0', '~24.22.1'), false)
  assert.equal(satisfies('26.13.1', '>=18'), true)
  assert.equal(satisfies('18.0.0', '>=18.17.0'), false)
  assert.equal(satisfies('24.5.0', '24'), true)
  assert.equal(satisfies('25.0.0', '24'), false)
  assert.equal(satisfies('24.2.9', '>=24.2 <25'), true)
  assert.equal(satisfies('25.0.0', '>=24.2 <25'), false)
  assert.equal(satisfies('6.10.1', '6.10.1'), true)
  assert.equal(satisfies('6.10.2', '6.10.1'), false)
})

test('empty and star ranges accept everything; unknown syntax reports unknown', () => {
  assert.equal(satisfies('1.2.3', '*'), true)
  assert.equal(satisfies('1.2.3', ''), true)
  // One matched clause decides the range even when another is unsupported.
  assert.equal(satisfies('26.13.1', '>=26 || latest'), true)
  assert.equal(satisfies('25.0.0', '>=26 || latest'), undefined)
  assert.equal(satisfies('nope', '>=18'), false)
})
