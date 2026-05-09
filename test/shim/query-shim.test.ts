import { describe, it, expect, beforeEach } from 'vitest'
import { QUERY_SHIM } from '../../src/index'
import { setupLuaTest } from '../helpers/lua'

// Functions with Figura API calls error at runtime, but the logic still runs
// inside pcall-like wrappers. For stateful locals, tests reload the shim fresh.
const lua = setupLuaTest(QUERY_SHIM)

function callLua(expr: string): unknown {
  return lua.call(expr)
}

function runLua(code: string): void {
  lua.run(code)
}

// the yawToCardinal mapping is pure math — snapshot yaw -> {N=2, S=3, W=4, E=5}
describe('query_cardinal_facing_2d', () => {
  it('north (yaw 0) -> 2', () => {
    runLua('player = { getRot = function() return { x = 0, y = 0 } end }')
    expect(callLua('__shim.query_cardinal_facing_2d()')).toBe(2)
  })
  it('south (yaw 180 / -180) -> 3', () => {
    runLua('player = { getRot = function() return { x = 0, y = 180 } end }')
    expect(callLua('__shim.query_cardinal_facing_2d()')).toBe(3)
    runLua('player = { getRot = function() return { x = 0, y = -180 } end }')
    expect(callLua('__shim.query_cardinal_facing_2d()')).toBe(3)
  })
  it('west (yaw 90) -> 5', () => {
    runLua('player = { getRot = function() return { x = 0, y = 90 } end }')
    expect(callLua('__shim.query_cardinal_facing_2d()')).toBe(5)
  })
  it('east (yaw -90) -> 4', () => {
    runLua('player = { getRot = function() return { x = 0, y = -90 } end }')
    expect(callLua('__shim.query_cardinal_facing_2d()')).toBe(4)
  })
  it('snaps to nearest cardinal (yaw 44 -> north 2)', () => {
    runLua('player = { getRot = function() return { x = 0, y = 44 } end }')
    expect(callLua('__shim.query_cardinal_facing_2d()')).toBe(2)
  })
  it('snaps to nearest cardinal (yaw 46 -> east 5)', () => {
    runLua('player = { getRot = function() return { x = 0, y = 46 } end }')
    expect(callLua('__shim.query_cardinal_facing_2d()')).toBe(5)
  })
  it('yaw 135 snaps to south (3)', () => {
    runLua('player = { getRot = function() return { x = 0, y = 135 } end }')
    expect(callLua('__shim.query_cardinal_facing_2d()')).toBe(3)
  })
})

// tracks per-tick position change
// on first call returns 0, then delta
describe('query_position_delta', () => {
  it('first call returns 0', () => {
    runLua('player = { getPos = function() return { x = 10, y = 64, z = 20 } end }')
    // reload shim to reset local lastPos
    lua.run(QUERY_SHIM)
    runLua('player = { getPos = function() return { x = 10, y = 64, z = 20 } end }')
    expect(callLua('__shim.query_position_delta(0)')).toBe(0)
    expect(callLua('__shim.query_position_delta(1)')).toBe(0)
    expect(callLua('__shim.query_position_delta(2)')).toBe(0)
  })

  it('returns delta on second call after move', () => {
    lua.run(QUERY_SHIM)
    runLua('player = { getPos = function() return { x = 0, y = 0, z = 0 } end }')
    callLua('__shim.query_position_delta(0)') // init
    runLua('player = { getPos = function() return { x = 5, y = 0, z = 0 } end }')
    expect(callLua('__shim.query_position_delta(0)')).toBe(5)
  })

  it('negative delta', () => {
    lua.run(QUERY_SHIM)
    runLua('player = { getPos = function() return { x = 0, y = 10, z = 0 } end }')
    callLua('__shim.query_position_delta(1)') // init
    runLua('player = { getPos = function() return { x = 0, y = 3, z = 0 } end }')
    expect(callLua('__shim.query_position_delta(1)')).toBe(-7)
  })

  it('invalid axis returns 0', () => {
    lua.run(QUERY_SHIM)
    runLua('player = { getPos = function() return { x = 1, y = 2, z = 3 } end }')
    expect(callLua('__shim.query_position_delta(999)')).toBe(0)
  })
})

// counts non-air items in armor slots 3-6
describe('query_equipment_count', () => {
  it('returns 0 when all slots are air', () => {
    runLua(`
      local items = {
        [3] = { getID = function() return "minecraft:air" end },
        [4] = { getID = function() return "minecraft:air" end },
        [5] = { getID = function() return "minecraft:air" end },
        [6] = { getID = function() return "minecraft:air" end },
      }
      player = { getItem = function(_, i) return items[i] end }
    `)
    expect(callLua('__shim.query_equipment_count()')).toBe(0)
  })

  it('returns 4 with full armor', () => {
    runLua(`
      local items = {
        [3] = { getID = function() return "minecraft:diamond_boots" end },
        [4] = { getID = function() return "minecraft:diamond_leggings" end },
        [5] = { getID = function() return "minecraft:diamond_chestplate" end },
        [6] = { getID = function() return "minecraft:diamond_helmet" end },
      }
      player = { getItem = function(_, i) return items[i] end }
    `)
    expect(callLua('__shim.query_equipment_count()')).toBe(4)
  })

  it('returns partial count', () => {
    runLua(`
      local items = {
        [3] = { getID = function() return "minecraft:air" end },
        [4] = { getID = function() return "minecraft:air" end },
        [5] = { getID = function() return "minecraft:elytra" end },
        [6] = { getID = function() return "minecraft:iron_helmet" end },
      }
      player = { getItem = function(_, i) return items[i] end }
    `)
    expect(callLua('__shim.query_equipment_count()')).toBe(2)
  })
})

