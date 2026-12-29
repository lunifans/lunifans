import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { pictureURL, origin } from './rinspace.mjs';

export function figureURL(raw, work, commit) {
  if (raw && !/^(?:[a-z]+:|\/)/i.test(raw) && /^[0-9a-f]{40}$/.test(commit)) {
    const base = origin + '/repos' + work.url + '/raw/commit/' + commit + '/';
    const path = URL.parse(raw, base);
    return path?.href.startsWith(base) ? pictureURL(path.href) : null;
  }
  return pictureURL(raw);
}

export async function request(url, image = false) {
  for (const attempt of [1, 2, 3]) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'lunifans.com static build',
          Accept: image ? 'image/*' : 'application/json',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw Error('HTTP ' + response.status);
      if (!image) return await response.json();
      const mime = response.headers.get('content-type')?.split(';')[0];
      const parts = [];
      let total = 0;
      for await (const chunk of response.body) {
        total += chunk.length;
        if (total > 16 * 1024 * 1024) throw Error('Oversize media');
        parts.push(chunk);
      }
      return { mime, bytes: Buffer.concat(parts) };
    } catch (error) {
      if (attempt === 3 || /HTTP 40[134]/.test(error.message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 900));
    }
  }
}

// Keep renderer SVGs in an image context. Never publish untrusted SVG as a
// top-level HTML document on the personal origin.
export async function saveImage(root, url, width) {
  if (!pictureURL(url)) throw Error('Unapproved media location');
  const { mime, bytes } = await request(url, true);
  const key = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
  if (
    mime === 'image/svg+xml' ||
    (url.endsWith('.svg') && bytes.subarray(0, 300).toString().includes('<svg'))
  ) {
    return 'data:image/svg+xml;base64,' + bytes.toString('base64');
  }
  const file = '/media/' + key + '-' + width + '.webp';
  const pipe = sharp(bytes, { limitInputPixels: 40000000 })
    .rotate()
    .resize({ width, withoutEnlargement: true });
  await pipe.webp({ quality: width >= 1600 ? 95 : 88 }).toFile(root + file);
  return file;
}

export async function pool(list, limit, action) {
  const tasks = Array.from(list);
  async function worker() {
    while (tasks.length) await action(tasks.shift());
  }
  await Promise.all(Array.from({ length: limit }, worker));
}

// Some early imports have a publication commit that no longer exists upstream.
// Use only unique, exact-dimension matches from that edition's verified PDF.
export async function publishedFigures(root, work) {
  const { getDocument, OPS, ImageKind } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { pdf, kind, id } = work;
  const response = await fetch(
    origin + '/api/publications/' + kind + '/' + id + '/pdf/' + pdf.version + '/' + pdf.sha256 + '/file',
    { redirect: 'error', signal: AbortSignal.timeout(45000) },
  );
  if (!response.ok || pdf.bytes > 32000000) throw Error('Cannot load published figures');
  const data = new Uint8Array(await response.arrayBuffer());
  if (data.length !== pdf.bytes || createHash('sha256').update(data).digest('hex') !== pdf.sha256)
    throw Error('Edition changed');
  const job = getDocument({ data, verbosity: 0, maxImageSize: 40000000, useSystemFonts: false });
  const files = new Map();
  try {
    const doc = await job.promise;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const ops = await page.getOperatorList();
      for (let i = 0; i < ops.fnArray.length; i++) {
        if (ops.fnArray[i] !== OPS.paintImageXObject) continue;
        const [name] = ops.argsArray[i];
        const store = name.startsWith('g_') ? page.commonObjs : page.objs;
        const img = await new Promise((resolve) => store.get(name, resolve));
        if (!img?.data || ![ImageKind.RGB_24BPP, ImageKind.RGBA_32BPP].includes(img.kind)) continue;
        const { width, height } = img,
          key = width + 'x' + height;
        const hash = createHash('sha256').update(img.data).digest('hex').slice(0, 24);
        const file = '/media/' + hash + '.png';
        await sharp(img.data, { raw: { width, height, channels: img.kind === ImageKind.RGBA_32BPP ? 4 : 3 } })
          .png()
          .toFile(root + file);
        files.set(key, files.has(key) && files.get(key) !== file ? null : file);
      }
      page.cleanup();
    }
  } finally {
    await job.destroy();
  }
  return files;
}
