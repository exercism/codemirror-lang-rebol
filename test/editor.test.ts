// The parse specs prove the tree. These prove the things a tree is for: the
// colour, the folding, the indentation and the dialect. A `styleTags` entry
// naming a node the grammar has not got fails silently, and highlighting a
// document and reading the classes back is the only way to catch it.

import {test} from "node:test"
import assert from "node:assert"
import {EditorState} from "@codemirror/state"
import {foldable, getIndentation} from "@codemirror/language"
import {highlightTree, tagHighlighter, tags as t} from "@lezer/highlight"
import {rebol, rebolLanguage, redLanguage} from "../dist/index.js"

const probe = tagHighlighter([
  {tag: t.atom, class: "lit-word"},
  {tag: t.bool, class: "constant"},
  {tag: t.character, class: "char"},
  {tag: t.comment, class: "comment"},
  {tag: t.controlKeyword, class: "control"},
  {tag: t.definition(t.variableName), class: "set-word"},
  {tag: t.definitionKeyword, class: "declaration"},
  {tag: t.float, class: "decimal"},
  {tag: t.function(t.variableName), class: "query"},
  {tag: t.integer, class: "integer"},
  {tag: t.labelName, class: "issue"},
  {tag: t.link, class: "address"},
  {tag: t.literal, class: "literal"},
  {tag: t.meta, class: "directive"},
  {tag: t.operator, class: "operator"},
  {tag: t.paren, class: "bracket"},
  {tag: t.propertyName, class: "refinement"},
  {tag: t.special(t.string), class: "file"},
  {tag: t.special(t.variableName), class: "get-word"},
  {tag: t.squareBracket, class: "bracket"},
  {tag: t.standard(t.variableName), class: "standard"},
  {tag: t.string, class: "string"},
  {tag: t.tagName, class: "tag"},
  {tag: t.typeName, class: "datatype"},
  {tag: t.url, class: "url"},
  {tag: t.variableName, class: "word"}
])

/// Every (text, class) pair the highlighter produces for `source`.
function classes(source: string, language = rebolLanguage) {
  const found: [string, string][] = []
  highlightTree(language.parser.parse(source), probe, (from, to, cls) => {
    found.push([source.slice(from, to), cls])
  })
  return found
}

function assertTagged(source: string, text: string, cls: string, language = rebolLanguage) {
  const found = classes(source, language)
  assert.ok(
    found.some(([what, had]) => what === text && had === cls),
    `expected ${JSON.stringify(text)} to be ${cls} in ${JSON.stringify(source)}, got ` +
      JSON.stringify(found.filter(([what]) => what === text))
  )
}

test("every kind of value reaches a colour", () => {
  const source =
    '; remark\nRebol [title: "S" version: 1.0.0 home: http://red-lang.org]\n' +
    'f: func [a [integer!] /only][print :a]\n' +
    "x: 'word #1234 %file.r 10:30 100x200 $1.00 #\"c\" <tag> a@b.com 1.5 -7 if none\n"
  for (const [text, cls] of [
    ["; remark", "comment"],
    ["[", "bracket"],
    ["title:", "set-word"],
    ['"S"', "string"],
    ["1.0.0", "literal"],
    ["http://red-lang.org", "url"],
    ["f:", "set-word"],
    ["func", "declaration"],
    ["integer!", "datatype"],
    ["/only", "refinement"],
    ["print", "standard"],
    [":a", "get-word"],
    ["'word", "lit-word"],
    ["#1234", "issue"],
    ["%file.r", "file"],
    ["10:30", "literal"],
    ["100x200", "literal"],
    ["$1.00", "literal"],
    ['#"c"', "char"],
    ["<tag>", "tag"],
    ["a@b.com", "address"],
    ["1.5", "decimal"],
    ["-7", "integer"],
    ["if", "control"],
    ["none", "constant"]
  ] as [string, string][]) {
    assertTagged(source, text, cls)
  }
})

test("a word the script made up is not coloured as a builtin", () => {
  assertTagged("my-own-thing: 1", "my-own-thing:", "set-word")
  assertTagged("do my-own-thing", "my-own-thing", "word")
})

test("a word ending in a question mark is a question", () => {
  assertTagged("if empty? series [x]", "empty?", "query")
})

test("a path and the division that is spelled the same", () => {
  assertTagged("a/b", "a/b", "word")
  assertTagged("1 / 2", "/", "operator")
})

// Red's preprocessor runs over the loaded block before anything evaluates, and
// Rebol has no preprocessor at all, so the same spelling is a directive in one
// dialect and an issue in the other. This is the only thing the dialect flag
// changes, and it is worth a test because nothing else would notice it.
test("a preprocessor directive is one in Red and an issue in Rebol", () => {
  assertTagged("#include %lib.red", "#include", "directive", redLanguage)
  assertTagged("#include %lib.red", "#include", "issue", rebolLanguage)
})

/// The tree with a fold or an indent asked of it.
function state(doc: string) {
  return EditorState.create({doc, extensions: [rebol()]})
}

test("a block and a paren each fold", () => {
  for (const doc of ["[\n  1 2\n]", "(\n  1 + 2\n)"]) {
    assert.ok(foldable(state(doc), 0, doc.indexOf("\n")), `expected ${JSON.stringify(doc)} to fold`)
  }
})

test("a line inside a block indents one step, and the close comes back", () => {
  const doc = "f: does [\nprint 1\n]"
  assert.equal(getIndentation(state(doc), doc.indexOf("print")), 2)
  assert.equal(getIndentation(state(doc), doc.lastIndexOf("]")), 0)
})

/// The error nodes a parse of `source` leaves behind.
function errors(source: string) {
  let count = 0
  rebolLanguage.parser.parse(source).iterate({
    enter: node => {
      if (node.type.isError) count++
    }
  })
  return count
}

// What a clean parse is worth here, written down so that nobody quotes the
// corpus figure as if it meant what it means for a language with keywords.
// Rebol has two brackets and no statement, so the only thing a parse can
// fail at is a bracket with no partner. Everything else this grammar does is
// the lexer telling one kind of value from another, which a clean parse says
// nothing about and the specs in `values.txt` say everything about.
test("a bracket with no partner is the only thing that fails a parse", () => {
  assert.equal(errors("print [1 2 3]"), 0)
  assert.equal(errors("this: is; nonsense >< 1.2.3.4.5 @@@ #### %%%"), 0)
  assert.ok(errors("print [1 2") > 0)
  assert.ok(errors("print 1 2]") > 0)
})

test("the words a spec or a loop sets are definitions", () => {
  assertTagged("f: func [first n /part len] [n]", "first", "set-word")
  assertTagged("f: func [first n /part len] [n]", "len", "set-word")
  assertTagged("foreach item xs [print item]", "foreach", "control")
  assertTagged("foreach item xs [print item]", "item", "set-word")
})

test("Red's own functions colour as builtins in Red", () => {
  assertTagged("to-integer s", "to-integer", "standard", redLanguage)
  assertTagged("to-integer s", "to-integer", "word", rebolLanguage)
})

test("a function's spec and body each fold, and its body indents", () => {
  const doc = "f: func [\n  a\n] [\n  print a\n]"
  assert.ok(foldable(state(doc), 0, doc.indexOf("\n")))
  const body = doc.indexOf("] [") + 3
  assert.ok(foldable(state(doc), body - 3, body))
  assert.equal(getIndentation(state(doc), doc.indexOf("print")), 2)
})
