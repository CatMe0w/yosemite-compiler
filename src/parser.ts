import { Token, TokenType } from './types/token'
import { Lexer } from './lexer'
import type {
  Program,
  Statement,
  Expression,
  ExpressionStatement,
  LoopStatement,
  ForEachStatement,
  ReturnStatement,
  BreakStatement,
  ContinueStatement,
  BreakExpression,
  ContinueExpression,
  BinaryExpression,
  StructField,
} from './types/molang-ast'

// TokenType -> operator string for BinaryExpression
const OP_STR: Partial<Record<TokenType, string>> = {
  [TokenType.PLUS]: '+',
  [TokenType.MINUS]: '-',
  [TokenType.STAR]: '*',
  [TokenType.STAR_STAR]: '**',
  [TokenType.SLASH]: '/',
  [TokenType.PERCENT]: '%',
  [TokenType.EQ_EQ]: '==',
  [TokenType.BANG_EQ]: '!=',
  [TokenType.LT]: '<',
  [TokenType.GT]: '>',
  [TokenType.LT_EQ]: '<=',
  [TokenType.GT_EQ]: '>=',
  [TokenType.AMP_AMP]: '&&',
  [TokenType.PIPE_PIPE]: '||',
}

// precedence levels (higher = binds tighter)
enum Prec {
  LOWEST = 0,
  ASSIGNMENT = 1,   // =
  TERNARY = 2,      // ? :
  COALESCE = 3,     // ??
  OR = 4,           // ||
  AND = 5,          // &&
  EQUALITY = 6,     // == !=
  RELATIONAL = 7,   // < > <= >=
  ADDITIVE = 8,     // + -
  MULTIPLICATIVE = 9, // * / %
  PREFIX = 10,      // - !
  POWER = 11,       // **
  POSTFIX = 12,     // . [ (
}

function infixPrec(type: TokenType): number {
  switch (type) {
    case TokenType.DOT:
    case TokenType.ARROW:
    case TokenType.LPAREN:
    case TokenType.LBRACKET:
      return Prec.POSTFIX
    case TokenType.STAR_STAR:
      return Prec.POWER
    case TokenType.STAR:
    case TokenType.SLASH:
    case TokenType.PERCENT:
      return Prec.MULTIPLICATIVE
    case TokenType.PLUS:
    case TokenType.MINUS:
      return Prec.ADDITIVE
    case TokenType.LT:
    case TokenType.GT:
    case TokenType.LT_EQ:
    case TokenType.GT_EQ:
      return Prec.RELATIONAL
    case TokenType.EQ_EQ:
    case TokenType.BANG_EQ:
      return Prec.EQUALITY
    case TokenType.AMP_AMP:
      return Prec.AND
    case TokenType.PIPE_PIPE:
      return Prec.OR
    case TokenType.QUESTION_QUESTION:
      return Prec.COALESCE
    case TokenType.QUESTION:
      return Prec.TERNARY
    case TokenType.EQ:
      return Prec.ASSIGNMENT
    default:
      return 0
  }
}

export class ParseError extends Error {
  constructor(message: string, public line: number, public col: number) {
    super(`[${line}:${col}] ${message}`)
    this.name = 'ParseError'
  }
}

export class Parser {
  private tokens: Token[]
  private pos = 0

  private constructor(input: string) {
    this.tokens = Lexer.tokenize(input)
  }

  static parse(input: string): Program {
    return new Parser(input).parseProgram()
  }

  // token helpers
  private peek(): Token {
    return this.tokens[this.pos]!
  }

  private advance(): Token {
    const t = this.peek()
    if (!this.isAtEnd()) this.pos++
    return t
  }

  private check(type: TokenType): boolean {
    return !this.isAtEnd() && this.peek().type === type
  }

  private match(type: TokenType): boolean {
    if (this.check(type)) {
      this.advance()
      return true
    }
    return false
  }

  private expect(type: TokenType, message?: string): Token {
    if (this.check(type)) return this.advance()
    const tok = this.peek()
    throw new ParseError(
      message ?? `Expected '${type}' but got '${tok.type}'`,
      tok.line,
      tok.col,
    )
  }

  private isAtEnd(): boolean {
    return this.peek().type === TokenType.EOF
  }

  private error(msg: string): ParseError {
    const tok = this.peek()
    return new ParseError(msg, tok.line, tok.col)
  }

  // program
  private parseProgram(): Program {
    const body = this.parseStatementList(TokenType.EOF)
    return { type: 'Program', body }
  }

