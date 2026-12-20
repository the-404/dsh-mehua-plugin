/** DSH Host plugin: registers the pure-JS MeiHua casting tool and its skill. */

import { installMeihuaSkillsForAgents, loadMeihuaSkill } from './src/skill.js'
import { createMeihuaTool } from './src/tool.js'

export const name = 'meihua'
export const inject = ['tools']

/**
 * @param {object} ctx - Cordis context with the tools registry.
 */
export function apply(ctx) {
  ctx.tools.register(createMeihuaTool())

  const skill = loadMeihuaSkill()

  // Global registration covers non-agent consumers and profiles whose local
  // skill provider is global.
  ctx.inject(['skills'], (scope) => {
    scope.skills.register(skill)
  })

  // In the Web profile each preset mounts the local skill provider in its own
  // scope layer, which outranks the global layer. Mirror the skill into every
  // Agent's scope so the plugin's version wins there as well.
  ctx.inject(['agents'], (scope) => {
    installMeihuaSkillsForAgents(scope, skill)
  })
}
