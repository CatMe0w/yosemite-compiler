import { describe, it, expect } from 'vitest'
import { Lexer, LexError } from '../src/lexer'
import { TokenType } from '../src/types/token'

function types(tokens: { type: TokenType }[]): TokenType[] {
  return tokens.map(t => t.type)
}

function values(tokens: { value?: string | number }[]): (string | number | undefined)[] {
  return tokens.map(t => t.value)
}

describe('numbers', () => {
  it('integer', () => {
    const t = Lexer.tokenize('42')
    expect(types(t)).toEqual([TokenType.NUMBER, TokenType.EOF])
    expect(t[0]!.value).toBe(42)
  })

  it('float', () => {
    const t = Lexer.tokenize('3.14')
    expect(types(t)).toEqual([TokenType.NUMBER, TokenType.EOF])
    expect(t[0]!.value).toBe(3.14)
  })

  it('leading dot float', () => {
    const t = Lexer.tokenize('.5')
    expect(types(t)).toEqual([TokenType.NUMBER, TokenType.EOF])
    expect(t[0]!.value).toBe(0.5)
  })

  it('multiple dots treated as dot after number', () => {
    const t = Lexer.tokenize('1.foo')
    expect(types(t)).toEqual([TokenType.NUMBER, TokenType.DOT, TokenType.IDENT, TokenType.EOF])
  })

  it('dot without following number is just dot', () => {
    const t = Lexer.tokenize('a.b')
    expect(types(t)).toEqual([TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.EOF])
  })

  it('scientific notation e5', () => {
    const t = Lexer.tokenize('1e5')
    expect(types(t)).toEqual([TokenType.NUMBER, TokenType.EOF])
    expect(t[0]!.value).toBe(100000)
  })

  it('scientific notation with sign', () => {
    const t = Lexer.tokenize('2.5e-3')
    expect(types(t)).toEqual([TokenType.NUMBER, TokenType.EOF])
    expect(t[0]!.value).toBe(0.0025)
  })

  it('scientific notation uppercase E', () => {
    const t = Lexer.tokenize('1E+10')
    expect(types(t)).toEqual([TokenType.NUMBER, TokenType.EOF])
    expect(t[0]!.value).toBe(10000000000)
  })
})

describe('strings', () => {
  it('simple', () => {
    const t = Lexer.tokenize('"hello"')
    expect(t[0]!.type).toBe(TokenType.STRING)
    expect(t[0]!.value).toBe('hello')
  })

  it('empty', () => {
    const t = Lexer.tokenize('""')
    expect(t[0]!.type).toBe(TokenType.STRING)
    expect(t[0]!.value).toBe('')
  })

  it('escape sequences', () => {
    const t = Lexer.tokenize('"line\\nquote\\"tab\\there\\\\"')
    expect(t[0]!.value).toBe('line\nquote"tab\there\\')
  })

  it('unclosed throws', () => {
    expect(() => Lexer.tokenize('"unclosed')).toThrow(LexError)
  })

  it('newline in string throws', () => {
    expect(() => Lexer.tokenize('"line1\nline2"')).toThrow(LexError)
  })
})

describe('identifiers', () => {
  it('simple', () => {
    const t = Lexer.tokenize('hello')
    expect(types(t)).toEqual([TokenType.IDENT, TokenType.EOF])
    expect(t[0]!.value).toBe('hello')
  })

  it('with underscore', () => {
    const t = Lexer.tokenize('my_var_2')
    expect(t[0]!.type).toBe(TokenType.IDENT)
    expect(t[0]!.value).toBe('my_var_2')
  })

  it('scope-prefixed identifier', () => {
    const t = Lexer.tokenize('q.anim_time')
    expect(types(t)).toEqual([TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.EOF])
    expect(values(t)).toEqual(['q', undefined, 'anim_time', undefined])
  })

  it('identifiers are normalized to lowercase', () => {
    const t = Lexer.tokenize('YSM.Head_Pitch')
    expect(types(t)).toEqual([TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.EOF])
    expect(values(t)).toEqual(['ysm', undefined, 'head_pitch', undefined])
  })

  it('chained member access', () => {
    const t = Lexer.tokenize('v.roaming.x')
    expect(types(t)).toEqual([
      TokenType.IDENT, TokenType.DOT,
      TokenType.IDENT, TokenType.DOT,
      TokenType.IDENT, TokenType.EOF,
    ])
    expect(values(t)).toEqual(['v', undefined, 'roaming', undefined, 'x', undefined])
  })
})

