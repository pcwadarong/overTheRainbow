// 오로라 배경 버전별 렌더링 비용 측정.
//
// 사용법 (perf/aurora 에서):
//   npm install
//   node measure.mjs v1=/tmp/otr-perf/v1/dist v5=../../dist [--runs 3] [--out results/xxx.json]
//
// 실제 Chrome 창을 띄워 잰다. 헤드리스는 디스플레이 vsync를 기다리지 않아서
// GPU가 밀려도 rAF가 60fps로 찍히고, SVG 필터 비용이 숫자에 드러나지 않는다.
// 측정 중에는 창을 가리지 말 것(가려진 창은 macOS가 렌더링을 줄인다).
//
// 버전마다 두 가지를 잰다.
//   1. 부드러움: 가만히 둠 / 마우스 이동 구간의 rAF 간격 (runs 회, 중앙값)
//   2. 비용: 마우스 이동 구간을 Chrome trace로 떠서 스레드별 점유율 (1회)
// 외부 네트워크(Firebase)는 전부 막는다. 편지 데이터가 버전마다 달라지면 비교가 깨지기 때문.

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { chromium } from 'playwright-core';

import { parseTarget, serveDist, watchMissing } from './shared.mjs';

const CHROME =
  process.env.CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const WINDOW = { width: 1728, height: 1117 };
const WARMUP_MS = 2500;
const IDLE_MS = 6000;
const MOVE_MS = 8000;
const TRACE_MS = 5000;
const POINTER_INTERVAL_MS = 8;
// 60Hz 한 프레임 예산. 이걸 넘기면 60Hz 화면에서도 한 프레임 이상 밀린 것.
const BUDGET_60 = 1000 / 60;
// rAF 타임스탬프는 정상 프레임에서도 16.6~16.8ms 사이로 흔들린다. 이 흔들림을
// 끊김으로 세지 않으려고 1ms 여유를 둔다. 그래서 실제 경계는 17.7ms, 34.3ms다.
const JITTER_MS = 1;

