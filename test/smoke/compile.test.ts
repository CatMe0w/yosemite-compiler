import { describe, it, expect } from 'vitest'
import { compileScript, ALL_SHIMS } from '../../src/index'
import { setupLuaTest } from '../helpers/lua'

const lua = setupLuaTest()
const loadOk = (code: string) => lua.loadChunkOk(code)

describe('shim integrity', () => {
  it('ALL_SHIMS loads without syntax errors', () => {
    expect(loadOk(ALL_SHIMS)).toBe(true)
  })
})

describe('smoke: syntax validation', () => {
  it('empty script loads', () => {
    expect(loadOk(compileScript([]))).toBe(true)
  })

  it('simple assignment', () => {
    expect(loadOk(compileScript(['v.x = 1']))).toBe(true)
  })

  it('ternary expression', () => {
    expect(loadOk(compileScript(['a ? b : c']))).toBe(true)
  })

  it('coalesce expression', () => {
    expect(loadOk(compileScript(['v.x = v.x ?? 1']))).toBe(true)
  })

  it('loop statement', () => {
    expect(loadOk(compileScript(['loop(3, { v.x = v.x + 1; })']))).toBe(true)
  })

  it('for_each statement', () => {
    expect(loadOk(compileScript(['for_each(arg, args, { t.sum = t.sum + arg; })']))).toBe(true)
  })

  it('break in loop', () => {
    expect(loadOk(compileScript(['loop(3, { (v.x > 5) ? break; })']))).toBe(true)
  })

  it('continue in loop', () => {
    expect(loadOk(compileScript(['loop(3, { (v.x > 5) ? continue; v.x = v.x + 1; })']))).toBe(true)
  })

  it('multiple expressions', () => {
    expect(loadOk(compileScript(['v.x = 1', 'v.y = 2', 't.sum = v.x + v.y']))).toBe(true)
  })

  it('ysm function call', () => {
    expect(loadOk(compileScript(["ysm.particle('flame', 1, 2, 3, 0, 0, 0, 1, 5, 20)"]))).toBe(true)
  })
})

describe('smoke: runtime behavior', () => {
  it('variable assignment persists', () => {
    lua.run(compileScript(['v.x = 42']))
    expect(lua.call('__var.v.x')).toBe(42)
  })

  it('math.sin converts degrees to radians', () => {
    lua.run(compileScript(['v.x = math.sin(90)']))
    const val = lua.call<number>('__var.v.x')
    expect(val).toBeCloseTo(1, 5) // sin(90°) = 1
  })

  it('math.cos converts degrees to radians', () => {
    lua.run(compileScript(['v.x = math.cos(180)']))
    const val = lua.call<number>('__var.v.x')
    expect(val).toBeCloseTo(-1, 5) // cos(180°) = -1
  })

  it('ternary evaluates correctly', () => {
    lua.run(compileScript(['v.x = 1 ? 10 : 20']))
    expect(lua.call('__var.v.x')).toBe(10)
  })

  it('coalesce returns left when not nil', () => {
    lua.run(compileScript(['v.x = 1; v.y = v.x ?? 99']))
    expect(lua.call('__var.v.y')).toBe(1)
  })

  it('coalesce returns right when nil', () => {
    lua.run(compileScript(['v.y = v.nonexistent ?? 99']))
    expect(lua.call('__var.v.y')).toBe(99)
  })

  it('hermite_blend returns 0.5 at midpoint', () => {
    lua.run(compileScript(['v.x = math.hermite_blend(0.5)']))
    const val = lua.call<number>('__var.v.x')
    expect(val).toBeCloseTo(0.5, 5)
  })

  it('math.clamp works', () => {
    lua.run(compileScript([
      'v.a = math.clamp(15, 0, 10)',
      'v.b = math.clamp(-5, 0, 10)',
    ]))
    expect(lua.call('__var.v.a')).toBe(10)
    expect(lua.call('__var.v.b')).toBe(0)
  })

  it('loop executes correct number of times', () => {
    lua.run(compileScript(['v.count = 0; loop(5, { v.count = v.count + 1; })']))
    expect(lua.call('__var.v.count')).toBe(5)
  })

  it('for_each iterates over array', () => {
    lua.run('__args = {10, 20, 30}')
    lua.run(compileScript(['t.sum = 0; for_each(v, args, { t.sum = t.sum + v; })']))
    expect(lua.call('__t.t.sum')).toBe(60)
  })

  it('break exits loop early', () => {
    lua.run(compileScript([
      'v.count = 0',
      'loop(10, { (v.count >= 3) ? break; v.count = v.count + 1; })',
    ]))
    expect(lua.call('__var.v.count')).toBe(3)
  })

  it('query_anim_time returns default 0', () => {
    lua.run(compileScript(['v.x = q.anim_time']))
    expect(lua.call('__var.v.x')).toBe(0)
  })

  it('ifelse avoids falsy trap', () => {
    // ifelse(true, false, fallback) must return false, not fallback
    expect(lua.call('__shim.ifelse(true, false, "fallback")')).toBe(false)
  })
})