describe('keywords', () => {
  it('loop', () => {
    const t = Lexer.tokenize('loop')
    expect(t[0]!.type).toBe(TokenType.LOOP)
  })

  it('for_each', () => {
    const t = Lexer.tokenize('for_each')
    expect(t[0]!.type).toBe(TokenType.FOR_EACH)
  })

  it('return', () => {
    const t = Lexer.tokenize('return')
    expect(t[0]!.type).toBe(TokenType.RETURN)
  })

  it('break', () => {
    const t = Lexer.tokenize('break')
    expect(t[0]!.type).toBe(TokenType.BREAK)
  })

  it('continue', () => {
    const t = Lexer.tokenize('continue')
    expect(t[0]!.type).toBe(TokenType.CONTINUE)
  })

  it('true / false / null', () => {
    expect(Lexer.tokenize('true')[0]!.type).toBe(TokenType.TRUE)
    expect(Lexer.tokenize('false')[0]!.type).toBe(TokenType.FALSE)
    expect(Lexer.tokenize('null')[0]!.type).toBe(TokenType.NULL)
  })

  it('this', () => {
    expect(Lexer.tokenize('this')[0]!.type).toBe(TokenType.THIS)
  })

  it('keywords are case-insensitive', () => {
    expect(Lexer.tokenize('Loop')[0]!.type).toBe(TokenType.LOOP)
    expect(Lexer.tokenize('TRUE')[0]!.type).toBe(TokenType.TRUE)
    expect(Lexer.tokenize('This')[0]!.type).toBe(TokenType.THIS)
  })

  it('keyword-ish identifier is not a keyword', () => {
    // 'loop_count' should be an identifier, not LOOP followed by something
    const t = Lexer.tokenize('loop_count')
    expect(t[0]!.type).toBe(TokenType.IDENT)
    expect(t[0]!.value).toBe('loop_count')
  })
})

describe('operators', () => {
  it('arithmetic', () => {
    const t = Lexer.tokenize('+ - * / %')
    expect(types(t)).toEqual([
      TokenType.PLUS, TokenType.MINUS, TokenType.STAR,
      TokenType.SLASH, TokenType.PERCENT, TokenType.EOF,
    ])
  })

  it('logical', () => {
    const t = Lexer.tokenize('! && ||')
    expect(types(t)).toEqual([
      TokenType.BANG, TokenType.AMP_AMP, TokenType.PIPE_PIPE, TokenType.EOF,
    ])
  })

  it('comparison', () => {
    const t = Lexer.tokenize('== != < > <= >=')
    expect(types(t)).toEqual([
      TokenType.EQ_EQ, TokenType.BANG_EQ, TokenType.LT,
      TokenType.GT, TokenType.LT_EQ, TokenType.GT_EQ, TokenType.EOF,
    ])
  })

  it('assignment', () => {
    const t = Lexer.tokenize('=')
    expect(t[0]!.type).toBe(TokenType.EQ)
  })

  it('ternary vs coalesce', () => {
    const t1 = Lexer.tokenize('a ? b : c')
    expect(types(t1)).toContain(TokenType.QUESTION)
    expect(types(t1)).not.toContain(TokenType.QUESTION_QUESTION)

    const t2 = Lexer.tokenize('a ?? b')
    expect(types(t2)).toContain(TokenType.QUESTION_QUESTION)
    expect(types(t2)).not.toContain(TokenType.QUESTION)
  })

  it('power operator **', () => {
    const t = Lexer.tokenize('2 ** 3')
    expect(types(t)).toEqual([
      TokenType.NUMBER, TokenType.STAR_STAR, TokenType.NUMBER, TokenType.EOF,
    ])
  })

  it('** vs * distinguished', () => {
    const t1 = Lexer.tokenize('a * b')
    expect(types(t1)).toContain(TokenType.STAR)
    expect(types(t1)).not.toContain(TokenType.STAR_STAR)

    const t2 = Lexer.tokenize('a ** b')
    expect(types(t2)).toContain(TokenType.STAR_STAR)
    expect(types(t2)).not.toContain(TokenType.STAR)
  })

  it('single & or | throws', () => {
    expect(() => Lexer.tokenize('a & b')).toThrow(LexError)
    expect(() => Lexer.tokenize('a | b')).toThrow(LexError)
  })
})

describe('arrow', () => {
  it('-> is arrow', () => {
    const t = Lexer.tokenize('->')
    expect(t[0]!.type).toBe(TokenType.ARROW)
  })

  it('- > separated by space is minus then greater', () => {
    const t = Lexer.tokenize('- >')
    expect(types(t)).toEqual([TokenType.MINUS, TokenType.GT, TokenType.EOF])
  })

  it('a->b', () => {
    const t = Lexer.tokenize('a->b')
    expect(types(t)).toEqual([TokenType.IDENT, TokenType.ARROW, TokenType.IDENT, TokenType.EOF])
  })
})

describe('comments', () => {
  it('line comment skipped', () => {
    const t = Lexer.tokenize('1 + // this is a comment\n2')
    expect(types(t)).toEqual([
      TokenType.NUMBER, TokenType.PLUS, TokenType.NUMBER, TokenType.EOF,
    ])
    expect(t[2]!.value).toBe(2)
  })

  it('block comment skipped', () => {
    const t = Lexer.tokenize('1 /* inline */ + 2')
    expect(types(t)).toEqual([
      TokenType.NUMBER, TokenType.PLUS, TokenType.NUMBER, TokenType.EOF,
    ])
  })

  it('block comment multiline', () => {
    const t = Lexer.tokenize('1 /*\nmultiline\n*/ + 2')
    expect(types(t)).toEqual([
      TokenType.NUMBER, TokenType.PLUS, TokenType.NUMBER, TokenType.EOF,
    ])
  })

  it('unclosed block comment throws', () => {
    expect(() => Lexer.tokenize('1 /* unclosed')).toThrow(LexError)
  })

  it('slash inside expression is division', () => {
    const t = Lexer.tokenize('a / b')
    expect(types(t)).toEqual([
      TokenType.IDENT, TokenType.SLASH, TokenType.IDENT, TokenType.EOF,
    ])
  })
})

