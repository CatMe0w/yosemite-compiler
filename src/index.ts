import { Parser } from './parser'
import { Generator } from './generator'
import { resolveScopes } from './scopes'
import { ALL_SHIMS, ENTRY_TEMPLATE } from './runtime/index'
import { compileController } from './controller'
import type { Program, ExpressionStatement } from './types/molang-ast'

/**
 * Compile a YSM-Molang expression string into Figura Lua code.
 *
 * @example
 *   compile("v.x = math.sin(q.anim_time * 90)")
 *   // -> "__var.v.x = math.sin(math.rad(__shim.query_anim_time() * 90))"
 */
export function compile(input: string): string {
  const program = Parser.parse(input)
  resolveScopes(program)
  return new Generator('script').generate(program)
}

/**
 * Compile a Molang expression into a Lua *value* expression suitable for
 * embedding in a bbmodel animation keyframe.
 *
 * Differs from {@link compile}: assignment expressions have their side-effect
 * stripped, returning only the right-hand value.  The caller is responsible
 * for emitting the assignment statement separately (e.g. as a bbmodel
 * Instruction keyframe at the same timestamp).
 *
 * @example
 *   compileValue("v.bv = math.cos(q.anim_time * 360) * 3")
 *   // -> "math.cos(math.rad(__shim.query_anim_time() * 360)) * 3"
 *
 *   compileValue("q.anim_time * 90")
 *   // -> "__shim.query_anim_time() * 90"
 */
export function compileValue(input: string): string {
  const program = Parser.parse(input)
  resolveScopes(program)

  // Extract the value portion of the last expression statement.
  const body = program.body
  if (body.length === 0) return ''

  const last = body[body.length - 1]!
  if (last.type !== 'ExpressionStatement') {
    // Should not happen for valid Molang keyframe expressions, but fall back
    // to full compilation.
    return new Generator().generate(program)
  }

  const expr = (last as ExpressionStatement).expression
  if (expr.type !== 'AssignmentExpression') {
    // No assignment — compile the whole expression as-is.
    return new Generator().generate(program)
  }

  // Strip the assignment: compile only the right-hand value.
  const valueProgram: Program = {
    type: 'Program',
    body: [{ type: 'ExpressionStatement', expression: expr.value }],
  }
  return new Generator().generate(valueProgram)
}

/**
 * Compile one or more Molang expressions and wrap them into a complete
 * runnable Figura Lua script — shim runtime included.
 *
 * Use for smoke-testing compiled code in wasmoon or standalone scripts.
 * For embedding into a full Figura avatar, use the individual shim exports
 * and `compile()` to insert code into your own entry structure.
 */
export function compileScript(expressions: string[]): string {
  const compiled = expressions.map((e) => compile(e)).join('\n')

  return ENTRY_TEMPLATE
    .replace('{{SHIMS}}', ALL_SHIMS)
    .replace('{{COMPILED}}', compiled)
}

// Expose shim strings for consumers that want to embed them selectively.
export {
  MATH_SHIM,
  VARIABLE_SHIM,
  QUERY_SHIM,
  YSM_SHIM,
  BONE_SHIM,
  CONTROLLER_SHIM,
  ENTRY_TEMPLATE,
  ALL_SHIMS,
} from './runtime/index'

export { compileController } from './controller'
