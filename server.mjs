import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PUBLIC_DIR = path.resolve(__dirname, 'public');
export const SRC_DIR = path.resolve(__dirname, 'src');
const PORT = Number(process.env.PORT || 4174);

export function isInsideDir(targetPath, allowedDir) {
  const rel = path.relative(allowedDir, targetPath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export function resolveSafePath(rawUrl) {
  const rawPath = (rawUrl || '/').split('?')[0];
  let urlPath;
  try {
    urlPath = decodeURIComponent(rawPath);
  } catch {
    return null;
  }

  if (urlPath.includes('\0') || urlPath.startsWith('//')) {
    return null;
  }

  let allowedDir = PUBLIC_DIR;
  let candidatePath;

  if (urlPath === '/' || urlPath === '/index.html') {
    candidatePath = path.resolve(PUBLIC_DIR, 'index.html');
  } else if (urlPath.startsWith('/src/')) {
    allowedDir = SRC_DIR;
    candidatePath = path.resolve(SRC_DIR, urlPath.slice('/src/'.length));
  } else {
    candidatePath = path.resolve(PUBLIC_DIR, urlPath.replace(/^\/+/, ''));
  }

  if (!isInsideDir(candidatePath, allowedDir)) {
    return null;
  }
  return candidatePath;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

export function createServer() {
  return http.createServer((req, res) => {
    const safePath = resolveSafePath(req.url);
    if (!safePath) {
      res.writeHead(403, { 'X-Content-Type-Options': 'nosniff' });
      res.end('Forbidden');
      return;
    }

    fs.readFile(safePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'X-Content-Type-Options': 'nosniff' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(safePath);
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
      });
      res.end(data);
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer().listen(PORT, '127.0.0.1', () => {
    console.log(`AI QA Eval Harness running at http://127.0.0.1:${PORT}`);
  });
}
