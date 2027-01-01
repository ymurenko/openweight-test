// Runs on the local development machine as the agent account.
// Serves the game and its pinned browser modules without a framework.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number.parseInt(process.env.PORT || '3000', 10);
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.gltf': 'model/gltf+json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
};

const publicPackageFiles = new Set([
  '/node_modules/postprocessing/build/index.js',
  '/node_modules/cannon-es/dist/cannon-es.js',
  '/node_modules/simplex-noise/dist/esm/simplex-noise.js',
  '/node_modules/stats.js/src/Stats.js',
]);

function isPublicPath(pathname) {
  if (pathname === '/' || pathname === '/index.html' || pathname === '/styles.css') return true;
  if (pathname.startsWith('/src/')) return true;
  if (pathname.startsWith('/assets/')) return true;
  if (pathname.startsWith('/node_modules/three/')) return true;
  return publicPackageFiles.has(pathname);
}

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    response.end('Method not allowed');
    return;
  }

  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
    if (!isPublicPath(pathname) || pathname.includes('..')) {
      response.writeHead(404);
      response.end('Not found');
      return;
    }

    const filePath = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (!filePath.startsWith(`${resolve(root)}${sep}`)) {
      response.writeHead(403);
      response.end('Forbidden');
      return;
    }

    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) throw new Error('Not a file');
    const body = await readFile(filePath);
    response.writeHead(200, {
      'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});

server.listen(port, () => {
  console.log(`Arrakis is ready at http://localhost:${port}`);
});
