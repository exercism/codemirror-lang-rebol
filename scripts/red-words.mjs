// Reads Red's own source and writes `src/red-words.ts`: the name, the
// arguments and the refinements of every function a Red console starts
// with. Only names and signatures are taken, so none of Red's doc strings
// are copied.
//
//   npm run build
//   git clone --depth 1 https://github.com/red/red.git ../red
//   node scripts/red-words.mjs ../red

import {readFileSync, writeFileSync} from "fs"
import {join} from "path"
import {redLanguage} from "../dist/index.js"

const red = process.argv[2]
if (!red) throw new Error("Usage: node scripts/red-words.mjs <path to a red/red checkout>")

// The GUI and the compiler are left out, because Exercism's solutions run
// on the command line.
const files = [
  "environment/datatypes.red",
  "environment/natives.red",
  "environment/actions.red",
  "environment/functions.red",
  "environment/operators.red",
  "environment/networking.red",
  "environment/reactivity.red",
  "environment/tools.red",
  "environment/console/help.red",
  "environment/console/CLI/input.red"
]

const functions = new Map()
const datatypes = new Set()
const parse = src => redLanguage.parser.parse(src)

function children(node) {
  const out = []
  for (let c = node.firstChild; c; c = c.nextSibling) out.push(c)
  return out
}

// The arguments of a spec, and each refinement with its own arguments.
// `/local` and what follows it are left out, and so is `return:`.
function readSpec(src, spec) {
  const args = [], refinements = []
  let current = null, local = false
  for (const c of children(spec)) {
    const text = src.slice(c.from, c.to)
    if (c.name == "Refinement") {
      local = text == "/local"
      current = local ? null : {name: text.slice(1), args: []}
      if (current) refinements.push(current)
    } else if (c.name == "Param" && !local) {
      ;(current ? current.args : args).push(text)
    }
  }
  return {args, refinements}
}

// A spec written as a plain block, as `make native! [[spec] ...]` does,
// is reread as the spec of a `func`.
function readBlockAsSpec(text) {
  const src = "func " + text + " []"
  return readSpec(src, parse(src).topNode.firstChild.getChild("ParamList"))
}

let toList = [], testList = [], typesetList = [], accessors = []

for (const file of files) {
  const src = readFileSync(join(red, file), "utf8")
  const top = children(parse(src).topNode)
  const text = n => (n ? src.slice(n.from, n.to) : "")
  for (let i = 0; i < top.length; i++) {
    const node = top[i]
    if (node.name != "SetWord") continue
    const name = text(node).slice(0, -1)
    const next = top[i + 1], after = top[i + 2], third = top[i + 3]
    if (!next) continue
    if (next.name == "Function") {
      const spec = next.getChild("ParamList")
      const sig = spec ? readSpec(src, spec) : {args: [], refinements: []}
      if (text(next.firstChild) == "has") sig.args = []
      functions.set(name, {name, kind: "function", ...sig})
    } else if (text(next) == "does") {
      functions.set(name, {name, kind: "function", args: [], refinements: []})
    } else if (text(next) == "routine" && after && after.name == "Block") {
      functions.set(name, {name, kind: "routine", ...readBlockAsSpec(text(after))})
    } else if (text(next) == "make") {
      const type = text(after)
      if ((type == "native!" || type == "action!") && third && third.name == "Block") {
        const inner = third.getChild("Block")
        if (inner) functions.set(name, {name, kind: type.slice(0, -1), ...readBlockAsSpec(text(inner))})
      } else if (type == "op!") {
        functions.set(name, {name, kind: "op", args: [], refinements: []})
      } else if (type == "datatype!") {
        datatypes.add(name)
      }
    }
  }
  // `set 'help function [...]`, which is how a context exports a function.
  parse(src).iterate({
    enter(n) {
      if (n.name != "Function") return
      const word = n.node.prevSibling, set = word && word.prevSibling
      if (!set || word.name != "LitWord" || text(set) != "set") return
      const spec = n.node.getChild("ParamList")
      const name = text(word).slice(1)
      if (spec && !functions.has(name)) functions.set(name, {name, kind: "function", ...readSpec(src, spec)})
    }
  })
  if (file.endsWith("functions.red")) {
    const words = m => (m ? m[1].split(/\s+/).filter(Boolean) : [])
    toList = words(src.match(/to-list: \[([^\]]*)\]/))
    testList = words(src.match(/test-list: union to-list \[([^\]]*)\]/))
    const typesets = src.match(/docstring: "Returns true if the value is any type of "\s*foreach name \[([^\]]*)\]/)
    typesetList = words(typesets)
    const reflect = src.match(/foreach \[name desc\]\[([\s\S]*?)\]/)
    if (reflect) accessors = [...reflect[1].matchAll(/^\s*([a-z-]+)\s+"/gm)].map(x => x[1])
  }
}

// functions.red builds these families in a `#do` block, so they have no
// definition of their own to read.
const generated = [
  ...toList.map(t => ({name: "to-" + t.slice(0, -1), kind: "function", args: ["value"], refinements: []})),
  ...[...new Set([...toList, ...testList, ...typesetList])].map(t => ({
    name: t.slice(0, -1) + "?",
    kind: "function",
    args: ["value"],
    refinements: []
  })),
  ...accessors.map(a => ({name: a + "-of", kind: "function", args: ["value"], refinements: []}))
]
for (const f of generated) if (!functions.has(f.name)) functions.set(f.name, f)
for (const t of [...toList, ...testList, ...typesetList]) datatypes.add(t)

// Red's own start-up and console code uses these, and a solution has no
// reason to call them.
const internal = new Set([
  "a-an", "eval-set-path", "extract-boot-args", "help-string", "flip-exe-flag", "input-stdin",
  "read-stdin", "show-memory-stats", "transcode-trace"
])

// Helpers spelled with a `~`, such as `and~`, are the functions behind the
// operators, and the operators are what people write.
const list = [...functions.values()]
  .filter(f => /^[a-z?][a-z0-9?!*+-]*$/i.test(f.name) && !internal.has(f.name))
  .sort((a, b) => a.name.localeCompare(b.name))

const lines = [
  "// Generated by scripts/red-words.mjs from Red's source. Do not edit.",
  "",
  "export interface RedFunction {",
  "  name: string",
  '  kind: "native" | "action" | "function" | "op" | "routine"',
  "  args: string[]",
  "  refinements: {name: string, args: string[]}[]",
  "}",
  "",
  "export const redFunctions: RedFunction[] = ["
]
for (const f of list) lines.push("  " + JSON.stringify(f).replace(/"(\w+)":/g, "$1:") + ",")
lines.push("]", "", "export const redDatatypes: string[] = [")
for (const d of [...datatypes].sort()) lines.push("  " + JSON.stringify(d) + ",")
lines.push("]", "")
writeFileSync(new URL("../src/red-words.ts", import.meta.url), lines.join("\n"))
console.log(`${list.length} functions, ${datatypes.size} datatypes`)
