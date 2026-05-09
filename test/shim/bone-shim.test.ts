import { describe, it, expect, beforeEach } from 'vitest'
import { BONE_SHIM } from '../../src/index'
import { setupLuaTest } from '../helpers/lua'

const lua = setupLuaTest([
  BONE_SHIM,
  // provide a mock world.getTime for frame counting
  `
    world = {}
    mockTick = 0
    function world.getTime() return mockTick end
  `,
])

function callLua(expr: string): unknown {
  return lua.call(expr)
}

function runLua(code: string): void {
  lua.run(code)
}

describe('manual registration', () => {
  beforeEach(() => {
    runLua('__shim_bone_registry = {}; __shim_bone_prev = {}; __shim._bone_last_tick = -1; __shim_set_model_root(nil)')
  })

  it('__shim_register_bone stores a part reference', () => {
    runLua(`
      mock = { name = "head" }
      __shim_register_bone("head", mock)
    `)
    expect(callLua('__shim_bone_registry["head"]')).toBeDefined()
  })

  it('manual registration initialises default snapshot', () => {
    runLua('__shim_register_bone("arm", { name = "arm" })')
    const s = callLua('__shim_bone_prev["arm"]') as any
    expect(s.rot.x).toBe(0)
    expect(s.scale.x).toBe(1)
  })
})

describe('auto-discovery', () => {
  beforeEach(() => {
    runLua('__shim_bone_registry = {}; __shim_bone_prev = {}; __shim._bone_last_tick = -1; mockTick = 0; __shim_set_model_root(nil)')
  })

  function makePart(name: string, rot: number[], pos: number[], scale: number[], pivot: number[]) {
    return `
      ${name} = {
        name = "${name}",
        _rot = { x = ${rot[0]}, y = ${rot[1]}, z = ${rot[2]} },
        _pos = { x = ${pos[0]}, y = ${pos[1]}, z = ${pos[2]} },
        _scale = { x = ${scale[0]}, y = ${scale[1]}, z = ${scale[2]} },
        _pivot = { x = ${pivot[0]}, y = ${pivot[1]}, z = ${pivot[2]} },
        getRot = function(self) return self._rot end,
        getPos = function(self) return self._pos end,
        getScale = function(self) return self._scale end,
        getTruePivot = function(self) return self._pivot end,
      }`
  }

  it('bone_rot auto-discovers a bone from root by exact name', () => {
    runLua(`
      ${makePart('Head', [15, 0, 0], [0, 0, 0], [1, 1, 1], [0, 8, 0])}
      root = { Head = Head }
      __shim_set_model_root(root)
    `)
    const r = callLua('__shim.bone_rot("Head")') as any
    expect(r.x).toBe(15)
  })

  it('bone_rot auto-discovers by first-letter-capitalized', () => {
    runLua(`
      ${makePart('Head', [30, 0, 0], [0, 0, 0], [1, 1, 1], [0, 5, 0])}
      root = { Head = Head }
      __shim_set_model_root(root)
    `)
    // query lowercase - first-letter-capitalize -> "Head"
    const r = callLua('__shim.bone_rot("head")') as any
    expect(r.x).toBe(30)
  })

  it('bone_rot auto-discovers snake_case -> PascalCase', () => {
    runLua(`
      ${makePart('LeftArm', [45, 0, 0], [0, 0, 0], [1, 1, 1], [0, 0, 0])}
      root = { LeftArm = LeftArm }
      __shim_set_model_root(root)
    `)
    // snake_case "left_arm" -> PascalCase "LeftArm"
    const r = callLua('__shim.bone_rot("left_arm")') as any
    expect(r.x).toBe(45)
  })

  it('bone_pos returns discovered bone position by exact name', () => {
    runLua(`
      ${makePart('Body', [0, 0, 0], [0, 12, 0], [1, 1, 1], [0, 6, 0])}
      root = { Body = Body }
      __shim_set_model_root(root)
    `)
    const p = callLua('__shim.bone_pos("Body")') as any
    expect(p.y).toBe(12)
  })

  it('bone_scale returns discovered bone scale by exact name', () => {
    runLua(`
      ${makePart('Head', [0, 0, 0], [0, 0, 0], [2, 2, 2], [0, 0, 0])}
      root = { Head = Head }
      __shim_set_model_root(root)
    `)
    const s = callLua('__shim.bone_scale("Head")') as any
    expect(s.x).toBe(2)
  })

  it('bone_pivot_abs returns discovered pivot by exact name', () => {
    runLua(`
      ${makePart('RightLeg', [0, 0, 0], [0, 0, 0], [1, 1, 1], [1, 12, 2])}
      root = { RightLeg = RightLeg }
      __shim_set_model_root(root)
    `)
    const p = callLua('__shim.bone_pivot_abs("RightLeg")') as any
    expect(p.x).toBe(1)
    expect(p.y).toBe(12)
    expect(p.z).toBe(2)
  })

  it('unknown bone returns default after root is set', () => {
    runLua(`
      root = {}
      __shim_set_model_root(root)
    `)
    const r = callLua('__shim.bone_rot("nonexistent")') as any
    expect(r.x).toBe(0)
  })

  it('bone is cached after first discovery', () => {
    runLua(`
      ${makePart('Head', [45, 0, 0], [0, 0, 0], [1, 1, 1], [0, 0, 0])}
      root = { Head = Head }
      __shim_set_model_root(root)
    `)
    // first call discovers and snapshots
    callLua('__shim.bone_rot("Head")')
    // change mock data — but since it's cached and snapshot was taken,
    // the returned value should be the SNAPSHOT value (45), not current
    runLua('Head._rot = { x = 99, y = 0, z = 0 }')
    // advance tick to trigger new snapshot
    runLua('mockTick = 1')
    const r = callLua('__shim.bone_rot("Head")') as any
    // new snapshot picks up the changed value
    expect(r.x).toBe(99)
  })
})

