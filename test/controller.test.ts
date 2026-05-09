import { describe, it, expect } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { compileController } from '../src/index'
import {
  BUILTIN_CORPUS_DIR,
  BUILTIN_CORPUS_SKIP_REASON,
  hasBuiltinCorpus,
} from './helpers/corpus'

// Codegen contract tests assert the Lua structure emitted for synthetic
// controllers. Real corpus tests below are intentionally kept outside this suite.
describe('codegen contract: controller Lua output', () => {
describe('controller parsing', () => {
  it('empty json returns empty string', () => {
    expect(compileController('{}', 'm')).toBe('')
  })

  it('missing animation_controllers returns empty', () => {
    expect(compileController('{"format_version":"1.8.0"}', 'm')).toBe('')
  })

  it('empty states returns empty', () => {
    expect(compileController(
      '{"format_version":"1.8.0","animation_controllers":{"test":{"states":{}}}}',
      'm',
    )).toBe('')
  })
})

describe('single-state controller', () => {
  it('plays animations in default state', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          'ctrl.test': {
            states: { default: { animations: ['idle', 'blink'] } },
          },
        },
      }),
      'model',
    )
    expect(out).toContain('_a["idle"]:play()')
    expect(out).toContain('_a["blink"]:play()')
    expect(out).toContain('local _ctrl_test = "default"')
    expect(out).toContain('animations["model"]')
  })

  it('uses explicit initial_state', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          'ctrl.test': {
            initial_state: 'walk',
            states: {
              default: { animations: ['idle'] },
              walk: { animations: ['walk'] },
            },
          },
        },
      }),
      'm',
    )
    expect(out).toContain('local _ctrl_test = "walk"')
  })
})

describe('transitions', () => {
  it('generates transition if-blocks with compiled conditions', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          'ctrl.test': {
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
      }),
      'm',
    )
    expect(out).toContain('if __shim.truthy(not __shim.truthy(__shim.ctrl.idle)) then')
    expect(out).toContain('if __shim.truthy(__shim.ctrl.run) then')
    expect(out).toContain('if __shim.truthy(__shim.ctrl.idle) then')
    expect(out).toContain('_ctrl_test = "walk"')
    expect(out).toContain('_ctrl_test = "run"')
  })

  it('skips transitions with invalid target state', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          'ctrl.test': {
            states: {
              default: {
                animations: ['idle'],
                transitions: [{ nonexistent: 'true' }],
              },
            },
          },
        },
      }),
      'm',
    )
    // should NOT contain a transition to nonexistent state
    expect(out).not.toContain('nonexistent')
  })
})

describe('on_entry / on_exit', () => {
  it('generates on_exit runner and calls it on transition', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          'ctrl.test': {
            states: {
              default: {
                animations: ['idle'],
                on_exit: ['v.x = 0;'],
                transitions: [{ walk: 'ctrl.run' }],
              },
              walk: { animations: ['walk'] },
            },
          },
        },
      }),
      'm',
    )
    expect(out).toContain('local _ctrl_test_run = function(k)')
    expect(out).toContain('__var.v.x = 0')
    expect(out).toContain('_ctrl_test_run("default")')
  })

  it('generates on_entry runner and calls it on transition', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          'ctrl.test': {
            states: {
              default: {
                animations: ['idle'],
                transitions: [{ walk: 'ctrl.run' }],
              },
              walk: {
                animations: ['walk'],
                on_entry: ['v.step = 1;'],
              },
            },
          },
        },
      }),
      'm',
    )
    expect(out).toContain('_ctrl_test_run("walk")')
    expect(out).toContain('__var.v.step = 1')
  })

  it('runs initial state on_entry at top level', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          'ctrl.test': {
            initial_state: 'setup',
            states: {
              setup: {
                animations: [],
                on_entry: ['v.init = 1;'],
                transitions: [{ main: 'true' }],
              },
              main: { animations: ['idle'] },
            },
          },
        },
      }),
      'm',
    )
    expect(out).toContain('__var.v.init = 1')
  })
})

describe('multi-controller merge', () => {
  it('merges multiple controllers into single events.tick', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          'ctrl.a': {
            states: { default: { animations: ['anim_a'] } },
          },
          'ctrl.b': {
            states: { default: { animations: ['anim_b'] }, walk: { animations: ['walk_b'] } },
          },
        },
      }),
      'm',
    )
    // only one events.tick
    expect(out.match(/function events\.tick\(\)/g)?.length).toBe(1)
    // both controllers present
    expect(out).toContain('_ctrl_a')
    expect(out).toContain('_ctrl_b')
    expect(out).toContain('_a["anim_a"]')
    expect(out).toContain('_a["anim_b"]')
  })
})

describe('blend_transition', () => {
  it('generates setBlend for numeric blend', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          'ctrl.test': {
            states: {
              default: {
                animations: ['idle'],
                blend_transition: 0.15,
              },
            },
          },
        },
      }),
      'm',
    )
    expect(out).toContain(':setBlend(0.15)')
  })
})

describe('variable name sanitisation', () => {
  it('replaces non-alphanumeric characters with underscore', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          'player.post_main': {
            states: { default: { animations: ['idle'] } },
          },
        },
      }),
      'm',
    )
    expect(out).toContain('_player_post_main')
    // the state variable must be a valid Lua identifier (no dots or #)
    expect(out).toContain('local _player_post_main')
  })

  it('handles names with special chars', () => {
    const out = compileController(
      JSON.stringify({
        format_version: '1.8.0',
        animation_controllers: {
          '#player.post_main2': {
            states: { default: { animations: ['idle'] } },
          },
        },
      }),
      'm',
    )
    // # removed, . → _
    expect(out).toContain('_player_post_main2')
  })
})
})

const builtinCorpusAvailable = hasBuiltinCorpus()
const describeBuiltinCorpus = builtinCorpusAvailable ? describe : describe.skip

describeBuiltinCorpus(
  builtinCorpusAvailable
    ? 'builtin controller samples'
    : `builtin controller samples (${BUILTIN_CORPUS_SKIP_REASON})`,
  () => {
    const builtin = BUILTIN_CORPUS_DIR

    it('compiles default controllers without errors', () => {
      const json = fs.readFileSync(
        path.join(builtin, 'misc/4_default_controllers/controller/main_controllers.json'),
        'utf8',
      )
      const out = compileController(json, 'default_model')
      expect(out.length).toBeGreaterThan(0)
      expect(out).toContain('__shim_update_ctrl_state()')
      expect(out).toContain('animations["default_model"]')
    })

    it('compiles wine_fox post_main controller', () => {
      const json = fs.readFileSync(
        path.join(builtin, 'wine_fox/01_taisho_maid/controller/wine_fox.animation_controllers.json'),
        'utf8',
      )
      const out = compileController(json, 'wine_fox')
      expect(out.length).toBeGreaterThan(0)
      expect(out).toContain('_a["new_idle_empty"]:play()')
    })

    it('compiles wine_fox complex astronaut controller', () => {
      const json = fs.readFileSync(
        path.join(builtin, 'wine_fox/03_astronaut/controller/controller.json'),
        'utf8',
      )
      const out = compileController(json, 'astro')
      expect(out.length).toBeGreaterThan(0)
      expect(out).toContain('__shim_update_ctrl_state()')
    })
  },
)
