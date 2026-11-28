// How a run of characters is told from every other run of characters, which
// in Rebol is the whole of the language's syntax. `rebol.grammar` says why
// none of this can live in a grammar rule; this is the answer to the one
// question it asks, which is what the thing starting here is.
//
// The shape of the answer is Rebol's own. Read forward to the next delimiter,
// then look at what came back and decide. A left-to-right reader cannot do
// it, because the first character of `1-Jan-2020` and of `1.2.3` and of
// `1x2` and of `10:30` is the same character, and so is the first character
// of `-` and of `-42`.
//
// The regular expressions below were checked against Oldes' Sublime syntax
// for Rebol and for Red, which is what GitHub itself colours these two
// languages with, and against Pygments' `rebol.py`. Where the two disagreed,
// the corpus settled it.

import {ExternalTokenizer} from "@lezer/lr"
import {
  Binary,
  Char,
  Comment,
  Constant,
  ConstructStart,
  ControlWord,
  Datatype,
  Date as DateValue,
  Decimal,
  DeclWord,
  Dialect_red,
  Directive,
  Email,
  File as FileValue,
  FuncWord,
  GetPath,
  GetWord,
  Integer,
  Issue,
  LitPath,
  LitWord,
  LoopWord,
  MapStart,
  Money,
  Operator,
  Pair,
  Path,
  QueryWord,
  Ref,
  Refinement,
  SetPath,
  SetWord,
  StandardWord,
  String as Str,
  Tag,
  Time,
  Tuple,
  Url,
  Word
} from "./parser.terms.js"
import {redFunctions} from "./red-words.js"

/// The characters this file asks about, as an object rather than an enum so
/// that node can run the tests without compiling them.
const Ch = {
  AngleClose: 62,
  AngleOpen: 60,
  Apostrophe: 39,
  At: 64,
  Bang: 33,
  BraceClose: 125,
  BraceOpen: 123,
  BracketClose: 93,
  BracketOpen: 91,
  Caret: 94,
  Colon: 58,
  EOF: -1,
  Formfeed: 12,
  Hash: 35,
  Newline: 10,
  ParenClose: 41,
  ParenOpen: 40,
  Percent: 37,
  Quote: 34,
  Return: 13,
  Semicolon: 59,
  Slash: 47,
  Space: 32,
  Tab: 9
} as const

function isSpace(ch: number) {
  return (
    ch == Ch.Space ||
    ch == Ch.Tab ||
    ch == Ch.Newline ||
    ch == Ch.Return ||
    ch == Ch.Formfeed
  )
}

/// What ends a run by starting something else. Rebol's scanner calls these
/// the delimiters, and everything printable that is not one of them belongs
/// to whatever word or number is being read: `?`, `!`, `+`, `<`, `.` and `$`
/// are all ordinary letters here, which is why the classification below
/// cannot be a set of regular expressions applied left to right.
///
/// The slash is deliberately absent. It ends a token in Rebol's scanner and
/// starts a path, and reading the whole path as one run is what lets `a/b`
/// be told from the division in `a / b`, which is the same character with
/// space around it.
function isRunEnd(ch: number) {
  return (
    ch == Ch.EOF ||
    isSpace(ch) ||
    ch == Ch.BracketOpen ||
    ch == Ch.BracketClose ||
    ch == Ch.ParenOpen ||
    ch == Ch.ParenClose ||
    ch == Ch.BraceOpen ||
    ch == Ch.BraceClose ||
    ch == Ch.Quote ||
    ch == Ch.Semicolon
  )
}

/// The characters an arrow word is made of. `<`, `>=`, `<>`, `-->` and `<|`
/// are words like any other, and a `<` followed by one of these is one of
/// them rather than the start of a tag.
function isArrowChar(ch: number) {
  return (
    ch == Ch.AngleOpen ||
    ch == Ch.AngleClose ||
    ch == 45 /* - */ ||
    ch == 61 /* = */ ||
    ch == 124 /* | */
  )
}

