import { Token, TokenType } from './types/token'

const KEYWORDS: Record<string, TokenType> = {
  loop: TokenType.LOOP,
  for_each: TokenType.FOR_EACH,
  return: TokenType.RETURN,
  break: TokenType.BREAK,
  continue: TokenType.CONTINUE,
  true: TokenType.TRUE,
  false: TokenType.FALSE,
  null: TokenType.NULL,
  this: TokenType.THIS,
}

export class Lexer {
  private input: string
  private pos = 0
  private line = 1
  private col = 1

  private constructor(input: string) {
    this.input = input
  }

  static tokenize(input: string): Token[] {
    const lexer = new Lexer(input)
    const tokens: Token[] = []
    while (true) {
      const token = lexer.nextToken()
      tokens.push(token)
      if (token.type === TokenType.EOF) break
    }
    return tokens
  }

  private nextToken(): Token {
    this.skipWhitespace()
    if (this.pos >= this.input.length) {
      return { type: TokenType.EOF, line: this.line, col: this.col }
    }

    const ch = this.peek()
    if (isAlpha(ch)) return this.readIdent()
    if (isDigit(ch)) return this.readNumber()
    if (ch === '.') return this.readDotOrNumber()
    if (ch === '"' || ch === "'") return this.readString()
    if (ch === '/') return this.readSlash()
    return this.readOperator()
  }

  // helpers
  private peek(offset = 0): string {
    const p = this.pos + offset
    return p < this.input.length ? this.input[p]! : '\0'
  }

  private advance(): string {
    const ch = this.input[this.pos]!
    this.pos++
    if (ch === '\n') {
      this.line++
      this.col = 1
    } else {
      this.col++
    }
    return ch
  }

