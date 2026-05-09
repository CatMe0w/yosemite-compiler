import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { compile, ALL_SHIMS } from '../../src/index'
import { setupLuaTest } from '../helpers/lua'
import {
  BUILTIN_CORPUS_DIR,
  BUILTIN_CORPUS_SKIP_REASON,
  hasBuiltinCorpus,
} from '../helpers/corpus'

const lua = setupLuaTest()

function loadOk(code: string): boolean {
  return lua.loadOk(code)
}

const builtinDir = BUILTIN_CORPUS_DIR
const builtinCorpusAvailable = hasBuiltinCorpus()

interface MolangFile { path: string; content: string }

function collectFiles(): MolangFile[] {
  const files: MolangFile[] = []
  if (!fs.existsSync(builtinDir)) return files
  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.molang')) {
        files.push({ path: path.relative(builtinDir, full), content: fs.readFileSync(full, 'utf8') })
      }
    }
  }
  walk(builtinDir)
  return files
}

const molangFiles = builtinCorpusAvailable ? collectFiles() : []

interface MolangLine { file: string; line: number; expression: string }
function extractSingleLines(files: MolangFile[]): MolangLine[] {
  const lines: MolangLine[] = []
  for (const file of files) {
    const raw = file.content.split('\n')
    let inBlock = false
    for (let i = 0; i < raw.length; i++) {
      const t = raw[i]!.trim()
      if (!t || t.startsWith('//')) continue
      const bal = (t.match(/\{/g) || []).length - (t.match(/\}/g) || []).length
      if (bal > 0) inBlock = true
      if (inBlock) { if (bal < 0) inBlock = false; continue }
      if (/^\}\}*/.test(t)) continue
      lines.push({ file: file.path, line: i + 1, expression: t })
    }
  }
  return lines
}

const singleLines = extractSingleLines(molangFiles)

if (!builtinCorpusAvailable) {
  describe.skip(`real molang corpus (${BUILTIN_CORPUS_SKIP_REASON})`, () => {
    it('requires local builtin corpus', () => {})
  })
} else {
  describe(`real molang: single-line (${singleLines.length})`, () => {
    let compileErrors: string[] = []
    let loadErrors: string[] = []
    let ok = 0
    beforeAll(() => { expect(loadOk(ALL_SHIMS)).toBe(true) })
    for (const item of singleLines) {
      it(`${item.file}:${item.line}`, () => {
        let lua: string
        try { lua = compile(item.expression) } catch (e) {
          compileErrors.push(`${item.file}:${item.line}: ${String(e).slice(0, 120)}`)
          throw e
        }
        if (!lua.trim()) { ok++; return }
        if (!loadOk(lua)) loadErrors.push(`${item.file}:${item.line}: ${lua.slice(0, 120)}`)
        expect(loadOk(lua)).toBe(true)
        ok++
      })
    }
    afterAll(() => {
      console.log(`\nsingle-line: ${ok}/${singleLines.length} ok`)
      if (compileErrors.length) {
        console.error(`  compile: ${compileErrors.length}`)
        compileErrors.slice(0,5).forEach(e => console.error(`    ${e}`))
      }
      if (loadErrors.length) {
        console.error(`  load: ${loadErrors.length}`)
        loadErrors.slice(0,5).forEach(e => console.error(`    ${e}`))
      }
    })
  })

  describe(`real molang: full files (${molangFiles.length})`, () => {
    let compileErrors: string[] = []
    let loadErrors: string[] = []
    let ok = 0
    beforeAll(() => { expect(loadOk(ALL_SHIMS)).toBe(true) })
    for (const file of molangFiles) {
      it(`${file.path}`, () => {
        let lua: string
        try { lua = compile(file.content) } catch (e) {
          compileErrors.push(`${file.path}: ${String(e).slice(0, 120)}`)
          throw e
        }
        if (!lua.trim()) { ok++; return }
        if (!loadOk(lua)) loadErrors.push(`${file.path}: ${lua.slice(0, 120)}`)
        expect(loadOk(lua)).toBe(true)
        ok++
      })
    }
    afterAll(() => {
      console.log(`\nfull files: ${ok}/${molangFiles.length} ok`)
      if (compileErrors.length) {
        console.error(`  compile: ${compileErrors.length}`)
        compileErrors.slice(0,5).forEach(e => console.error(`    ${e}`))
      }
      if (loadErrors.length) {
        console.error(`  load: ${loadErrors.length}`)
        loadErrors.slice(0,5).forEach(e => console.error(`    ${e}`))
      }
    })
  })
}
