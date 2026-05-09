import { beforeAll, afterAll } from 'vitest'
import { LuaFactory, LuaEngine } from 'wasmoon'

export type LuaLoadMode = 'chunk' | 'chunk-or-expression'

export interface LuaTestContext {
  readonly engine: LuaEngine
  run<T = unknown>(code: string): T
  call<T = unknown>(expr: string): T
  loadOk(code: string, mode?: LuaLoadMode): boolean
  loadChunkOk(code: string): boolean
}

function toList(code?: string | string[]): string[] {
  if (!code) return []
  return Array.isArray(code) ? code : [code]
}

export async function createLuaEngine(preload?: string | string[]): Promise<LuaEngine> {
  const engine = await new LuaFactory().createEngine({ openStandardLibs: true })
  for (const code of toList(preload)) {
    engine.doStringSync(code)
  }
  return engine
}

export function closeLuaEngine(engine: LuaEngine | null | undefined): void {
  engine?.global.close()
}

export function runLua<T = unknown>(engine: LuaEngine, code: string): T {
  return engine.doStringSync(code) as T
}

export function callLua<T = unknown>(engine: LuaEngine, expr: string): T {
  return runLua<T>(engine, `return ${expr}`)
}

export function loadLuaOk(
  engine: LuaEngine,
  code: string,
  mode: LuaLoadMode = 'chunk-or-expression',
): boolean {
  if (code.trim() === '') return true

  try {
    if (mode === 'chunk') {
      runLua(engine, `local f, err = load(${JSON.stringify(code)}); assert(f, err)`)
    } else {
      runLua(
        engine,
        `local code = ${JSON.stringify(code)}
         local f, err = load(code)
         if not f and not code:find("\\n") then
           f, err = load("local _ = " .. code)
         end
         assert(f, err)`,
      )
    }
    return true
  } catch {
    return false
  }
}

export function setupLuaTest(preload?: string | string[]): LuaTestContext {
  let engine: LuaEngine | null = null

  beforeAll(async () => {
    engine = await createLuaEngine(preload)
  })

  afterAll(() => {
    closeLuaEngine(engine)
    engine = null
  })

  const context: LuaTestContext = {
    get engine(): LuaEngine {
      if (!engine) throw new Error('Lua engine is not initialised')
      return engine
    },

    run<T = unknown>(code: string): T {
      return runLua<T>(context.engine, code)
    },

    call<T = unknown>(expr: string): T {
      return callLua<T>(context.engine, expr)
    },

    loadOk(code: string, mode: LuaLoadMode = 'chunk-or-expression'): boolean {
      return loadLuaOk(context.engine, code, mode)
    },

    loadChunkOk(code: string): boolean {
      return loadLuaOk(context.engine, code, 'chunk')
    },
  }

  return context
}
