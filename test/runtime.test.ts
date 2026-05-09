import { describe, it, expect } from 'vitest'
import { ALL_SHIMS, compileScript } from '../src/index'
import { setupLuaTest } from './helpers/lua'

const lua = setupLuaTest()

describe('runtime bundle smoke', () => {
  it('loads the generated shim bundle as Lua', () => {
    expect(lua.loadChunkOk(ALL_SHIMS)).toBe(true)
  })

  it('compileScript replaces placeholders and produces a loadable chunk', () => {
    const script = compileScript([
      'v.x = 1',
      'v.y = math.hermite_blend(0.5)',
      'v.z = a ? b : c',
    ])

    expect(script).not.toContain('{{SHIMS}}')
    expect(script).not.toContain('{{COMPILED}}')
    expect(lua.loadChunkOk(script)).toBe(true)
  })
})
