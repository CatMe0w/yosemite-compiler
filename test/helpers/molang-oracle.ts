import { Parser } from '../../src/parser'
import { resolveScopes } from '../../src/scopes'
import type {
  ArrayLiteral,
  AssignmentExpression,
  BinaryExpression,
  CoalesceExpression,
  Expression,
  ExpressionStatement,
  FunctionCall,
  Identifier,
  MemberAccess,
  Program,
  Statement,
  LoopStatement,
  ForEachStatement,
  ReturnStatement,
  StructLiteral,
  SubscriptExpression,
  TernaryExpression,
  ThisExpression,
  UnaryExpression,
} from '../../src/types/molang-ast'

export type OraclePrimitive = number | string | boolean | null | undefined
export type OracleArray = OracleValue[]
export type OracleStruct = Record<string, OracleValue>
export type OracleValue = OraclePrimitive | OracleArray | OracleStruct
export type OracleEnv = Record<string, OracleValue>

export interface OracleProgramResult {
  env: OracleEnv
  value: OracleValue
  returned: boolean
}

type ControlKind = 'break' | 'continue' | 'return'

const DEG = Math.PI / 180
const RAD = 180 / Math.PI

export function isMolangTruthy(value: OracleValue): boolean {
  return value !== undefined && value !== null && value !== false && value !== 0
}

export function evaluateMolangExpression(input: string, env: OracleEnv = {}): OracleValue {
  const program = Parser.parse(input)
  resolveScopes(program)
  const expr = lastExpression(program)
  return evaluateExpression(expr, cloneEnv(env))
}

export function evaluateMolangProgram(input: string, env: OracleEnv = {}): OracleProgramResult {
  const program = Parser.parse(input)
  resolveScopes(program)
  const state = cloneEnv(env)

  let value: OracleValue = undefined
  try {
    for (const stmt of program.body) {
      value = evaluateStatement(stmt, state)
    }
    return { env: state, value, returned: false }
  } catch (signal) {
    if (isControl(signal) && signal.kind === 'return') {
      return { env: state, value: signal.value, returned: true }
    }
    throw signal
  }
}

function lastExpression(program: Program): Expression {
  const last = program.body[program.body.length - 1]
  if (!last || last.type !== 'ExpressionStatement') {
    throw new Error('oracle expects a program ending in an expression statement')
  }
  return (last as ExpressionStatement).expression
}

function evaluateExpression(expr: Expression, env: OracleEnv): OracleValue {
  switch (expr.type) {
    case 'NumberLiteral':
    case 'StringLiteral':
    case 'BooleanLiteral':
      return expr.value

    case 'NullLiteral':
      return null

    case 'Identifier':
      return readIdentifier(expr, env)

    case 'ThisExpression':
      return env.this

    case 'MemberAccess':
      return readMember(expr, env)

    case 'SubscriptExpression': {
      return readSubscript(expr, env)
    }

    case 'FunctionCall':
      return callFunction(expr, env)

    case 'UnaryExpression':
      return evaluateUnary(expr, env)

    case 'BinaryExpression':
      return evaluateBinary(expr, env)

    case 'TernaryExpression':
      return evaluateTernary(expr, env)

    case 'CoalesceExpression':
      return evaluateCoalesce(expr, env)

    case 'AssignmentExpression':
      return evaluateAssignment(expr, env)

    case 'ArrayLiteral':
      return evaluateArray(expr, env)

    case 'StructLiteral':
      return evaluateStruct(expr, env)

    case 'BreakExpression':
      throw new ControlSignal('break')

    case 'ContinueExpression':
      throw new ControlSignal('continue')

    case 'BlockExpression':
      return evaluateBlockExpression(expr.body, env)
  }
}

function evaluateStatement(stmt: Statement, env: OracleEnv): OracleValue {
  switch (stmt.type) {
    case 'ExpressionStatement':
      return evaluateExpression(stmt.expression, env)
    case 'LoopStatement':
      return evaluateLoop(stmt, env)
    case 'ForEachStatement':
      return evaluateForEach(stmt, env)
    case 'ReturnStatement':
      throw new ControlSignal('return', evaluateReturn(stmt, env))
    case 'BreakStatement':
      throw new ControlSignal('break')
    case 'ContinueStatement':
      throw new ControlSignal('continue')
  }
}

function evaluateLoop(stmt: LoopStatement, env: OracleEnv): OracleValue {
  const count = Math.max(0, Math.floor(toNumber(evaluateExpression(stmt.count, env))))
  let value: OracleValue = undefined

  for (let i = 0; i < count; i++) {
    try {
      value = evaluateBlockStatements(stmt.body, env)
    } catch (signal) {
      if (isControl(signal)) {
        if (signal.kind === 'break') break
        if (signal.kind === 'continue') continue
      }
      throw signal
    }
  }

  return value
}

