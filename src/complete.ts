import {
  Completion,
  CompletionContext,
  CompletionResult,
  snippetCompletion as snip
} from "@codemirror/autocomplete"
import {syntaxTree} from "@codemirror/language"
import type {EditorState} from "@codemirror/state"
import type {SyntaxNode} from "@lezer/common"
import {redDatatypes, redFunctions, RedFunction} from "./red-words.js"
import {onlyAtCursor} from "./typed-word.js"

/// The tokens a person types a word into. In any other token, such as a
/// string or a comment, nothing is offered.
const wordTokens = new Set([
  "Constant",
  "ControlWord",
  "Datatype",
  "DeclWord",
  "FuncWord",
  "GetWord",
  "LitWord",
  "LoopWord",
  "Path",
  "QueryWord",
  "StandardWord",
  "Word"
])

/// The nodes that hold other nodes. With the cursor between values, the
/// innermost node is one of these.
const containers = new Set([
  "Program",
  "Block",
  "Body",
  "Paren",
  "ParamList",
  "LoopVars",
  "Map",
  "Construct",
  "Function",
  "Loop"
])

/// Words that hold a value from the start, and the ones a script reads
/// about itself.
const constants = [
  "true", "false", "none", "yes", "no", "on", "off",
  "newline", "tab", "space", "lf", "cr", "null", "escape", "system"
]

/// The words of `parse`'s dialect, offered inside the rules of a `parse`.
const parseKeywords = [
  "ahead", "any", "break", "change", "collect", "copy", "end", "fail", "if",
  "insert", "into", "keep", "none", "not", "opt", "quote", "reject",
  "remove", "set", "skip", "some", "thru", "to", "while"
]

export const snippets: readonly Completion[] = [
  snip("func [${args}] [\n\t${}\n]", {label: "func", detail: "definition", type: "keyword"}),
  snip("function [${args}] [\n\t${}\n]", {label: "function", detail: "definition", type: "keyword"}),
  snip("does [\n\t${}\n]", {label: "does", detail: "definition", type: "keyword"}),
  snip("has [${locals}] [\n\t${}\n]", {label: "has", detail: "definition", type: "keyword"}),
  snip("make object! [\n\t${}\n]", {label: "object", detail: "make object!", type: "keyword"}),
  snip("if ${condition} [\n\t${}\n]", {label: "if", detail: "block", type: "keyword"}),
  snip("unless ${condition} [\n\t${}\n]", {label: "unless", detail: "block", type: "keyword"}),
  snip("either ${condition} [\n\t${}\n] [\n\t\n]", {label: "either", detail: "/ else block", type: "keyword"}),
  snip("case [\n\t${condition} [${}]\n\ttrue [\n]", {label: "case", detail: "block", type: "keyword"}),
  snip("switch ${value} [\n\t${case} [${}]\n]", {label: "switch", detail: "block", type: "keyword"}),
  snip("foreach ${item} ${series} [\n\t${}\n]", {label: "foreach", detail: "loop", type: "keyword"}),
  snip("repeat ${i} ${count} [\n\t${}\n]", {label: "repeat", detail: "loop", type: "keyword"}),
  snip("loop ${count} [\n\t${}\n]", {label: "loop", detail: "loop", type: "keyword"}),
  snip("while [${condition}] [\n\t${}\n]", {label: "while", detail: "loop", type: "keyword"}),
  snip("until [\n\t${}\n\t${condition}\n]", {label: "until", detail: "loop", type: "keyword"}),
  snip("collect [\n\t${}keep \n]", {label: "collect", detail: "block", type: "keyword"}),
  snip("parse ${input} [\n\t${rules}\n]", {label: "parse", detail: "rules", type: "keyword"})
]

