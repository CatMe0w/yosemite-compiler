import { describe, it, expect } from 'vitest'
import { MATH_SHIM } from '../../src/index'
import { setupLuaTest } from '../helpers/lua'

const lua = setupLuaTest(MATH_SHIM)

describe('hermite_blend', () => {
  it('returns 0 at v=0', () => {
    expect(lua.call('__shim.hermite_blend(0)')).toBe(0)
  })

  it('returns 1 at v=1', () => {
    expect(lua.call('__shim.hermite_blend(1)')).toBe(1)
  })

  it('returns 0.5 at v=0.5 (symmetric midpoint)', () => {
    expect(lua.call('__shim.hermite_blend(0.5)')).toBeCloseTo(0.5, 5)
  })

  it('produces smooth S-curve shape', () => {
    // S-curve: starts flat, steepens in middle, flattens at end
    const v025 = lua.call('__shim.hermite_blend(0.25)') as number
    const v075 = lua.call('__shim.hermite_blend(0.75)') as number
    // 0.25 -> 3*0.0625 - 2*0.015625 = 0.15625
    expect(v025).toBeCloseTo(0.15625, 5)
    // 0.75 -> 3*0.5625 - 2*0.421875 = 0.84375
    expect(v075).toBeCloseTo(0.84375, 5)
    // symmetry: v(1-t) = 1 - v(t)
    expect(v025 + v075).toBeCloseTo(1, 5)
  })
})

describe('die_roll', () => {
  it('returns a float within range', () => {
    // test 100 rolls of 1 die, range [1, 6]
    for (let i = 0; i < 100; i++) {
      const r = lua.call('__shim.die_roll(1, 1, 6)') as number
      expect(r).toBeGreaterThanOrEqual(1)
      expect(r).toBeLessThan(6)
    }
  })

  it('returns 0 when num=0', () => {
    expect(lua.call('__shim.die_roll(0, 1, 6)')).toBe(0)
  })

  it('sum of multiple dice is >= num * low', () => {
    for (let i = 0; i < 20; i++) {
      const r = lua.call('__shim.die_roll(5, 10, 20)') as number
      expect(r).toBeGreaterThanOrEqual(50) // 5 * 10
    }
  })
})

describe('die_roll_integer', () => {
  it('returns an integer', () => {
    for (let i = 0; i < 20; i++) {
      const r = lua.call('__shim.die_roll_integer(1, 1, 6)') as number
      expect(r).toBe(Math.floor(r))
      expect(r).toBeGreaterThanOrEqual(1)
      expect(r).toBeLessThanOrEqual(6)
    }
  })

  it('returns 0 when num=0', () => {
    expect(lua.call('__shim.die_roll_integer(0, 1, 6)')).toBe(0)
  })
})

describe('random_integer', () => {
  it('returns an integer in [low, high] inclusive', () => {
    for (let i = 0; i < 50; i++) {
      const r = lua.call('__shim.random_integer(1, 6)') as number
      expect(r).toBe(Math.floor(r))
      expect(r).toBeGreaterThanOrEqual(1)
      expect(r).toBeLessThanOrEqual(6)
    }
  })

  it('returns low when low == high', () => {
    expect(lua.call('__shim.random_integer(5, 5)')).toBe(5)
  })
})

describe('math_lerp', () => {
  it('returns start when t=0', () => {
    expect(lua.call('__shim.math_lerp(10, 20, 0)')).toBe(10)
  })

  it('returns end when t=1', () => {
    expect(lua.call('__shim.math_lerp(10, 20, 1)')).toBe(20)
  })

  it('returns midpoint when t=0.5', () => {
    expect(lua.call('__shim.math_lerp(10, 20, 0.5)')).toBe(15)
  })

  it('extrapolates for t < 0 or t > 1', () => {
    expect(lua.call('__shim.math_lerp(0, 10, -0.5)')).toBe(-5)
    expect(lua.call('__shim.math_lerp(0, 10, 1.5)')).toBe(15)
  })
})

describe('math_pow', () => {
  it('computes positive exponent', () => {
    expect(lua.call('__shim.math_pow(2, 3)')).toBe(8)
    expect(lua.call('__shim.math_pow(5, 2)')).toBe(25)
  })

  it('computes zero exponent', () => {
    expect(lua.call('__shim.math_pow(10, 0)')).toBe(1)
  })

  it('computes fractional exponent', () => {
    expect(lua.call('__shim.math_pow(4, 0.5)')).toBe(2)
  })
})