function evaluateForEach(stmt: ForEachStatement, env: OracleEnv): OracleValue {
  const array = evaluateExpression(stmt.array, env)
  if (!Array.isArray(array)) return undefined

  const oldLocal = ownValue(env, stmt.variable)
  const oldThis = ownValue(env, 'this')
  let value: OracleValue = undefined

  try {
    for (const item of array) {
      env[stmt.variable] = item
      env.this = item
      try {
        value = evaluateBlockStatements(stmt.body, env)
      } catch (signal) {
        if (isControl(signal)) {
          if (signal.kind === 'break') break
          if (signal.kind === 'continue') continue
        }
        throw signal
      }
    }
  } finally {
    restoreOwnValue(env, stmt.variable, oldLocal)
    restoreOwnValue(env, 'this', oldThis)
  }

  return value
}

function evaluateReturn(stmt: ReturnStatement, env: OracleEnv): OracleValue {
  return stmt.value ? evaluateExpression(stmt.value, env) : undefined
}

function evaluateBlockExpression(body: Statement[], env: OracleEnv): OracleValue {
  try {
    return evaluateBlockStatements(body, env)
  } catch (signal) {
    if (isControl(signal) && signal.kind === 'return') return signal.value
    throw signal
  }
}

function evaluateBlockStatements(body: Statement[], env: OracleEnv): OracleValue {
  let value: OracleValue = undefined
  for (const stmt of body) {
    value = evaluateStatement(stmt, env)
  }
  return value
}

function readIdentifier(expr: Identifier, env: OracleEnv): OracleValue {
  if (expr.scope === 'math') return env.math
  return env[expr.name]
}

function readMember(expr: MemberAccess, env: OracleEnv): OracleValue {
  const path = memberPath(expr)
  if (path && Object.prototype.hasOwnProperty.call(env, path)) return env[path]
  if (path === 'math.pi') return Math.PI
  if (path === 'math.e') return Math.E

  const obj = evaluateExpression(expr.object, env)
  if (isStruct(obj)) return obj[expr.property]
  return undefined
}

function readSubscript(expr: SubscriptExpression, env: OracleEnv): OracleValue {
  const obj = evaluateExpression(expr.object, env)
  const index = evaluateExpression(expr.index, env)
  if (Array.isArray(obj) && typeof index === 'number') {
    if (obj.length === 0) return undefined
    return obj[molangArrayIndex(obj, index)]
  }
  if (isStruct(obj)) return obj[String(index)]
  return undefined
}

function evaluateUnary(expr: UnaryExpression, env: OracleEnv): OracleValue {
  const arg = evaluateExpression(expr.argument, env)
  if (expr.operator === '!') return !isMolangTruthy(arg)
  return -toNumber(arg)
}

function evaluateBinary(expr: BinaryExpression, env: OracleEnv): OracleValue {
  if (expr.operator === '&&') {
    return isMolangTruthy(evaluateExpression(expr.left, env)) && isMolangTruthy(evaluateExpression(expr.right, env))
  }
  if (expr.operator === '||') {
    return isMolangTruthy(evaluateExpression(expr.left, env)) || isMolangTruthy(evaluateExpression(expr.right, env))
  }

  const left = evaluateExpression(expr.left, env)
  const right = evaluateExpression(expr.right, env)

  switch (expr.operator) {
    case '+':
      return toNumber(left) + toNumber(right)
    case '-':
      return toNumber(left) - toNumber(right)
    case '*':
      return toNumber(left) * toNumber(right)
    case '/':
      return toNumber(left) / toNumber(right)
    case '%':
      return toNumber(left) % toNumber(right)
    case '**':
      return toNumber(left) ** toNumber(right)
    case '==':
      return left === right
    case '!=':
      return left !== right
    case '<':
      return toNumber(left) < toNumber(right)
    case '>':
      return toNumber(left) > toNumber(right)
    case '<=':
      return toNumber(left) <= toNumber(right)
    case '>=':
      return toNumber(left) >= toNumber(right)
    default:
      throw new Error(`oracle does not support binary operator ${expr.operator}`)
  }
}

function evaluateTernary(expr: TernaryExpression, env: OracleEnv): OracleValue {
  if (isMolangTruthy(evaluateExpression(expr.condition, env))) {
    return evaluateExpression(expr.consequent, env)
  }
  return expr.alternate ? evaluateExpression(expr.alternate, env) : 0
}

function evaluateCoalesce(expr: CoalesceExpression, env: OracleEnv): OracleValue {
  const left = evaluateExpression(expr.left, env)
  return left !== undefined && left !== null ? left : evaluateExpression(expr.right, env)
}

function evaluateAssignment(expr: AssignmentExpression, env: OracleEnv): OracleValue {
  const value = evaluateExpression(expr.value, env)
  assignTarget(expr.target, value, env)
  return value
}

function assignTarget(target: Expression, value: OracleValue, env: OracleEnv): void {
  const path = assignablePath(target)
  if (path) {
    env[path] = value
    return
  }

  if (target.type === 'SubscriptExpression') {
    const obj = evaluateExpression(target.object, env)
    const index = evaluateExpression(target.index, env)
    if (Array.isArray(obj) && typeof index === 'number') {
      obj[molangArrayIndex(obj, index)] = value
      return
    }
    if (isStruct(obj)) {
      obj[String(index)] = value
      return
    }
  }

  throw new Error('oracle assignment target must be an identifier, member path, or subscript')
}

