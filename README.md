# @exercism/codemirror-lang-red

## This fork

This is Exercism's fork of
[`@codincod/codemirror-lang-rebol`](https://codeberg.org/reeven/codemirror-lang-rebol)
by CodinCod, released under the MIT license. Exercism uses it in the Red
editor on [exercism.org](https://exercism.org). Our changes live on the
`main` branch, and are published as `@exercism/codemirror-lang-red`.

The fork adds tree nodes for functions and loops:

- `func`, `function`, `has`, `funct` and `closure` make a `Function` node,
  with a `ParamList` for the spec and a `Body`. Each argument and local in
  the spec is a `Param`, which is highlighted as a definition.
- `foreach`, `repeat`, `remove-each`, `map-each` and `for` make a `Loop`
  node, and each word that they set is a `LoopVar`.
- In Red, every function available when a Red console starts is highlighted as a builtin.

It also adds completion, through `red()`:

- The functions, datatypes and constants available when Red starts. The list
  comes from Red's own source, read by `scripts/red-words.mjs`, which copies
  only names and signatures.
- After a `/`, the refinements of the function, for Red's functions and for
  the functions in the file.
- Snippets for `func`, `function`, `does`, `has`, objects, `if`, `unless`,
  `either`, `case`, `switch`, `foreach`, `repeat`, `loop`, `while`, `until`,
  `collect` and `parse`.
- The words set in the file. Inside a function, its arguments, refinements
  and locals are offered too. In a `function`, the set-words in the body are
  locals, as Red makes them, so they are offered inside that function and
  nowhere else.
- The words of `parse` inside its rules, and `keep` inside `collect`.

Nothing is offered inside strings, comments and the other literal values.
`rebol()` offers the words set in the file, without Red's lists.

To update the word list from a checkout of Red:

```bash
npm run words -- ../red
```

## Install

```
npm install @exercism/codemirror-lang-red
```

Exercism's Red editor calls `red()`:

```javascript
import {EditorView, basicSetup} from "codemirror"
import {red} from "@exercism/codemirror-lang-red"

new EditorView({
  parent: document.body,
  doc: `Red []\nprint "Hello, World!"\n`,
  extensions: [basicSetup, red()]
})
```

This package implements [Rebol](http://www.rebol.com/) and
[Red](https://www.red-lang.org/) language support for the
[CodeMirror](https://codemirror.net/) code editor: a
[Lezer](https://lezer.codemirror.net/) grammar, highlighting, folding and
indentation.

Two languages, one lexer. Red is a second implementation of Rebol's syntax with
a preprocessor of its own, and Red/System, which a `.reds` file is written in,
is that syntax again with other words in it. All three read here, and the
dialect decides only whether `#include` is a directive or the issue it is
spelled like.

No grammar for either existed in the Lezer generation, and none in the
CodeMirror 5 modes either. There is no tree-sitter grammar for them. What did
exist, and was worth reading first, is
[Oldes' Sublime syntax for Rebol](https://github.com/Oldes/Sublime-REBOL) and
[the one for Red](https://github.com/Oldes/Sublime-Red), which is what GitHub
itself colours these two languages with, and
[Pygments' `rebol.py`](https://github.com/pygments/pygments/blob/master/pygments/lexers/rebol.py),
which keeps both lexers in one file for the same reason this package does.

Written in part for [CodinCod](https://codincod.com/), a competitive coding
platform, where it colours the editor people solve puzzles in.

This code is released under an
[MIT license](https://codeberg.org/reeven/codemirror-lang-rebol/src/branch/master/LICENSE).

## Usage

```javascript
import {EditorView, basicSetup} from "codemirror"
import {rebol} from "@exercism/codemirror-lang-red"

const view = new EditorView({
  parent: document.body,
  doc: `Rebol [
  title: "Greeting"
  date: 1-Jan-2020
]

greet: func [name [string!] /loud][
  print either loud [uppercase name][name]
]

greet "world"
`,
  extensions: [basicSetup, rebol()]
})
```

`red()` is the same grammar with Red's preprocessor recognised.

## What it reads

Rebol states the whole of its syntax in a sentence. A block is a series of
values, loading a script produces a block, and running the script is evaluating
that block.

Everything difficult follows from it.

**There are no keywords.** `if`, `print` and `func` are words bound in a context
to functions, and a script may rebind any of them. What this package colours as
a control word or a builtin is a claim about what a word will most likely mean,
never about what it is. The tables are in `src/tokens.ts`.

**The datatype of a value is written into its spelling and nowhere else.** `a/b`
is a path, `/b` a refinement, `a:` a set-word, `:a` a get-word, `'a` a lit-word,
`a@b` an email, `a:b` a url, `%a` a file, `<a>` a tag, `1x2` a pair, `1.2.3` a
tuple, `10:30` a time and `1-Jan-2020/10:30+2:00` a date. None of that can be
told apart from the left, because the first character of every one of them is a
character a word may start with. So the run is read to the next delimiter and
asked about afterwards, which is what Rebol's own scanner does.

The slash is the sharp end of it. It ends a token in the scanner and it starts
a path, so `a/b` is one value and `a / b` is three, and the difference is the
space. Reading the whole path as one run is what keeps those apart.

**A `<` opens a tag unless what follows makes a word of it.** `<html>` is a tag
and `<=`, `<>`, `-->` and `<|` are words. Rebol decides this the same way, which
is why `if a <b [...]` is a syntax error in a language that has no syntax.

**A braced string counts its braces.** `{a {b} c}` is one string, and a `^{`
is the brace that does not count. That is how a string holding a line break is
written, and it is why the string scanner cannot be a regular expression.

## What the clean figure is worth

Almost nothing, and it is worth saying so.

Parsed against 3154 files of real code, this grammar leaves no error node in
97.56% of them. That number does not mean what the same number means for a
language with keywords. Rebol has two brackets and no statement, so the only
thing that can fail a parse is a bracket with no partner. A page of English
parses. So does a JSON document.

Most of the work behind that figure was getting the corpus to hold Rebol.
`.red` is Redcode's extension as well, and a Core War warrior is a page of
three-letter opcodes that a bracket-counting parser reads without complaint;
`.r` is R's, and `.red` is also REDUCE's. Those three between them were more
than a third of what the extensions gathered, and the same corpus read 88.51%
with them still in it. That number was about the extensions.

The figure that does mean something is how much of a file comes back carrying a
highlight tag, and on how many distinct colours. Against CodinCod's pool that is
100.00% of the non-whitespace characters for both languages, across twelve
colours for Rebol and eleven for Red, with the busiest of them taking 28.85% and
32.33%. What the generated fallback managed on the same snippets was 21.78% and
23.41%, on two colours.

The corpus holds Red's own compiler and runtime, Rebol 3 as Oldes maintains it,
and Carl Sassenrath's Rebol 2 mezzanine, alongside everything else the search
found. What still fails is mostly a bracket left open upstream, or a file in a
fourth language the extensions collect.

## What it does not read

A block written in a dialect is a block of ordinary values that another function
interprets. `parse [some rules]` and `draw [line 0x0 10x10]` are coloured as
the values they are made of, because a grammar that coloured them as a dialect
would be guessing at a binding it cannot see. This fork makes one exception:
the spec after `func` and the other function words is read as a spec, because
the arguments in it are what completion needs.

`comment [...]` is the same problem wearing a hat. Rebol has no block comment;
`comment` is a function that throws its argument away. This package colours the
block as a block.

## Building and testing

```
npm install   # installs the dependencies and builds the package into dist/
npm run build # regenerates the parser, then rebuilds the package
npm test      # builds the package, then runs the parse specs, the highlighting, the folding and indentation
```

No corpus ships here, because none of that code is ours
to redistribute. [red/red](https://github.com/red/red),
[Oldes/Rebol3](https://github.com/Oldes/Rebol3) and
[rebol/rebol](https://github.com/rebol/rebol) are what these figures were taken
against, and `rebol.org`'s script library is the larger collection of code
people wrote by hand.
