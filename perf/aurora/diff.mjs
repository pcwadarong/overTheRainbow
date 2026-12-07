// 두 스크린샷의 색 차이를 숫자로 낸다.
//
// 사용법 (perf/aurora 에서):
//   node diff.mjs screenshots/v4-t8.jpg screenshots/v5-t8.jpg
//
// meanDelta: 픽셀당 RGB 차이 평균 (0~255). 사람 눈에 거의 안 보이는 수준은 대략 3 이하.
// over10Pct: 채널 차이가 10을 넘는 픽셀 비율.
// saturation: 두 이미지의 평균 채도(HSL S, 0~1). 어느 쪽이 더 진한지 본다.

import { readFile } from 'node:fs/promises';

import { chromium } from 'playwright-core';

const CHROME =
  process.env.CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const [a, b] = process.argv.slice(2);
const toDataUrl = async (p) =>
  `data:image/${p.endsWith('.png') ? 'png' : 'jpeg'};base64,${(await readFile(p)).toString('base64')}`;

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
});
const page = await browser.newPage();
const result = await page.evaluate(
  async ([srcA, srcB]) => {
    const load = (src) =>
      new Promise((ok, fail) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = () => fail(new Error('이미지를 디코딩하지 못했어요'));
        img.src = src;
      });
    const [ia, ib] = await Promise.all([load(srcA), load(srcB)]);
    if (ia.width !== ib.width || ia.height !== ib.height) {
      throw new Error(
        `두 이미지 크기가 달라요: ${ia.width}x${ia.height} vs ${ib.width}x${ib.height}`,
      );
    }
    const pixels = (img) => {
      const c = new OffscreenCanvas(img.width, img.height);
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, img.width, img.height).data;
    };
    const pa = pixels(ia);
    const pb = pixels(ib);
    const sat = (r, g, b2) => {
      const mx = Math.max(r, g, b2) / 255;
      const mn = Math.min(r, g, b2) / 255;
      const l = (mx + mn) / 2;
      return mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
    };
    let sum = 0;
    let over = 0;
    let satA = 0;
    let satB = 0;
    const n = pa.length / 4;
    for (let i = 0; i < pa.length; i += 4) {
      const d = [0, 1, 2].map((k) => Math.abs(pa[i + k] - pb[i + k]));
      sum += (d[0] + d[1] + d[2]) / 3;
      if (Math.max(...d) > 10) over++;
      satA += sat(pa[i], pa[i + 1], pa[i + 2]);
      satB += sat(pb[i], pb[i + 1], pb[i + 2]);
    }
    return {
      meanDelta: Math.round((sum / n) * 10) / 10,
      over10Pct: Math.round((over / n) * 1000) / 10,
      saturation: [
        Math.round((satA / n) * 1000) / 1000,
        Math.round((satB / n) * 1000) / 1000,
      ],
    };
  },
  [await toDataUrl(a), await toDataUrl(b)],
);
console.log(JSON.stringify({ a, b, ...result }));
await browser.close();
