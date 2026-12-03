#!/usr/bin/env node
'use strict';

/**
 * insideFrames dev console.
 *
 * Runs the backend, frontend and Python worker as child processes and shows
 * them in one terminal table. Keys stop/restart each service without leaving
 * the console.
 *
 *   S = stop selected   R = restart selected   A = restart all
 *   L = logs            O = open URL           Q = quit (stops everything)
 */

const { spawn, spawnSync } = require('child_process');
const net = require('net');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const IS_WIN = process.platform === 'win32';
const COLOR = !process.env.NO_COLOR;

const A = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
};

function paint(code, text) {
  return COLOR ? code + text + A.reset : text;
}

const ANSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)/g;

function stripAnsi(text) {
  return String(text).replace(ANSI_RE, '');
}

function visibleLen(text) {
  return stripAnsi(text).length;
}

/** Pad/truncate plain text to an exact visible width. */
function fit(text, width) {
  if (width <= 0) return '';
  const s = String(text).replace(/\t/g, '    ');
  const len = visibleLen(s);
  if (len <= width) return s + ' '.repeat(width - len);
  if (width <= 3) return s.slice(0, width);
  return s.slice(0, width - 3) + '...';
}

function padBetween(left, right, width) {
  const gap = Math.max(1, width - visibleLen(left) - visibleLen(right));
  return left + ' '.repeat(gap) + right;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function fmtUptime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function detectPython() {
  for (const cmd of ['python', 'py -3']) {
    const result = spawnSync(`${cmd} --version`, {
      shell: true,
      windowsHide: true,
      encoding: 'utf8',
    });
    if (result.status === 0) return cmd;
  }
  return 'python';
}

const PYTHON = detectPython();

const services = [
  {
    id: 'backend',
    name: 'Backend',
    port: 5000,
    cwd: 'backend',
    command: 'npm run dev',
    url: 'http://localhost:5000',
  },
  {
    id: 'frontend',
    name: 'Frontend',
    port: 3000,
    cwd: 'frontend',
    command: 'npm start',
    url: 'http://localhost:3000',
  },
  {
    id: 'worker',
    name: 'Worker',
    port: null,
    cwd: 'worker',
    command: `${PYTHON} main.py`,
    url: null,
  },
].map((svc) => ({
  ...svc,
  child: null,
  pid: null,
  status: 'stopped',
  startedAt: 0,
  exitCode: null,
  spawnError: null,
  logs: [],
  lastLine: '',
  logScroll: 0,
  portOpen: false,
  gen: 0,
  stopPromise: null,
  restarting: false,
}));

const MAX_LOGS = 1000;
let selected = 0;
let view = 'table';
let mongoUp = false;
let tickTimer = null;
let quitting = false;
let inputBuf = '';
let escTimer = null;

// ---------------------------------------------------------------------------
// Process control
// ---------------------------------------------------------------------------

function log(svc, text) {
  svc.logs.push(text);
  if (svc.logs.length > MAX_LOGS) svc.logs.splice(0, svc.logs.length - MAX_LOGS);
  const trimmed = text.trim();
  if (trimmed) svc.lastLine = trimmed;
}

function envFor(svc) {
  const env = { ...process.env, FORCE_COLOR: '1' };
  if (svc.id === 'frontend') {
    env.BROWSER = 'none';
    env.CI = 'false';
  }
  if (svc.id === 'worker') {
    env.PYTHONUNBUFFERED = '1';
    env.PYTHONIOENCODING = 'utf-8';
  }
  return env;
}

function killTree(pid) {
  if (!pid) return;
  if (IS_WIN) {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
  } else {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        /* already gone */
      }
    }
  }
}

