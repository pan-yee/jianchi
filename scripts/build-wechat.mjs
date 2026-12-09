import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const outDir = path.join(root, 'dist-wechat');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'bundle'), { recursive: true });
fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true });

// Compile dedicated ZERO-DOM CommonJS WeChat Mini Game bundle from src/wechatMain.ts!
const bundleOut = path.join(outDir, 'bundle', 'game.bundle.js');
await build({
  entryPoints: [path.join(root, 'src', 'wechatMain.ts')],
  bundle: true,
  minify: true,
  format: 'cjs',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  target: ['es2020'],
  outfile: bundleOut,
});

// Sanity guard: verify compiled WeChat bundle does NOT access browser DOM elements
const bundleText = fs.readFileSync(bundleOut, 'utf8');
if (bundleText.includes('getElementById') || bundleText.includes('querySelector')) {
  throw new Error('WeChat bundle unexpectedly contains browser DOM queries!');
}

// Copy miniprogram shell files
for (const file of ['game.json', 'project.config.json', 'game.js']) {
  fs.copyFileSync(path.join(root, 'miniprogram', file), path.join(outDir, file));
}

// Copy media assets
for (const file of fs.readdirSync(path.join(root, 'public', 'assets'))) {
  fs.copyFileSync(path.join(root, 'public', 'assets', file), path.join(outDir, 'assets', file));
}

const stat = fs.statSync(bundleOut);
console.log(`Zero-DOM WeChat Mini Game package assembled in ${outDir} (bundle: ${(stat.size / 1024).toFixed(1)} kB)`);
