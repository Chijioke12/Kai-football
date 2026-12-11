// Packages the built Vite app into OmniSD .zip format inside release/
// OmniSD archive structure:
//   - application.zip (WebIDE-compatible KaiOS app from dist/)
//   - update.webapp   (empty file, required by OmniSD)
//   - metadata.json   ({"version": 1, "manifestURL": "app://<origin>/manifest.webapp"})

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const RELEASE_DIR = path.join(ROOT, 'release');
const STAGE_DIR = path.join(RELEASE_DIR, '.omnisd-stage');

if (!fs.existsSync(DIST_DIR)) {
  throw new Error('dist/ not found. Run npm run build first.');
}

const manifestPath = path.join(DIST_DIR, 'manifest.webapp');
if (!fs.existsSync(manifestPath)) {
  throw new Error('dist/manifest.webapp not found.');
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const origin = manifest.origin || 'app://real-pro-football-kai';
const normalizedOrigin = origin.startsWith('app://') ? origin : `app://${origin}`;
const manifestURL = `${normalizedOrigin.replace(/\/+$/, '')}/manifest.webapp`;

fs.rmSync(STAGE_DIR, { recursive: true, force: true });
fs.mkdirSync(STAGE_DIR, { recursive: true });
fs.mkdirSync(RELEASE_DIR, { recursive: true });

const appZipPath = path.join(STAGE_DIR, 'application.zip');
const updateWebappPath = path.join(STAGE_DIR, 'update.webapp');
const metadataPath = path.join(STAGE_DIR, 'metadata.json');
const finalZipPath = path.join(RELEASE_DIR, 'real-pro-football-kai-omnisd.zip');

// 1. Create empty update.webapp
fs.writeFileSync(updateWebappPath, '');

// 2. Create metadata.json
fs.writeFileSync(
  metadataPath,
  JSON.stringify({ version: 1, manifestURL }) + '\n'
);

// 3. Zip dist/ -> application.zip, and pack outer OmniSD zip using python3 zipfile
const pyScript = `
import os, zipfile, sys

dist_dir, app_zip, stage_dir, out_zip = sys.argv[1:5]

with zipfile.ZipFile(app_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for root, _, files in os.walk(dist_dir):
        if 'aistudio' in root.split(os.sep):
            continue
        for f in sorted(files):
            full = os.path.join(root, f)
            rel = os.path.relpath(full, dist_dir)
            zf.write(full, rel)

with zipfile.ZipFile(out_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as oz:
    for name in ['application.zip', 'update.webapp', 'metadata.json']:
        oz.write(os.path.join(stage_dir, name), name)
`;

execFileSync('python3', ['-c', pyScript, DIST_DIR, appZipPath, STAGE_DIR, finalZipPath], {
  stdio: 'inherit',
});

fs.rmSync(STAGE_DIR, { recursive: true, force: true });

const sizeKB = (fs.statSync(finalZipPath).size / 1024).toFixed(1);
console.log(`Packaged OmniSD release: ${finalZipPath} (${sizeKB} KB)`);
console.log(`Manifest URL: ${manifestURL}`);
