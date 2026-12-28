import fs from 'node:fs';
import path from 'node:path';

const ROOTS = ['src', 'server', 'tests', 'scripts'];
const EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.jsx']);

const RULES = [
  {
    id: 'no-eval',
    regex: /\beval\s*\(/,
    message: 'Avoid eval() for security.',
  },
  {
    id: 'no-new-function',
    regex: /\bnew\s+Function\s*\(/,
    message: 'Avoid new Function() for security.',
  },
  {
    id: 'no-hardcoded-gemini-key',
    regex: /AIza[0-9A-Za-z_-]{30,}/,
    message: 'Potential hardcoded Google API key detected.',
  },
  {
    id: 'no-hardcoded-figma-token',
    regex: /\bfigd_[0-9A-Za-z_-]{20,}/,
    message: 'Potential hardcoded Figma token detected.',
    allowFile: (p) => p.includes('tests/'),
  },
  {
    id: 'no-zero-bind-default',
    regex: /next start[^\n]*0\.0\.0\.0/,
    message: 'Default start command must bind to 127.0.0.1, not 0.0.0.0.',
  },
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (EXTS.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

const files = ROOTS.flatMap((r) => walk(r));
if (fs.existsSync('server.ts')) files.push('server.ts');

const findings = [];
for (const file of files) {
  const norm = file.replace(/\\/g, '/');
  if (norm === 'scripts/lint.mjs') continue;
  const content = fs.readFileSync(file, 'utf8');
  for (const rule of RULES) {
    if (rule.allowFile && rule.allowFile(norm)) continue;
    if (rule.regex.test(content)) {
      findings.push(`${norm}: [${rule.id}] ${rule.message}`);
    }
  }
}

if (findings.length > 0) {
  console.error('Lint failed:\n' + findings.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}

console.log(`Lint passed (${files.length} files checked).`);
