/**
 * Finds the calls to the studio CLI (`cli/studio.ts`) inside a shell command, so the guard checks what is actually
 * run and not what is merely mentioned. A grep, a `cat`, a commit message or a heredoc written to a file may contain
 * "studio.ts --as x" without calling anything.
 *
 * What counts as a call (everything else is ignored):
 *  - `node|tsx|bun|deno|npx ... studio.ts ...` and `npm|pnpm|yarn ... studio ...`, also behind `env`, `timeout 30`,
 *    `FOO=1`, `&`, `;`, `&&`, `|`, `$( )` and subshells;
 *  - indirect runners (`bash -c`, `pwsh -Command`, `Start-Process`, `xargs`, `python`, ...) and inline code
 *    (`node -e`) whose text mentions studio.ts: these cannot be parsed reliably, so any mention counts, as before;
 *  - the body of a heredoc that is fed to a shell or interpreter (a heredoc fed to `cat`, `tee`, `git`, ... is data).
 * This is a guardrail against mix-ups, not a sandbox: an agent determined to hide a call can still do it.
 */
export interface StudioCall {
  /** The segment as written. */
  text: string;
  /** Agent ids after `--as`. */
  claimed: string[];
}

interface Segment { raw: string; words: string[] }

const DATA_COMMANDS = new Set(['cat', 'tee', 'git', 'echo', 'printf', 'grep', 'rg', 'head', 'tail', 'sed', 'awk', 'less', 'type']);
const FEEDS_A_SHELL = /\|\s*(?:\S*[\\/])?(?:bash|sh|zsh|dash|node|python3?|pwsh|powershell|cmd)(?:\.exe)?\b/i;
const WRAPPERS = new Set(['env', 'nohup', 'time', 'exec', 'command', 'call', 'builtin', 'timeout', 'sudo', 'nice']);
const RUNNERS = new Set(['node', 'nodejs', 'tsx', 'bun', 'deno', 'npx']);
const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn']);
const INDIRECT = new Set(['bash', 'sh', 'zsh', 'dash', 'pwsh', 'powershell', 'cmd', 'start-process', 'start', 'invoke-expression', 'iex', 'invoke-command', 'icm', 'eval', 'source', '.', 'xargs', 'python', 'python3', 'py', 'ruby', 'perl', 'php', 'wsl']);
const INLINE_FLAG = /^(?:-e|-p|-c|--eval|--print|-command|-encodedcommand)$/i;
const MENTIONS_CLI = /\bstudio\.ts\b/;
const AS_FLAG = /--as(?:\s+|=)["']?([\w-]+)/g;

const base = (word: string): string => (word.split(/[\\/]/).pop() ?? word).toLowerCase().replace(/\.(?:exe|cmd|bat|ps1)$/, '');

/** Drops heredoc bodies that are plain data (fed to cat, tee, git, ...); keeps the ones a shell would execute. */
function withoutDataHeredocs(command: string): string {
  const lines = command.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    out.push(line);
    const marker = /<<-?\s*(['"]?)([\w-]+)\1/.exec(line);
    if (!marker || line.includes('<<<')) continue;
    let end = i + 1;
    while (end < lines.length && lines[end]!.trim() !== marker[2]) end++;
    const first = base(line.trim().split(/\s+/)[0] ?? '');
    const isData = DATA_COMMANDS.has(first) && !FEEDS_A_SHELL.test(line);
    if (isData) { i = Math.min(end, lines.length - 1); if (end < lines.length) out.push(lines[end]!); } // skip the body, keep the terminator
  }
  return out.join('\n');
}

/** Splits a command into segments at ; & | newlines and parentheses outside quotes. Command substitutions add their own segments. */
function split(command: string): Segment[] {
  const segments: Segment[] = [];
  let words: string[] = [];
  let word = '';
  let hasWord = false;
  let start = 0;
  let quote: '"' | "'" | null = null;
  const endWord = () => { if (hasWord) words.push(word); word = ''; hasWord = false; };
  const endSegment = (at: number) => {
    endWord();
    if (words.length) segments.push({ raw: command.slice(start, at).trim(), words });
    words = [];
    start = at + 1;
  };
  const substitution = (from: number, open: string, close: string): number => {
    let depth = 1, j = from;
    for (; j < command.length && depth > 0; j++) { if (command[j] === open && open !== close) depth++; else if (command[j] === close) depth--; }
    segments.push(...split(command.slice(from, j - 1)));
    return j;
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i]!;
    if (quote === "'") { if (c === "'") quote = null; else word += c; continue; }
    if (quote === '"') {
      if (c === '"') quote = null;
      else if (c === '\\' && command[i + 1] === '"') { word += '"'; i++; }
      else if (c === '$' && command[i + 1] === '(') { i = substitution(i + 2, '(', ')') - 1; }
      else if (c === '`') { i = substitution(i + 1, '`', '`') - 1; }
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; hasWord = true; continue; }
    if (c === '$' && command[i + 1] === '(') { i = substitution(i + 2, '(', ')') - 1; continue; }
    if (c === '`') { i = substitution(i + 1, '`', '`') - 1; continue; }
    if (';&|\n(){}'.includes(c)) { endSegment(i); continue; }
    if (/\s/.test(c)) { endWord(); continue; }
    word += c;
    hasWord = true;
  }
  endSegment(command.length);
  return segments;
}

const claimsIn = (words: string[]): string[] => {
  const out: string[] = [];
  words.forEach((w, i) => {
    if (w === '--as' && words[i + 1]) out.push(words[i + 1]!);
    else if (w.startsWith('--as=')) out.push(w.slice(5));
  });
  return out;
};

export function studioCalls(command: string): StudioCall[] {
  const calls: StudioCall[] = [];
  for (const { raw, words } of split(withoutDataHeredocs(command))) {
    let i = 0;
    while (i < words.length) {
      const w = words[i]!;
      if (/^\w+=/.test(w)) { i++; continue; }
      if (WRAPPERS.has(base(w))) {
        i++;
        if (base(w) === 'timeout') { while (i < words.length && /^(?:-|\d)/.test(words[i]!)) i++; }
        continue;
      }
      break;
    }
    const name = base(words[i] ?? '');
    const args = words.slice(i + 1);
    if (RUNNERS.has(name)) {
      if (args.some((a) => base(a) === 'studio.ts')) calls.push({ text: raw, claimed: claimsIn(args) });
      else if (args.some((a) => INLINE_FLAG.test(a)) && MENTIONS_CLI.test(raw)) calls.push({ text: raw, claimed: [...raw.matchAll(AS_FLAG)].map((m) => m[1]!) });
    } else if (PACKAGE_MANAGERS.has(name)) {
      if (args.includes('studio')) calls.push({ text: raw, claimed: claimsIn(args) });
    } else if (INDIRECT.has(name) && MENTIONS_CLI.test(raw)) {
      calls.push({ text: raw, claimed: [...raw.matchAll(AS_FLAG)].map((m) => m[1]!) });
    }
  }
  return calls;
}
