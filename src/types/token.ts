export enum TokenType {
  // literals
  NUMBER = 'NUMBER',
  STRING = 'STRING',
  IDENT = 'IDENT',

  // keywords
  LOOP = 'LOOP',
  FOR_EACH = 'FOR_EACH',
  RETURN = 'RETURN',
  BREAK = 'BREAK',
  CONTINUE = 'CONTINUE',
  TRUE = 'TRUE',
  FALSE = 'FALSE',
  NULL = 'NULL',
  THIS = 'THIS',

  // arithmetic
  PLUS = 'PLUS',
  MINUS = 'MINUS',
  STAR = 'STAR',
  STAR_STAR = 'STAR_STAR',
  SLASH = 'SLASH',
  PERCENT = 'PERCENT',

  // logical
  BANG = 'BANG',
  AMP_AMP = 'AMP_AMP',
  PIPE_PIPE = 'PIPE_PIPE',

  // comparison
  EQ_EQ = 'EQ_EQ',
  BANG_EQ = 'BANG_EQ',
  LT = 'LT',
  GT = 'GT',
  LT_EQ = 'LT_EQ',
  GT_EQ = 'GT_EQ',

  // assignment & conditional
  EQ = 'EQ',
  QUESTION = 'QUESTION',
  QUESTION_QUESTION = 'QUESTION_QUESTION',

  // punctuation
  DOT = 'DOT',
  ARROW = 'ARROW',
  COLON = 'COLON',
  SEMICOLON = 'SEMICOLON',
  COMMA = 'COMMA',
  LPAREN = 'LPAREN',
  RPAREN = 'RPAREN',
  LBRACE = 'LBRACE',
  RBRACE = 'RBRACE',
  LBRACKET = 'LBRACKET',
  RBRACKET = 'RBRACKET',

  EOF = 'EOF',
}

export interface Token {
  type: TokenType
  value?: string | number
  line: number
  col: number
}
