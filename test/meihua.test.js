import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyze, cast, normalizeDongyao, MeihuaInputError, INFO_MAX_LEN } from '../src/meihua.js'
import { BAGUA_BY_NUMBER, BAGUA_GUACI, WUHANG_RELATION } from '../src/data.js'
import { createMeihuaTool, MEIHUA_TOOL_NAME, OUTPUT_SCHEMA } from '../src/tool.js'
import {
  installMeihuaSkillsForAgents,
  loadMeihuaSkill,
  parseSkillDocument,
  registerMeihuaSkill,
  SKILL_NAME,
} from '../src/skill.js'
import { apply, inject, name as pluginName } from '../index.js'

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/reference-cases.json', import.meta.url), 'utf8'),
)
const skillFile = fileURLToPath(new URL('../skill/SKILL.md', import.meta.url))
const skillDir = fileURLToPath(new URL('../skill/', import.meta.url))

function schemaFailures(value, schema, path = '$') {
  const failures = []
  if (schema.const !== undefined && value !== schema.const) failures.push(`${path}: expected const ${JSON.stringify(schema.const)}`)
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) failures.push(`${path}: not in enum`)
  if (schema.type !== undefined) {
    const ok = schema.type === 'object'
      ? value !== null && typeof value === 'object' && !Array.isArray(value)
      : schema.type === 'array'
        ? Array.isArray(value)
        : schema.type === 'integer'
          ? typeof value === 'number' && Number.isInteger(value)
          : schema.type === 'number'
            ? typeof value === 'number' && Number.isFinite(value)
            : schema.type === 'null'
              ? value === null
              : typeof value === schema.type
    if (!ok) {
      failures.push(`${path}: expected ${schema.type}, got ${value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value}`)
      return failures
    }
  }
  if (Array.isArray(value) && schema.items !== undefined) {
    value.forEach((item, index) => failures.push(...schemaFailures(item, schema.items, `${path}[${index}]`)))
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value) && schema.properties !== undefined) {
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) failures.push(`${path}: missing required property ${key}`)
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(schema.properties, key)) failures.push(`${path}: unexpected property ${key}`)
      }
    }
    for (const [key, childSchema] of Object.entries(schema.properties)) {
      if (Object.hasOwn(value, key)) failures.push(...schemaFailures(value[key], childSchema, `${path}.${key}`))
    }
  }
  return failures
}

test('matches the original Python CLI on every reference fixture case', () => {
  assert.ok(fixture.length >= 30)
  for (const [index, item] of fixture.entries()) {
    const actual = cast(item.args)
    assert.deepEqual(actual, item.expected, `fixture case ${index}: ${JSON.stringify(item.args)}`)
    assert.deepEqual(schemaFailures(actual, OUTPUT_SCHEMA), [], `output schema for fixture case ${index}`)
  }
})

test('implements the documented 体用生克 direction', () => {
  assert.equal(analyze(1, 4, 2)['本卦']['体用生克'], '克')
  assert.equal(analyze(1, 6, 2)['本卦']['体用生克'], '生')
  assert.equal(analyze(3, 6, 3)['本卦']['体用生克'], '被克')
  assert.equal(analyze(4, 6, 2)['本卦']['体用生克'], '被生')
  assert.equal(analyze(1, 1, 2)['本卦']['体用生克'], '比和')
  assert.equal(analyze(1, 6, 5)['本卦']['体用生克'], '被生')
})

test('computes mutual and changed hexagrams', () => {
  const weiji = analyze(3, 6, 3)
  assert.ok(weiji['互卦']['卦辞'].startsWith('水火既济'))
  assert.equal(weiji['互卦']['二进制'], '010101')
  assert.equal(weiji['互卦']['上卦']['名称'], '坎')
  assert.equal(weiji['互卦']['下卦']['名称'], '离')
  assert.ok(analyze(1, 1, 1)['互卦']['卦辞'].startsWith('乾为天'))
  assert.equal(analyze(1, 1, 1)['变卦']['二进制'], '111110')
  assert.ok(weiji['变卦']['卦辞'].startsWith('火风鼎'))
})

test('uses the raw shang + xia sum for the automatic moving line', () => {
  const auto = cast({ shang: 8, xia: 1 })
  assert.equal(auto['起卦输入']['动爻数(取模6)'], 3)
  assert.match(auto['起卦输入']['动爻数来源'], /8 \+ 1 = 9/u)

  const explicit = cast({ shang: 3, xia: 6, dong: 4 })
  assert.equal(explicit['起卦输入']['动爻数(取模6)'], 4)
  assert.equal(Object.hasOwn(explicit['起卦输入'], '动爻数来源'), false)
})

test('normalizes the moving line and handles negative modulo', () => {
  assert.equal(normalizeDongyao(6), 6)
  assert.equal(normalizeDongyao(0), 6)
  assert.equal(normalizeDongyao(-1), 5)
  const six = analyze(1, 1, 6)
  assert.equal(six['起卦输入']['动爻数(取模6)'], 6)
  assert.equal(six['动爻位置'], '第6爻（上卦）')
  const negative = analyze(-3, -3, 2)
  assert.equal(negative['起卦输入']['上卦数(取模8)'], 5)
  assert.equal(negative['本卦']['上卦']['名称'], '巽')
})

