import { parseArgs } from 'node:util';
import { truncate, wrap, type Align } from './index';

export const HELP = `Usage: termwrap [options] [file]

Wrap text to a width without breaking colors. Reads the file, or stdin.

Options:
  -w, --width <n>          Line width (default: terminal width, or 80)
  -i, --indent <n|text>    Indent every line
  -f, --first-indent <n|text>
                           Indent for the first line of each paragraph (hanging indent)
  -a, --align <mode>       left | center | right | justify (default: left)
  -k, --keep-spaces        Keep runs of spaces and leading spaces
      --no-hard            Don't break words longer than the line
  -t, --truncate           Cut each line to the width with an ellipsis instead of wrapping
  -e, --ellipsis <text>    Ellipsis for --truncate (default: …)
  -h, --help               Show this help
  -v, --version            Show the version

Examples:
  cat README.md | termwrap -w 60
  termwrap -w 72 -f "- " -i 2 notes.txt
  git log --oneline --color=always | termwrap -t
`;

export interface RunResult {
  stdout: string;
  stderr: string;
  code: number;
}

export interface CliOptions {
  file: string | undefined;
  width: number | undefined;
  indent: number | string | undefined;
  firstIndent: number | string | undefined;
  align: Align | undefined;
  trim: boolean;
  hard: boolean;
  truncate: boolean;
  ellipsis: string | undefined;
}

const ALIGNS = ['left', 'center', 'right', 'justify'];
const asIndent = (v: string | undefined) => (v === undefined ? undefined : /^\d+$/.test(v) ? Number(v) : v);

// Options that take a value. Values may start with a dash (e.g. `-f "- "` for bullet lists),
// which node:util parseArgs rejects, so they are joined to their flag first (`-f "- "` becomes `--first-indent=- `).
const VALUE_FLAGS: Record<string, string> = {
  '-w': 'width', '--width': 'width',
  '-i': 'indent', '--indent': 'indent',
  '-f': 'first-indent', '--first-indent': 'first-indent',
  '-a': 'align', '--align': 'align',
  '-e': 'ellipsis', '--ellipsis': 'ellipsis',
};

function joinValues(argv: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--') {
      out.push(...argv.slice(i));
      break;
    }
    const long = VALUE_FLAGS[arg];
    if (long && i + 1 < argv.length) out.push(`--${long}=${argv[++i]}`);
    else out.push(arg);
  }
  return out;
}

/** Parse arguments. Returns the parsed options, or a result to print and exit with. */
export function parse(argv: string[], version: string): CliOptions | { exit: RunResult } {
  let parsed;
  try {
    parsed = parseArgs({
      args: joinValues(argv),
      allowPositionals: true,
      options: {
        width: { type: 'string', short: 'w' },
        indent: { type: 'string', short: 'i' },
        'first-indent': { type: 'string', short: 'f' },
        align: { type: 'string', short: 'a' },
        'keep-spaces': { type: 'boolean', short: 'k' },
        'no-hard': { type: 'boolean' },
        truncate: { type: 'boolean', short: 't' },
        ellipsis: { type: 'string', short: 'e' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (e) {
    return { exit: { stdout: '', stderr: `termwrap: ${(e as Error).message}\n\n${HELP}`, code: 2 } };
  }
  const v = parsed.values;
  if (v.help) return { exit: { stdout: HELP, stderr: '', code: 0 } };
  if (v.version) return { exit: { stdout: `${version}\n`, stderr: '', code: 0 } };

  let width: number | undefined;
  if (v.width !== undefined) {
    width = Number(v.width);
    if (!Number.isInteger(width) || width < 1) {
      return { exit: { stdout: '', stderr: `termwrap: --width must be a whole number of at least 1, got '${v.width}'\n`, code: 2 } };
    }
  }
  if (v.align !== undefined && !ALIGNS.includes(v.align)) {
    return { exit: { stdout: '', stderr: `termwrap: --align must be one of ${ALIGNS.join(', ')}, got '${v.align}'\n`, code: 2 } };
  }
  if (parsed.positionals.length > 1) {
    return { exit: { stdout: '', stderr: 'termwrap: give at most one file\n', code: 2 } };
  }
  return {
    file: parsed.positionals[0],
    width,
    indent: asIndent(v.indent),
    firstIndent: asIndent(v['first-indent']),
    align: v.align as Align | undefined,
    trim: !v['keep-spaces'],
    hard: !v['no-hard'],
    truncate: !!v.truncate,
    ellipsis: v.ellipsis,
  };
}

/** Transform input text according to parsed options. */
export function transform(input: string, opts: CliOptions): string {
  const text = input.replace(/\r?\n$/, ''); // the trailing newline is added back on output
  if (opts.truncate) {
    const width = opts.width ?? (process.stdout.columns || 80);
    return truncate(text, width, opts.ellipsis === undefined ? {} : { ellipsis: opts.ellipsis }) + '\n';
  }
  return (
    wrap(text, {
      ...(opts.width === undefined ? {} : { width: opts.width }),
      ...(opts.indent === undefined ? {} : { indent: opts.indent }),
      ...(opts.firstIndent === undefined ? {} : { firstIndent: opts.firstIndent }),
      ...(opts.align === undefined ? {} : { align: opts.align }),
      trim: opts.trim,
      hard: opts.hard,
    }) + '\n'
  );
}