  private skipWhitespace(): void {
    while (this.pos < this.input.length) {
      const ch = this.peek()
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        this.advance()
      } else {
        break
      }
    }
  }

  // identifiers & keywords
  private isIdentChar(ch: string): boolean {
    return isAlpha(ch) || isDigit(ch)
  }

  private readIdent(): Token {
    const startLine = this.line
    const startCol = this.col
    const start = this.pos
    while (this.pos < this.input.length && this.isIdentChar(this.peek())) {
      this.advance()
    }
    // Molang identifiers and keywords are case-insensitive. Strings preserve
    // their original case in readString().
    const ident = this.input.slice(start, this.pos).toLowerCase()

    const kw = KEYWORDS[ident]
    if (kw) return { type: kw, value: ident, line: startLine, col: startCol }
    return { type: TokenType.IDENT, value: ident, line: startLine, col: startCol }
  }

  // numbers
  private readNumber(): Token {
    const startLine = this.line
    const startCol = this.col
    const start = this.pos
    let sawDot = false

    while (this.pos < this.input.length) {
      const ch = this.peek()
      if (isDigit(ch)) {
        this.advance()
      } else if (ch === '.' && !sawDot && isDigit(this.peek(1))) {
        sawDot = true
        this.advance()
      } else {
        break
      }
    }

    // scientific notation: 1e5, 2.5e-3, 1E+10
    const ch = this.peek()
    if (ch === 'e' || ch === 'E') {
      const next = this.peek(1)
      if (isDigit(next) || ((next === '+' || next === '-') && isDigit(this.peek(2)))) {
        this.advance() // 'e' or 'E'
        if (this.peek() === '+' || this.peek() === '-') this.advance()
        while (this.pos < this.input.length && isDigit(this.peek())) {
          this.advance()
        }
      }
    }

    const raw = this.input.slice(start, this.pos)
    return { type: TokenType.NUMBER, value: Number(raw), line: startLine, col: startCol }
  }

  private readDotOrNumber(): Token {
    // '.' followed by digit -> float literal like .5
    if (isDigit(this.peek(1))) {
      return this.readNumber()
    }
    const startLine = this.line
    const startCol = this.col
    this.advance()
    return { type: TokenType.DOT, line: startLine, col: startCol }
  }

  // strings
  private readString(): Token {
    const startLine = this.line
    const startCol = this.col
    const quote = this.advance() // opening " or '

    let value = ''
    while (this.pos < this.input.length) {
      const ch = this.peek()
      if (ch === quote) {
        this.advance()
        return { type: TokenType.STRING, value, line: startLine, col: startCol }
      }
      if (ch === '\\') {
        this.advance()
        value += this.readEscape()
      } else if (ch === '\n') {
        throw new LexError('Unterminated string literal', startLine, startCol)
      } else {
        value += this.advance()
      }
    }

    throw new LexError('Unterminated string literal', startLine, startCol)
  }

  private readEscape(): string {
    const ch = this.advance()
    switch (ch) {
      case '"': return '"'
      case '\\': return '\\'
      case '/': return '/'
      case 'n': return '\n'
      case 't': return '\t'
      case 'r': return '\r'
      default: return '\\' + ch
    }
  }

  // comments
  private readSlash(): Token {
    const ch = this.peek(1)
    if (ch === '/') {
      return this.readLineComment()
    }
    if (ch === '*') {
      return this.readBlockComment()
    }
    const startLine = this.line
    const startCol = this.col
    this.advance()
    return { type: TokenType.SLASH, line: startLine, col: startCol }
  }

  private readLineComment(): Token {
    this.advance() // first /
    this.advance() // second /
    while (this.pos < this.input.length && this.peek() !== '\n') {
      this.advance()
    }
    // recurse to get the next real token after the comment
    return this.nextToken()
  }

  private readBlockComment(): Token {
    const startLine = this.line
    const startCol = this.col
    this.advance() // /
    this.advance() // *
    while (this.pos < this.input.length) {
      if (this.peek() === '*' && this.peek(1) === '/') {
        this.advance()
        this.advance()
        return this.nextToken()
      }
      this.advance()
    }
    throw new LexError('Unterminated block comment', startLine, startCol)
  }

  // operators
  private readOperator(): Token {
    const startLine = this.line
    const startCol = this.col
    const ch = this.advance()

    const tok = (type: TokenType, value?: string): Token =>
      ({ type, value, line: startLine, col: startCol })

    switch (ch) {
      case '+': return tok(TokenType.PLUS)
      case '*':
        if (this.peek() === '*') {
          this.advance()
          return tok(TokenType.STAR_STAR)
        }
        return tok(TokenType.STAR)
      case '%': return tok(TokenType.PERCENT)
      case '(': return tok(TokenType.LPAREN)
      case ')': return tok(TokenType.RPAREN)
      case '{': return tok(TokenType.LBRACE)
      case '}': return tok(TokenType.RBRACE)
      case '[': return tok(TokenType.LBRACKET)
      case ']': return tok(TokenType.RBRACKET)
      case ';': return tok(TokenType.SEMICOLON)
      case ',': return tok(TokenType.COMMA)
      case ':': return tok(TokenType.COLON)

      case '-':
        if (this.peek() === '>') {
          this.advance()
          return tok(TokenType.ARROW)
        }
        return tok(TokenType.MINUS)

      case '!':
        if (this.peek() === '=') {
          this.advance()
          return tok(TokenType.BANG_EQ)
        }
        return tok(TokenType.BANG)

      case '=':
        if (this.peek() === '=') {
          this.advance()
          return tok(TokenType.EQ_EQ)
        }
        return tok(TokenType.EQ)

      case '<':
        if (this.peek() === '=') {
          this.advance()
          return tok(TokenType.LT_EQ)
        }
        return tok(TokenType.LT)

      case '>':
        if (this.peek() === '=') {
          this.advance()
          return tok(TokenType.GT_EQ)
        }
        return tok(TokenType.GT)

      case '&':
        if (this.peek() === '&') {
          this.advance()
          return tok(TokenType.AMP_AMP)
        }
        throw new LexError(`Unexpected character '&'`, startLine, startCol)

      case '|':
        if (this.peek() === '|') {
          this.advance()
          return tok(TokenType.PIPE_PIPE)
        }
        throw new LexError(`Unexpected character '|'`, startLine, startCol)

      case '?':
        if (this.peek() === '?') {
          this.advance()
          return tok(TokenType.QUESTION_QUESTION)
        }
        return tok(TokenType.QUESTION)

      default:
        throw new LexError(`Unexpected character '${ch}'`, startLine, startCol)
    }
  }
}

function isAlpha(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_'
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9'
}

export class LexError extends Error {
  constructor(message: string, public line: number, public col: number) {
    super(`[${line}:${col}] ${message}`)
    this.name = 'LexError'
  }
}