const INTEGER = /^[+-]?\d+(?:'\d+)*$/
const DECIMAL =
  /^[+-]?(?:\d+(?:'\d+)*)?[.,]\d*(?:[eE][+-]?\d+)?$|^[+-]?\d+(?:'\d+)*[eE][+-]?\d+$/
const NOT_A_NUMBER = /^[+-]?1\.#(?:inf|nan)$/i
const BASED = /^(?:2#[01]+|8#[0-7]+|10#\d+|(?:16|0)#[0-9A-Fa-f]+)$/
const HEX = /^(?:[0-9A-F]{2})+h$/
const MONEY = /^[+-]?[A-Za-z]{0,3}\$\d+(?:[.,]\d+)?$/
const PAIR = /^[+-]?\d+(?:[.,]\d+)?[xX][+-]?\d+(?:[.,]\d+)?$/
const TUPLE = /^\d{1,3}(?:\.\d{1,3}){2,11}$/
const TIME = /^[+-]?(?:\d+:)?\d+:\d+(?:[.,]\d+)?(?:[aApP][mM])?$/
const DATE =
  /^\d{1,4}[-/](?:\d{1,2}|[A-Za-z]{3,9})[-/]\d{1,4}(?:\/\d{1,2}:\d{1,2}(?::\d{1,2}(?:[.,]\d+)?)?(?:[+-]\d{1,2}:\d{1,2}|[zZ])?)?$/
const URL = /^[A-Za-z][A-Za-z0-9+.-]*:\S*$/

/// Words that decide what runs next. Every one of them is an ordinary word
/// bound to a function, and a script may rebind any of them; see the head of
/// `rebol.grammar`.
const CONTROL = new Set([
  "all",
  "also",
  "any",
  "attempt",
  "break",
  "case",
  "catch",
  "continue",
  "either",
  "else",
  "exit",
  "for",
  "forall",
  "foreach",
  "forever",
  "forskip",
  "halt",
  "if",
  "loop",
  "map-each",
  "quit",
  "remove-each",
  "repeat",
  "return",
  "switch",
  "throw",
  "try",
  "unless",
  "until",
  "while"
])

/// The declaration words that take a spec block and a body block. The
/// grammar reads the spec, so that the arguments are definitions.
const FUNCTION = new Set(["closure", "func", "funct", "function", "has"])

/// The loops whose first argument is a word, or a block of words, that the
/// loop sets on each pass. `forall` and `forskip` are left out, because
/// their word names a series that already exists.
const LOOP = new Set(["for", "foreach", "map-each", "remove-each", "repeat"])

/// Words that make a thing rather than do one, which is what a reader is
/// scanning a file for when they want to know what is in it.
const DECLARATION = new Set([
  "action",
  "closure",
  "construct",
  "context",
  "declare",
  "does",
  "func",
  "funct",
  "function",
  "has",
  "make",
  "module",
  "native",
  "object",
  "op",
  "routine"
])

/// The values that have a spelling but no syntax of their own.
const CONSTANT = new Set([
  "cr",
  "escape",
  "false",
  "lf",
  "newline",
  "no",
  "none",
  "null",
  "off",
  "on",
  "space",
  "tab",
  "true",
  "yes"
])

/// The words the interpreter starts with bound to something. A word missing
/// from this list is not thereby a variable, and a word in it is not thereby
/// a function; both are guesses, and the guess is worth making because a
/// reader scanning a script is making the same one.
const STANDARD = new Set([
  "abs",
  "absolute",
  "add",
  "ajoin",
  "alter",
  "append",
  "apply",
  "arccosine",
  "arcsine",
  "arctangent",
  "array",
  "as",
  "as-byte",
  "as-float",
  "as-integer",
  "as-logic",
  "ask",
  "at",
  "back",
  "bind",
  "bitset",
  "browse",
  "change",
  "charset",
  "checksum",
  "clear",
  "close",
  "collect",
  "compose",
  "compress",
  "confirm",
  "copy",
  "cosine",
  "debase",
  "decompress",
  "dehex",
  "delete",
  "detab",
  "difference",
  "divide",
  "do",
  "dump",
  "enbase",
  "entab",
  "exclude",
  "exists?",
  "exp",
  "extract",
  "find",
  "first",
  "form",
  "free",
  "get",
  "head",
  "help",
  "in",
  "index?",
  "input",
  "insert",
  "intersect",
  "join",
  "last",
  "length?",
  "list-dir",
  "load",
  "log-10",
  "log-2",
  "log-e",
  "lowercase",
  "max",
  "maximum",
  "min",
  "minimum",
  "mold",
  "multiply",
  "negate",
  "next",
  "not",
  "now",
  "open",
  "parse",
  "pick",
  "poke",
  "power",
  "prin",
  "print",
  "probe",
  "protect",
  "query",
  "random",
  "read",
  "reduce",
  "rejoin",
  "remainder",
  "remove",
  "repend",
  "replace",
  "reverse",
  "round",
  "save",
  "second",
  "select",
  "set",
  "shift",
  "sine",
  "skip",
  "sort",
  "split",
  "square-root",
  "subtract",
  "swap",
  "tail",
  "take",
  "tangent",
  "third",
  "to",
  "trim",
  "union",
  "unique",
  "unprotect",
  "unset",
  "uppercase",
  "use",
  "wait",
  "write"
])

/// Every function a Red console starts with, read from Red's source by
/// `scripts/red-words.mjs`. In Red, these colour as builtins as well.
const RED_STANDARD = new Set(redFunctions.map(f => f.name.toLowerCase()))

/// The words spelled like operators. Rebol's `op!` values are words whose
/// first argument sits to their left, and they are spelled out of the
/// punctuation nobody else wanted.
const OPERATOR = new Set([
  "!=",
  "!==",
  "%",
  "&",
  "*",
  "**",
  "+",
  "-",
  "->",
  "//",
  "/",
  "<",
  "<-",
  "<=",
  "<>",
  "<|",
  "=",
  "=?",
  "==",
  ">",
  ">=",
  ">>",
  ">>>",
  "and",
  "and~",
  "or",
  "or~",
  "xor",
  "xor~",
  "|",
  "|>"
])

/// Red's preprocessor, which runs over the loaded block before anything is
/// evaluated. Every one of these is spelled like an issue and none of them
/// is one, so Rebol reads the same spellings as issues and is right to.
const DIRECTIVE = new Set([
  "#build-date",
  "#call",
  "#case",
  "#custom",
  "#default",
  "#define",
  "#do",
  "#either",
  "#enum",
  "#export",
  "#get",
  "#get-definition",
  "#if",
  "#import",
  "#in",
  "#include",
  "#inline",
  "#inject",
  "#local",
  "#macro",
  "#process",
  "#reset",
  "#script",
  "#switch",
  "#syscall",
  "#system",
  "#system-global",
  "#trace",
  "#typecheck",
  "#u16",
  "#user-code",
  "#verbose"
])

/// What a run of characters turned out to be. Order is the whole of the
/// logic: a form that could be read as two things is listed under the one
/// Rebol's scanner picks.
function classify(run: string, red: boolean): number {
  const length = run.length
  const first = run.charCodeAt(0)

  // A trailing colon is the one suffix that survives everything, because
  // `a:` cannot be anything but an assignment. `a:b` has no trailing colon
  // and is a url, which is the rule that catches every reader out once.
  if (length > 1 && run.charCodeAt(length - 1) == Ch.Colon) {
    const body = run.slice(0, -1)
    if (body.indexOf(":") < 0) return body.indexOf("/") < 0 ? SetWord : SetPath
  }

  if (first == Ch.Colon && length > 1) {
    return run.indexOf("/") < 0 ? GetWord : GetPath
  }

  if (first == Ch.Apostrophe && length > 1) {
    return run.indexOf("/") < 0 ? LitWord : LitPath
  }

  if (first == Ch.Percent && length > 1) return FileValue
  if (first == Ch.At && length > 1) return Ref

  if (first == Ch.Hash && length > 1) {
    return red && DIRECTIVE.has(run.toLowerCase()) ? Directive : Issue
  }

  // Numbers, dates and times before anything that reads letters, because
  // `1-Jan-2020` is spelled out of the characters a word is spelled out of.
  if (INTEGER.test(run)) return Integer
  // An integer written in a base other than ten puts the base in front of
  // the hash, so this is not one of the forms the hash above catches.
  if (BASED.test(run)) return Integer
  if (DATE.test(run)) return DateValue
  if (TIME.test(run)) return Time
  if (TUPLE.test(run)) return Tuple
  if (PAIR.test(run)) return Pair
  if (MONEY.test(run)) return Money
  if (NOT_A_NUMBER.test(run)) return Decimal
  if (DECIMAL.test(run)) return Decimal
  if (red && HEX.test(run)) return Integer

  // A url before an email, because a url is allowed to hold one: the whole
  // of `pop://user:pass@host.dom/` is one value, and so is the `@` in a
  // path that names a person rather than a mailbox.
  if (run.indexOf(":") > 0 && URL.test(run)) return Url
  if (run.indexOf("@") > 0) return Email

  if (first == Ch.Slash) return length > 1 ? Refinement : Operator

  const lower = run.toLowerCase()
  if (OPERATOR.has(lower)) return Operator
  if (isArrowWord(run)) return Operator

  // `integer!` and `empty?` are ordinary words, and the two suffixes are a
  // convention the whole language keeps: a word ending in `!` names a type,
  // and one ending in `?` asks a question and answers with a logic value.
  if (length > 1 && run.charCodeAt(length - 1) == Ch.Bang) return Datatype
  if (length > 1 && run.charCodeAt(length - 1) == 63 /* ? */) return QueryWord

  if (run.indexOf("/") > 0) return Path

  if (CONSTANT.has(lower)) return Constant
  if (LOOP.has(lower)) return LoopWord
  if (CONTROL.has(lower)) return ControlWord
  if (FUNCTION.has(lower)) return FuncWord
  if (DECLARATION.has(lower)) return DeclWord
  if (STANDARD.has(lower)) return StandardWord
  if (red && RED_STANDARD.has(lower)) return StandardWord

  return Word
}

function isArrowWord(run: string) {
  for (let i = 0; i < run.length; i++) if (!isArrowChar(run.charCodeAt(i))) return false
  return run.length > 0
}

/// Every value in the language, read as one token each.
export const values = new ExternalTokenizer((input, stack) => {
  const first = input.next
  if (first == Ch.EOF || isSpace(first)) return

  // The brackets are the grammar's, and the two of them are the only
  // structure Rebol has.
  if (
    first == Ch.BracketOpen ||
    first == Ch.BracketClose ||
    first == Ch.ParenOpen ||
    first == Ch.ParenClose ||
    first == Ch.BraceClose
  ) {
    return
  }

  if (first == Ch.Semicolon) return lineComment(input)
  if (first == Ch.Quote) return quoted(input, Str)
  if (first == Ch.BraceOpen) return braced(input, Str)

  if (first == Ch.Hash) {
    const after = input.peek(1)
    // A shebang is an issue that the shell got to first, and only on the
    // line where a shell would look. Elsewhere `#!date!` is the issue it
    // looks like, and reading it as a comment eats the rest of the line.
    if (after == Ch.Bang && input.pos == 0) return lineComment(input)
    if (after == Ch.Quote) return character(input)
    if (after == Ch.BraceOpen) {
      input.advance(2)
      return binaryBody(input)
    }
    if (after == Ch.ParenOpen) {
      input.advance(2)
      return input.acceptToken(MapStart)
    }
    if (after == Ch.BracketOpen) {
      input.advance(2)
      return input.acceptToken(ConstructStart)
    }
  }

  // A `<` opens a tag unless what follows it makes a word out of it. Rebol
  // decides this the same way and for the same reason, which is why
  // `if a <b [...]` is a syntax error in a language with no syntax.
  if (first == Ch.AngleOpen) {
    const after = input.peek(1)
    if (!isArrowChar(after) && !isRunEnd(after)) return tag(input)
  }

  let run = ""
  while (!isRunEnd(input.next)) {
    run += String.fromCharCode(input.next)
    input.advance()
  }
  if (!run) return

  // Three forms end in a delimiter, so the run stops one character short of
  // what it is: `%"a file"`, and a binary in any of its four bases.
  if (input.next == Ch.BraceOpen && run.charCodeAt(run.length - 1) == Ch.Hash) {
    input.advance()
    return binaryBody(input)
  }
  if (input.next == Ch.Quote && run == "%") return quoted(input, FileValue)

  return input.acceptToken(classify(run, stack.dialectEnabled(Dialect_red)))
})

function lineComment(input: any) {
  while (input.next != Ch.EOF && input.next != Ch.Newline) input.advance()
  return input.acceptToken(Comment)
}

/// `"..."`, which Rebol will not let cross a line. An unterminated one is
/// accepted to the end of the line anyway, so that one missing quote costs
/// the reader one line instead of the rest of the file.
function quoted(input: any, term: number) {
  input.advance()
  for (;;) {
    if (input.next == Ch.EOF || input.next == Ch.Newline) return input.acceptToken(term)
    if (input.next == Ch.Caret) {
      input.advance()
      if (input.next != Ch.EOF) input.advance()
      continue
    }
    if (input.next == Ch.Quote) {
      input.advance()
      return input.acceptToken(term)
    }
    input.advance()
  }
}

/// `{...}`, which is how a string that holds a line break is written. The
/// braces count, so a string may hold as many as it closes, and `^{` is the
/// one that does not count.
function braced(input: any, term: number) {
  let depth = 0
  for (;;) {
    if (input.next == Ch.EOF) return input.acceptToken(term)
    if (input.next == Ch.Caret) {
      input.advance()
      if (input.next != Ch.EOF) input.advance()
      continue
    }
    if (input.next == Ch.BraceOpen) depth++
    else if (input.next == Ch.BraceClose && --depth == 0) {
      input.advance()
      return input.acceptToken(term)
    }
    input.advance()
  }
}

/// `#"a"`, and the escapes that make one character out of several: `^/` is
/// a newline, `^(1234)` a codepoint, `^^` a caret.
function character(input: any) {
  input.advance(2)
  for (;;) {
    if (input.next == Ch.EOF || input.next == Ch.Newline) return input.acceptToken(Char)
    if (input.next == Ch.Caret) {
      input.advance()
      if (input.next != Ch.EOF) input.advance()
      continue
    }
    if (input.next == Ch.Quote) {
      input.advance()
      return input.acceptToken(Char)
    }
    input.advance()
  }
}

/// What follows the brace of `#{`, `2#{`, `16#{` or `64#{`. The bases differ
/// in what they allow and not in where they stop.
function binaryBody(input: any) {
  for (;;) {
    if (input.next == Ch.EOF) return input.acceptToken(Binary)
    if (input.next == Ch.BraceClose) {
      input.advance()
      return input.acceptToken(Binary)
    }
    input.advance()
  }
}

/// `<a href="x">`, which is one value and not markup. A quote inside it
/// hides the `>` that would otherwise end it, which is the only reason this
/// is not a scan for the next `>`.
function tag(input: any) {
  input.advance()
  for (;;) {
    if (input.next == Ch.EOF || input.next == Ch.Newline) return input.acceptToken(Tag)
    if (input.next == Ch.Quote || input.next == Ch.Apostrophe) {
      const quote = input.next
      input.advance()
      while (input.next != Ch.EOF && input.next != Ch.Newline && input.next != quote) {
        input.advance()
      }
      if (input.next == quote) input.advance()
      continue
    }
    if (input.next == Ch.AngleClose) {
      input.advance()
      return input.acceptToken(Tag)
    }
    input.advance()
  }
}
