/**
 * Pure JavaScript port of meihua-skill/scripts/meihua.py.
 *
 * Output keys and values intentionally match the Python reference (including
 * Python's modulo semantics and the optional 动爻数来源 field added when the
 * moving line is computed automatically).
 */

import {
  BAGUA_BY_NUMBER,
  BAGUA_GUACI,
  INFO_MAX_LEN,
  WUHANG_NUMBER,
  WUHANG_RELATION,
} from './data.js'

const BAGUA_BY_BINARY = new Map(Object.values(BAGUA_BY_NUMBER).map(info => [info.binary, info]))
const NUMBER_BY_NAME = new Map(
  Object.entries(BAGUA_BY_NUMBER).map(([number, info]) => [info.name, Number(number)]),
)

/** Invalid argument supplied to the meihua calculation. */
export class MeihuaInputError extends Error {
  constructor(message) {
    super(message)
    this.name = 'MeihuaInputError'
  }
}

function pyMod(value, modulus) {
  return ((value % modulus) + modulus) % modulus
}

function requireSafeInteger(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    throw new MeihuaInputError(`参数 ${name} 必须是整数`)
  }
  if (!Number.isSafeInteger(value)) {
    throw new MeihuaInputError(`参数 ${name} 超出安全整数范围（±9007199254740991）`)
  }
  return value
}

/** 动爻数取模 6；为 0 时记为 6（动爻在第六爻）。 */
export function normalizeDongyao(dongRaw) {
  const value = pyMod(dongRaw, 6)
  return value === 0 ? 6 : value
}

function flipBit(binary, position) {
  if (!(position >= 0 && position < binary.length)) {
    throw new Error(`位置 ${position} 超出二进制长度 ${binary.length}`)
  }
  const chars = [...binary]
  chars[position] = chars[position] === '0' ? '1' : '0'
  return chars.join('')
}

function wuhangRelation(a, b) {
  const key = `${WUHANG_NUMBER[a]}${WUHANG_NUMBER[b]}`
  return WUHANG_RELATION[key] ?? '比和'
}

function guaci(shangNumber, xiaNumber) {
  return BAGUA_GUACI[`${shangNumber}${xiaNumber}`] ?? '未知卦象'
}

function buildSide(binary, tiyong) {
  const info = BAGUA_BY_BINARY.get(binary)
  if (info === undefined) throw new Error(`无法识别的二进制卦 '${binary}'`)
  return {
    '名称': info.name,
    '五行': info.wuhang,
    '原象': info.yuanxiang,
    '二进制': info.binary,
    '体用': tiyong,
  }
}

function makeGroup(shangSide, xiaSide, guaciText, binary) {
  return {
    '上卦': shangSide,
    '下卦': xiaSide,
    '卦辞': guaciText,
    '二进制': binary,
  }
}

function tiyongRelationFor(group, tiShang) {
  if (tiShang) {
    return wuhangRelation(group['上卦']['五行'], group['下卦']['五行'])
  }
  return wuhangRelation(group['下卦']['五行'], group['上卦']['五行'])
}

function groupToObject(group, tiShang) {
  return {
    '上卦': group['上卦'],
    '下卦': group['下卦'],
    '卦辞': group['卦辞'],
    '体用生克': tiyongRelationFor(group, tiShang),
    '二进制': group['二进制'],
  }
}

function numberOfBinary(binary) {
  const info = BAGUA_BY_BINARY.get(binary)
  if (info === undefined) throw new Error(`无法识别的二进制卦 '${binary}'`)
  const number = NUMBER_BY_NAME.get(info.name)
  if (number === undefined) throw new Error(`未知卦名 '${info.name}'`)
  return number
}

/**
 * Generate the full hexagram chart.
 * @param {number} shangRaw - upper trigram number; any integer, taken modulo 8.
 * @param {number} xiaRaw - lower trigram number; any integer, taken modulo 8.
 * @param {number} dongRaw - moving line number; taken modulo 6, 0 becomes 6.
 * @param {string} info - optional question note, recorded verbatim.
 */
