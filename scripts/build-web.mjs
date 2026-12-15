import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const www = path.join(root, 'www');

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });

for (const file of ['index.html', 'privacy.html', 'terms.html', 'support.html']) {
  const src = path.join(root, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(www, file));
  }
}

const TOTALRCA_BRAND_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="6" r="2.2"/><circle cx="12" cy="5" r="2.2"/><circle cx="19" cy="6" r="2.2"/><path d="M5 8.2v2.3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.2M12 7.2v8.3"/><circle cx="12" cy="18.2" r="2.6" fill="#F59E0B" stroke="#FFFFFF"/></svg>`;

// Configure the Capacitor mobile build as TotalRCA (paid upfront on iOS, RevenueCat on Android; zero RWE branding)
const wwwIndex = path.join(www, 'index.html');
if (fs.existsSync(wwwIndex)) {
  let html = fs.readFileSync(wwwIndex, 'utf8');
  html = html
    .replace('<html lang="en-GB" data-brand="rwe">', '<html lang="en-GB" data-brand="totalrca">')
    .replace(/<title>[\s\S]*?<\/title>/i, '<title>TotalRCA — Root Cause Analysis &amp; CAPA</title>')
    .replace(/<meta name="description"[^>]*>/i, '<meta name="description" content="TotalRCA — Offline-first Root Cause Analysis and Corrective &amp; Preventive Action (CAPA) platform for engineering and reliability teams.">')
    .replace(/<meta property="og:site_name"[^>]*>/i, '<meta property="og:site_name" content="TotalRCA">')
    .replace(/<meta property="og:title"[^>]*>/i, '<meta property="og:title" content="TotalRCA — Root Cause Analysis &amp; CAPA">')
    .replace(/<meta property="og:description"[^>]*>/i, '<meta property="og:description" content="Structured 5 Whys, Ishikawa 6M, Fault Tree (FTA), Swiss-Cheese Barrier Analysis, FMEA Risk &amp; CAPA tracking.">')
    .replace(/<meta name="twitter:title"[^>]*>/i, '<meta name="twitter:title" content="TotalRCA — Root Cause Analysis &amp; CAPA">')
    .replace(/<meta name="twitter:description"[^>]*>/i, '<meta name="twitter:description" content="Structured 5 Whys, Ishikawa 6M, Fault Tree (FTA), Swiss-Cheese Barrier Analysis, FMEA Risk &amp; CAPA tracking.">')
    .replace('<meta name="theme-color" content="#1D4276">', '<meta name="theme-color" content="#0A1324">')
    .replace('aria-label="RWE-RCA home"', 'aria-label="TotalRCA home"')
    .replace(/(<span class="brand-mark">)[\s\S]*?(<\/span>)/i, `$1${TOTALRCA_BRAND_SVG}$2`)
    .replace('<span class="brand-name">RWE-RCA</span>', '<span class="brand-name">TotalRCA</span>')
    .replace('<span class="brand-sub">Generation &amp; Renewables</span>', '<span class="brand-sub">Root Cause Analysis &amp; CAPA</span>')
    .replace('id="adminNavBtn" style="display:none">Sites &amp; Users</button>', 'id="adminNavBtn" style="display:none">Sites</button>')
    .replace(/<a[^>]*id="manualBtn"[^>]*>[\s\S]*?<\/a>\s*/i, '')
    .replace('<script src="assets/native-bridge.js', '<script>window.APP_FLAVOR="totalrca";</script>\n<script src="assets/native-bridge.js');
  fs.writeFileSync(wwwIndex, html, 'utf8');
}

fs.cpSync(path.join(root, 'assets'), path.join(www, 'assets'), {
  recursive: true,
  filter: (src) => !src.endsWith('.bak'),
});
fs.rmSync(path.join(www, 'assets', 'docs'), { recursive: true, force: true });
fs.rmSync(path.join(www, 'assets', 'og-preview.png'), { force: true });
console.log('Built www/ for Capacitor (TotalRCA).');
