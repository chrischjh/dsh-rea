import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { addendumFor, readSkill, registrationFor, skillLockDrift } from '../lib/skills.js'

const ROOT = fileURLToPath(new URL('../skills', import.meta.url))
const SKILL_DIR = fileURLToPath(new URL('../skills/reverse-engineer-anything', import.meta.url))
const LOCK = fileURLToPath(new URL('../skills.lock.json', import.meta.url))

test('reads the vendored REA skill frontmatter', () => {
  const skill = readSkill(SKILL_DIR)
  assert.equal(skill.name, 'reverse-engineer-anything')
  assert.equal(typeof skill.description, 'string')
  assert.equal(skill.description.length > 40, true)
  assert.equal(skill.upstreamVersion, '63')
  assert.match(skill.body, /^# REA/m)
})

test('appends DeepSeek Harness guidance without touching the vendored body', () => {
  const skill = readSkill(SKILL_DIR)
  const registration = registrationFor(skill)
  assert.equal(registration.content, `${skill.body.trimEnd()}${addendumFor(skill)}`)
  assert.equal(registration.name, 'reverse-engineer-anything')
  assert.equal(registration.provider, 'dsh-rea')
  assert.deepEqual(registration.resourceBase, { kind: 'directory', path: SKILL_DIR })
  assert.match(registration.content, /## In DeepSeek Harness \(dsh-rea bundle\)/)
  assert.match(registration.content, /mcp__rea__<tool>/)
  assert.match(registration.content, /do not run `rea setup --client dsh`/)
  assert.equal(registration.content.endsWith('\n'), true)
})

test('the vendored files still match skills.lock.json', () => {
  assert.equal(skillLockDrift(ROOT, LOCK), undefined)
})

test('reports drifted vendored files instead of failing silently', () => {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-rea-lock-'))
  writeFileSync(join(directory, 'SKILL.md'), 'changed upstream\n')
  writeFileSync(join(directory, 'lock.json'), JSON.stringify({ files: { 'SKILL.md': 'deadbeef' } }))
  assert.deepEqual(skillLockDrift(directory, join(directory, 'lock.json')), ['SKILL.md'])
})
