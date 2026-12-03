import { readFile, rename, writeFile } from 'node:fs/promises';

// FastAPI serves the single index.html and has no static-assets route.
const dist = new URL('./dist/', import.meta.url);
const html = await readFile(new URL('index.html', dist), 'utf8');
const scriptTag = /<script type="module"[^>]* src="\/(assets\/[^"]+\.js)"><\/script>/;
const styleTag = /<link rel="stylesheet"[^>]* href="\/(assets\/[^"]+\.css)">/;
const script = html.match(scriptTag);
const style = html.match(styleTag);
if (!script || !style) throw new Error('Expected one Vite entry script and stylesheet.');
const [js, css] = await Promise.all([script, style].map(match =>
    readFile(new URL(match[1], dist), 'utf8')));
const bundled = html.replace(scriptTag, () => `<script type="module">\n${js.replace(/<\/script/gi, '<\\/script')}</script>`)
    .replace(styleTag, () => `<style>\n${css.replace(/<\/style/gi, '<\\/style')}</style>`);
if (/<(?:script|link)\b[^>]*(?:src|href)=["']\/?assets\//i.test(bundled)) {
    throw new Error('Frontend build must be self-contained.');
}
const prepared = new URL('index.served.html', dist);
await writeFile(prepared, bundled);
await rename(prepared, new URL('./index.html', import.meta.url));
