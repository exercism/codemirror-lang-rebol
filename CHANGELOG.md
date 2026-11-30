## 1.0.2

The word being typed is no longer offered as a name it declares itself.

## 1.0.1

The README is restructured. This release is the first published from GitHub Actions, with npm provenance.

## 1.0.0

This is Exercism's first release of the package, published as
`@exercism/codemirror-lang-red`. It adds `Function` and `Loop` nodes for
functions and loops, highlighting for Red's builtins, and completion through
`red()`.

## 0.1.0 (2026-08-10)

First release. A Lezer grammar for Rebol and Red, with highlighting, folding
and indentation.

The whole of the language is in `src/tokens.ts`, because the whole of the
language is the lexer. A value's datatype is written into its spelling and
nowhere else, and no two of those spellings can be told apart from the left, so
a run is read to the next delimiter and classified afterwards. The regular
expressions that classify it were checked against Oldes' Sublime syntax for
each language, which is what GitHub colours these two with, and against
Pygments' `rebol.py`. Where those two disagreed, the corpus settled it.

Three decisions the grammar cannot make are settled there too: whether a `<`
opens a tag or spells a word, where a braced string that holds braces ends, and
whether `#!` is a shebang or the issue `#!date!` looks like.

Red is the same grammar under a dialect flag, which recognises its preprocessor
and its hex integers. Red/System needs nothing further; a `.reds` file is the
same syntax with other words in it.

Measured against 969 files of real code: Red's compiler and runtime, Rebol 3 as
Oldes maintains it, and Rebol 2's mezzanine. 99.90% of them parse with no error
node, and the one that does not is missing a bracket upstream. What that figure
is worth is in the README, along with the one that matters more, which is that
100.00% of the non-whitespace characters come back coloured across twelve
colours.
