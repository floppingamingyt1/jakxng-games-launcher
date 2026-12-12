// Copies the launcher page (web/index.html) into ui/ and makes it work without the internet:
// the Supabase library is bundled instead of loaded from a CDN.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const src = path.join(root, 'web', 'index.html'), outDir = path.join(root, 'ui');
let html = fs.readFileSync(src, 'utf8');
fs.mkdirSync(path.join(outDir, 'vendor'), { recursive: true });

const cdn = /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2[^"]*"><\/script>/;
const lib = path.join(root, 'node_modules', '@supabase', 'supabase-js', 'dist', 'umd', 'supabase.js');
if (fs.existsSync(lib)) {
  fs.copyFileSync(lib, path.join(outDir, 'vendor', 'supabase.min.js'));
  if (cdn.test(html)) html = html.replace(cdn, '<script src="vendor/supabase.min.js"></script>');
  else console.warn('! Could not find the Supabase CDN tag in web/index.html');
} else console.warn('! Supabase library not installed yet (run npm install). The page will still try the CDN.');

// the bridge watches the sign-in and applies the offline rules; it must load right after the Supabase library
fs.copyFileSync(path.join(root, 'extra', 'app-bridge.js'), path.join(outDir, 'app-bridge.js'));
fs.copyFileSync(path.join(root, 'extra', 'update-ui.js'), path.join(outDir, 'update-ui.js'));
fs.copyFileSync(path.join(root, 'extra', 'captures-ui.js'), path.join(outDir, 'captures-ui.js'));
const tag = /(<script src="(?:vendor\/supabase\.min\.js|https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2[^"]*)"><\/script>)/;
if (tag.test(html)) html = html.replace(tag, '$1\n<script src="app-bridge.js"></script>\n<script src="update-ui.js"></script>\n<script src="captures-ui.js"></script>');
else console.warn('! Could not place app-bridge.js (Supabase tag not found)');

// fonts: use the bundled Inter instead of Google Fonts, so the launcher looks the same offline
const fontsSrc = path.join(root, 'assets', 'fonts'), fontsOut = path.join(outDir, 'fonts');
fs.mkdirSync(fontsOut, { recursive: true });
for (const f of fs.readdirSync(fontsSrc)) fs.copyFileSync(path.join(fontsSrc, f), path.join(fontsOut, f));
const gf = /<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\s*<link rel="preconnect" href="https:\/\/fonts\.gstatic\.com"[^>]*>\s*<link href="https:\/\/fonts\.googleapis\.com\/css2\?family=Inter[^"]*" rel="stylesheet">/;
if (gf.test(html)) html = html.replace(gf, '<link rel="stylesheet" href="fonts/fonts.css">');
else console.warn('! Could not find the Google Fonts tags in web/index.html (fonts will still load from the internet)');

fs.writeFileSync(path.join(outDir, 'index.html'), html);
console.log('ui/index.html ready (' + Math.round(html.length / 1024) + ' KB)');