  // statements
  private parseStatementList(endType: TokenType): Statement[] {
    const statements: Statement[] = []
    while (!this.check(endType) && !this.isAtEnd()) {
      statements.push(this.parseStatement())
      if (this.match(TokenType.SEMICOLON)) continue
      if (!this.check(endType) && !this.isAtEnd()) {
        throw this.error("Expected ';' after statement")
      }
    }
    return statements
  }

  private parseStatement(): Statement {
    switch (this.peek().type) {
      case TokenType.LOOP:
        return this.parseLoopStatement()
      case TokenType.FOR_EACH:
        return this.parseForEachStatement()
      case TokenType.RETURN:
        return this.parseReturnStatement()
      case TokenType.BREAK:
        return this.parseBreakStatement()
      case TokenType.CONTINUE:
        return this.parseContinueStatement()
      default:
        return this.parseExpressionStatement()
    }
  }

  private parseExpressionStatement(): ExpressionStatement {
    const expr = this.parseExpression(Prec.LOWEST)
    return { type: 'ExpressionStatement', expression: expr }
  }

  private parseLoopStatement(): LoopStatement {
    this.advance() // 'loop'
    this.expect(TokenType.LPAREN)
    const count = this.parseExpression(Prec.LOWEST)
    this.expect(TokenType.COMMA)
    this.expect(TokenType.LBRACE)
    const body = this.parseStatementList(TokenType.RBRACE)
    this.expect(TokenType.RBRACE)
    this.expect(TokenType.RPAREN)
    return { type: 'LoopStatement', count, body }
  }

  private parseForEachStatement(): ForEachStatement {
    this.advance() // 'for_each'
    this.expect(TokenType.LPAREN)
    const vTok = this.expect(TokenType.IDENT, 'Expected loop variable name')
    this.expect(TokenType.COMMA)
    const array = this.parseExpression(Prec.LOWEST)
    this.expect(TokenType.COMMA)
    this.expect(TokenType.LBRACE)
    const body = this.parseStatementList(TokenType.RBRACE)
    this.expect(TokenType.RBRACE)
    this.expect(TokenType.RPAREN)
    return { type: 'ForEachStatement', variable: vTok.value as string, array, body }
  }

  private parseReturnStatement(): ReturnStatement {
    this.advance() // 'return'
    if (this.check(TokenType.SEMICOLON) || this.check(TokenType.RBRACE) || this.isAtEnd()) {
      return { type: 'ReturnStatement', value: null }
    }
    const value = this.parseExpression(Prec.LOWEST)
    return { type: 'ReturnStatement', value }
  }

  private parseBreakStatement(): BreakStatement {
    this.advance()
    return { type: 'BreakStatement' }
  }

  private parseContinueStatement(): ContinueStatement {
    this.advance()
    return { type: 'ContinueStatement' }
  }

  // expressions
  private parseExpression(precedence: number): Expression {
    let left = this.parsePrefix()

    while (precedence < infixPrec(this.peek().type)) {
      left = this.parseInfix(left)
    }

    return left
  }

  private parsePrefix(): Expression {
    const tok = this.peek()

    switch (tok.type) {
      case TokenType.NUMBER:
        this.advance()
        return { type: 'NumberLiteral', value: tok.value as number }

      case TokenType.STRING:
        this.advance()
        return { type: 'StringLiteral', value: tok.value as string }

      case TokenType.TRUE:
      case TokenType.FALSE:
        this.advance()
        return { type: 'BooleanLiteral', value: tok.type === TokenType.TRUE }

      case TokenType.NULL:
        this.advance()
        return { type: 'NullLiteral' }

      case TokenType.THIS:
        this.advance()
        return { type: 'ThisExpression' }

      case TokenType.IDENT:
        this.advance()
        return { type: 'Identifier', name: tok.value as string }

      case TokenType.MINUS:
        this.advance()
        return {
          type: 'UnaryExpression',
          operator: '-',
          argument: this.parseExpression(Prec.PREFIX),
        }

      case TokenType.BANG:
        this.advance()
        return {
          type: 'UnaryExpression',
          operator: '!',
          argument: this.parseExpression(Prec.PREFIX),
        }

      case TokenType.BREAK:
        this.advance()
        return { type: 'BreakExpression' } satisfies BreakExpression

      case TokenType.CONTINUE:
        this.advance()
        return { type: 'ContinueExpression' } satisfies ContinueExpression

      case TokenType.LPAREN:
        return this.parseGrouping()

      case TokenType.LBRACE:
        return this.parseBrace()

      case TokenType.LBRACKET:
        return this.parseArray()

      default:
        throw this.error(`Unexpected token '${tok.type}' at start of expression`)
    }
  }

