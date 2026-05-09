import { describe, expect, it } from 'vitest'
import { compileScript } from '../../src/index'
import { setupLuaTest } from '../helpers/lua'
import {
  evaluateMolangExpression,
  evaluateMolangProgram,
  type OracleEnv,
  type OracleStruct,
  type OracleValue,
} from '../helpers/molang-oracle'

const lua = setupLuaTest()

describe('semantic oracle', () => {
  it('matches arithmetic and precedence', () => {
    expectOracle('1 + 2 * 3')
    expectOracle('(1 + 2) * 3')
    expectOracle('2 ** 3 ** 2')
    expectOracle('10 % 3')
    expectOracle('math.pow(2, 5) + math.mod(10, 4)')
  })

  it('matches degree-based math shims', () => {
    expectOracle('math.sin(90)')
    expectOracle('math.cos(180)')
    expectOracle('math.asin(1)')
    expectOracle('math.atan2(1, 0)')
    expectOracle('math.clamp(15, 0, 10)')
    expectOracle('math.hermite_blend(0.5)')
  })

  it('uses Molang truthiness for ternary and logical not', () => {
    expectOracle('0 ? 1 : 2')
    expectOracle('1 ? 1 : 2')
    expectOracle('0 ? 1')
    expectOracle('null ? 1 : 2')
    expectOracle('false ? 1 : 2')
    expectOracle('!0')
    expectOracle('!1')
  })

  it('uses Molang truthiness for logical operators', () => {
    expectOracle('0 || 5')
    expectOracle('0 && unknown_call')
    expectOracle('1 && 2')
    expectOracle('(v.x || v.y) ? 10 : 20', { 'v.x': 0, 'v.y': 1 })
  })

  it('preserves falsy non-nil values for coalesce', () => {
    expectOracle('v.x ?? 9', { 'v.x': 0 })
    expectOracle('v.x ?? 9', { 'v.x': false })
    expectOracle('v.x ?? 9')
    expectOracle('v.x = v.x ?? 9', { 'v.x': 0 })
  })

  it('matches assignment and scope mutation', () => {
    expectOracleProgram('v.x = 1; v.y = v.x + 2; v.result = v.y', ['v.result'])
    expectOracleProgram('v.a = v.b = 7; v.result = v.a + v.b', ['v.result'])
    expectOracleProgram('t.x = 3; v.result = t.x * 4', ['v.result'])
    expectOracleProgram('v.x = 0; v.x = v.x ?? 9; v.result = v.x', ['v.result'])
  })

  it('matches arrays and structs used through runtime values', () => {
    expectOracleProgram('v.items = [1, 2, 3]; t.sum = 0; for_each(item, v.items, { t.sum = t.sum + item; }); v.result = t.sum', ['v.result'])
    expectOracleProgram('v.s = { x = 2, y = 5 }; v.result = v.s.x * 10 + v.s.y', ['v.result'])
    expectOracleProgram('v.outer = { inner = { x = 4 } }; v.result = v.outer.inner.x + 1', ['v.result'])
    expectOracleProgram('v.items = [10, 20, 30]; v.neg = v.items[-1]; v.wrap = v.items[3]; v.frac = v.items[1.9]', ['v.neg', 'v.wrap', 'v.frac'])
    expectOracleProgram('v.items = [10, 20, 30]; v.items[-1] = 99; v.neg = v.items[0]; v.items[3] = 77; v.wrap = v.items[0]; v.items[1.9] = 55; v.frac = v.items[1]', ['v.neg', 'v.wrap', 'v.frac'])
  })

  it('matches loop control flow', () => {
    expectOracleProgram('v.count = 0; loop(5, { v.count = v.count + 1; }); v.result = v.count', ['v.result'])
    expectOracleProgram('v.i = 0; loop(10, { v.i = v.i + 1; (v.i > 3) ? break; }); v.result = v.i', ['v.result'])
    expectOracleProgram('v.i = 0; v.sum = 0; loop(5, { v.i = v.i + 1; (v.i % 2 == 0) ? continue; v.sum = v.sum + v.i; }); v.result = v.sum', ['v.result'])
    expectOracleProgram('v.i = 0; loop(5, { v.i = v.i + 1; (v.i >= 3) ? break : continue; v.after = 99; }); v.result = v.i', ['v.result'])
  })

  it('matches for_each local variables and this binding', () => {
    expectOracleProgram('t.sum = 0; for_each(item, args, { t.sum = t.sum + item; }); v.result = t.sum', ['v.result'], { args: [10, 20, 30] })
    expectOracleProgram('v.last = 0; for_each(x, [-1, -2, -3], { v.last = this; }); v.result = v.last', ['v.result'])
    expectOracleProgram('v.result = args[0] + args[2]', ['v.result'], { args: [10, 20, 30] })
  })

  it('matches operator edge cases', () => {
    expectOracleProgram('v.result = 2 ** 3 ** 2', ['v.result'])
    expectOracleProgram('v.result = (1 + 2 > 2) && 0 || !null', ['v.result'])
    expectOracleProgram('v.result = (false ?? 3) == false', ['v.result'])
    expectOracleProgram('v.result = (0 ?? 3) == 0', ['v.result'])
    expectOracleProgram('v.result = 0 && unknown_call', ['v.result'])
  })
})

function expectOracle(expr: string, env: OracleEnv = {}): void {
  const expected = evaluateMolangExpression(expr, env)
  const actual = runCompiledExpression(expr, env)
  expectLuaValue(actual, expected)
}

function runCompiledExpression(expr: string, env: OracleEnv): OracleValue {
  lua.run('__var = nil; __t = nil; __args = nil')
  lua.run(compileScript([
    ...Object.entries(env)
      .filter(([, value]) => value !== undefined)
      .map(([name, value]) => `${name} = ${literal(value)}`),
    `v.result = ${expr}`,
  ]))
  return lua.call('__var.v.result')
}

function expectOracleProgram(input: string, paths: string[], env: OracleEnv = {}): void {
  const expected = evaluateMolangProgram(input, env)
  const actual = runCompiledProgram(input, env, paths)

  for (const path of paths) {
    expectLuaValue(actual[path], expected.env[path])
  }
}

function runCompiledProgram(input: string, env: OracleEnv, paths: string[]): Record<string, OracleValue> {
  lua.run('__var = nil; __t = nil; __args = nil')
  lua.run(compileScript([
    ...Object.entries(env)
      .filter(([, value]) => value !== undefined)
      .map(([name, value]) => `${name} = ${literal(value)}`),
    input,
  ]))

  const out: Record<string, OracleValue> = {}
  for (const path of paths) {
    out[path] = lua.call(luaPath(path))
  }
  return out
}

function expectLuaValue(actual: OracleValue, expected: OracleValue): void {
  if (typeof expected === 'number') {
    expect(actual).toBeTypeOf('number')
    expect(actual as number).toBeCloseTo(expected, 10)
  } else {
    expect(actual).toEqual(expected)
  }
}

function literal(value: OracleValue): string {
  if (value === null) return 'null'
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(literal).join(', ')}]`
  return `{ ${Object.entries(value as OracleStruct).map(([key, nested]) => `${key} = ${literal(nested)}`).join(', ')} }`
}

function luaPath(path: string): string {
  if (path === 'args') return '__args'
  if (path.startsWith('v.') || path.startsWith('variable.')) return `__var.${path}`
  if (path.startsWith('t.') || path.startsWith('temp.')) return `__t.${path}`
  return path
}