test('truncates info to 500 Unicode code points', () => {
  const longInfo = 'x'.repeat(600)
  assert.equal(cast({ shang: 1, xia: 1, info: longInfo })['询问事项'].length, INFO_MAX_LEN)
  assert.equal(cast({ shang: 1, xia: 1, info: '事业' })['询问事项'], '事业')
  const emoji = cast({ shang: 1, xia: 1, info: '😀'.repeat(501) })['询问事项']
  assert.equal(Array.from(emoji).length, 500)
})

test('assigns body/use positions and labels from the moving line', () => {
  const lower = analyze(1, 4, 2)
  assert.equal(lower['体用格局'], '上体下用')
  assert.equal(lower['本卦']['上卦']['体用'], '体')
  assert.equal(lower['本卦']['下卦']['体用'], '用')
  assert.equal(lower['动爻位置'], '第2爻（下卦）')

  const upper = analyze(1, 4, 5)
  assert.equal(upper['体用格局'], '下体上用')
  assert.equal(upper['本卦']['上卦']['体用'], '用')
  assert.equal(upper['本卦']['下卦']['体用'], '体')
  assert.equal(upper['动爻位置'], '第5爻（上卦）')
})

test('keeps the full 8x8 hexagram text table and output structure', () => {
  assert.equal(Object.keys(BAGUA_BY_NUMBER).length, 8)
  assert.equal(new Set(Object.values(BAGUA_BY_NUMBER).map(info => info.binary)).size, 8)
  assert.equal(Object.keys(BAGUA_GUACI).length, 64)
  assert.equal(Object.keys(WUHANG_RELATION).length, 25)
  const expectedKeys = []
  for (let shang = 0; shang < 8; shang += 1) {
    for (let xia = 0; xia < 8; xia += 1) expectedKeys.push(`${shang}${xia}`)
  }
  assert.deepEqual(Object.keys(BAGUA_GUACI).sort(), expectedKeys.sort())

  const result = analyze(3, 6, 3, 'test')
  for (const key of ['询问事项', '起卦输入', '体用格局', '本卦', '互卦', '变卦', '动爻位置']) {
    assert.ok(Object.hasOwn(result, key), `missing top-level ${key}`)
  }
  for (const group of ['本卦', '互卦', '变卦']) {
    assert.deepEqual(Object.keys(result[group]).sort(), ['上卦', '下卦', '卦辞', '体用生克', '二进制'].sort())
    for (const side of ['上卦', '下卦']) {
      assert.deepEqual(Object.keys(result[group][side]).sort(), ['名称', '五行', '原象', '二进制', '体用'].sort())
    }
  }
})

test('rejects invalid tool arguments with clear errors', () => {
  const invalid = [
    [undefined, /参数必须是一个对象/u],
    [{}, /参数 shang 必须是整数/u],
    [{ shang: 1.5, xia: 2 }, /参数 shang 必须是整数/u],
    [{ shang: '3', xia: 2 }, /参数 shang 必须是整数/u],
    [{ shang: 1, xia: 2, dong: 'x' }, /参数 dong 必须是整数/u],
    [{ shang: 1, xia: 2, info: 42 }, /参数 info 必须是字符串/u],
    [{ shang: Number.MAX_SAFE_INTEGER, xia: 1 }, /超出安全整数范围/u],
    [{ shang: Number.MAX_SAFE_INTEGER + 1, xia: 0 }, /超出安全整数范围/u],
  ]
  for (const [input, pattern] of invalid) {
    assert.throws(() => cast(input), (error) => error instanceof MeihuaInputError && pattern.test(error.message), JSON.stringify(input))
  }
})

test('exposes a DSH-compatible tool definition and renders JSON text', async () => {
  const tool = createMeihuaTool()
  assert.equal(tool.name, MEIHUA_TOOL_NAME)
  assert.equal(tool.name, 'meihua_paipan')
  assert.match(tool.description, /梅花易数/u)
  assert.equal(tool.host, 'independent')
  assert.equal(tool.isConcurrencySafe({ shang: 1, xia: 1 }), true)
  assert.deepEqual(tool.parameters.required, ['shang', 'xia'])
  assert.deepEqual(Object.keys(tool.parameters.properties).sort(), ['dong', 'info', 'shang', 'xia'])
  assert.equal(tool.parameters.additionalProperties, false)
  assert.equal(tool.output.schema, OUTPUT_SCHEMA)

  const args = { shang: 3, xia: 6, info: '近期事业走向' }
  const value = await tool.execute(args, { signal: new AbortController().signal })
  assert.deepEqual(value, cast(args))
  const content = tool.output.render(args, value)
  assert.equal(content.length, 1)
  assert.equal(content[0].type, 'text')
  assert.deepEqual(JSON.parse(content[0].text), value)
  await assert.rejects(() => tool.execute({ shang: 1 }, {}), /参数 xia 必须是整数/u)
})