const args = process.argv.slice(2);
const targets = [];
let runs = 3;
let out = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--runs') runs = Number(args[++i]);
  else if (args[i] === '--out') out = args[++i];
  else {
    targets.push(parseTarget(args[i]));
  }
}
if (!targets.length) {
  console.error(
    'usage: node measure.mjs <label>=<distDir> ... [--runs N] [--out file]',
  );
  process.exit(1);
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const quantile = (sorted, q) =>
  sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
    : 0;
const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

const metricMap = async (cdp) => {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
};

const moveLissajous = async (page, viewport, durationMs) => {
  const start = Date.now();
  while (Date.now() - start < durationMs) {
    const t = (Date.now() - start) / 1000;
    const x = viewport.width * (0.5 + 0.42 * Math.sin(t * 1.7));
    const y = viewport.height * (0.5 + 0.4 * Math.sin(t * 2.3 + 0.6));
    await page.mouse.move(x, y);
    await page.waitForTimeout(POINTER_INTERVAL_MS);
  }
};

const openPage = async (browser, url) => {
  const context = await browser.newContext({ viewport: null });
  await context.route('**/*', (route) =>
    route.request().url().startsWith(url) ? route.continue() : route.abort(),
  );
  const page = await context.newPage();
  const missing = watchMissing(page, url);
  await page.goto(url, { waitUntil: 'load' });
  // rAF 루프는 페이지당 한 번만 건다. 구간마다 배열만 비운다.
  await page.evaluate(() => {
    window.__frames = [];
    const tick = (t) => {
      window.__frames.push(t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.waitForTimeout(WARMUP_MS);
  if (missing.length) {
    console.warn(
      `불러오지 못한 리소스가 있어요 (${url}):\n  ${missing.join('\n  ')}`,
    );
  }
  const viewport = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    dpr: devicePixelRatio,
  }));
  return { context, page, viewport };
};

const smoothnessRun = async (browser, url) => {
  const { context, page, viewport } = await openPage(browser, url);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');

  const phase = async (drive) => {
    await page.evaluate(() => {
      window.__frames = [];
    });
    const before = await metricMap(cdp);
    const t0 = Date.now();
    await drive();
    const wallMs = Date.now() - t0;
    const after = await metricMap(cdp);
    const frames = await page.evaluate(() => window.__frames);
    const iv = [];
    for (let i = 1; i < frames.length; i++) iv.push(frames[i] - frames[i - 1]);
    const sorted = [...iv].sort((a, b) => a - b);
    const ms = (k) => ((after[k] ?? 0) - (before[k] ?? 0)) * 1000;
    return {
      fps: round((iv.length / wallMs) * 1000),
      frameP50: round(quantile(sorted, 0.5)),
      frameP95: round(quantile(sorted, 0.95)),
      frameP99: round(quantile(sorted, 0.99)),
      frameMax: round(sorted.at(-1) ?? 0),
      over16Pct: round(
        (iv.filter((x) => x > BUDGET_60 + JITTER_MS).length /
          Math.max(1, iv.length)) *
          100,
      ),
      over33Pct: round(
        (iv.filter((x) => x > BUDGET_60 * 2 + JITTER_MS).length /
          Math.max(1, iv.length)) *
          100,
      ),
      mainBusyPct: round((ms('TaskDuration') / wallMs) * 100),
      scriptMsPerSec: round(ms('ScriptDuration') / (wallMs / 1000)),
    };
  };

  const idle = await phase(() => page.waitForTimeout(IDLE_MS));
  const move = await phase(() => moveLissajous(page, viewport, MOVE_MS));
  await context.close();
  return { viewport, phases: { idle, move } };
};

// 각 스레드에서 top-level 태스크가 차지한 시간 비율.
const THREADS = {
  gpuMain: ['GPU Process', 'CrGpuMain'],
  vizCompositor: ['GPU Process', 'VizCompositorThread'],
  rendererMain: ['Renderer', 'CrRendererMain'],
  rendererCompositor: ['Renderer', 'Compositor'],
};

const costRun = async (browser, url) => {
  const { context, page, viewport } = await openPage(browser, url);
  const tracePath = join(tmpdir(), `aurora-trace-${Date.now()}.json`);
  const traceStart = Date.now();
  await browser.startTracing(page, {
    path: tracePath,
    categories: ['toplevel', 'cc', 'benchmark'],
  });
  await moveLissajous(page, viewport, TRACE_MS);
  await browser.stopTracing();
  const traceWallMs = Date.now() - traceStart;
  await context.close();

  const events = JSON.parse(await readFile(tracePath, 'utf8')).traceEvents;
  if (process.env.KEEP_TRACE) console.log(`trace kept: ${tracePath}`);
  else await rm(tracePath);
  const pname = {};
  const tname = {};
  for (const e of events) {
    if (e.ph !== 'M') continue;
    if (e.name === 'process_name') pname[e.pid] = e.args.name;
    if (e.name === 'thread_name') tname[`${e.pid}:${e.tid}`] = e.args.name;
  }
  // 점유율 구간은 trace 타임스탬프에서 양 끝 0.1%를 잘라낸 범위다. 최소~최대를 그대로
  // 쓰면 동떨어진 타임스탬프 하나에 구간이 부풀어 모든 점유율이 쪼그라든다. 실제로 잰
  // 시간(traceWallMs)은 trace 시작·종료 지연까지 들어가서 쓰지 않는다.
  // 분자도 같은 구간에 맞춰, 각 태스크에서 구간과 겹치는 시간만 센다.
  const stamps = events
    .filter((e) => e.ts)
    .map((e) => e.ts)
    .sort((a, b) => a - b);
  const windowStart = stamps[Math.floor(stamps.length * 0.001)];
  const windowEnd = stamps[Math.floor(stamps.length * 0.999)];
  const spanMs = (windowEnd - windowStart) / 1000;

  const busy = {};
  const frameStates = {};
  for (const e of events) {
    if (e.ph === 'X' && e.name === 'ThreadControllerImpl::RunTask') {
      const overlapUs =
        Math.min(e.ts + e.dur, windowEnd) - Math.max(e.ts, windowStart);
      if (overlapUs > 0) {
        // 같은 이름의 렌더러 프로세스가 여럿이어도 합쳐지지 않게 pid까지 키에 넣는다.
        const key = `${e.pid}:${e.tid}`;
        busy[key] ??= {
          process: pname[e.pid],
          thread: tname[`${e.pid}:${e.tid}`],
          ms: 0,
        };
        busy[key].ms += overlapUs / 1000;
      }
    }
    if (e.name === 'PipelineReporter' && e.ph === 'b') {
      const state =
        (e.args.frame_reporter ?? e.args.chrome_frame_reporter)?.state ??
        'unknown';
      frameStates[state] = (frameStates[state] ?? 0) + 1;
    }
  }
  const threads = {};
  for (const [k, [p, t]] of Object.entries(THREADS)) {
    // 렌더러 프로세스가 여럿일 수 있어 가장 바쁜 쪽(=측정 페이지)을 고른다.
    const vals = Object.values(busy)
      .filter((b) => b.process === p && b.thread === t)
      .map((b) => b.ms);
    threads[k] = round(((vals.length ? Math.max(...vals) : 0) / spanMs) * 100);
  }
  const total = Object.values(frameStates).reduce((a, b) => a + b, 0);
  const dropped = frameStates.STATE_DROPPED ?? 0;
  return {
    traceWallMs,
    traceSpanMs: round(spanMs),
    threadBusyPct: threads,
    frames: {
      total,
      dropped,
      droppedPct: round((dropped / Math.max(1, total)) * 100),
      states: frameStates,
    },
  };
};

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: false,
  args: [
    `--window-size=${WINDOW.width},${WINDOW.height}`,
    '--window-position=0,0',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ],
});