function start(svc) {
  if (svc.child) return;

  svc.status = 'starting';
  svc.startedAt = Date.now();
  svc.exitCode = null;
  svc.spawnError = null;
  svc.portOpen = false;
  svc.lastLine = '';
  const gen = ++svc.gen;

  log(svc, `$ ${svc.command}`);

  let child;
  try {
    child = spawn(svc.command, {
      cwd: path.join(ROOT, svc.cwd),
      shell: true,
      windowsHide: true,
      env: envFor(svc),
    });
  } catch (err) {
    svc.status = 'failed';
    svc.spawnError = err.message;
    log(svc, `[spawn error] ${err.message}`);
    return;
  }

  svc.child = child;
  svc.pid = child.pid;

  const onData = (chunk) => {
    if (gen !== svc.gen) return;
    const text = stripAnsi(chunk.toString('utf8'));
    for (const line of text.split(/\r\n|\n|\r/)) {
      const clean = line.replace(/\s+$/, '');
      if (clean) log(svc, clean);
    }
    if (svc.status === 'starting') {
      if (svc.port && svc.portOpen) svc.status = 'running';
      else if (!svc.port && /worker|ready|polling|listening/i.test(svc.lastLine)) {
        svc.status = 'running';
      }
    }
  };

  child.stdout.on('data', onData);
  child.stderr.on('data', onData);

  child.on('error', (err) => {
    if (gen !== svc.gen) return;
    svc.status = 'failed';
    svc.spawnError = err.message;
    log(svc, `[error] ${err.message}`);
  });

  child.on('exit', (code, signal) => {
    if (gen !== svc.gen) return;
    svc.child = null;
    svc.pid = null;
    svc.status = svc.status === 'stopping' ? 'stopped' : code === 0 ? 'stopped' : 'failed';
    svc.exitCode = code;
    const detail = [code != null ? `code ${code}` : null, signal ? `signal ${signal}` : null]
      .filter(Boolean)
      .join(', ');
    log(svc, `[process exited${detail ? ` (${detail})` : ''}]`);
  });
}

function stop(svc) {
  if (svc.stopPromise) return svc.stopPromise;

  const child = svc.child;
  if (!child) {
    svc.status = 'stopped';
    svc.pid = null;
    return Promise.resolve();
  }

  svc.status = 'stopping';
  log(svc, '[stopping]');
  const pid = child.pid;

  svc.stopPromise = new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      svc.stopPromise = null;
      resolve();
    };

    const timer = setTimeout(() => {
      svc.child = null;
      svc.pid = null;
      svc.status = 'stopped';
      finish();
    }, 5000);

    child.once('exit', () => {
      clearTimeout(timer);
      setTimeout(finish, 100);
    });

    killTree(pid);
  });

  return svc.stopPromise;
}

async function restart(svc) {
  if (svc.restarting) return;
  svc.restarting = true;
  try {
    await stop(svc);
    await delay(200);
    start(svc);
  } finally {
    svc.restarting = false;
  }
}

async function restartAll() {
  for (const svc of services) {
    await restart(svc);
  }
}

function openUrl(svc) {
  const url = svc.url || 'http://localhost:3000';
  if (IS_WIN) {
    spawn('cmd', ['/c', 'start', '""', url], {
      windowsHide: true,
      stdio: 'ignore',
      detached: true,
    }).unref();
  } else {
    const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
    spawn(opener, [url], { stdio: 'ignore', detached: true }).unref();
  }
}

function probe(port) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: '127.0.0.1', port });
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      resolve(value);
    };
    sock.setTimeout(400);
    sock.once('connect', () => finish(true));
    sock.once('timeout', () => finish(false));
    sock.once('error', () => finish(false));
  });
}

