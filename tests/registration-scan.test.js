import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { scanRegistrationConflicts } from '../lib/registration-scan.js'

function patchFile(layer, body) {
  const directory = mkdtempSync(join(tmpdir(), `dsh-rea-${layer}-`))
  const path = join(directory, 'cordis.patch.yml')
  writeFileSync(path, body)
  return { path, layer }
}

const OWN_ROW = `# comment
- insert:
    - id: mcp-codegraph
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: codegraph
    - id: dsh-rea-mcp
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: rea
`

test('this bundle row is not a conflict', () => {
  assert.deepEqual(scanRegistrationConflicts([patchFile('home', OWN_ROW)]), [])
})

test('a setup-owned rea row is reported with its id', () => {
  const body = `${OWN_ROW}
- insert:
    - id: rea-mcp
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: rea
        transport: stdio
`
  const conflicts = scanRegistrationConflicts([patchFile('home', body)])
  assert.equal(conflicts.length, 1)
  assert.equal(conflicts[0].layer, 'home')
  assert.deepEqual(conflicts[0].ids, ['rea-mcp'])
})

test('unrelated server names and missing files are ignored', () => {
  const body = `- insert:
    - id: not-rea
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: rea-not-really
`
  assert.deepEqual(scanRegistrationConflicts([patchFile('profile', body)]), [])
  assert.deepEqual(scanRegistrationConflicts([{ path: '/nonexistent/cordis.patch.yml', layer: 'profile' }]), [])
})
