/**
 * 开发环境的接口进程管家。
 * - 共享包用 tsc 持续编译
 * - 接口用 nest --watch，改 apps/api 里的代码会自动重启
 * - 如果只改了 packages/shared，这里发现编译结果变了，也会重启接口
 */
const { spawn } = require('child_process');
const fs = require('fs');

const sharedOutput = 'packages/shared/dist/index.js';

let apiChild = null;
let sharedChild = null;
let stopping = false;
let restarting = false;

function spawnGroup(command, args) {
  return spawn(command, args, {
    stdio: 'inherit',
    detached: true,
  });
}

function killGroup(child) {
  if (!child || child.pid == null) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch (error) {
    try {
      child.kill('SIGTERM');
    } catch (killError) {
      // 进程已经退出时忽略
    }
  }
}

function sharedMtime() {
  try {
    return fs.statSync(sharedOutput).mtimeMs;
  } catch (error) {
    return 0;
  }
}

function startSharedWatch() {
  sharedChild = spawnGroup('node_modules/.bin/tsc', [
    '-p',
    'packages/shared/tsconfig.json',
    '--watch',
    '--preserveWatchOutput',
  ]);
  sharedChild.on('error', (error) => {
    console.error('[dev] 共享包监听启动失败', error);
    process.exit(1);
  });
  sharedChild.on('exit', (code) => {
    if (stopping) return;
    console.error(`[dev] 共享包编译退出了（代码 ${code}）`);
    process.exit(code || 1);
  });
}

function startApi() {
  const proc = spawnGroup('npm', ['run', 'dev', '--workspace=@trace/api']);
  apiChild = proc;
  proc.on('error', (error) => {
    console.error('[dev] 接口启动失败', error);
    process.exit(1);
  });
  proc.on('exit', (code) => {
    if (proc !== apiChild) return;
    if (stopping || restarting) return;
    console.log(`[dev] 接口进程退出了（代码 ${code}）`);
    process.exit(code || 1);
  });
}

function waitForSharedBuild() {
  const started = Date.now();
  const timer = setInterval(() => {
    if (fs.existsSync(sharedOutput)) {
      clearInterval(timer);
      startApi();
      watchSharedUpdates();
      return;
    }
    if (Date.now() - started > 90000) {
      clearInterval(timer);
      console.error('[dev] 共享包编译超过 90 秒还没完成。');
      process.exit(1);
    }
  }, 300);
}

function watchSharedUpdates() {
  // 等第一次编译稳定，避免刚启动就因为时间戳变化重启一次
  setTimeout(() => {
    let last = sharedMtime();
    setInterval(() => {
      if (restarting || stopping) return;
      const now = sharedMtime();
      if (!now || now === last) return;
      last = now;
      console.log('[dev] 共享包有更新，正在重启接口...');
      restartApi(() => {
        last = sharedMtime();
      });
    }, 1000);
  }, 5000);
}

function restartApi(done) {
  if (restarting) return;
  restarting = true;
  const old = apiChild;
  if (!old) {
    restarting = false;
    startApi();
    if (done) done();
    return;
  }
  killGroup(old);
  const begin = () => {
    if (!restarting) return;
    restarting = false;
    startApi();
    if (done) done();
  };
  const fallback = setTimeout(begin, 5000);
  old.once('exit', () => {
    clearTimeout(fallback);
    setTimeout(begin, 400);
  });
}

function shutdown() {
  if (stopping) return;
  stopping = true;
  console.log('[dev] 正在停止接口...');
  killGroup(apiChild);
  killGroup(sharedChild);
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

startSharedWatch();
waitForSharedBuild();