async function tick() {
  if (quitting) return;

  const checks = services.map(async (svc) => {
    if (!svc.child) {
      svc.portOpen = false;
      return;
    }
    if (svc.port) {
      const open = await probe(svc.port);
      svc.portOpen = open;
      if (open && svc.status === 'starting') svc.status = 'running';
    } else if (svc.status === 'starting' && Date.now() - svc.startedAt > 1500) {
      svc.status = 'running';
    }
  });
  checks.push(
    probe(27017).then((up) => {
      mongoUp = up;
    })
  );

  await Promise.allSettled(checks);
  draw();
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

const STATUS_LABEL = {
  running: ['running', A.green],
  starting: ['starting', A.yellow],
  stopping: ['stopping', A.yellow],
  stopped: ['stopped', A.gray],
  failed: ['failed', A.red],
};

function statusCell(svc) {
  const [label, color] = STATUS_LABEL[svc.status] || STATUS_LABEL.stopped;
  return paint(color, fit(`● ${label}`, 11));
}

function uptime(svc) {
  if (!svc.child) return '-';
  return fmtUptime(Date.now() - svc.startedAt);
}

function placeholder(svc) {
  if (svc.status === 'failed') return svc.spawnError || 'failed to start (see logs)';
  if (svc.status === 'starting') return 'waiting for output...';
  if (svc.status === 'stopping') return 'stopping...';
  if (svc.status === 'stopped') return 'not running';
  return '';
}

function tableRow(svc, index, width) {
  const isSelected = index === selected;
  const marker = isSelected ? paint(A.cyan, '>') : ' ';
  const name = fit(svc.name, 10);
  const nameCell = isSelected ? paint(A.bold + A.cyan, name) : name;
  const port = fit(svc.port ? String(svc.port) : '-', 5);
  const pid = fit(svc.pid ? String(svc.pid) : '-', 7);
  const lastWidth = Math.max(1, width - 50);
  const last = fit(svc.lastLine || placeholder(svc), lastWidth);
  return (
    marker +
    ' ' +
    nameCell +
    ' ' +
    statusCell(svc) +
    ' ' +
    port +
    ' ' +
    pid +
    ' ' +
    fit(uptime(svc), 9) +
    ' ' +
    last
  );
}

function renderTable(width, height) {
  const out = [];

  const left = paint(A.bold, ' insideFrames') + paint(A.gray, '  dev console');
  const right =
    'MongoDB :27017 ' + paint(mongoUp ? A.green : A.red, mongoUp ? '● up' : '● down');
  out.push(padBetween(left, right, width));
  out.push(paint(A.gray, '─'.repeat(width)));

  out.push(
    paint(
      A.gray,
      '  ' +
        fit('SERVICE', 10) +
        ' ' +
        fit('STATUS', 11) +
        ' ' +
        fit('PORT', 5) +
        ' ' +
        fit('PID', 7) +
        ' ' +
        fit('UPTIME', 9) +
        ' LAST OUTPUT'
    )
  );

  services.forEach((svc, index) => out.push(tableRow(svc, index, width)));

  out.push(paint(A.gray, '─'.repeat(width)));

  const current = services[selected];
  const currentUrl = current.url || 'python main.py';
  const portNote = current.port && current.portOpen ? paint(A.green, '  port open') : '';
  out.push(
    ' Selected: ' +
      paint(A.bold, current.name) +
      paint(A.gray, '  ' + currentUrl) +
      portNote
  );
  out.push(
    '  ' +
      paint(A.cyan, '[S]') +
      ' stop   ' +
      paint(A.cyan, '[R]') +
      ' restart   ' +
      paint(A.cyan, '[A]') +
      ' restart all   ' +
      paint(A.cyan, '[L]') +
      ' logs   ' +
      paint(A.cyan, '[O]') +
      ' open   ' +
      paint(A.cyan, '[Q]') +
      ' quit'
  );

  while (out.length < height - 1) out.push('');
  out.push(
    paint(A.gray, ' ↑/↓ or 1-3 select a service · S stop · R restart · A restart all · L logs')
  );

  return out.slice(0, height);
}

function renderLogs(width, height) {
  const svc = services[selected];
  const out = [];

  out.push(paint(A.bold, ` Logs — ${svc.name}`) + paint(A.gray, `  (${svc.logs.length} lines)`));
  out.push(paint(A.gray, '─'.repeat(width)));

  const viewport = Math.max(1, height - 5);
  const total = svc.logs.length;
  const maxScroll = Math.max(0, total - viewport);
  if (svc.logScroll > maxScroll) svc.logScroll = maxScroll;

  const start = Math.max(0, total - viewport - svc.logScroll);
  const slice = svc.logs.slice(start, start + viewport);
  for (let i = 0; i < viewport; i += 1) {
    out.push(fit(slice[i] || '', width));
  }

  out.push(paint(A.gray, '─'.repeat(width)));
  const paused = svc.logScroll > 0 ? paint(A.yellow, '  [paused]') : '';
  out.push(
    paint(A.gray, fit(' ↑/↓ scroll · PgUp/PgDn page · G latest · T top · Esc back', width)) + paused
  );

  while (out.length < height) out.push('');
  return out.slice(0, height);
}

function draw() {
  if (!process.stdout.isTTY || quitting) return;
  const width = Math.max(72, (process.stdout.columns || 100) - 1);
  const height = Math.max(16, process.stdout.rows || 30);
  const lines = view === 'logs' ? renderLogs(width, height) : renderTable(width, height);
  process.stdout.write('\x1b[H' + lines.map((line) => line + '\x1b[K').join('\r\n') + '\x1b[J');
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

function logScrollBy(svc, delta, height) {
  const viewport = Math.max(1, height - 5);
  const maxScroll = Math.max(0, svc.logs.length - viewport);
  svc.logScroll = Math.min(maxScroll, Math.max(0, svc.logScroll + delta));
}

function onKey(key) {
  const height = Math.max(16, process.stdout.rows || 30);

  if (view === 'logs') {
    const svc = services[selected];
    if (key === 'esc' || key === 'q') view = 'table';
    else if (key === 'up' || key === 'k') logScrollBy(svc, 1, height);
    else if (key === 'down' || key === 'j') logScrollBy(svc, -1, height);
    else if (key === 'pgup') logScrollBy(svc, height - 7, height);
    else if (key === 'pgdn') logScrollBy(svc, -(height - 7), height);
    else if (key === 'g') svc.logScroll = 0;
    else if (key === 't') svc.logScroll = Math.max(0, svc.logs.length - Math.max(1, height - 5));
    draw();
    return;
  }

  if (key === 'up' || key === 'k') {
    selected = (selected + services.length - 1) % services.length;
  } else if (key === 'down' || key === 'j') {
    selected = (selected + 1) % services.length;
  } else if (key >= '1' && key <= '3') {
    selected = Math.min(services.length - 1, Number(key) - 1);
  } else if (key === 's') {
    stop(services[selected]).then(draw);
  } else if (key === 'r') {
    restart(services[selected]);
  } else if (key === 'a') {
    restartAll();
  } else if (key === 'l' || key === 'enter') {
    view = 'logs';
    services[selected].logScroll = 0;
  } else if (key === 'o') {
    openUrl(services[selected]);
  } else if (key === 'q') {
    quit();
    return;
  }

  draw();
}

function handleChunk(chunk) {
  inputBuf += chunk;
  if (escTimer) {
    clearTimeout(escTimer);
    escTimer = null;
  }

  while (inputBuf.length > 0) {
    if (inputBuf === '\x1b') {
      escTimer = setTimeout(() => {
        if (inputBuf === '\x1b') {
          inputBuf = '';
          onKey('esc');
        }
        escTimer = null;
      }, 60);
      return;
    }
    if (inputBuf.startsWith('\x1b[A')) {
      inputBuf = inputBuf.slice(3);
      onKey('up');
      continue;
    }
    if (inputBuf.startsWith('\x1b[B')) {
      inputBuf = inputBuf.slice(3);
      onKey('down');
      continue;
    }
    if (inputBuf.startsWith('\x1b[5~')) {
      inputBuf = inputBuf.slice(4);
      onKey('pgup');
      continue;
    }
    if (inputBuf.startsWith('\x1b[6~')) {
      inputBuf = inputBuf.slice(4);
      onKey('pgdn');
      continue;
    }
    if (inputBuf.startsWith('\x1b[')) {
      const match = inputBuf.match(/^\x1b\[[0-9;]*[A-Za-z~]/);
      if (match) {
        inputBuf = inputBuf.slice(match[0].length);
        continue;
      }
    }

    const ch = inputBuf[0];
    inputBuf = inputBuf.slice(1);

    if (ch === '\x03') {
      quit();
      return;
    }
    if (ch === '\x1b') {
      onKey('esc');
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      onKey('enter');
      continue;
    }
    if (ch >= ' ') onKey(ch.toLowerCase());
  }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function cleanupTerminal() {
  try {
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
  } catch {
    /* ignore */
  }
  process.stdout.write(A.reset + '\x1b[?25h\x1b[2J\x1b[H');
}

async function quit() {
  if (quitting) return;
  quitting = true;

  clearInterval(tickTimer);
  process.stdout.write('\x1b[?25h');
  process.stdout.write('\x1b[2J\x1b[H' + 'Stopping all services...\r\n');

  await Promise.all(services.map(stop));

  cleanupTerminal();
  process.stdout.write('All services stopped.\r\n');
  process.exit(0);
}

function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error('The dev console needs an interactive terminal. Run start-all.bat from a terminal.');
    process.exit(1);
  }

  process.stdout.write('\x1b[2J\x1b[H\x1b[?25l');
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', handleChunk);

  process.stdout.on('resize', draw);
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
  process.on('exit', () => {
    try {
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
    } catch {
      /* ignore */
    }
    try {
      process.stdout.write(A.reset + '\x1b[?25h');
    } catch {
      /* ignore */
    }
    for (const svc of services) {
      if (svc.pid) killTree(svc.pid);
    }
  });

  for (const svc of services) start(svc);
  tickTimer = setInterval(tick, 1000);
  tick();
  draw();
}

if (require.main === module) {
  main();
}

module.exports = { services, renderTable, renderLogs, start, stop, restart };
