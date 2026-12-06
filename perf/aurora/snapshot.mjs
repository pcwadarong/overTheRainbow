// 버전끼리 "같은 순간"을 찍는다.
//
// 사용법 (perf/aurora 에서):
//   node snapshot.mjs v4=/tmp/otr-perf/v4/dist v5=../../dist [--at 8,24]
//
// 시계(Date·performance.now·rAF)는 Playwright clock으로, CSS 애니메이션은 currentTime으로,
// Math.random은 고정 시드로 묶는다. 그래서 두 버전의 차이는 렌더링 방식 차이만 남는다.
// 마우스는 움직이지 않는다 (가만히 둔 화면 비교).

import { mkdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

import { chromium } from 'playwright-core';

const CHROME =
  process.env.CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const args = process.argv.slice(2);
const targets = [];
let atSec = [8, 24];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--at') atSec = args[++i].split(',').map(Number);
  else {
    const [label, dir] = args[i].split('=');
    targets.push({ label, dir: resolve(dir) });
  }
}

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.otf': 'font/otf',
};

const serve = (root) =>
  new Promise((ok) => {
    const server = createServer(async (req, res) => {
      let file = join(
        root,
        decodeURIComponent(new URL(req.url, 'http://x').pathname),
      );
      try {
        if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
        const body = await readFile(file);
        res.writeHead(200, {
          'content-type': MIME[extname(file)] ?? 'application/octet-stream',
        });
        res.end(body);
      } catch {
        res.writeHead(404).end();
      }
    });
    server.listen(0, () => ok(server));
  });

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
  const server = await serve(dir);
  const url = `http://localhost:${server.address().port}/`;
  for (const sec of atSec) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await context.route('**/*', (r) =>
      r.request().url().startsWith(url) ? r.continue() : r.abort(),
    );
    await context.addInitScript(SEEDED_RANDOM);
    const page = await context.newPage();
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(0);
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
    await context.close();
  }
  server.close();
}

await browser.close();