function signature(f: {args: string[], refinements: {name: string}[]}) {
  return [...f.args.map(a => a.replace(/^['":]/, "")), ...f.refinements.map(r => "/" + r.name)].join(" ")
}

const redOptions: readonly Completion[] = [
  ...redFunctions.map(f => ({
    label: f.name,
    type: f.kind == "op" ? "operator" : "function",
    detail: signature(f)
  })),
  ...redDatatypes.map(d => ({label: d, type: "type"})),
  ...constants.map(c => ({label: c, type: "constant"}))
]

const builtins = new Map<string, RedFunction>(redFunctions.map(f => [f.name, f]))

const parseOptions: readonly Completion[] = parseKeywords.map(k => ({
  label: k,
  type: "keyword",
  detail: "parse",
  boost: 1
}))

const keepOption: Completion = {label: "keep", type: "function", detail: "value /only", boost: 1}

const text = (state: EditorState, node: SyntaxNode) => state.sliceDoc(node.from, node.to)

/// The word a node starts with, lowercased, so `parse/case` reads as
/// `parse`.
const headWord = (state: EditorState, node: SyntaxNode | null) =>
  node ? text(state, node).toLowerCase().split("/")[0] : ""

/// Whether a block is the header of the script, `Red [...]`, whose
/// set-words name the header's fields.
function isHeader(state: EditorState, node: SyntaxNode) {
  const prev = node.prevSibling
  return (
    node.parent?.name == "Program" &&
    prev != null &&
    prev.prevSibling == null &&
    /^(red|rebol)$/i.test(text(state, prev))
  )
}

/// Whether a function collects the set-words in its body as locals, as
/// Red's `function` does. In a `func`, a set-word in the body sets a word
/// outside it.
function collectsLocals(state: EditorState, fn: SyntaxNode) {
  const word = fn.firstChild
  return word != null && /^(function|funct)$/i.test(text(state, word))
}

/// A function's parameters, its refinements and its locals, with the
/// function's own name taken from the set-word in front of it.
function specNames(state: EditorState, spec: SyntaxNode, out: Completion[]) {
  for (let c = spec.firstChild; c; c = c.nextSibling) {
    if (c.name == "Param") {
      out.push({label: text(state, c).replace(/^['":]/, ""), type: "variable"})
    } else if (c.name == "Refinement") {
      const name = text(state, c).slice(1)
      if (name != "local") out.push({label: name, type: "variable", detail: "refinement"})
    }
  }
}

/// The names set inside `node`: set-words and loop words. A `function`
/// keeps its own, so its body is skipped, and so is the header.
function setNames(state: EditorState, node: SyntaxNode, out: Completion[]) {
  for (let c = node.firstChild; c; c = c.nextSibling) {
    if (c.name == "SetWord") {
      const next = c.nextSibling
      const isFn = next?.name == "Function"
      const option: Completion = {label: text(state, c).slice(0, -1), type: isFn ? "function" : "variable"}
      const spec = isFn ? next!.getChild("ParamList") : null
      if (spec) option.detail = signature(userSignature(state, spec))
      out.push(option)
    } else if (c.name == "LoopVar") {
      out.push({label: text(state, c), type: "variable"})
    } else if (c.name == "Function") {
      if (!collectsLocals(state, c)) {
        const body = c.getChild("Body")
        if (body) setNames(state, body, out)
      }
    } else if (c.name == "ParamList" || (c.name == "Block" && isHeader(state, c))) {
      continue
    } else if (c.firstChild) {
      setNames(state, c, out)
    }
  }
}

function userSignature(state: EditorState, spec: SyntaxNode) {
  const args: string[] = [], refinements: {name: string, args: string[]}[] = []
  let local = false
  for (let c = spec.firstChild; c; c = c.nextSibling) {
    if (c.name == "Refinement") {
      const name = text(state, c).slice(1)
      local = name == "local"
      if (!local) refinements.push({name, args: []})
    } else if (c.name == "Param" && !local) {
      if (refinements.length) refinements[refinements.length - 1].args.push(text(state, c))
      else args.push(text(state, c))
    }
  }
  return {args, refinements}
}

/// Every name in scope at `node`: the file's top-level names, and for each
/// function around the cursor, its spec and, for a `function`, its locals.
function namesInScope(state: EditorState, node: SyntaxNode) {
  const out: Completion[] = []
  const top = syntaxTree(state).topNode
  setNames(state, top, out)
  for (let p: SyntaxNode | null = node; p; p = p.parent) {
    if (p.name != "Body" || p.parent?.name != "Function") continue
    const fn = p.parent
    const spec = fn.getChild("ParamList")
    if (spec) specNames(state, spec, out)
    if (collectsLocals(state, fn)) setNames(state, p, out)
  }
  const seen = new Set<string>()
  return out.filter(o => !seen.has(o.label) && seen.add(o.label))
}

/// The user functions in the file, by name, with their specs, so that a
/// path such as `greet/` can offer the refinements of `greet`.
function userFunctions(state: EditorState) {
  const found = new Map<string, {name: string, args: string[], refinements: {name: string, args: string[]}[]}>()
  syntaxTree(state).iterate({
    enter(n) {
      if (n.name != "SetWord") return
      const next = n.node.nextSibling
      const spec = next?.name == "Function" ? next.getChild("ParamList") : null
      if (!spec) return
      const name = text(state, n.node).slice(0, -1).toLowerCase()
      found.set(name, {name, ...userSignature(state, spec)})
    }
  })
  return found
}

/// Whether a block holds `parse` rules: the block after `parse input`, a
/// block inside one, or a block set to a word that a rule uses.
function inParseRules(state: EditorState, node: SyntaxNode) {
  // The input of a `parse` is one to three values, and may itself be a
  // block, so in `if parse s [rules] [body]` the body is not a rule.
  const followsParse = (block: SyntaxNode) => {
    const between: SyntaxNode[] = []
    for (let prev = block.prevSibling; prev && between.length < 3; prev = prev.prevSibling) {
      if (headWord(state, prev) == "parse") {
        return between.length > 0 && between.slice(0, -1).every(n => n.name != "Block")
      }
      between.push(prev)
    }
    return false
  }
  const ruleNames = new Set<string>()
  const tree = syntaxTree(state)
  tree.iterate({
    enter(n) {
      if (n.name != "Block" || !followsParse(n.node)) return
      // The words used inside `parse` rules name other rules.
      tree.iterate({
        from: n.from,
        to: n.to,
        enter(w) {
          if (w.name == "Word" && w.from >= n.from) ruleNames.add(state.sliceDoc(w.from, w.to).toLowerCase())
        }
      })
      return false
    }
  })
  const isRuleBlock = (block: SyntaxNode) => {
    if (followsParse(block)) return true
    const setWord = block.prevSibling
    return setWord?.name == "SetWord" && ruleNames.has(text(state, setWord).slice(0, -1).toLowerCase())
  }
  for (let p: SyntaxNode | null = node; p; p = p.parent) {
    if (p.name == "Paren" || p.name == "Body" || p.name == "ParamList") return false
    if (p.name == "Block" && isRuleBlock(p)) return true
  }
  return false
}

/// Whether the cursor is in the body of a `collect`, where `keep` is bound.
function inCollect(state: EditorState, node: SyntaxNode) {
  for (let p: SyntaxNode | null = node; p; p = p.parent) {
    if (p.name != "Block") continue
    const prev = p.prevSibling
    if (headWord(state, prev) == "collect") return true
    if (prev && headWord(state, prev.prevSibling) == "collect") return true
  }
  return false
}

/// Refinements for a path such as `append/` or `greet/on`.
function refinementCompletion(context: CompletionContext, node: SyntaxNode): CompletionResult | null {
  const typed = context.state.sliceDoc(node.from, context.pos)
  const parts = typed.split("/")
  const head = parts[0].toLowerCase()
  const fn = builtins.get(head) ?? userFunctions(context.state).get(head)
  if (!fn) return null
  const used = new Set(parts.slice(1, -1))
  return {
    from: context.pos - parts[parts.length - 1].length,
    options: fn.refinements
      .filter(r => !used.has(r.name))
      .map(r => ({label: r.name, type: "property", detail: r.args.join(" ")})),
    validFor: /^[\w?!*+-]*$/
  }
}

const wordChars = /^[\w?!*+~&=<>-]*$/

/// Completion for Red and Rebol: names in scope, then, for Red, the words
/// Red starts with, the snippets and the dialect words of `parse` and
/// `collect`.
export function completionSource(withRed: boolean) {
  return (context: CompletionContext): CompletionResult | null => {
    const node = syntaxTree(context.state).resolveInner(context.pos, -1)
    let from = context.pos
    let plain = true
    if (wordTokens.has(node.name)) {
      const typed = context.state.sliceDoc(node.from, context.pos)
      if (node.name == "Path" || typed.includes("/")) return refinementCompletion(context, node)
      if (node.name == "GetWord" || node.name == "LitWord") {
        from = node.from + 1
        plain = false
      } else {
        from = node.from
      }
    } else if (!containers.has(node.name) || !context.explicit) {
      return null
    }
    const options = namesInScope(context.state, node).filter(o => !onlyAtCursor(context, o.label))
    if (withRed) {
      options.push(...redOptions)
      if (plain) {
        options.push(...snippets)
        if (inParseRules(context.state, node)) options.push(...parseOptions)
        if (inCollect(context.state, node)) options.push(keepOption)
      }
    }
    return {from, options, validFor: wordChars}
  }
}