describe('math_random', () => {
  it('returns a float in [low, high]', () => {
    for (let i = 0; i < 50; i++) {
      const r = lua.call('__shim.math_random(0, 1)') as number
      expect(r).toBeGreaterThanOrEqual(0)
      expect(r).toBeLessThan(1)
    }
  })

  it('returns low when low == high', () => {
    expect(lua.call('__shim.math_random(5, 5)')).toBe(5)
  })
})

describe('math_round', () => {
  it('rounds to nearest integer (up)', () => {
    expect(lua.call('__shim.math_round(3.6)')).toBe(4)
  })

  it('rounds to nearest integer (down)', () => {
    expect(lua.call('__shim.math_round(3.4)')).toBe(3)
  })

  it('rounds .5 up', () => {
    expect(lua.call('__shim.math_round(3.5)')).toBe(4)
  })

  it('handles negative values', () => {
    expect(lua.call('__shim.math_round(-3.4)')).toBe(-3)
  })
})

describe('math_trunc', () => {
  it('truncates positive toward zero', () => {
    expect(lua.call('__shim.math_trunc(3.9)')).toBe(3)
  })

  it('truncates negative toward zero', () => {
    expect(lua.call('__shim.math_trunc(-3.9)')).toBe(-3)
  })

  it('returns same value for integers', () => {
    expect(lua.call('__shim.math_trunc(5)')).toBe(5)
    expect(lua.call('__shim.math_trunc(-5)')).toBe(-5)
  })
})

describe('math_clamp', () => {
  it('returns value when within range', () => {
    expect(lua.call('__shim.math_clamp(5, 0, 10)')).toBe(5)
  })

  it('returns min when value is below', () => {
    expect(lua.call('__shim.math_clamp(-5, 0, 10)')).toBe(0)
  })

  it('returns max when value is above', () => {
    expect(lua.call('__shim.math_clamp(15, 0, 10)')).toBe(10)
  })

  it('works with negative ranges', () => {
    expect(lua.call('__shim.math_clamp(-50, -100, 0)')).toBe(-50)
    expect(lua.call('__shim.math_clamp(-150, -100, 0)')).toBe(-100)
  })
})

describe('ifelse', () => {
  it('returns a when condition is truthy', () => {
    expect(lua.call('__shim.ifelse(true, 1, 2)')).toBe(1)
    expect(lua.call('__shim.ifelse(1, "yes", "no")')).toBe('yes')
  })

  it('returns b when condition is falsy', () => {
    expect(lua.call('__shim.ifelse(false, 1, 2)')).toBe(2)
    expect(lua.call('__shim.ifelse(nil, 1, 2)')).toBe(2)
    expect(lua.call('__shim.ifelse(0, 1, 2)')).toBe(2)
  })

  it('avoids the "a and b or c" falsy trap', () => {
    // in Lua: (true and false or 'fallback') -> 'fallback' (WRONG: b=false is falsy)
    // ifelse must return false when condition is true and b is false
    expect(lua.call('__shim.ifelse(true, false, "fallback")')).toBe(false)
  })
})

describe('truthy', () => {
  it('matches Molang condition semantics', () => {
    expect(lua.call('__shim.truthy(nil)')).toBe(false)
    expect(lua.call('__shim.truthy(false)')).toBe(false)
    expect(lua.call('__shim.truthy(0)')).toBe(false)
    expect(lua.call('__shim.truthy(true)')).toBe(true)
    expect(lua.call('__shim.truthy(1)')).toBe(true)
    expect(lua.call('__shim.truthy("x")')).toBe(true)
  })
})

describe('molang_index', () => {
  it('uses 0-based array indexing', () => {
    lua.run('arr = {10, 20, 30}')
    expect(lua.call('__shim.molang_index(arr, 0)')).toBe(10)
    expect(lua.call('__shim.molang_index(arr, 1)')).toBe(20)
  })

  it('clamps negative indexes and wraps large indexes', () => {
    lua.run('arr = {10, 20, 30}')
    expect(lua.call('__shim.molang_index(arr, -1)')).toBe(10)
    expect(lua.call('__shim.molang_index(arr, 3)')).toBe(10)
    expect(lua.call('__shim.molang_index(arr, 4)')).toBe(20)
  })
})
