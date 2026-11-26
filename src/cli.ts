import { readFileSync } from 'node:fs';
import { parse, transform } from './cli-run';

function version(): string {
  try {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  } catch {
    return 'unknown';
  }
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

const opts = parse(process.argv.slice(2), version());
if ('exit' in opts) {
  process.stdout.write(opts.exit.stdout);
  process.stderr.write(opts.exit.stderr);
  process.exit(opts.exit.code);
}

try {
  if (!opts.file && process.stdin.isTTY) {
    process.stderr.write('termwrap: no input. Pipe text in or give a file. Run termwrap --help for usage.\n');
    process.exit(2);
  }
  const input = opts.file ? readFileSync(opts.file, 'utf8') : await readStdin();
  process.stdout.write(transform(input, opts));
} catch (e) {
  process.stderr.write(`termwrap: ${(e as Error).message}\n`);
  process.exit(1);
}
