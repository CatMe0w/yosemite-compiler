import { describe, it, expect } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { compileController, ALL_SHIMS } from '../../src/index'
import { setupLuaTest } from '../helpers/lua'
import {
  BUILTIN_CORPUS_DIR,
  BUILTIN_CORPUS_SKIP_REASON,
  hasBuiltinCorpus,
} from '../helpers/corpus'

// Mock minimal Figura environment for controller execution.
// Each animation is a table with :play() and :setBlend() methods.
const MOCK_FIGURA = `
  events = {}
  -- Mock player: needed by __shim_update_ctrl_state()
  player = {
    getHealth = function() return 20 end,
    getPose = function() return "STANDING" end,
    isSwimming = function() return false end,
    isGliding = function() return false end,
    riptideSpinning = function() return false end,
    isJumping = function() return false end,
    isCrouching = function() return false end,
    isSprinting = function() return false end,
    isClimbing = function() return false end,
    getVelocity = function() return {x=0, y=0, z=0} end,
    getNbt = function() return {} end,
    getVehicle = function() return nil end,
    getPassengers = function() return {} end,
    getHeldItem = function() return nil end,
    getItem = function() return nil end,
    isSwingingArm = function() return false end,
    isUsingItem = function() return false end,
  }
  local mockAnim = {}
  function mockAnim:play() end
  function mockAnim:setBlend(v) end
  local mockModel = setmetatable({}, {__index = function() return mockAnim end})
  animations = setmetatable({}, {__index = function() return mockModel end})
`

const luaTest = setupLuaTest([ALL_SHIMS, MOCK_FIGURA])

function loadOk(code: string): boolean {
  return luaTest.loadOk(code)
}

// =============================================================================
// Synthetic controller smoke tests
// =============================================================================

describe('smoke: synthetic controllers', () => {

  it('single-state controller compiles and runs without error', () => {
    const json = JSON.stringify({
      format_version: '1.8.0',
      animation_controllers: {
        'ctrl.test': {
          states: { default: { animations: ['idle'] } },
        },
      },
    })
    const lua = compileController(json, 'model')
    expect(loadOk(lua)).toBe(true)
    // Execute the controller — events.tick() should not throw
    luaTest.run(lua)
    expect(() => luaTest.run('events.tick()')).not.toThrow()
  })

  it('multi-state controller with transitions compiles and ticks', () => {
    const json = JSON.stringify({
      format_version: '1.8.0',
      animation_controllers: {
        'ctrl.test': {
          initial_state: 'default',
          states: {
            default: {
              animations: ['idle'],
              transitions: [{ walk: '!ctrl.idle' }, { run: 'ctrl.run' }],
            },
            walk: {
              animations: ['walk'],
              transitions: [{ default: 'ctrl.idle' }],
            },
            run: {
              animations: ['run'],
              transitions: [{ default: 'ctrl.idle' }],
            },
          },
        },
      },
    })
    const lua = compileController(json, 'model')
    expect(loadOk(lua)).toBe(true)
    luaTest.run(lua)
    // Should start in default state, tick once
    expect(() => luaTest.run('events.tick()')).not.toThrow()
  })

  it('controller with blend_transition', () => {
    const json = JSON.stringify({
      format_version: '1.8.0',
      animation_controllers: {
        'ctrl.test': {
          states: {
            default: {
              animations: ['walk'],
              blend_transition: 0.3,
            },
          },
        },
      },
    })
    const lua = compileController(json, 'model')
    expect(loadOk(lua)).toBe(true)
    luaTest.run(lua)
    expect(() => luaTest.run('events.tick()')).not.toThrow()
  })

  it('controller with on_entry and on_exit', () => {
    const json = JSON.stringify({
      format_version: '1.8.0',
      animation_controllers: {
        'ctrl.test': {
          initial_state: 'idle',
          states: {
            idle: {
              animations: ['idle'],
              on_exit: ['v.idle_exit = 1'],
              transitions: [{ walk: 'ctrl.run' }],
            },
            walk: {
              animations: ['walk'],
              on_entry: ['v.walk_enter = 1'],
              transitions: [{ idle: 'ctrl.idle' }],
            },
          },
        },
      },
    })
    const lua = compileController(json, 'model')
    expect(loadOk(lua)).toBe(true)
    luaTest.run(lua)
    expect(() => luaTest.run('events.tick()')).not.toThrow()
  })

  it('multiple controllers merged into one tick handler', () => {
    const json = JSON.stringify({
      format_version: '1.8.0',
      animation_controllers: {
        'ctrl.body': {
          states: { default: { animations: ['idle'] } },
        },
        'ctrl.head': {
          states: { default: { animations: ['blink'] } },
        },
      },
    })
    const lua = compileController(json, 'model')
    expect(loadOk(lua)).toBe(true)
    expect(lua).toContain('_ctrl_body')
    expect(lua).toContain('_ctrl_head')
    luaTest.run(lua)
    expect(() => luaTest.run('events.tick()')).not.toThrow()
  })

  it('controller encodes state as variable (state machine semantics)', () => {
    const json = JSON.stringify({
      format_version: '1.8.0',
      animation_controllers: {
        'ctrl.test': {
          initial_state: 'idle',
          states: {
            idle: {
              animations: ['idle'],
              transitions: [{ walk: 'ctrl.run' }],
            },
            walk: {
              animations: ['walk'],
              transitions: [{ idle: 'ctrl.idle' }],
            },
          },
        },
      },
    })
    const lua = compileController(json, 'model')
    expect(loadOk(lua)).toBe(true)
    luaTest.run(lua)

    // Verify initial state is set correctly (in same chunk to see local var)
    const initState = luaTest.run(lua + '\nreturn _ctrl_test') as string
    expect(initState).toBe('idle')
  })
})