const outPath = resolve(
  out ?? `results/${new Date().toISOString().slice(0, 10)}.json`,
);
await mkdir(dirname(outPath), { recursive: true });

const result = {
  measuredAt: new Date().toISOString(),
  conditions: {
    browser: `Chrome ${browser.version()} headed`,
    window: `${WINDOW.width}x${WINDOW.height}`,
    warmupMs: WARMUP_MS,
    idleMs: IDLE_MS,
    moveMs: MOVE_MS,
    traceMs: TRACE_MS,
    pointerIntervalMs: POINTER_INTERVAL_MS,
    runs,
    network: 'localhost only (Firebase blocked, letters empty)',
  },
  versions: {},
};

for (const { label, dir } of targets) {
  const { server, url } = await serveDist(dir);
  const samples = [];
  for (let r = 0; r < runs; r++) {
    const s = await smoothnessRun(browser, url);
    result.conditions.viewport ??= `${s.viewport.width}x${s.viewport.height}@${s.viewport.dpr}x`;
    samples.push(s.phases);
    console.log(
      `${label} run${r + 1} idle ${s.phases.idle.fps}fps / move ${s.phases.move.fps}fps p95 ${s.phases.move.frameP95}ms`,
    );
  }
  const smooth = {};
  for (const ph of ['idle', 'move']) {
    smooth[ph] = {};
    for (const k of Object.keys(samples[0][ph]))
      smooth[ph][k] = median(samples.map((s) => s[ph][k]));
  }
  const cost = await costRun(browser, url);
  console.log(
    `${label} cost`,
    JSON.stringify(cost.threadBusyPct),
    `dropped ${cost.frames.droppedPct}%`,
  );
  result.versions[label] = { smoothness: { median: smooth, samples }, cost };
  server.close();
}

await browser.close();
await writeFile(outPath, `${JSON.stringify(result, null, 2)}\n`);

console.log(
  `\n${result.conditions.browser}, viewport ${result.conditions.viewport}\n`,
);
console.log(
  '| ver | idle fps | move fps | move p95 | move >17.7ms | move >34.3ms | main busy | GPU main | Viz | dropped |',
);
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const [label, v] of Object.entries(result.versions)) {
  const { idle, move } = v.smoothness.median;
  const t = v.cost.threadBusyPct;
  console.log(
    `| ${label} | ${idle.fps} | ${move.fps} | ${move.frameP95}ms | ${move.over16Pct}% | ${move.over33Pct}% | ${move.mainBusyPct}% | ${t.gpuMain}% | ${t.vizCompositor}% | ${v.cost.frames.droppedPct}% |`,
  );
}
console.log(`\nsaved ${outPath}`);
