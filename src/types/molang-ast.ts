// expressions
export interface NumberLiteral {
  type: 'NumberLiteral'
  value: number
}

export interface StringLiteral {
  type: 'StringLiteral'
  value: string
}

export interface BooleanLiteral {
  type: 'BooleanLiteral'
  value: boolean
}

export interface NullLiteral {
  type: 'NullLiteral'
}

export type ScopeKind =
  | 'query'     // q., query. - read-only system variables
  | 'variable'  // v., variable. - read-write entity variables
  | 'roaming'   // v.roaming., variable.roaming. - persistent cross-dimension
  | 'temp'      // t., temp. - frame-local temporary
  | 'math'      // math. - math functions/constants
  | 'ysm'       // ysm. - YSM built-in functions/variables
  | 'fn'        // fn. - custom functions
  | 'ctrl'      // ctrl. - controller variables
  | 'tlm'       // tlm. - maid (Touhou Little Maid) variables
  | 'args'      // args - custom function arguments array
  | 'local'     // foreach/loop variables, this
  | 'unknown'   // unqualified identifiers

export interface Identifier {
  type: 'Identifier'
  name: string
  scope?: ScopeKind
}

export interface ThisExpression {
  type: 'ThisExpression'
  scope?: 'local'
}

export interface MemberAccess {
  type: 'MemberAccess'
  object: Expression
  property: string
  viaArrow?: boolean
}

export interface FunctionCall {
  type: 'FunctionCall'
  callee: Expression
  args: Expression[]
}

export interface SubscriptExpression {
  type: 'SubscriptExpression'
  object: Expression
  index: Expression
}

export interface UnaryExpression {
  type: 'UnaryExpression'
  operator: '-' | '!'
  argument: Expression
}

export interface BinaryExpression {
  type: 'BinaryExpression'
  operator: string
  left: Expression
  right: Expression
}

export interface TernaryExpression {
  type: 'TernaryExpression'
  condition: Expression
  consequent: Expression
  alternate: Expression | null  // null when `? break` / `? continue` omits :
}

export interface CoalesceExpression {
  type: 'CoalesceExpression'
  left: Expression
  right: Expression
}

export interface AssignmentExpression {
  type: 'AssignmentExpression'
  target: Expression
  value: Expression
}

export interface ArrayLiteral {
  type: 'ArrayLiteral'
  elements: Expression[]
}

export interface BreakExpression {
  type: 'BreakExpression'
}

export interface ContinueExpression {
  type: 'ContinueExpression'
}

export interface StructLiteral {
  type: 'StructLiteral'
  fields: StructField[]
}

export interface StructField {
  key: string
  value: Expression
}

/** Statement block used as an expression — { stmt1; stmt2; return val; } */
export interface BlockExpression {
  type: 'BlockExpression'
  body: Statement[]
}

export type Expression =
  | NumberLiteral
  | StringLiteral
  | BooleanLiteral
  | NullLiteral
  | Identifier
  | ThisExpression
  | MemberAccess
  | FunctionCall
  | SubscriptExpression
  | UnaryExpression
  | BinaryExpression
  | TernaryExpression
  | CoalesceExpression
  | AssignmentExpression
  | BreakExpression
  | ContinueExpression
  | ArrayLiteral
  | StructLiteral
  | BlockExpression

// statements
export interface ExpressionStatement {
  type: 'ExpressionStatement'
  expression: Expression
}

export interface LoopStatement {
  type: 'LoopStatement'
  count: Expression
  body: Statement[]
}

export interface ForEachStatement {
  type: 'ForEachStatement'
  variable: string
  array: Expression
  body: Statement[]
}

export interface ReturnStatement {
  type: 'ReturnStatement'
  value: Expression | null
}

export interface BreakStatement {
  type: 'BreakStatement'
}

export interface ContinueStatement {
  type: 'ContinueStatement'
}

export type Statement =
  | ExpressionStatement
  | LoopStatement
  | ForEachStatement
  | ReturnStatement
  | BreakStatement
  | ContinueStatement

export interface Program {
  type: 'Program'
  body: Statement[]
}