export function analyze(shangRaw, xiaRaw, dongRaw, info = '') {
  requireSafeInteger(shangRaw, 'shang')
  requireSafeInteger(xiaRaw, 'xia')
  requireSafeInteger(dongRaw, 'dong')
  if (typeof info !== 'string') throw new MeihuaInputError('参数 info 必须是字符串')

  const shang = pyMod(shangRaw, 8)
  const xia = pyMod(xiaRaw, 8)
  const dong = normalizeDongyao(dongRaw)

  const shangInfo = BAGUA_BY_NUMBER[shang]
  const xiaInfo = BAGUA_BY_NUMBER[xia]

  const benBin = shangInfo.binary + xiaInfo.binary
  const changePos = 6 - dong
  const bianBin = flipBit(benBin, changePos)
  const huShangBin = benBin.slice(1, 4)
  const huXiaBin = benBin.slice(2, 5)

  const tiShang = dong <= 3
  const shangTiyong = tiShang ? '体' : '用'
  const xiaTiyong = tiShang ? '用' : '体'

  const benGroup = makeGroup(
    buildSide(shangInfo.binary, shangTiyong),
    buildSide(xiaInfo.binary, xiaTiyong),
    guaci(shang, xia),
    benBin,
  )
  const huGroup = makeGroup(
    buildSide(huShangBin, shangTiyong),
    buildSide(huXiaBin, xiaTiyong),
    guaci(numberOfBinary(huShangBin), numberOfBinary(huXiaBin)),
    huShangBin + huXiaBin,
  )
  const bianShangBin = bianBin.slice(0, 3)
  const bianXiaBin = bianBin.slice(3, 6)
  const bianGroup = makeGroup(
    buildSide(bianShangBin, shangTiyong),
    buildSide(bianXiaBin, xiaTiyong),
    guaci(numberOfBinary(bianShangBin), numberOfBinary(bianXiaBin)),
    bianBin,
  )

  return {
    '询问事项': info,
    '起卦输入': {
      '上卦数(原始)': shangRaw,
      '上卦数(取模8)': shang,
      '下卦数(原始)': xiaRaw,
      '下卦数(取模8)': xia,
      '动爻数(原始)': dongRaw,
      '动爻数(取模6)': dong,
    },
    '体用格局': tiShang ? '上体下用' : '下体上用',
    '本卦': groupToObject(benGroup, tiShang),
    '互卦': groupToObject(huGroup, tiShang),
    '变卦': groupToObject(bianGroup, tiShang),
    '动爻位置': `第${dong}爻（${dong >= 4 ? '上卦' : '下卦'}）`,
  }
}

function truncateCodePoints(text, max) {
  const points = Array.from(text)
  return points.length > max ? points.slice(0, max).join('') : text
}

/**
 * Tool-facing entry point mirroring the original CLI's --shang/--xia/--dong/--info:
 * a missing dong uses the raw sum (shang + xia) and records its source; info is
 * truncated to 500 Unicode code points.
 */
export function cast(input) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new MeihuaInputError('参数必须是一个对象')
  }
  const { shang, xia, dong, info } = input
  requireSafeInteger(shang, 'shang')
  requireSafeInteger(xia, 'xia')
  if (info !== undefined && info !== null && typeof info !== 'string') {
    throw new MeihuaInputError('参数 info 必须是字符串')
  }
  const infoText = truncateCodePoints(info ?? '', INFO_MAX_LEN)
  const auto = dong === undefined || dong === null
  let dongRaw
  if (auto) {
    dongRaw = shang + xia
    if (!Number.isSafeInteger(dongRaw)) {
      throw new MeihuaInputError('上卦数与下卦数之和超出安全整数范围')
    }
  } else {
    dongRaw = requireSafeInteger(dong, 'dong')
  }
  const result = analyze(shang, xia, dongRaw, infoText)
  if (auto) {
    result['起卦输入']['动爻数来源'] = `报数起卦自动计算：上卦数 + 下卦数 = ${shang} + ${xia} = ${dongRaw}`
  }
  return result
}

export { INFO_MAX_LEN }
