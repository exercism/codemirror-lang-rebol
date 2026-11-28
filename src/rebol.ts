import {
  LRLanguage,
  LanguageSupport,
  delimitedIndent,
  foldInside,
  foldNodeProp,
  indentNodeProp
} from "@codemirror/language"
import {styleTags, tags as t} from "@lezer/highlight"
import {parser} from "./parser.js"
import {completionSource, snippets} from "./complete.js"

/// Rebol, in the sense of every interpreter that reads this syntax:
/// Rebol 2, Rebol 3 and the forks that continue it. `redLanguage` is the
/// other dialect.
export const rebolLanguage = LRLanguage.define({
  name: "rebol",
  parser: parser.configure({
    props: [
      styleTags({
        "( )": t.paren,
        "[ ]": t.squareBracket,
        Binary: t.string,
        Char: t.character,
        Comment: t.lineComment,
        // `true`, `false` and `none` are words the interpreter starts with
        // bound to values, and so are `tab` and `newline`. Nothing about
        // their spelling says so, which is why they are here and not in the
        // grammar.
        Constant: t.bool,
        ConstructStart: t.squareBracket,
        ControlWord: t.controlKeyword,
        // A word ending in `!` names a type by a convention the whole
        // language keeps, including the parts of it nobody has written yet.
        Datatype: t.typeName,
        Date: t.literal,
        Decimal: t.float,
        DeclWord: t.definitionKeyword,
        // Red's preprocessor, which rewrites the block before anything runs.
        // Rebol reads the same spellings as issues, and is right to.
        Directive: t.meta,
        Email: t.link,
        File: t.special(t.string),
        FuncWord: t.definitionKeyword,
        GetPath: t.special(t.variableName),
        // `:word` is what the word holds without calling it, which is the
        // one way to pass a function around rather than run it.
        GetWord: t.special(t.variableName),
        Integer: t.integer,
        Issue: t.labelName,
        LitPath: t.atom,
        // `'word` is the word itself rather than what it stands for.
        LitWord: t.atom,
        LoopWord: t.controlKeyword,
        // The words a spec or a loop sets are definitions, whichever list
        // their spelling puts them in. `!` keeps the inner token's colour
        // from showing through.
        "LoopVar! Param!": t.definition(t.variableName),
        MapStart: t.paren,
        Money: t.literal,
        Operator: t.operator,
        Pair: t.literal,
        Path: t.variableName,
        // A word ending in `?` asks a question and answers with a logic
        // value, by the same convention `!` follows.
        QueryWord: t.function(t.variableName),
        Ref: t.link,
        // `/only` and the `b` of `a/b` are the same character doing the same
        // work, which is picking a branch out of something.
        Refinement: t.propertyName,
        SetPath: t.definition(t.variableName),
        SetWord: t.definition(t.variableName),
        StandardWord: t.standard(t.variableName),
        String: t.string,
        // A tag is a value and not markup. Rebol reads `<html>` a century
        // before anything renders it.
        Tag: t.tagName,
        Time: t.literal,
        Tuple: t.literal,
        Url: t.url,
        Word: t.variableName
      }),
      foldNodeProp.add({
        Block: foldInside,
        Body: foldInside,
        LoopVars: foldInside,
        ParamList: foldInside,
        Construct: foldInside,
        Map: foldInside,
        Paren: foldInside
      }),
      indentNodeProp.add({
        Block: delimitedIndent({closing: "]"}),
        Body: delimitedIndent({closing: "]"}),
        LoopVars: delimitedIndent({closing: "]"}),
        ParamList: delimitedIndent({closing: "]"}),
        Construct: delimitedIndent({closing: "]"}),
        Map: delimitedIndent({closing: ")"}),
        Paren: delimitedIndent({closing: ")"})
      })
    ]
  }),
  languageData: {
    closeBrackets: {brackets: ["(", "[", "{", '"']},
    commentTokens: {line: ";"}
  }
})

/// Red, which is a second language with the same lexer and a preprocessor
/// of its own. Red/System, the dialect a `.reds` file is written in, is the
/// same syntax again with other words in it, so it reads here too.
export const redLanguage = rebolLanguage.configure({dialect: "red"}, "red")

/// Rebol support, with the names set in the file offered as completions.
export function rebol(): LanguageSupport {
  return new LanguageSupport(rebolLanguage, rebolLanguage.data.of({autocomplete: completionSource(false)}))
}

/// Red support. Completion offers the names in scope, the functions and
/// datatypes Red starts with, the refinements after a `/`, snippets, and
/// the words of `parse` and `collect` inside their blocks.
export function red(): LanguageSupport {
  return new LanguageSupport(redLanguage, redLanguage.data.of({autocomplete: completionSource(true)}))
}

export {completionSource, snippets}
export {parser}
