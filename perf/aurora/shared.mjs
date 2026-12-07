// measure.mjs 와 snapshot.mjs 가 같이 쓰는 정적 서버와 인자 파싱.

import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.otf': 'font/otf',
  '.ico': 'image/x-icon',
};

// "v5=../../dist" → { label: 'v5', dir: 절대경로 }. 경로에 '='가 있어도 첫 '='에서만 자른다.
export const parseTarget = (arg) => {
  const at = arg.indexOf('=');
  if (at <= 0)
    throw new Error(`대상은 <label>=<distDir> 형식이어야 해요: ${arg}`);
  return { label: arg.slice(0, at), dir: resolve(arg.slice(at + 1)) };
};

// dist 폴더를 127.0.0.1 에만 띄운다. 측정하는 동안 같은 네트워크의 다른 기기가
// 접근하지 못하게 하고, '/..%2F' 같은 요청으로 dist 밖 파일을 읽지 못하게 막는다.
// 없는 경로는 index.html 로 돌려준다 (SPA).
export const serveDist = (dir) =>
  new Promise((ok) => {
    const root = resolve(dir);
    const inside = (p) => p === root || p.startsWith(root + sep);
    const server = createServer(async (req, res) => {
      let file;
      try {
        const pathname = decodeURIComponent(
          new URL(req.url, 'http://x').pathname,
        );
        file = resolve(root, `.${pathname}`);
      } catch {
        res.writeHead(400).end();
        return;
      }
      if (!inside(file)) {
        res.writeHead(403).end();
        return;
      }
      try {
        if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      } catch {
        file = join(root, 'index.html');
      }
      try {
        const body = await readFile(file);
        res.writeHead(200, {
          'content-type': MIME[extname(file)] ?? 'application/octet-stream',
        });
        res.end(body);
      } catch {
        res.writeHead(404).end();
      }
    });
    server.listen(0, '127.0.0.1', () =>
      ok({ server, url: `http://127.0.0.1:${server.address().port}/` }),
    );
  });