// =============================================================================
// Real controller files from the optional local builtin corpus.
// =============================================================================

const builtinDir = BUILTIN_CORPUS_DIR
const builtinCorpusAvailable = hasBuiltinCorpus()

function findControllerFiles(): string[] {
  const results: string[] = []
  function walk(dir: string) {
    if (!fs.existsSync(dir)) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (
        entry.name.endsWith('.animation_controllers.json') ||
        entry.name.endsWith('_controllers.json') ||
        entry.name === 'controller.json'
      ) {
        results.push(full)
      }
    }
  }
  walk(builtinDir)
  return results
}

const realControllerFiles = builtinCorpusAvailable ? findControllerFiles() : []

if (!builtinCorpusAvailable) {
  describe.skip(`smoke: real controllers (${BUILTIN_CORPUS_SKIP_REASON})`, () => {
    it('requires local builtin corpus', () => {})
  })
} else {
  describe(`smoke: real controllers (${realControllerFiles.length} files)`, () => {
    // Deduplicate by content — many are copies across skins
    const uniqueFiles = new Map<string, string>()
    for (const fp of realControllerFiles) {
      const content = fs.readFileSync(fp, 'utf8')
      // Use content hash as key to deduplicate
      if (!uniqueFiles.has(content)) {
        uniqueFiles.set(content, path.relative(builtinDir, fp))
      }
    }

    it(`compiles and loads ${uniqueFiles.size} unique controller files`, () => {
      const failures: string[] = []

      for (const [content, relPath] of uniqueFiles) {
        try {
          const lua = compileController(content, 'test_model')
          expect(lua.length).toBeGreaterThan(0)

          if (!loadOk(lua)) {
            failures.push(`${relPath}: generated Lua failed load()`)
          }
        } catch (e) {
          failures.push(`${relPath}: ${String(e).slice(0, 160)}`)
        }
      }

      if (failures.length > 0) {
        throw new Error(`controller corpus compile/load failures:\n${failures.join('\n')}`)
      }

      expect(uniqueFiles.size).toBeGreaterThan(0)
      expect(failures).toEqual([])
    })
  })
}
