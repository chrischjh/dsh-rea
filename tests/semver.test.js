import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareVersions, isSupportedNode, parseVersion } from '../lib/semver.js'

test('parses versions with a leading v and prerelease suffixes', () => {
  assert.deepEqual(parseVersion('v24.22.1'), { major: 24, minor: 22, patch: 1, version: '24.22.1' })
  assert.equal(parseVersion('26.13.1-nightly')?.version, '26.13.1')
  assert.equal(parseVersion('not-a-version'), undefined)
})

test('enforces REA engines.node: ^22.23.4 || ^24.22.1 || >=26.12.1', () => {
  const accepted = ['22.23.4', '22.30.0', '24.22.1', '24.99.0', '26.12.1', '26.13.1', '27.0.0', '30.1.2']
  const rejected = ['18.20.0', '20.19.0', '22.23.3', '23.0.0', '24.21.0', '25.0.0', '26.12.0']
  for (const version of accepted) assert.equal(isSupportedNode(version), true, version)
  for (const version of rejected) assert.equal(isSupportedNode(version), false, version)
  assert.equal(isSupportedNode(undefined), false)
})

test('compares parsed and textual versions', () => {
  assert.equal(compareVersions('26.13.1', '26.12.1'), 1)
  assert.equal(compareVersions('24.21.0', '24.22.1'), -1)
  assert.equal(compareVersions(parseVersion('24.21.0'), '24.21.0'), 0)
  assert.equal(compareVersions('nope', '24.0.0'), undefined)
})