// nested loop tag matching logic
describe('query_biome_has_all_tags', () => {
  beforeEach(() => {
    runLua(`
      mockBiome = {
        getTags = function() return { "forest", "overworld", "hill" } end
      }
      player = { getPos = function() return { x = 0, y = 0, z = 0 } end }
    `)
  })

  it('returns true when biome has all specified tags', () => {
    runLua('world = { getBiome = function(_) return mockBiome end }')
    expect(callLua('__shim.query_biome_has_all_tags("forest", "overworld")')).toBe(true)
  })

  it('returns false when biome is missing one tag', () => {
    runLua('world = { getBiome = function(_) return mockBiome end }')
    expect(callLua('__shim.query_biome_has_all_tags("forest", "ocean")')).toBe(false)
  })

  it('returns false when no tags passed', () => {
    runLua('world = { getBiome = function(_) return mockBiome end }')
    expect(callLua('__shim.query_biome_has_all_tags()')).toBe(false)
  })

  it('returns true for single matching tag', () => {
    runLua('world = { getBiome = function(_) return mockBiome end }')
    expect(callLua('__shim.query_biome_has_all_tags("hill")')).toBe(true)
  })
})

describe('query_biome_has_any_tag', () => {
  beforeEach(() => {
    runLua(`
      mockBiome = {
        getTags = function() return { "plains", "river", "mountain" } end
      }
      player = { getPos = function() return { x = 0, y = 0, z = 0 } end }
      world = { getBiome = function(_) return mockBiome end }
    `)
  })

  it('returns true when at least one tag matches', () => {
    expect(callLua('__shim.query_biome_has_any_tag("desert", "river", "ocean")')).toBe(true)
  })

  it('returns false when no tags match', () => {
    expect(callLua('__shim.query_biome_has_any_tag("desert", "ocean")')).toBe(false)
  })

  it('returns false when no tags passed', () => {
    expect(callLua('__shim.query_biome_has_any_tag()')).toBe(false)
  })
})

// returns different values for known item IDs, fallback for unknown
describe('query_item_max_use_duration', () => {
  it('returns 1.1 for bow', () => {
    runLua(`
      player = { getActiveItem = function() return { getID = function() return "minecraft:bow" end } end }
    `)
    expect(callLua('__shim.query_item_max_use_duration()')).toBe(1.1)
  })

  it('returns 3.6 for shield', () => {
    runLua(`
      player = { getActiveItem = function() return { getID = function() return "minecraft:shield" end } end }
    `)
    expect(callLua('__shim.query_item_max_use_duration()')).toBe(3.6)
  })

  it('returns fallback 1.6 for unknown items', () => {
    runLua(`
      player = { getActiveItem = function() return { getID = function() return "minecraft:apple" end } end }
    `)
    expect(callLua('__shim.query_item_max_use_duration()')).toBe(1.6)
  })

  it('returns 0 when no active item', () => {
    runLua('player = { getActiveItem = function() return nil end }')
    expect(callLua('__shim.query_item_max_use_duration()')).toBe(0)
  })
})

// tracks per-tick yaw change
// first call returns 0
describe('query_yaw_speed', () => {
  it('first call returns 0', () => {
    // Reload shim for fresh lastYaw
    lua.run(QUERY_SHIM)
    runLua('player = { getRot = function() return { x = 0, y = 90 } end }')
    expect(callLua('__shim.query_yaw_speed()')).toBe(0)
  })

  it('returns yaw delta on second call', () => {
    lua.run(QUERY_SHIM)
    runLua('player = { getRot = function() return { x = 0, y = 90 } end }')
    callLua('__shim.query_yaw_speed()') // init
    runLua('player = { getRot = function() return { x = 0, y = 95 } end }')
    expect(callLua('__shim.query_yaw_speed()')).toBe(5)
  })

  it('handles wraparound from 179 to -179', () => {
    lua.run(QUERY_SHIM)
    runLua('player = { getRot = function() return { x = 0, y = 179 } end }')
    callLua('__shim.query_yaw_speed()') // init
    runLua('player = { getRot = function() return { x = 0, y = -179 } end }')
    expect(callLua('__shim.query_yaw_speed()')).toBe(2) // 179 -> -179 is +2 via wraparound
  })
})
