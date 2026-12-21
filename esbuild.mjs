// Dua bundle: extension (Node) dan webview (browser). `--watch` untuk dev, `--production` untuk vsce.
import * as esbuild from 'esbuild';

const prod = process.argv.includes('--production');
const common = { bundle: true, minify: prod, sourcemap: !prod, logLevel: 'info' };
const builds = [
  { ...common, entryPoints: ['src/extension.ts'], outfile: 'dist/extension.cjs', platform: 'node', format: 'cjs', target: 'node18', external: ['vscode'] },
  { ...common, entryPoints: ['src/webview/main.tsx'], outfile: 'dist/webview.js', platform: 'browser', format: 'iife', target: 'chrome114', jsx: 'automatic', jsxImportSource: 'preact' },
];

if (process.argv.includes('--watch')) for (const b of builds) await (await esbuild.context(b)).watch();
else await Promise.all(builds.map((b) => esbuild.build(b)));