  private parseGrouping(): Expression {
    this.advance() // '('
    const expr = this.parseExpression(Prec.LOWEST)
    this.expect(TokenType.RPAREN, "Expected ')' after expression")
    return expr
  }

  private parseArray(): Expression {
    this.advance() // '['
    const elements: Expression[] = []
    if (!this.check(TokenType.RBRACKET)) {
      while (true) {
        elements.push(this.parseExpression(Prec.LOWEST))
        if (this.match(TokenType.COMMA)) {
          if (this.check(TokenType.RBRACKET)) break // trailing comma
          continue
        }
        break
      }
    }
    this.expect(TokenType.RBRACKET)
    return { type: 'ArrayLiteral', elements }
  }

  private parseStructField(): StructField {
    // struct keys can be identifiers, string literals, or keyword tokens
    const tok = this.peek()
    if (typeof tok.value === 'string') {
      this.advance()
      this.expect(TokenType.EQ, "Expected '=' after struct key")
      const value = this.parseExpression(Prec.LOWEST)
      return { key: tok.value as string, value }
    }
    throw this.error(`Expected struct key but got '${tok.type}'`)
  }

  // ---- brace disambiguation ----

  /**
   * Disambiguate `{ ... }` as struct literal vs statement block.
   *
   * Struct:  { key = val, key = val }   — comma-separated key=value pairs
   * Block:   { stmt; stmt; return val } — semicolons, arbitrary statements
   *
   * The ONLY ambiguous pattern is `{ IDENT = expr ... }`.  Everything else
   * can be decided from the first token:
   *
   *   }           → empty struct
   *   return …    → block (statement keyword)
   *   func(…)     → block (function call — never a struct field)
   *   v.x         → block (identifier without = — not a struct field)
   *   !flag       → block (unary — not a struct field)
   *   (group)     → block (grouping — not a struct field)
   *   42 / "str"  → block (literal — not a struct field)
   *
   * For the ambiguous pattern we scan past the `= expr` to find the first
   * top-level `,`, `;`, or `}` — respecting nested { } and ( ) depth.
   */
  private parseBrace(): Expression {
    this.advance() // '{'

    // ---- fast paths: decide without scanning ----

    if (this.match(TokenType.RBRACE)) {
      // match() already consumed '}'
      return { type: 'StructLiteral', fields: [] }
    }

    const first = this.peek()
    const kw = first.type
    if (
      kw === TokenType.RETURN || kw === TokenType.BREAK ||
      kw === TokenType.CONTINUE || kw === TokenType.LOOP ||
      kw === TokenType.FOR_EACH
    ) {
      return this.finishBlock()
    }

    // Struct fields are always `key = value` pairs.
    // If the first token is not an identifier (or string key), it can't be a struct field.
    if (first.type !== TokenType.IDENT && first.type !== TokenType.STRING) {
      return this.finishBlock()
    }

    // Peek past the identifier: if not followed by `=`, it's not a struct field.
    const saved = this.pos
    this.advance() // skip identifier
    const afterIdent = this.peek()
    this.pos = saved

    if (afterIdent.type !== TokenType.EQ) {
      return this.finishBlock()
    }

    // ---- ambiguous: { IDENT = expr ... } ----
    // Scan past the `= expr` element to find `,` (struct) or `;` (block).
    const sep = this.scanPastFirstElement()
    if (sep === ';') {
      return this.finishBlock()
    }
    return this.finishStruct()
  }

  /**
   * Skip past one statement or struct-field (IDENT = expr) and return the
   * first top-level separator found.  Tracks { } and ( ) nesting depth.
   */
  private scanPastFirstElement(): ';' | ',' | '}' {
    const saved = this.pos
    let braceDepth = 0
    let parenDepth = 0

    while (true) {
      if (this.isAtEnd()) break
      const t = this.peek()
      if (t.type === TokenType.LBRACE) braceDepth++
      if (t.type === TokenType.RBRACE) {
        if (braceDepth === 0 && parenDepth === 0) { this.pos = saved; return '}' }
        if (braceDepth > 0) braceDepth--
      }
      if (t.type === TokenType.LPAREN) parenDepth++
      if (t.type === TokenType.RPAREN && parenDepth > 0) parenDepth--
      if (braceDepth === 0 && parenDepth === 0) {
        if (t.type === TokenType.SEMICOLON) { this.pos = saved; return ';' }
        if (t.type === TokenType.COMMA)     { this.pos = saved; return ',' }
      }
      this.advance()
    }
    this.pos = saved
    return '}'
  }

