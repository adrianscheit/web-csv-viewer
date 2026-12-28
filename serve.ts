import { watch } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

const root = import.meta.dir;
const pagesDir = resolve(root, 'pages');
const sourceDir = resolve(root, 'src');
const port = Number(process.env.PORT ?? 3000);

const build = async (): Promise<boolean> => {
  const started = performance.now();
  const result = await Bun.build({
    entrypoints: [join(root, 'src/main.ts')],
    outdir: pagesDir,
    target: 'browser',
    sourcemap: 'inline',
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    return false;
  }
  console.log(`Built pages/ in ${(performance.now() - started).toFixed(0)} ms`);
  return true;
};

const server = Bun.serve({
  port,
  async fetch(request) {
    const url = new URL(request.url);
    let relative = decodeURIComponent(url.pathname);
    if (relative === '/' || relative === '') relative = '/index.html';
    const filePath = resolve(pagesDir, `.${relative}`);
    if (filePath !== pagesDir && !filePath.startsWith(pagesDir + sep)) {
      return new Response('Forbidden', { status: 403 });
    }
    try {
      const info = await stat(filePath);
      if (!info.isFile()) return new Response('Not found', { status: 404 });
    } catch {
      return new Response('Not found', { status: 404 });
    }
    return new Response(Bun.file(filePath), {
      headers: { 'cache-control': 'no-store' },
    });
  },
});

const args = new Set(process.argv.slice(2));
if (!args.has('--no-build')) {
  const ok = await build();
  if (!ok) console.error('Initial build failed — serving existing files.');
}

if (args.has('--watch')) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  watch(sourceDir, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void build();
    }, 60);
  });
  console.log('Watching src/ for changes');
}

console.log(`Serving pages/ at http://localhost:${server.port}`);
