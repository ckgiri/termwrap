# Changelog

All notable changes to this package are documented here. This project follows [Semantic Versioning](https://semver.org/).

## 1.3.0 - Unreleased

Documentation only. No code or behavior changes.

- Rewrote the README: plain wording, a full API reference with options tables, and examples that are checked against the build.
- Package metadata: author, funding link, homepage, repository and issue tracker in `package.json`, and the copyright holder in `LICENSE`.

## 1.1.1 - 2026-11-24

No code changes. Republished 1.1.0 under a new version.

## 1.1.0 - 2026-11-24

New features. Fully backward compatible: 1.0 options produce the same output.

- `firstIndent` option for hanging indents and bullets (`{ firstIndent: '• ', indent: 2 }`).
- `align` option: `'left'`, `'center'`, `'right'` or `'justify'`. Lines never get trailing spaces.
- `trim: false` keeps runs of spaces and leading spaces.
- OSC 8 terminal hyperlinks stay clickable across line breaks (closed at line end, re-opened on the next line).
- `truncate(text, width, { ellipsis, position })` cuts text at the end, start or middle, keeping colors and links intact.
- `columns(cells, { width, widths, gap })` lays text out side by side, padded by visible width.
- `termwrap` command-line tool: wrap or truncate files and piped text (`-w`, `-i`, `-f`, `-a`, `-k`, `--no-hard`, `-t`, `-e`).

## 1.0.0 - 2026-11-24

First release.

- `termwrap(text, width | options)` (also `wrap`) wraps at word boundaries.
- ANSI colors and styles continue across line breaks and never leak.
- Correct widths for emoji, CJK and combining characters.
- Options: `width` (defaults to the terminal width or 80), `indent` (spaces or a prefix string), `hard`.
- Keeps line breaks and blank lines; collapses runs of spaces; expands tabs.
- `stringWidth` and `stripAnsi` helpers.
- ESM + CommonJS, zero dependencies.
