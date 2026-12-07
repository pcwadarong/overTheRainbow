// measure.mjs 와 snapshot.mjs 가 같이 쓰는 정적 서버와 인자 파싱.

import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';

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
// 접근하지 못하게 하고, '/..%2F' 같은 요청이나 dist 밖을 가리키는 심볼릭 링크로
// dist 밖 파일을 읽지 못하게 실제 경로(realpath)로 검사한다.
// 없는 파일은 index.html 로 돌려주지 않고 404를 준다. 이 앱은 라우트가 없어서
// SPA fallback이 필요 없고, fallback이 있으면 빌드에서 빠진 리소스가 200으로 숨는다.
export const serveDist = async (dir) => {
  const root = await realpath(resolve(dir));
  const inside = (p) => p === root || p.startsWith(root + sep);

  // 요청 경로를 실제 파일 경로로 바꾼다. 없으면 null, dist 밖이면 'outside'.
  const locate = async (pathname) => {
    let real;
    try {
      real = await realpath(resolve(root, `.${pathname}`));
    } catch {
      return null;
    }
    if (!inside(real)) return 'outside';
    if ((await stat(real)).isDirectory())
      return locate(`${pathname}/index.html`);
    return real;
  };

  const server = createServer(async (req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (!inside(resolve(root, `.${pathname}`))) {
      res.writeHead(403).end();
      return;
    }
    const file = await locate(pathname);
    if (file === 'outside') {
      res.writeHead(403).end();
      return;
    }
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    });
    res.end(await readFile(file));
  });
  await new Promise((ok) => {
    server.listen(0, '127.0.0.1', ok);
  });
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
};

// 측정 대상 dist에서 실패한 요청(404 등)을 모은다. 빌드에서 리소스가 빠지면 화면에서
// 조용히 사라질 뿐이라, 비교 결과가 렌더링 방식 차이인지 누락 때문인지 구분하려고 남긴다.
export const watchMissing = (page, url) => {
  const missing = [];
  page.on('response', (r) => {
    if (r.url().startsWith(url) && r.status() >= 400) {
      missing.push(`${r.status()} ${r.url().slice(url.length - 1)}`);
    }
  });
  return missing;
};