describe('auto-snapshot', () => {
  beforeEach(() => {
    runLua('__shim_bone_registry = {}; __shim_bone_prev = {}; __shim._bone_last_tick = -1; mockTick = 0; __shim_set_model_root(nil)')
  })

  it('snapshot happens on first query each tick', () => {
    runLua(`
      part = {
        _rot = { x = 10, y = 0, z = 0 },
        _pos = { x = 0, y = 0, z = 0 },
        _scale = { x = 1, y = 1, z = 1 },
        _pivot = { x = 0, y = 0, z = 0 },
        getRot = function(self) return self._rot end,
        getPos = function(self) return self._pos end,
        getScale = function(self) return self._scale end,
        getTruePivot = function(self) return self._pivot end,
      }
      __shim_register_bone("test", part)
    `)
    const r1 = callLua('__shim.bone_rot("test").x')
    expect(r1).toBe(10)
  })

  it('second query in same tick returns cached snapshot', () => {
    runLua(`
      part = {
        _rot = { x = 20, y = 0, z = 0 },
        _pos = { x = 0, y = 0, z = 0 },
        _scale = { x = 1, y = 1, z = 1 },
        _pivot = { x = 0, y = 0, z = 0 },
        getRot = function(self) return self._rot end,
        getPos = function(self) return self._pos end,
        getScale = function(self) return self._scale end,
        getTruePivot = function(self) return self._pivot end,
      }
      __shim_register_bone("same", part)
    `)
    // first query snapshots
    const r1 = callLua('__shim.bone_rot("same").x') as number
    // change underlying data
    runLua('part._rot = { x = 999, y = 0, z = 0 }')
    // second query SAME tick returns cached snapshot, not new data
    const r2 = callLua('__shim.bone_rot("same").x') as number
    expect(r1).toBe(20)
    expect(r2).toBe(20) // still the snapshot from first call
  })

  it('new tick triggers new snapshot', () => {
    runLua(`
      part = {
        _rot = { x = 30, y = 0, z = 0 },
        _pos = { x = 0, y = 0, z = 0 },
        _scale = { x = 1, y = 1, z = 1 },
        _pivot = { x = 0, y = 0, z = 0 },
        getRot = function(self) return self._rot end,
        getPos = function(self) return self._pos end,
        getScale = function(self) return self._scale end,
        getTruePivot = function(self) return self._pivot end,
      }
      __shim_register_bone("tickTest", part)
    `)
    // tick 0
    const r0 = callLua('__shim.bone_rot("tickTest").x') as number
    // advance tick and change underlying data
    runLua('mockTick = 1; part._rot = { x = 40, y = 0, z = 0 }')
    const r1 = callLua('__shim.bone_rot("tickTest").x') as number
    expect(r0).toBe(30)
    expect(r1).toBe(40)
  })
})

describe('chained member access', () => {
  beforeEach(() => {
    runLua('__shim_bone_registry = {}; __shim_bone_prev = {}; __shim._bone_last_tick = -1; mockTick = 0; __shim_set_model_root(nil)')
  })

  it('bone_rot().x works in arithmetic', () => {
    runLua(`
      part = {
        _rot = { x = 30, y = 45, z = 0 },
        _pos = { x = 0, y = 0, z = 0 },
        _scale = { x = 1, y = 1, z = 1 },
        _pivot = { x = 0, y = 0, z = 0 },
        getRot = function(self) return self._rot end,
        getPos = function(self) return self._pos end,
        getScale = function(self) return self._scale end,
        getTruePivot = function(self) return self._pivot end,
      }
      __shim_register_bone("calc", part)
    `)
    expect(callLua('__shim.bone_rot("calc").x / 90')).toBeCloseTo(1 / 3, 5)
    expect(callLua('__shim.bone_rot("calc").y + 15')).toBe(60)
  })
})

describe('edge cases', () => {
  beforeEach(() => {
    runLua('__shim_bone_registry = {}; __shim_bone_prev = {}; __shim._bone_last_tick = -1; mockTick = 0; __shim_set_model_root(nil)')
  })

  it('query without root set returns defaults', () => {
    expect((callLua('__shim.bone_rot("any")') as any).x).toBe(0)
    expect((callLua('__shim.bone_scale("any")') as any).x).toBe(1)
  })

  it('negative rotations pass through correctly', () => {
    runLua(`
      part = {
        _rot = { x = -45, y = -90, z = -180 },
        _pos = { x = 0, y = 0, z = 0 },
        _scale = { x = 1, y = 1, z = 1 },
        _pivot = { x = 0, y = 0, z = 0 },
        getRot = function(self) return self._rot end,
        getPos = function(self) return self._pos end,
        getScale = function(self) return self._scale end,
        getTruePivot = function(self) return self._pivot end,
      }
      __shim_register_bone("neg", part)
    `)
    expect(callLua('__shim.bone_rot("neg").x')).toBe(-45)
    expect(callLua('__shim.bone_rot("neg").y')).toBe(-90)
  })
})
