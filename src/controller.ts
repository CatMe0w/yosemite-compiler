import { Parser } from './parser'
import { Generator } from './generator'
import { resolveScopes } from './scopes'
import type { ControllerFile, Controller, ControllerState } from './types/bedrock-controller'

function compileMolang(input: string): string {
  const program = Parser.parse(input)
  resolveScopes(program)
  // Value mode: controller transition conditions are used inside if-statements,
  // not as standalone statements — no local _ = wrapping needed.
  return new Generator('value').generate(program)
}

// ---- parser ----

function parseControllerFile(json: unknown): ControllerFile | null {
  if (typeof json !== 'object' || json === null) return null
  const obj = json as Record<string, unknown>
  if (!obj.animation_controllers || typeof obj.animation_controllers !== 'object') return null

  const ctrls: Record<string, Controller> = {}
  for (const [name, raw] of Object.entries(
    obj.animation_controllers as Record<string, unknown>,
  )) {
    if (typeof raw !== 'object' || raw === null) continue
    const c = raw as Record<string, unknown>
    const states: Record<string, ControllerState> = {}
    if (c.states && typeof c.states === 'object') {
      for (const [sn, sr] of Object.entries(c.states as Record<string, unknown>)) {
        if (typeof sr !== 'object' || sr === null) continue
        states[sn] = parseState(sr as Record<string, unknown>)
      }
    }
    ctrls[name] = {
      initial_state: typeof c.initial_state === 'string' ? c.initial_state : undefined,
      states,
    }
  }

  return { format_version: String(obj.format_version ?? '1.8.0'), animation_controllers: ctrls }
}

function parseState(raw: Record<string, unknown>): ControllerState {
  const state: ControllerState = {}

  if (Array.isArray(raw.animations)) {
    state.animations = raw.animations.filter((a): a is string => typeof a === 'string')
  }

  if (Array.isArray(raw.transitions)) {
    state.transitions = []
    for (const t of raw.transitions) {
      if (typeof t === 'object' && t !== null) {
        for (const [target, cond] of Object.entries(t as Record<string, unknown>)) {
          if (typeof cond === 'string') {
            state.transitions.push({ [target]: cond })
          }
        }
      }
    }
  }

  if (typeof raw.blend_transition === 'number') {
    state.blend_transition = raw.blend_transition
  } else if (typeof raw.blend_transition === 'object' && raw.blend_transition !== null) {
    state.blend_transition = raw.blend_transition as Record<string, number>
  }

  if (raw.blend_via_shortest_path === true) {
    state.blend_via_shortest_path = true
  }

  for (const key of ['on_entry', 'on_exit'] as const) {
    if (Array.isArray(raw[key])) {
      const scripts = raw[key].filter((s): s is string => typeof s === 'string')
      if (scripts.length > 0) (state as Record<string, unknown>)[key] = scripts
    }
  }

  return state
}

// ---- code generation ----

function generateStateBranches(
  ctrl: Controller,
  stateNames: string[],
  stateVar: string,
): string[] {
  const branches: string[] = []

  for (let i = 0; i < stateNames.length; i++) {
    const sn = stateNames[i]
    const state = ctrl.states[sn!]!
    const prefix = i === 0 ? 'if' : 'elseif'

    branches.push(`${prefix} ${stateVar} == "${sn}" then`)

    // Play current state animations
    if (state.animations && state.animations.length > 0) {
      for (const anim of state.animations) {
        branches.push(`  _a["${anim}"]:play()`)
      }
    }

    // Blend
    if (typeof state.blend_transition === 'number') {
      for (const anim of state.animations ?? []) {
        branches.push(`  _a["${anim}"]:setBlend(${state.blend_transition})`)
      }
    }

    // Transitions
    if (state.transitions && state.transitions.length > 0) {
      for (const t of state.transitions) {
        for (const [target, cond] of Object.entries(t)) {
          if (!ctrl.states[target]) continue
          const compiled = compileMolang(cond as string)
          const parts: string[] = []
          if (state.on_exit?.length) {
            parts.push(`${stateVar}_run("${sn}")`)
          }
          if (ctrl.states[target]?.on_entry?.length) {
            parts.push(`${stateVar}_run("${target}")`)
          }
          branches.push(`  if __shim.truthy(${compiled}) then`)
          if (parts.length > 0) branches.push(`    ${parts.join(' ')}`)
          branches.push(`    ${stateVar} = "${target}"`)
          branches.push(`  end`)
        }
      }
    }

    if (i === stateNames.length - 1) {
      branches.push('end')
    }
  }

  return branches
}

// ---- public API ----

/**
 * Compile a Bedrock animation controller JSON string into Figura Lua code.
 * When the file contains multiple controllers they are merged into a single
 * `events.tick()` handler.
 *
 * @param json       Raw Bedrock controller JSON string
 * @param modelName  BlockBench model name for `animations["<name>"]`
 */
export function compileController(json: string, modelName: string): string {
  const parsed = JSON.parse(json)
  const file = parseControllerFile(parsed)
  if (!file) return ''

  const entries = Object.entries(file.animation_controllers).filter(
    ([, ctrl]) => Object.keys(ctrl.states).length > 0,
  )
  if (entries.length === 0) return ''

  const stateVars: string[] = []
  const helpers: string[] = []
  const initialScripts: string[] = []
  const tickBranches: string[] = []

  for (const [name, ctrl] of entries) {
    const stateNames = Object.keys(ctrl.states)

    const initial = ctrl.initial_state ?? stateNames[0]
    const varName = `_${name.replace(/[^a-zA-Z0-9_]/g, '_')}`

    // on_entry / on_exit helper
    const hasEntry = Object.values(ctrl.states).some((s) => (s.on_entry?.length ?? 0) > 0)
    const hasExit = Object.values(ctrl.states).some((s) => (s.on_exit?.length ?? 0) > 0)
    if (hasEntry || hasExit) {
      const runName = `${varName}_run`
      helpers.push(`local ${runName} = function(k)`)
      for (const sn of stateNames) {
        const state = ctrl.states[sn!]!
        const parts: string[] = []
        if (hasExit && state.on_exit?.length) {
          parts.push(state.on_exit.map((s) => compileMolang(s as string)).join(' '))
        }
        if (hasEntry && state.on_entry?.length) {
          parts.push(state.on_entry.map((s) => compileMolang(s as string)).join(' '))
        }
        if (parts.length > 0) {
          helpers.push(`  if k == "${sn}" then ${parts.join(' ')} end`)
        }
      }
      helpers.push('end')
    }

    // Initial entry scripts
    const initState = ctrl.states[initial!]!
    if (initState.on_entry?.length) {
      initialScripts.push(initState.on_entry.map((s: string) => compileMolang(s as string)).join(' '))
    }

    // State variable
    stateVars.push(`local ${varName} = "${initial}"`)

    // Tick branches for this controller
    tickBranches.push(...generateStateBranches(ctrl, stateNames, varName))
  }

  const lines: string[] = []
  lines.push(`-- generated from controller(s): ${entries.map(([n]) => `"${n}"`).join(', ')}`)

  for (const v of stateVars) lines.push(v)
  lines.push(`local _a = animations["${modelName}"]`)

  if (helpers.length > 0) {
    lines.push('')
    for (const h of helpers) lines.push(h)
  }

  if (initialScripts.length > 0) {
    lines.push('')
    for (const s of initialScripts) lines.push(s)
  }

  lines.push('')
  lines.push('function events.tick()')
  lines.push('  __shim_update_ctrl_state()')
  for (const b of tickBranches) {
    lines.push(`  ${b}`)
  }
  lines.push('end')

  return lines.join('\n')
}
