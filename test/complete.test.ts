// These tests put the cursor at the `§` in a piece of Red and ask the
// language's completion sources which options they offer there.

import {test} from "node:test"
import assert from "node:assert"
import {EditorState} from "@codemirror/state"
import {ensureSyntaxTree} from "@codemirror/language"
import {CompletionContext} from "@codemirror/autocomplete"
import type {CompletionResult, CompletionSource} from "@codemirror/autocomplete"
import {red} from "../dist/index.js"

function complete(code: string, explicit = false) {
  const pos = code.indexOf("§")
  const doc = code.slice(0, pos) + code.slice(pos + 1)
  let state = EditorState.create({doc, extensions: [red()]})
  // Under load, creating the state can leave the parse unfinished.
  ensureSyntaxTree(state, doc.length, 5000)
  state = state.update({}).state
  const context = new CompletionContext(state, pos, explicit)
  const results: CompletionResult[] = []
  for (const source of state.languageDataAt<CompletionSource>("autocomplete", pos)) {
    const result = source(context) as CompletionResult | null
    if (result) results.push(result)
  }
  return results
}

const labels = (code: string, explicit = false) =>
  complete(code, explicit).flatMap(r => r.options.map(o => o.label))

test("Red's functions, datatypes, constants and snippets are offered", () => {
  const found = labels("Red []\nfo§")
  for (const name of ["foreach", "append", "either", "collect", "parse", "to-integer", "integer!", "none", "func"]) {
    assert.ok(found.includes(name), name)
  }
})

test("a snippet is offered for a function with a spec", () => {
  const options = complete("f: fun§")[0].options
  assert.ok(options.some(o => o.label == "func" && o.detail == "definition"))
})

test("refinements of a builtin are offered after a slash", () => {
  const [result] = complete("append/§")
  assert.deepStrictEqual(result.options.map(o => o.label).sort(), ["dup", "only", "part"])
  assert.strictEqual(result.from, "append/".length)
})

test("a refinement already in the path is not offered again", () => {
  const found = labels("copy/part/§")
  assert.ok(!found.includes("part"))
  assert.ok(found.includes("deep"))
})

test("refinements of a function in the file are offered after a slash", () => {
  const found = labels("greet: func [name /loud /times n] [name]\ngreet/§")
  assert.deepStrictEqual(found.sort(), ["loud", "times"])
})

test("a function's arguments, refinements and locals are offered in its body", () => {
  const found = labels("f: function [word /twice /local extra] [\n  total: 1\n  §\n]", true)
  for (const name of ["word", "twice", "extra", "total", "f"]) assert.ok(found.includes(name), name)
  assert.ok(!found.includes("local"))
})

test("a function's arguments and locals are not offered outside it", () => {
  const found = labels("f: function [word] [total: 1]\nw§")
  assert.ok(found.includes("f"))
  assert.ok(!found.includes("word"))
  assert.ok(!found.includes("total"))
})

test("a set-word in a func body sets a word outside it", () => {
  const found = labels("f: func [] [count: 0]\nc§")
  assert.ok(found.includes("count"))
})

test("a loop's word is offered", () => {
  const found = labels("foreach [key value] pairs [\n  print k§\n]")
  assert.ok(found.includes("key"))
  assert.ok(found.includes("value"))
})

test("the header's fields are not offered", () => {
  const found = labels('Red [Title: "Bob"]\nT§')
  assert.ok(!found.includes("Title"))
})

test("parse keywords are offered in rules and not elsewhere", () => {
  assert.ok(labels("parse text [some digit th§]").includes("thru"))
  assert.ok(labels("parse [1 2] [any [integer! op§]]").includes("opt"))
  assert.ok(labels("digits: [some digit]\nparse s [digits]\ndigits2: 1\nparse s [th§]").includes("thru"))
  assert.ok(!labels("x: [th§]").includes("thru"))
  assert.ok(!labels("parse s [some (print th§)]").includes("thru"))
})

test("a block set to a word used in rules gets parse keywords", () => {
  assert.ok(labels("digit: charset \"0123456789\"\nnumber: [some digit op§]\nparse s [number]").includes("opt"))
})

test("keep is offered inside collect", () => {
  assert.ok(labels("collect [foreach x xs [ke§]]").includes("keep"))
  assert.ok(!labels("foreach x xs [ke§]").includes("keep"))
})

test("a get-word or lit-word completes the word after its prefix", () => {
  const [result] = complete("f: func [] [1]\napply :f§")
  assert.strictEqual(result.from, "f: func [] [1]\napply :".length)
  assert.ok(result.options.some(o => o.label == "f"))
  assert.ok(!result.options.some(o => o.detail == "definition"))
})

test("nothing is offered in strings or comments", () => {
  assert.deepStrictEqual(complete('print "fo§"'), [])
  assert.deepStrictEqual(complete("; fo§"), [])
  assert.deepStrictEqual(complete("print {multi\nfo§}"), [])
})
