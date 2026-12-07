// 버전끼리 "같은 순간"을 찍는다.
//
// 사용법 (perf/aurora 에서):
//   node snapshot.mjs v4=/tmp/otr-perf/v4/dist v5=../../dist [--at 8,24]
//
// 시계(Date·performance.now·rAF)는 Playwright clock으로, CSS 애니메이션은 currentTime으로,
// Math.random은 고정 시드로 묶는다. 그래서 두 버전의 차이는 렌더링 방식 차이만 남는다.
// 마우스는 움직이지 않는다 (가만히 둔 화면 비교).

import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

import { chromium } from 'playwright-core';

import { parseTarget, serveDist, watchMissing } from './shared.mjs';

const CHROME =
  process.env.CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const args = process.argv.slice(2);
const targets = [];
let atSec = [8, 24];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--at') atSec = args[++i].split(',').map(Number);
  else {
    targets.push(parseTarget(args[i]));
  }
}

const CLOCK_START_MS = 1000;

const SEEDED_RANDOM = () => {
  let s = 20241111;
  Math.random = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
};

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: false,
});
await mkdir(resolve('screenshots'), { recursive: true });

for (const { label, dir } of targets) {
  const { server, url } = await serveDist(dir);
  for (const sec of atSec) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await context.route('**/*', (r) =>
      r.request().url().startsWith(url) ? r.continue() : r.abort(),
    );
    await context.addInitScript(SEEDED_RANDOM);
    const page = await context.newPage();
    const missing = watchMissing(page, url);
    // install 한 시계는 실제 시간으로 흐르기 때문에 pauseAt(0)은 그사이 1ms만 흘러도
    // "과거로 갈 수 없음"으로 실패한다. 넉넉히 앞선 시각에서 멈춘 채로 페이지를 연다.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(CLOCK_START_MS);
    await page.goto(url, { waitUntil: 'load' });
    // 멈춘 시계를 sec초만큼 프레임 단위로 돌린다. 로딩에 걸린 실제 시간은 섞이지 않고,
    // framer-motion처럼 rAF를 한 프레임씩 밟아야 진행되는 애니메이션도 그 시각까지 간다.
    await page.clock.runFor(sec * 1000);
    await page.evaluate((ms) => {
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = ms;
      }
    }, sec * 1000);
    await page.waitForTimeout(400);
    const path = resolve(`screenshots/${label}-t${sec}.jpg`);
    await page.screenshot({ path, type: 'jpeg', quality: 85 });
    console.log(path);
    if (missing.length) {
      console.warn(
        `[${label}] 불러오지 못한 리소스가 있어요:\n  ${missing.join('\n  ')}`,
      );
    }
    await context.close();
  }
  server.close();
}

await browser.close();
