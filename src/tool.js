/** Model-facing DSH tool definition for the pure MeiHua hexagram calculation. */

import { cast } from './meihua.js'

export const MEIHUA_TOOL_NAME = 'meihua_paipan'

const SIDE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    '名称': { type: 'string' },
    '五行': { type: 'string' },
    '原象': { type: 'string' },
    '二进制': { type: 'string' },
    '体用': { type: 'string' },
  },
  required: ['名称', '五行', '原象', '二进制', '体用'],
}

const GROUP_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    '上卦': SIDE_SCHEMA,
    '下卦': SIDE_SCHEMA,
    '卦辞': { type: 'string' },
    '体用生克': { type: 'string' },
    '二进制': { type: 'string' },
  },
  required: ['上卦', '下卦', '卦辞', '体用生克', '二进制'],
}

/** Canonical JSON value produced by the tool, validated by the DSH tools registry. */
export const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    '询问事项': { type: 'string' },
    '起卦输入': {
      type: 'object',
      additionalProperties: false,
      properties: {
        '上卦数(原始)': { type: 'integer' },
        '上卦数(取模8)': { type: 'integer' },
        '下卦数(原始)': { type: 'integer' },
        '下卦数(取模8)': { type: 'integer' },
        '动爻数(原始)': { type: 'integer' },
        '动爻数(取模6)': { type: 'integer' },
        '动爻数来源': { type: 'string' },
      },
      required: [
        '上卦数(原始)',
        '上卦数(取模8)',
        '下卦数(原始)',
        '下卦数(取模8)',
        '动爻数(原始)',
        '动爻数(取模6)',
      ],
    },
    '体用格局': { type: 'string' },
    '本卦': GROUP_SCHEMA,
    '互卦': GROUP_SCHEMA,
    '变卦': GROUP_SCHEMA,
    '动爻位置': { type: 'string' },
  },
  required: ['询问事项', '起卦输入', '体用格局', '本卦', '互卦', '变卦', '动爻位置'],
}

const TOOL_DESCRIPTION = '梅花易数起卦：根据上卦数、下卦数（可选动爻数）生成结构化的梅花易数卦盘 JSON，'
  + '包含本卦、互卦、变卦、体用格局、五行生克与卦辞；纯本地计算，不做语义解读。'
  + '用户报出两个数字、要求起卦/排盘/测算卦象时调用。'
  + '动爻数省略时按（原始上卦数 + 原始下卦数）% 6 自动计算。'

/** Create the raw DSH tool definition; the registry owns lifecycle through ctx.tools.register(). */
export function createMeihuaTool() {
  return {
    name: MEIHUA_TOOL_NAME,
    description: TOOL_DESCRIPTION,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        shang: {
          type: 'integer',
          description: '上卦数，必填整数；任意大小，内部按 % 8 取模（负数按数学取模）',
        },
        xia: {
          type: 'integer',
          description: '下卦数，必填整数；任意大小，内部按 % 8 取模（负数按数学取模）',
        },
        dong: {
          type: 'integer',
          description: '动爻数，可选整数；省略时按（原始上卦数 + 原始下卦数）% 6 自动计算；显式给出时按 % 6 取模，0 记为 6',
        },
        info: {
          type: 'string',
          description: '询问事项，可选字符串；原样记录在输出的「询问事项」中，超过 500 个字符会截断',
        },
      },
      required: ['shang', 'xia'],
    },
    // Pure local computation: it does not depend on the execution host.
    host: 'independent',
    isConcurrencySafe: () => true,
    output: {
      schema: OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    async execute(args) {
      return cast(args)
    },
  }
}
