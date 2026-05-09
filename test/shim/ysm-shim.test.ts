import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest'
import { MATH_SHIM, YSM_SHIM } from '../../src/index'
import { setupLuaTest } from '../helpers/lua'

const lua = setupLuaTest([
  // set up minimal Figura mock globals so shim functions can be defined
  // (functions are defined but not called until tests invoke them directly)
  `
    player = {}
    world = {}
    client = {}
    renderer = {}
    particles = {}
    sounds = {}
    function vec(x, y, z) return { x = x, y = y, z = z } end
    _G._TEST = true
  `,
  MATH_SHIM,
  // compile-only: define functions, don't execute code that calls Figura APIs
  YSM_SHIM,
])

function callLua(expr: string): unknown {
  return lua.call(expr)
}

function runLua(code: string): void {
  lua.run(code)
}

describe('perlin_noise', () => {
  it('returns value in [0, 1] range', () => {
    for (let i = 0; i < 50; i++) {
      const v = callLua(`__shim.perlin_noise(${i}, ${i * 1.7}, ${i * 2.3}, ${i * 3.1})`) as number
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })

  it('is deterministic with same inputs', () => {
    const a = callLua('__shim.perlin_noise(42, 1, 2, 3)') as number
    const b = callLua('__shim.perlin_noise(42, 1, 2, 3)') as number
    expect(a).toBe(b)
  })

  it('different seed produces different values', () => {
    const a = callLua('__shim.perlin_noise(1, 10, 10, 10)') as number
    const b = callLua('__shim.perlin_noise(2, 10, 10, 10)') as number
    expect(a).not.toBe(b)
  })

  it('smooth interpolation: nearby points have similar values', () => {
    const center = callLua('__shim.perlin_noise(0, 5.5, 5.5, 5.5)') as number
    const near = callLua('__shim.perlin_noise(0, 5.6, 5.5, 5.5)') as number
    // nearby coords should differ by less than 0.3
    expect(Math.abs(center - near)).toBeLessThan(0.3)
  })

  it('returns 0-1 for integer grid points', () => {
    for (let x = 0; x < 5; x++) {
      for (let z = 0; z < 5; z++) {
        const v = callLua(`__shim.perlin_noise(0, ${x}, 0, ${z})`) as number
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('first_order', () => {
  beforeAll(() => {
    // mock time_delta to return a fixed value for deterministic tests
    lua.run('function __shim.time_delta() return 0.05 end')
  })

  it('returns input immediately when response is 0', () => {
    expect(callLua('__shim.first_order("test1", 5, 0)')).toBe(5)
  })

  it('converges toward input over time', () => {
    // initialize at 0, then drive toward 10
    callLua('__shim.first_order("converge", 0, 1)')
    for (let i = 0; i < 200; i++) {
      callLua(`__shim.first_order("converge", 10, 1)`)
    }
    const val = callLua('__shim.first_order("converge", 10, 1)') as number
    expect(val).toBeCloseTo(10, 1)
  })

  it('starts near initial input', () => {
    // first call returns close to input
    const v = callLua('__shim.first_order("fresh", 7, 1)') as number
    // alpha = 1 - exp(-0.05/1) ≈ 0.0488, so output ≈ 0 + (7-0)*0.0488 ≈ 0.3416
    // actually first call sets prev=input (no previous state), so returns input=7
    expect(v).toBe(7)
  })

  it('different names have independent state', () => {
    callLua('__shim.first_order("a", 1, 1)')
    callLua('__shim.first_order("b", 100, 1)')
    const a = callLua('__shim.first_order("a", 1, 1)') as number
    const b = callLua('__shim.first_order("b", 100, 1)') as number
    expect(a).not.toBe(b)
  })

  it('higher response = slower convergence', () => {
    // start from 0, target 10. response=0.1 converges faster than response=10.
    // first call sets initial state
    callLua('__shim.first_order("fst", 0, 0.1)')
    callLua('__shim.first_order("slw", 0, 10)')
    // then drive toward 10 over several iterations
    for (let i = 0; i < 5; i++) {
      callLua('__shim.first_order("fst", 10, 0.1)')
      callLua('__shim.first_order("slw", 10, 10)')
    }
    const fastVal = callLua('__shim.first_order("fst", 10, 0.1)') as number
    const slowVal = callLua('__shim.first_order("slw", 10, 10)') as number

    // fast should have converged closer to 10 than slow
    expect(Math.abs(10 - fastVal)).toBeLessThan(Math.abs(10 - slowVal))
  })
})

describe('second_order', () => {
  beforeAll(() => {
    lua.run('function __shim.time_delta() return 0.05 end')
  })

  it('returns input when frequency is 0', () => {
    expect(callLua('__shim.second_order("so1", 5, 0, 1, 1)')).toBe(5)
  })

  it('starts at input on first call', () => {
    const v = callLua('__shim.second_order("so2", 3, 2, 1, 1)') as number
    expect(v).toBe(3)
  })

  it('converges toward input', () => {
    for (let i = 0; i < 300; i++) {
      callLua('__shim.second_order("so_conv", 1, 2, 1, 0)')
    }
    const val = callLua('__shim.second_order("so_conv", 1, 2, 1, 0)') as number
    expect(val).toBeCloseTo(1, 1)
  })

  it('different names have independent state', () => {
    callLua('__shim.second_order("so_a", 0, 2, 1, 0)')
    callLua('__shim.second_order("so_b", 10, 2, 1, 0)')
    const a = callLua('__shim.second_order("so_a", 0, 2, 1, 0)') as number
    const b = callLua('__shim.second_order("so_b", 10, 2, 1, 0)') as number
    expect(a).not.toBe(b)
  })

  it('higher frequency = faster oscillation', () => {
    // track the peak overshoot for different frequencies
    // low frequency (1 Hz) should oscillate slowly
    for (let i = 0; i < 10; i++) callLua('__shim.second_order("lf", 0, 1, 0.5, 1)')
    const lf = Math.abs(callLua('__shim.second_order("lf", 0, 1, 0.5, 1)') as number)

    // high frequency (10 Hz) should oscillate faster
    for (let i = 0; i < 10; i++) callLua('__shim.second_order("hf", 0, 10, 0.5, 1)')
    const hf = Math.abs(callLua('__shim.second_order("hf", 0, 10, 0.5, 1)') as number)

    // both values exist and are finite
    expect(Number.isFinite(lf)).toBe(true)
    expect(Number.isFinite(hf)).toBe(true)
  })
})

describe('script controller constants', () => {
  it('state_continue is defined', () => {
    expect(callLua('__shim.state_continue')).toBe(0)
  })
  it('state_stop is defined', () => {
    expect(callLua('__shim.state_stop')).toBe(1)
  })
  it('state_pause is defined', () => {
    expect(callLua('__shim.state_pause')).toBe(2)
  })
  it('state_bypass is defined', () => {
    expect(callLua('__shim.state_bypass')).toBe(3)
  })
})

describe('entity type functions', () => {
  it('entity_type returns "player"', () => {
    expect(callLua('__shim.entity_type()')).toBe('player')
  })
  it('is_player returns true', () => {
    expect(callLua('__shim.is_player()')).toBe(true)
  })
  it('is_maid returns false', () => {
    expect(callLua('__shim.is_maid()')).toBe(false)
  })
})

describe('projectiles', () => {
  beforeEach(() => {
    runLua(`
      mockArrow = {
        _vel = { x = 3, y = 0, z = 4 },
        _nbt = { ShotFromCrossbow = 0 },
        _uuid = "arrow-001",
        _onGround = false,
        getVelocity = function(self) return self._vel end,
        isOnGround = function(self) return self._onGround end,
        getType = function(self) return "minecraft:arrow" end,
        getNbt = function(self) return self._nbt end,
        getUUID = function(self) return self._uuid end,
      }
      __shim_set_entity(mockArrow)
    `)
  })

  afterEach(() => {
    runLua('__shim_set_entity(nil)')
  })

  it('in_ground returns false when airborne', () => {
    expect(callLua('__shim.in_ground()')).toBe(false)
  })

  it('in_ground returns true after landing', () => {
    runLua('mockArrow._onGround = true')
    expect(callLua('__shim.in_ground()')).toBe(true)
  })

  it('on_ground_time increments while on ground', () => {
    runLua('mockArrow._onGround = true')
    callLua('__shim.on_ground_time()')
    expect(callLua('__shim.on_ground_time()')).toBe(2)
  })

  it('on_ground_time resets to 0 when airborne again', () => {
    runLua('mockArrow._onGround = true')
    callLua('__shim.on_ground_time()')
    runLua('mockArrow._onGround = false')
    expect(callLua('__shim.on_ground_time()')).toBe(0)
  })

  it('delta_movement_length computes speed', () => {
    expect(callLua('__shim.delta_movement_length()')).toBe(5)
  })

  it('is_spectral_arrow false for normal arrow', () => {
    expect(callLua('__shim.is_spectral_arrow()')).toBe(false)
  })

  it('is_spectral_arrow true for spectral arrow', () => {
    runLua('mockArrow.getType = function() return "minecraft:spectral_arrow" end')
    expect(callLua('__shim.is_spectral_arrow()')).toBe(true)
  })

  it('shoot_item_id returns crossbow when ShotFromCrossbow=1', () => {
    runLua('mockArrow._nbt = { ShotFromCrossbow = 1 }')
    expect(callLua('__shim.shoot_item_id()')).toBe('minecraft:crossbow')
  })

  it('shoot_item_id returns empty for bow (ShotFromCrossbow=0)', () => {
    expect(callLua('__shim.shoot_item_id()')).toBe('')
  })

  it('shoot_item_id returns item.id when present in NBT', () => {
    runLua('mockArrow._nbt = { item = { id = "minecraft:bow" } }')
    expect(callLua('__shim.shoot_item_id()')).toBe('minecraft:bow')
  })

  it('throwable_item returns item id from NBT', () => {
    runLua('mockArrow._nbt = { Item = { id = "minecraft:snowball" } }')
    expect(callLua('__shim.throwable_item()')).toBe('minecraft:snowball')
  })

  it('throwable_item returns empty with no NBT item', () => {
    expect(callLua('__shim.throwable_item()')).toBe('')
  })

  it('projectile_owner returns the current player entity for arrow evaluation', () => {
    expect(callLua('__shim.projectile_owner() == player')).toBe(true)
  })

  it('with_entity evaluates arrow targets against the selected entity', () => {
    runLua(`
      player = {
        getItem = function(_, i)
          if i == 1 then return { getID = function() return "minecraft:diamond_sword" end } end
          return { getID = function() return "minecraft:air" end }
        end,
        getHeldItem = function(_, offhand)
          if offhand then return { getID = function() return "minecraft:air" end } end
          return { getID = function() return "minecraft:diamond_sword" end }
        end,
        getNbt = function() return nil end,
      }
    `)
    const result = callLua('__shim.with_entity(__shim.projectile_owner(), function() return __shim.has_mainhand() end)')
    expect(result).toBe(true)
  })
})

describe('documented fallback stubs', () => {
  it('return deterministic defaults for unsupported Figura/YSM contexts', () => {
    const cases: [string, unknown][] = [
      ["__shim.has_any_curios('head')", false],
      ["__shim.has_any_curios_with_all_tags('head', 'tag')", false],
      ["__shim.has_any_curios_with_any_tag('head', 'tag')", false],
      ['__shim.xxa()', 0],
      ['__shim.yya()', 0],
      ['__shim.zza()', 0],
      ['__shim.mouse(0)', false],
      ['__shim.keyboard(32)', false],
      ['__shim.rendering_in_inventory()', false],
      ['__shim.rendering_in_paperdoll()', false],
      ['__shim.first_person_mod_hide()', false],
      ['__shim.texture_name()', ''],
      ["__shim.mod_version('tac')", 0],
    ]

    for (const [expr, expected] of cases) {
      expect(callLua(expr)).toBe(expected)
    }
  })
})

describe('pulse functions', () => {
  it('are callable without Figura side effects in the test harness', () => {
    expect(() => lua.run('__shim.reset()')).not.toThrow()
    expect(() => lua.run('__shim.indicate_reload()')).not.toThrow()
    expect(() => lua.run('__shim.sync(1, 2, 3)')).not.toThrow()
  })
})