describe('punctuation', () => {
  it('all punctuation tokens', () => {
    const t = Lexer.tokenize('( ) { } [ ] ; , : .')
    expect(types(t)).toEqual([
      TokenType.LPAREN, TokenType.RPAREN,
      TokenType.LBRACE, TokenType.RBRACE,
      TokenType.LBRACKET, TokenType.RBRACKET,
      TokenType.SEMICOLON, TokenType.COMMA, TokenType.COLON,
      TokenType.DOT, TokenType.EOF,
    ])
  })
})

describe('position tracking', () => {
  it('tracks line and column', () => {
    const t = Lexer.tokenize('42')
    expect(t[0]!.line).toBe(1)
    expect(t[0]!.col).toBe(1)
  })

  it('tracks column after whitespace', () => {
    const t = Lexer.tokenize('  42')
    expect(t[0]!.line).toBe(1)
    expect(t[0]!.col).toBe(3)
  })

  it('tracks line after newline', () => {
    const t = Lexer.tokenize('a\nb')
    expect(t[0]!.line).toBe(1)
    expect(t[1]!.line).toBe(2)
  })
})

describe('complex expressions', () => {
  it('animation expression', () => {
    const t = Lexer.tokenize('v.x = math.sin(q.anim_time * 90) * v.scale + 1')
    expect(types(t)).toEqual([
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.EQ,
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.LPAREN,
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.STAR,
      TokenType.NUMBER, TokenType.RPAREN, TokenType.STAR,
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.PLUS,
      TokenType.NUMBER, TokenType.EOF,
    ])
  })

  it('ternary with function calls', () => {
    const t = Lexer.tokenize('q.is_on_ground ? v.ground : v.air')
    expect(types(t)).toEqual([
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.QUESTION,
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.COLON,
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.EOF,
    ])
  })

  it('loop with body', () => {
    const t = Lexer.tokenize('loop(v.count, { v.sum = v.sum + 1; })')
    expect(types(t)).toEqual([
      TokenType.LOOP, TokenType.LPAREN,
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.COMMA,
      TokenType.LBRACE,
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.EQ,
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.PLUS,
      TokenType.NUMBER, TokenType.SEMICOLON,
      TokenType.RBRACE, TokenType.RPAREN, TokenType.EOF,
    ])
  })

  it('ysm function call with multiple args', () => {
    const t = Lexer.tokenize('ysm.particle("flame", 1, 2, 3, 0, 0, 0, 1, 5, 20)')
    expect(t[0]!.type).toBe(TokenType.IDENT)
    expect(t[0]!.value).toBe('ysm')
    expect(t[1]!.type).toBe(TokenType.DOT)
    expect(t[2]!.type).toBe(TokenType.IDENT)
    expect(t[2]!.value).toBe('particle')
    expect(t[3]!.type).toBe(TokenType.LPAREN)
    expect(t[4]!.type).toBe(TokenType.STRING)
    expect(t[4]!.value).toBe('flame')
    // last token before EOF should be RPAREN
    expect(t[t.length - 2]!.type).toBe(TokenType.RPAREN)
  })

  it('null coalescing assignment', () => {
    const t = Lexer.tokenize('v.x = v.x ?? 1')
    expect(types(t)).toEqual([
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT, TokenType.EQ,
      TokenType.IDENT, TokenType.DOT, TokenType.IDENT,
      TokenType.QUESTION_QUESTION,
      TokenType.NUMBER, TokenType.EOF,
    ])
  })
})

describe('edge cases', () => {
  it('empty input', () => {
    const t = Lexer.tokenize('')
    expect(types(t)).toEqual([TokenType.EOF])
  })

  it('only whitespace', () => {
    const t = Lexer.tokenize('  \t\n\r\n  ')
    expect(types(t)).toEqual([TokenType.EOF])
  })

  it('unknown character throws', () => {
    expect(() => Lexer.tokenize('@')).toThrow(LexError)
  })

  it('negative number (minus handled by parser)', () => {
    const t = Lexer.tokenize('-5')
    expect(types(t)).toEqual([TokenType.MINUS, TokenType.NUMBER, TokenType.EOF])
  })

  it('adjacent operators', () => {
    const t = Lexer.tokenize('a+-b')
    expect(types(t)).toEqual([
      TokenType.IDENT, TokenType.PLUS, TokenType.MINUS,
      TokenType.IDENT, TokenType.EOF,
    ])
  })
})
