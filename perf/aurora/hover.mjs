// 마우스를 올렸을 때 레이어가 얼마나 움직이고, 멈춘 뒤 돌아오는지 숫자로 본다.
//
// 사용법 (perf/aurora 에서):
//   node hover.mjs v5=/tmp/otr-perf/v5/dist v51=/tmp/otr-perf/v51/dist --layer 1
//   (--layer 는 생략 가능, 기본 1)
//
// 마우스 시나리오 (1440x900, 정규화 좌표 -1..1):
//   hold   (0.3, 0.2)로 천천히 옮기고 2.5초 둠
//   shake  좌우 ±0.25로 12번 빠르게 흔듦 (약 0.5초)
//   stop1  흔든 자리에서 멈추고 0~1초
//   stop4  멈추고 1~4초
// 프레임마다 레이어 인라인 transform, 캔버스의 --aurora-global-skew-*, feDisplacementMap
// scale, feTurbulence baseFrequency를 기록해 구간별 범위를 낸다. 레이어는 평소에도
// 파형으로 움직이므로 rot은 "평소 흐름 진폭"과 비교해서 읽는다 (README 참고).

import { chromium } from 'playwright-core';

import { parseTarget, serveDist, watchMissing } from './shared.mjs';

const CHROME =
  process.env.CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const args = process.argv.slice(2);
const targets = [];
let layerIndex = 1;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--layer') layerIndex = Number(args[++i]);
  else targets.push(parseTarget(args[i]));
}

const W = 1440;
const H = 900;
const px = (x) => ((x + 1) / 2) * W;
const py = (y) => ((y + 1) / 2) * H;

const SAMPLER = (index) => {
  window.__phase = 'load';
  window.__samples = [];
  const num = (s, re) => {
    const m = s.match(re);
    return m ? m.slice(1).map(Number) : null;
  };
  const tick = () => {
    const el = document.querySelectorAll('[class*=layerWrap]')[index];
    const canvas = document.querySelector('[class*=canvas]');
    if (el) {
      const tf = el.style.transform;
      const [tx, ty] = num(tf, /translate3d\(([-\d.]+)px, ([-\d.]+)px/) ?? [];
      const [rot] = num(tf, /rotate\(([-\d.]+)deg\)/) ?? [0];
      const [skx, sky] = num(tf, /skew\(([-\d.]+)deg, ([-\d.]+)deg\)/) ?? [
        0, 0,
      ];
      const cs = canvas ? getComputedStyle(canvas) : null;
      const gsx =
        parseFloat(cs?.getPropertyValue('--aurora-global-skew-x')) || 0;
      const gsy =
        parseFloat(cs?.getPropertyValue('--aurora-global-skew-y')) || 0;
      const scale = Number(
        document.querySelector('feDisplacementMap')?.getAttribute('scale'),
      );
      const freq = (
        document.querySelector('feTurbulence')?.getAttribute('baseFrequency') ??
        ''
      )
        .split(/\s+/)
        .map(Number);
      window.__samples.push({
        phase: window.__phase,
        tx,
        ty,
        rot,
        skew: Math.max(
          Math.abs(skx) + Math.abs(gsx),
          Math.abs(sky) + Math.abs(gsy),
        ),
        scale,
        freqX: freq[0],
      });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const summarize = (samples) => {
  const phases = ['hold', 'shake', 'stop1', 'stop4'];
  const r = (v) => Math.round(v * 10) / 10;
  const range = (xs) => `${r(Math.min(...xs))}..${r(Math.max(...xs))}`;
  return Object.fromEntries(
    phases.map((p) => {
      const s = samples.filter((x) => x.phase === p);
      // 레이어를 못 찾으면(리소스 누락, 마크업 변경) 표본이 비어서 범위를 낼 수 없다.
      if (!s.length)
        return [p, { frames: 0, error: '측정 불가: 레이어 표본 없음' }];
      const last = s.at(-1);
      return [
        p,
        {
          frames: s.length,
          tx: range(s.map((x) => x.tx)),
          ty: range(s.map((x) => x.ty)),
          absRotMax: r(Math.max(...s.map((x) => Math.abs(x.rot)))),
          absSkewMax: r(Math.max(...s.map((x) => x.skew))),
          scale: range(s.map((x) => x.scale)),
          freqX: `${Math.min(...s.map((x) => x.freqX))}..${Math.max(...s.map((x) => x.freqX))}`,
          last: {
            tx: r(last.tx),
            rot: r(last.rot),
            skew: r(last.skew),
            scale: last.scale,
          },
        },
      ];
    }),
  );
};

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: false,
});

const out = {};
for (const { label, dir } of targets) {
  const { server, url } = await serveDist(dir);
  const context = await browser.newContext({
    viewport: { width: W, height: H },
  });
  await context.route('**/*', (r) =>
    r.request().url().startsWith(url) ? r.continue() : r.abort(),
  );
  const page = await context.newPage();
  const missing = watchMissing(page, url);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.evaluate(SAMPLER, layerIndex);
  const phase = (p) => page.evaluate((v) => (window.__phase = v), p);

  await phase('hold');
  await page.mouse.move(px(0.3), py(0.2), { steps: 20 });
  await page.waitForTimeout(2500);

  await phase('shake');
  for (let i = 0; i < 12; i++) {
    await page.mouse.move(px(0.3 + (i % 2 ? 0.25 : -0.25)), py(0.2), {
      steps: 2,
    });
    await page.waitForTimeout(16);
  }
  await page.mouse.move(px(0.3), py(0.2), { steps: 2 });

  await phase('stop1');
  await page.waitForTimeout(1000);
  await phase('stop4');
  await page.waitForTimeout(3000);

  // 집계보다 먼저 출력한다. 리소스가 빠지면 표본이 비어서 집계 결과가 의미 없다.
  if (missing.length) {
    console.warn(
      `[${label}] 불러오지 못한 리소스가 있어요:\n  ${missing.join('\n  ')}`,
    );
  }
  out[label] = summarize(await page.evaluate(() => window.__samples));
  await context.close();
  server.close();
}
await browser.close();
console.log(JSON.stringify({ layerIndex, ...out }, null, 2));