  /** Parse the body and closing } of an already-opened { as a statement block. */
  private finishBlock(): Expression {
    const body = this.parseStatementList(TokenType.RBRACE)
    this.expect(TokenType.RBRACE)
    return { type: 'BlockExpression', body }
  }

  /** Parse the body and closing } of an already-opened { as a struct literal. */
  private finishStruct(): Expression {
    const fields: StructField[] = []
    if (!this.check(TokenType.RBRACE)) {
      while (true) {
        fields.push(this.parseStructField())
        if (this.match(TokenType.COMMA)) {
          if (this.check(TokenType.RBRACE)) break
          continue
        }
        break
      }
    }
    this.expect(TokenType.RBRACE)
    return { type: 'StructLiteral', fields }
  }

  // infix parsers
  private parseInfix(left: Expression): Expression {
    const tok = this.peek()

    switch (tok.type) {
      case TokenType.QUESTION:
        return this.parseTernaryInfix(left)
      case TokenType.QUESTION_QUESTION:
        return this.parseCoalesceInfix(left)
      case TokenType.EQ:
        return this.parseAssignmentInfix(left)
      case TokenType.DOT:
        return this.parseMemberAccess(left)
      case TokenType.ARROW:
        return this.parseArrowAccess(left)
      case TokenType.LPAREN:
        return this.parseFunctionCall(left)
      case TokenType.LBRACKET:
        return this.parseSubscript(left)
      default:
        return this.parseBinaryInfix(left)
    }
  }

  private parseBinaryInfix(left: Expression): Expression {
    const op = this.advance()
    const prec = infixPrec(op.type)

    // right-associative operators pass prec-1 to grab the next same-level operator
    const rightPrec = op.type === TokenType.STAR_STAR ? prec - 1 : prec
    const right = this.parseExpression(rightPrec)

    return {
      type: 'BinaryExpression',
      operator: OP_STR[op.type] ?? op.type,
      left,
      right,
    } satisfies BinaryExpression
  }

  private parseAssignmentInfix(left: Expression): Expression {
    this.advance() // '='
    const value = this.parseExpression(Prec.ASSIGNMENT - 1) // right-assoc
    return { type: 'AssignmentExpression', target: left, value }
  }

  private parseTernaryInfix(condition: Expression): Expression {
    this.advance() // '?'
    const consequent = this.parseExpression(Prec.LOWEST)

    // Bedrock: ? expr without : is valid — alternate defaults to 0.
    if (this.check(TokenType.COLON)) {
      this.advance() // ':'
      const alternate = this.parseExpression(Prec.TERNARY - 1) // right-assoc
      return { type: 'TernaryExpression', condition, consequent, alternate }
    }

    return { type: 'TernaryExpression', condition, consequent, alternate: null }
  }

  private parseCoalesceInfix(left: Expression): Expression {
    this.advance() // '??'
    const right = this.parseExpression(Prec.COALESCE) // left-assoc
    return { type: 'CoalesceExpression', left, right }
  }

  private parseMemberAccess(object: Expression): Expression {
    this.advance() // '.'
    const prop = this.parsePropertyName()
    return { type: 'MemberAccess', object, property: prop }
  }

  private parseArrowAccess(object: Expression): Expression {
    this.advance() // '->'
    const prop = this.parsePropertyName()
    return { type: 'MemberAccess', object, property: prop, viaArrow: true }
  }

  // After '.' or '->', accept either IDENT or keyword token (e.g. ctrl.loop, ctrl.break)
  private parsePropertyName(): string {
    const tok = this.peek()
    if (typeof tok.value === 'string') {
      this.advance()
      return tok.value as string
    }
    throw this.error(`Expected property name but got '${tok.type}'`)
  }

  private parseFunctionCall(callee: Expression): Expression {
    this.advance() // '('
    const args: Expression[] = []
    if (!this.check(TokenType.RPAREN)) {
      while (true) {
        args.push(this.parseExpression(Prec.LOWEST))
        if (this.match(TokenType.COMMA)) {
          if (this.check(TokenType.RPAREN)) break // trailing comma
          continue
        }
        break
      }
    }
    this.expect(TokenType.RPAREN)
    return { type: 'FunctionCall', callee, args }
  }

  private parseSubscript(object: Expression): Expression {
    this.advance() // '['
    const index = this.parseExpression(Prec.LOWEST)
    this.expect(TokenType.RBRACKET)
    return { type: 'SubscriptExpression', object, index }
  }
}
