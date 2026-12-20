/** Registers the packaged `meihua` skill with the DSH skill registry. */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const SKILL_NAME = 'meihua'

const SKILL_PATH = fileURLToPath(new URL('../skill/SKILL.md', import.meta.url))
const RESOURCE_DIR = fileURLToPath(new URL('../skill/', import.meta.url))

/**
 * Parse the small frontmatter subset used by skill/SKILL.md (single-line name
 * and description values). No YAML dependency is needed.
 */
export function parseSkillDocument(raw, path = 'skill/SKILL.md') {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(raw)
  if (frontmatter === null) {
    throw new Error(`meihua: ${path} is missing YAML frontmatter`)
  }
  const fields = new Map()
  for (const line of frontmatter[1].split(/\r?\n/u)) {
    const separator = line.indexOf(':')
    if (separator === -1) continue
    const key = line.slice(0, separator).trim()
    let value = line.slice(separator + 1).trim()
    if (value.startsWith('"') && value.endsWith('"')) {
      try {
        value = JSON.parse(value)
      } catch {
        throw new Error(`meihua: ${path} has an invalid quoted ${key} in frontmatter`)
      }
    }
    fields.set(key, value)
  }
  const name = fields.get('name')
  const description = fields.get('description')
  if (typeof name !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(name)) {
    throw new Error(`meihua: ${path} has an invalid or missing skill name`)
  }
  if (typeof description !== 'string' || description.length === 0) {
    throw new Error(`meihua: ${path} has no description`)
  }
  return {
    name,
    description,
    content: raw.slice(frontmatter[0].length).trim(),
  }
}

/** Build the runtime registration shared by the global and per-agent registrations. */
export function loadMeihuaSkill() {
  const raw = readFileSync(SKILL_PATH, 'utf8')
  const { name, description, content } = parseSkillDocument(raw, SKILL_PATH)
  if (name !== SKILL_NAME) {
    throw new Error(`meihua: skill/SKILL.md must declare name "${SKILL_NAME}", found "${name}"`)
  }
  return {
    name,
    description,
    source: 'bundled',
    provider: 'dsh-meihua',
    path: SKILL_PATH,
    resourceBase: { kind: 'directory', path: RESOURCE_DIR },
    content,
  }
}

/**
 * Register the skill in the calling context's layer (the global layer for a
 * host plugin). This covers non-agent consumers and profiles whose local skill
 * provider is itself global.
 */
export function registerMeihuaSkill(scope, skill = loadMeihuaSkill()) {
  return scope.skills.register(skill)
}

/**
 * Register the skill in every live Agent's own scope layer, and for Agents
 * created later. In the Web profile the local filesystem skill provider is
 * mounted inside each preset's standing composition, so its user-level
 * `meihua` skill lives in a nearer layer and would otherwise shadow a
 * host-global runtime registration regardless of rank. The agent's own scope
 * is nearer than the preset's, so this registration wins there.
 */
export function installMeihuaSkillsForAgents(scope, skill = loadMeihuaSkill()) {
  const disposers = new Map()

  const registerFor = (agent) => {
    if (agent === null || typeof agent !== 'object' || disposers.has(agent)) return
    let registry
    try {
      // get() reads the service without requiring the Agent's scope context to
      // declare an inject entry; it still binds the call to that context, so
      // register() files into the Agent's own layer.
      registry = typeof agent.ctx?.get === 'function'
        ? agent.ctx.get('skills')
        : agent.ctx?.skills
    } catch {
      registry = undefined
    }
    if (registry === undefined || registry === null || typeof registry.register !== 'function') return
    disposers.set(agent, registry.register(skill))
  }

  for (const agent of scope.agents.list()) registerFor(agent)
  scope.on('agent/created', ({ agent }) => {
    registerFor(agent)
  })
  scope.on('agent/disposed', ({ agent }) => {
    // The registration is owned by agent.ctx and is already unwound with it.
    disposers.delete(agent)
  })
  scope.effect(() => () => {
    for (const dispose of disposers.values()) {
      try {
        dispose()
      } catch {
        // A disposed Agent already removed its registration.
      }
    }
    disposers.clear()
  }, 'meihua: per-agent skills')
}
