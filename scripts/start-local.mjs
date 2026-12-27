import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const forceDev = args.includes('--dev');
const hasBuild = existsSync(path.join(process.cwd(), '.next', 'BUILD_ID'));
const scriptName = forceDev || !hasBuild ? 'dev' : 'start';
const port = process.env.PORT || '3000';

console.log('');
console.log('  SpecDiff Local Studio');
console.log(`  Platform:      ${process.platform} (${process.arch})`);
console.log(`  Mode:          ${scriptName}`);
console.log(`  URL:           http://localhost:${port}`);
console.log('  Local ports:   ENABLED (localhost / 127.0.0.1 / ::1)');
console.log('');

const env = {
  ...process.env,
  ALLOW_LOCAL_TARGETS: 'true',
  PORT: port,
};

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const child = spawn(npmCmd, ['run', scriptName], {
  stdio: 'inherit',
  env,
  shell: isWin,
});

const forwardSignal = (signal) => {
  if (!child.killed) {
    child.kill(signal);
  }
};

process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