test('packaged skill parses and registers with its reference directory', () => {
  const raw = readFileSync(skillFile, 'utf8')
  const parsed = parseSkillDocument(raw, skillFile)
  assert.equal(parsed.name, 'meihua')
  assert.match(parsed.description, /梅花易数/u)
  assert.match(parsed.content, /meihua_paipan/u)
  assert.match(parsed.content, /references\/output-fields\.md/u)
  assert.equal(parsed.content.startsWith('---'), false)

  for (const name of ['qigua.md', 'output-fields.md', 'wuhang-bagua.md']) {
    assert.ok(existsSync(join(skillDir, 'references', name)), `missing skill reference ${name}`)
  }
  const registered = []
  const disposer = registerMeihuaSkill({
    skills: {
      register(skill) {
        registered.push(skill)
        return () => {}
      },
    },
  })
  assert.equal(typeof disposer, 'function')
  assert.equal(registered.length, 1)
  const skill = registered[0]
  assert.equal(skill.name, SKILL_NAME)
  assert.equal(skill.source, 'bundled')
  assert.equal(skill.provider, 'dsh-meihua')
  assert.equal(skill.description, parsed.description)
  assert.equal(skill.content, parsed.content)
  assert.equal(skill.resourceBase.kind, 'directory')
  assert.equal(
    skill.resourceBase.path.replace(/[\\/]+$/u, ''),
    skillDir.replace(/[\\/]+$/u, ''),
  )
  assert.ok(existsSync(join(skill.resourceBase.path, 'references', 'wuhang-bagua.md')))
  assert.ok(existsSync(skill.path))
})

test('plugin apply registers the tool, global skill, and per-agent skills', () => {
  assert.equal(pluginName, 'meihua')
  assert.deepEqual(inject, ['tools'])

  function makeAgent() {
    const registered = []
    const disposed = []
    const skills = {
      register(skill) {
        registered.push(skill)
        return () => disposed.push(skill)
      },
    }
    return {
      registered,
      disposed,
      ctx: {
        get(name) {
          return name === 'skills' ? skills : undefined
        },
        skills,
      },
    }
  }

  function createContext({ withSkills, withAgents }) {
    const tools = []
    const globalSkills = []
    const listeners = new Map()
    const cleanups = []
    const existingAgent = makeAgent()
    const agentScope = {
      agents: { list: () => [existingAgent] },
      on(event, handler) {
        listeners.set(event, handler)
        return () => listeners.delete(event)
      },
      effect(callback) {
        const dispose = callback()
        cleanups.push(dispose)
        return () => {}
      },
    }
    const ctx = {
      tools: {
        register(tool) {
          tools.push(tool)
          return () => {}
        },
      },
      inject(services, callback) {
        if (withSkills && services.includes('skills')) {
          callback({
            skills: {
              register(skill) {
                globalSkills.push(skill)
                return () => {}
              },
            },
          })
        }
        if (withAgents && services.includes('agents')) callback(agentScope)
        return () => {}
      },
    }
    return { ctx, tools, globalSkills, listeners, cleanups, existingAgent }
  }

  const full = createContext({ withSkills: true, withAgents: true })
  apply(full.ctx)
  assert.equal(full.tools.length, 1)
  assert.equal(full.tools[0].name, MEIHUA_TOOL_NAME)
  assert.equal(full.globalSkills.length, 1)
  assert.equal(full.globalSkills[0].name, SKILL_NAME)
  assert.equal(full.existingAgent.registered.length, 1)
  assert.equal(full.existingAgent.registered[0].name, SKILL_NAME)
  assert.equal(full.existingAgent.registered[0].source, 'bundled')

  const newAgent = makeAgent()
  full.listeners.get('agent/created')({ agent: newAgent })
  full.listeners.get('agent/created')({ agent: newAgent })
  assert.equal(newAgent.registered.length, 1)

  // An Agent left without a skills registry is skipped without throwing.
  full.listeners.get('agent/created')({ agent: { ctx: {} } })

  full.listeners.get('agent/disposed')({ agent: newAgent })
  for (const cleanup of full.cleanups) cleanup?.()
  assert.equal(full.existingAgent.disposed.length, 1)

  const withoutOptionalServices = createContext({ withSkills: false, withAgents: false })
  apply(withoutOptionalServices.ctx)
  assert.equal(withoutOptionalServices.tools.length, 1)
  assert.equal(withoutOptionalServices.globalSkills.length, 0)
  assert.equal(withoutOptionalServices.existingAgent.registered.length, 0)

  // Direct helper use also tolerates an Agent without a skills service.
  const helperListeners = new Map()
  const helperScope = {
    agents: { list: () => [] },
    on(event, handler) {
      helperListeners.set(event, handler)
      return () => {}
    },
    effect(callback) {
      callback()
      return () => {}
    },
  }
  installMeihuaSkillsForAgents(helperScope, loadMeihuaSkill())
  helperListeners.get('agent/created')({ agent: { ctx: {} } })
})