function molangArrayIndex(array: OracleArray, index: number): number {
  let i = Math.trunc(index)
  if (i < 0) i = 0
  if (array.length > 0) i %= array.length
  return i
}

function evaluateArray(expr: ArrayLiteral, env: OracleEnv): OracleArray {
  return expr.elements.map(element => evaluateExpression(element, env))
}

function evaluateStruct(expr: StructLiteral, env: OracleEnv): OracleStruct {
  const out: OracleStruct = {}
  for (const field of expr.fields) {
    out[field.key] = evaluateExpression(field.value, env)
  }
  return out
}

function callFunction(expr: FunctionCall, env: OracleEnv): OracleValue {
  const path = memberPath(expr.callee)
  if (!path?.startsWith('math.')) {
    throw new Error(`oracle only supports math calls, got ${path ?? expr.callee.type}`)
  }

  const fn = path.slice('math.'.length)
  const args = expr.args.map(arg => evaluateExpression(arg, env))
  return callMath(fn, args)
}

function callMath(name: string, args: OracleValue[]): OracleValue {
  const numbers = args.map(toNumber)
  switch (name) {
    case 'sin':
      return Math.sin(numbers[0]! * DEG)
    case 'cos':
      return Math.cos(numbers[0]! * DEG)
    case 'asin':
      return Math.asin(numbers[0]!) * RAD
    case 'acos':
      return Math.acos(numbers[0]!) * RAD
    case 'atan':
      return Math.atan(numbers[0]!) * RAD
    case 'atan2':
      return Math.atan2(numbers[0]!, numbers[1]!) * RAD
    case 'abs':
      return Math.abs(numbers[0]!)
    case 'floor':
      return Math.floor(numbers[0]!)
    case 'ceil':
      return Math.ceil(numbers[0]!)
    case 'sqrt':
      return Math.sqrt(numbers[0]!)
    case 'exp':
      return Math.exp(numbers[0]!)
    case 'ln':
      return Math.log(numbers[0]!)
    case 'mod':
      return numbers[0]! % numbers[1]!
    case 'pow':
      return numbers[0]! ** numbers[1]!
    case 'min':
      return Math.min(...numbers)
    case 'max':
      return Math.max(...numbers)
    case 'clamp':
      return Math.max(numbers[1]!, Math.min(numbers[2]!, numbers[0]!))
    case 'round':
      return Math.floor(numbers[0]! + 0.5)
    case 'trunc':
      return numbers[0]! >= 0 ? Math.floor(numbers[0]!) : Math.ceil(numbers[0]!)
    case 'lerp':
      return numbers[0]! + (numbers[1]! - numbers[0]!) * numbers[2]!
    case 'hermite':
    case 'hermite_blend':
      return 3 * numbers[0]! * numbers[0]! - 2 * numbers[0]! * numbers[0]! * numbers[0]!
    default:
      throw new Error(`oracle does not support math.${name}`)
  }
}

function memberPath(expr: Expression): string | null {
  const properties: string[] = []
  let current: Expression = expr
  while (current.type === 'MemberAccess') {
    properties.unshift(current.property)
    current = current.object
  }
  const root = rootName(current)
  return root ? [root, ...properties].join('.') : null
}

function rootName(expr: Expression): string | null {
  if (expr.type === 'Identifier') return expr.name
  if (expr.type === 'ThisExpression') return 'this'
  return null
}

function assignablePath(expr: Expression): string | null {
  if (expr.type === 'Identifier') return expr.name
  if (expr.type === 'MemberAccess') return memberPath(expr)
  return null
}

function cloneEnv(env: OracleEnv): OracleEnv {
  const out: OracleEnv = {}
  for (const [key, value] of Object.entries(env)) out[key] = cloneValue(value)
  return out
}

function cloneValue(value: OracleValue): OracleValue {
  if (Array.isArray(value)) return value.map(cloneValue)
  if (isStruct(value)) {
    const out: OracleStruct = {}
    for (const [key, nested] of Object.entries(value)) out[key] = cloneValue(nested)
    return out
  }
  return value
}

function ownValue(env: OracleEnv, key: string): { exists: boolean; value: OracleValue } {
  return {
    exists: Object.prototype.hasOwnProperty.call(env, key),
    value: env[key],
  }
}

function restoreOwnValue(
  env: OracleEnv,
  key: string,
  old: { exists: boolean; value: OracleValue },
): void {
  if (old.exists) env[key] = old.value
  else delete env[key]
}

class ControlSignal {
  constructor(
    readonly kind: ControlKind,
    readonly value: OracleValue = undefined,
  ) {}
}

function isControl(value: unknown): value is ControlSignal {
  return value instanceof ControlSignal
}

function isStruct(value: OracleValue): value is OracleStruct {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toNumber(value: OracleValue): number {
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  if (value === null || value === undefined) return 0
  if (typeof value === 'string') return Number(value)
  throw new Error('oracle cannot coerce aggregate value to number')
}
