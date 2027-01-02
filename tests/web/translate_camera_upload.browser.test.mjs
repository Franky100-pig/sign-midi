// End-to-end browser boundary tests for the Live Bridge camera / uploaded-video paths
// (web/translate.html + web/translate.js). Driven through headless Chrome via puppeteer-core.
//
// Run:  node --test tests/web/
//
// What it needs:
//   - Chrome / Chromium (set CHROME_PATH, or one of the usual install paths)
//   - puppeteer-core (installed in the repo, or point PUPPETEER_CORE_PATH at an existing install)
//
// The MediaPipe vision bundle is stubbed by default (a tiny ES module served from
// /mpvendor/vision_bundle.mjs), so the suite is hermetic and fast and does NOT download
// anything. Set SMIDI_REAL_MEDIAPIPE=1 plus MP_VENDOR_DIR / MP_MODELS_DIR to run against the
// real @mediapipe/tasks-vision bundle and .task models instead.
//
// When Chrome or puppeteer-core is unavailable every test is skipped with a reason (not failed).

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(HERE, '..', '..', 'web');
const FIXTURE = path.join(HERE, 'fixtures', 'blank_2s.webm');
const require = createRequire(import.meta.url);

const MEDIAPIPE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18';
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

// A tiny stand-in for @mediapipe/tasks-vision. loadMediaPipeTracker() only needs
// FilesetResolver.forVisionTasks + the three landmarker classes with
// createFromOptions() -> { detectForVideo() }; returning no landmarks exercises the
// "video/camera up, person not detected" path.
const STUB_VISION_BUNDLE = `
export const FilesetResolver = { forVisionTasks: async () => ({ wasmLoaderPath: '', wasmBinaryPath: '' }) };
class StubLandmarker {
  static async createFromOptions() {
    return { detectForVideo: () => ({ landmarks: [], faceBlendshapes: [], faceLandmarks: [] }) };
  }
}
export class HandLandmarker extends StubLandmarker {}
export class PoseLandmarker extends StubLandmarker {}
export class FaceLandmarker extends StubLandmarker {}
`;

function resolveSkipReason() {
  if (typeof fetch !== 'function') return 'global fetch is unavailable (Node < 18)';
  const chrome = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (!chrome) return 'Chrome/Chromium not found (set CHROME_PATH)';
  if (!fs.existsSync(FIXTURE)) return `fixture missing: ${FIXTURE}`;
  return null;
}

function loadPuppeteer() {
  const candidates = [
    process.env.PUPPETEER_CORE_PATH,
    path.join(HERE, 'node_modules', 'puppeteer-core'),
    path.resolve(HERE, '..', '..', 'node_modules', 'puppeteer-core'),
    '/tmp/smidi_browser/node_modules/puppeteer-core',
    'puppeteer-core',
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      return require(c);
    } catch { /* try next */ }
  }
  return null;
}

const puppeteer = loadPuppeteer();
const realTrackerDirs = {
  vendor: process.env.MP_VENDOR_DIR || '/tmp/smidi_browser/node_modules/@mediapipe/tasks-vision',
  models: process.env.MP_MODELS_DIR || '/tmp/smidi_browser/models',
};
const hasRealTracker = process.env.SMIDI_REAL_MEDIAPIPE === '1'
  && fs.existsSync(path.join(realTrackerDirs.vendor, 'vision_bundle.mjs'))
  && fs.existsSync(path.join(realTrackerDirs.models, 'hand_landmarker.task'));
let skipReason = resolveSkipReason();
if (!skipReason && !puppeteer) skipReason = 'puppeteer-core not found (install it or set PUPPETEER_CORE_PATH)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const btest = (name, fn) => test(name, skipReason ? { skip: skipReason } : {}, fn);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.css': 'text/css', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm',
  '.task': 'application/octet-stream', '.webm': 'video/webm', '.png': 'image/png', '.svg': 'image/svg+xml',
};

let server, baseUrl, browser;
let tmpBadFile;
const openPages = [];

// -----------------------------------------------------------------------------
// Static server: serves web/ plus /mpvendor/ + /models/ (stub or real tracker)
// -----------------------------------------------------------------------------
function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '').split('?')[0]);
      let filePath;
      if (urlPath === '/mpvendor/vision_bundle.mjs' && !hasRealTracker) {
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end(STUB_VISION_BUNDLE);
        return;
      }
      if (hasRealTracker && urlPath.startsWith('/mpvendor/')) {
        filePath = path.join(realTrackerDirs.vendor, urlPath.slice('/mpvendor/'.length));
      } else if (hasRealTracker && urlPath.startsWith('/models/')) {
        filePath = path.join(realTrackerDirs.models, urlPath.slice('/models/'.length));
      } else {
        const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
        filePath = path.resolve(WEB_DIR, rel);
        if (!filePath.startsWith(WEB_DIR + path.sep) && filePath !== WEB_DIR) filePath = '';
      }
      if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404, { 'Access-Control-Allow-Origin': '*' });
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' });
      fs.createReadStream(filePath).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

if (!skipReason) {
  before(async () => {
    tmpBadFile = path.join(os.tmpdir(), `smidi-not-a-video-${process.pid}.txt`);
    fs.writeFileSync(tmpBadFile, 'this is definitely not a video file\n');

    server = await startServer();
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    const args = [
      '--no-sandbox',
      '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
      '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      '--proxy-bypass-list=127.0.0.1;localhost',
    ];
    if (process.env.HTTPS_PROXY) args.push(`--proxy-server=${process.env.HTTPS_PROXY}`);
    browser = await puppeteer.launch({
      executablePath: CHROME_CANDIDATES.find((p) => fs.existsSync(p)),
      headless: 'new',
      protocolTimeout: 0,
      args,
      defaultViewport: { width: 1280, height: 800 },
    });
  });

  after(async () => {
    for (const p of openPages) { try { await p.close(); } catch { /* already closed */ } }
    if (browser) await browser.close();
    if (server) await new Promise((r) => server.close(r));
    if (tmpBadFile && fs.existsSync(tmpBadFile)) fs.unlinkSync(tmpBadFile);
  });
}

// -----------------------------------------------------------------------------
// Page helpers
// -----------------------------------------------------------------------------
async function openPage(opts = {}) {
  const page = await browser.newPage();
  openPages.push(page);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e.message || e)));

  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const u = req.url();
    try {
      if (u === MEDIAPIPE_CDN) {
        if (opts.failTracker) return req.abort('failed');
        return req.continue({ url: `${baseUrl}/mpvendor/vision_bundle.mjs` });
      }
      if (u.startsWith(`${MEDIAPIPE_CDN}/wasm/`)) {
        if (opts.failTracker || !hasRealTracker) return req.abort('failed');
        return req.continue({ url: `${baseUrl}/mpvendor/wasm/${u.split('/wasm/')[1]}` });
      }
      if (u.includes('storage.googleapis.com/mediapipe-models/')) {
        if (opts.failTracker || !hasRealTracker) return req.abort('failed');
        const f = u.includes('hand_landmarker') ? 'hand_landmarker.task'
          : u.includes('pose_landmarker') ? 'pose_landmarker_lite.task' : 'face_landmarker.task';
        return req.continue({ url: `${baseUrl}/models/${f}` });
      }
      if (u.includes('cdn.jsdelivr.net')) return req.abort('failed');
      return req.continue();
    } catch { /* request already handled */ }
  });

  await page.evaluateOnNewDocument((cfg) => {
    // Blob URL bookkeeping
    window.__blob = { created: [], revoked: [] };
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (o) => { const u = create(o); window.__blob.created.push(u); return u; };
    URL.revokeObjectURL = (u) => { window.__blob.revoked.push(u); return revoke(u); };

    // Camera stream bookkeeping + optional denial / latency
    window.__streams = [];
    window.__gumDelayMs = cfg.gumDelayMs || 0;
    if (cfg.noMedia) {
      try { Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true }); } catch { /* ignore */ }
    } else if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      const md = navigator.mediaDevices;
      const orig = md.getUserMedia.bind(md);
      md.getUserMedia = (constraints) => {
        if (cfg.denyCamera) return Promise.reject(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }));
        const run = () => orig(constraints).then((s) => { window.__streams.push(s); return s; });
        const d = window.__gumDelayMs || 0;
        return d > 0 ? new Promise((res, rej) => { setTimeout(() => run().then(res, rej), d); }) : run();
      };
    }
  }, opts);

  await page.goto(`${baseUrl}/translate.html?ui=expert`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#btn-cam-toggle');
  await page.waitForFunction(() => document.querySelectorAll('#slr-clip-chips .sample-chip').length > 0, { timeout: 20000 });
  await sleep(400);
  return { page, pageErrors };
}

const snap = (page) => page.evaluate(() => {
  const $ = (id) => document.getElementById(id);
  const v = $('slr-video');
  return {
    gloss: $('slr-now-gloss')?.textContent ?? '',
    cam: $('btn-cam-toggle')?.textContent ?? '',
    camActive: !!$('btn-cam-toggle')?.classList.contains('cam-active'),
    play: $('slr-play')?.textContent ?? '',
    clock: $('slr-clock')?.textContent ?? '',
    toast: $('bridge-toast')?.textContent ?? '',
    toastShown: !!$('bridge-toast')?.classList.contains('show'),
    chips: [...document.querySelectorAll('#slr-clip-chips .sample-chip.active')].length,
    vid: v ? {
      visible: v.classList.contains('visible'),
      mirrored: v.classList.contains('mirrored'),
      paused: v.paused,
      ended: v.ended,
      ct: +v.currentTime.toFixed(2),
      dur: Number.isFinite(v.duration) ? +v.duration.toFixed(2) : null,
      w: v.videoWidth,
      h: v.videoHeight,
      hasObj: !!v.srcObject,
      src: (v.getAttribute('src') || '').slice(0, 5),
    } : null,
    blob: { created: window.__blob.created.slice(), revoked: window.__blob.revoked.slice() },
    streams: window.__streams.map((s) => s.getTracks().map((t) => `${t.readyState}:${t.kind}`)),
  };
});

async function waitFor(page, pred, label, timeoutMs = 15000) {
  const t0 = Date.now();
  let s = await snap(page);
  while (!pred(s)) {
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(`waitFor "${label}" timed out after ${timeoutMs}ms; last state: ${JSON.stringify(s)}`);
    }
    await sleep(120);
    s = await snap(page);
  }
  return s;
}

async function uploadFile(page, filePath) {
  const input = await page.$('#slr-file-input');
  assert.ok(input, '#slr-file-input exists');
  await input.uploadFile(filePath);
}

// =============================================================================
// Uploaded video: valid file, end state, single-click resume, same-file re-select, blob URL lifecycle
// =============================================================================
btest('uploaded video: plays, ends on "Play", one click resumes, same file restarts, blob URLs are revoked', async () => {
  const { page, pageErrors } = await openPage();

  // --- Upload a real (2 s, no person) WebM fixture ---
  await uploadFile(page, FIXTURE);
  let s = await waitFor(page, (x) => x.gloss === 'blank_2s.webm' && x.play === 'Pause', 'upload started');
  assert.equal(s.cam, 'Camera');
  assert.equal(s.camActive, false);
  assert.equal(s.chips, 0, 'library chip deselected while showing an upload');
  assert.equal(s.vid.visible, true);
  assert.equal(s.vid.mirrored, false, 'uploaded videos are NOT mirrored (only camera is)');
  assert.equal(s.vid.hasObj, false, 'upload uses <video src=blob:>, not srcObject');
  assert.equal(s.vid.src, 'blob:');
  assert.equal(s.vid.w, 160);
  assert.equal(s.vid.h, 120);
  assert.equal(s.blob.created.length, 1);
  assert.equal(s.blob.revoked.length, 0, 'blob URL stays alive while the upload is active');

  // --- Clip reaches its end: button flips back to Play (it used to stay on "Pause") ---
  s = await waitFor(page, (x) => x.play === 'Play' && x.vid.ended, 'upload ended', 12000);
  assert.equal(s.clock, '1.80 / 1.80s');
  assert.equal(s.vid.paused, true);
  assert.equal(s.vid.ended, true);
  assert.equal(s.gloss, 'blank_2s.webm');

  // --- Defect guard: ONE click on Play after the end must resume (used to be a no-op) ---
  await page.click('#slr-play');
  await sleep(500);
  s = await snap(page);
  assert.equal(s.play, 'Pause', 'a single click after "ended" resumes playback');
  assert.equal(s.vid.paused, false);
  assert.equal(s.vid.ended, false);
  assert.ok(!s.clock.startsWith('1.80 /'), `clock advanced after resume, got ${s.clock}`);

  // --- Defect guard: re-selecting the SAME file must restart it (input value is cleared) ---
  await uploadFile(page, FIXTURE);
  s = await waitFor(page, (x) => x.gloss === 'blank_2s.webm' && x.play === 'Pause' && x.vid.ct < 1.2 && !x.vid.ended, 'same-file re-upload restarted');
  assert.equal(s.blob.created.length, 2);
  assert.equal(s.blob.revoked.length, 1, 'previous upload blob URL revoked before creating the new one');
  assert.equal(s.blob.revoked[0], s.blob.created[0]);

  // --- Leaving for a library chip revokes the active upload's blob URL too ---
  await page.click('#slr-clip-chips .sample-chip');
  s = await waitFor(page, (x) => x.chips === 1 && x.blob.revoked.length === 2, 'library chip restores library and revokes');
  assert.deepEqual([...s.blob.revoked].sort(), [...s.blob.created].sort(), 'every created blob URL was revoked');
  assert.equal(s.cam, 'Camera');
  assert.notEqual(s.gloss, 'blank_2s.webm');

  assert.deepEqual(pageErrors, []);
  await page.close();
});

btest('uploaded video: a non-video file shows a "Video note:" toast and falls back to the library clip', async () => {
  const { page, pageErrors } = await openPage();

  await uploadFile(page, tmpBadFile);
  let s = await waitFor(page, (x) => x.toastShown && x.toast.startsWith('Video note:'), 'error toast appears', 12000);
  assert.match(s.toast, /^Video note: /);
  s = await waitFor(page, (x) => x.chips === 1 && x.cam === 'Camera' && x.camActive === false, 'fallback to library', 12000);
  assert.equal(s.blob.created.length, 1);
  assert.deepEqual(s.blob.revoked, s.blob.created, 'blob URL of the broken upload is revoked on error');
  assert.equal(s.vid.visible, false, 'no broken video left visible');
  assert.equal(s.vid.mirrored, false);
  assert.notEqual(s.gloss, 'smidi-not-a-video'); // label is cleared by the library fallback

  assert.deepEqual(pageErrors, []);
  await page.close();
});

// =============================================================================
// Camera: on / stop / upload-while-on / permission denied / no mediaDevices / tracker failure
// =============================================================================
btest('camera: on with fake device -> Stop/active/mirrored/LIVE, upload stops the track, Stop restores library', async () => {
  const { page, pageErrors } = await openPage({ gumDelayMs: 60 });

  // Let the library clip finish so we also verify the play-button label is reset by the camera path.
  let s = await waitFor(page, (x) => x.play === 'Replay', 'library clip finished (Replay)', 20000);
  assert.equal(s.chips, 1);

  // --- Camera ON ---
  await page.click('#btn-cam-toggle');
  s = await waitFor(page, (x) => x.cam === 'Stop', 'camera started', 20000);
  // 'LIVE' is painted by the next animation frame once the video element has frames.
  s = await waitFor(page, (x) => x.clock === 'LIVE', 'camera clock LIVE', 8000);
  assert.equal(s.camActive, true);
  assert.equal(s.gloss, 'Camera Active');
  assert.equal(s.play, 'Pause', 'camera start resets the play label from Replay to Pause');
  assert.equal(s.chips, 0, 'library chips deselected in camera mode');
  assert.equal(s.vid.visible, true);
  assert.equal(s.vid.mirrored, true, 'camera preview is mirrored');
  assert.equal(s.vid.hasObj, true, 'camera uses srcObject');
  assert.equal(s.vid.paused, false);
  assert.equal(s.vid.w, 640);
  assert.equal(s.vid.h, 480);
  assert.deepEqual(s.streams, [['live:video']]);

  // --- Upload while camera is live -> camera track must be stopped, upload takes over unmirrored ---
  await uploadFile(page, FIXTURE);
  s = await waitFor(page, (x) => x.gloss === 'blank_2s.webm' && x.play === 'Pause', 'upload takes over from camera', 15000);
  assert.equal(s.cam, 'Camera');
  assert.equal(s.camActive, false);
  assert.equal(s.vid.mirrored, false);
  assert.equal(s.vid.visible, true);
  assert.equal(s.vid.hasObj, false);
  assert.equal(s.vid.src, 'blob:');
  assert.deepEqual(s.streams, [['ended:video']], 'the camera track resolved earlier is now ended');
  assert.equal(s.blob.created.length, 1);
  assert.equal(s.blob.revoked.length, 0);

  // --- Let the upload end, then camera ON again ---
  s = await waitFor(page, (x) => x.play === 'Play' && x.vid.ended, 'upload ended', 12000);
  await page.click('#btn-cam-toggle');
  s = await waitFor(page, (x) => x.cam === 'Stop', 'camera restarted from ended video', 20000);
  assert.equal(s.clock, 'LIVE');
  assert.equal(s.play, 'Pause');
  assert.equal(s.blob.revoked.length, 1, 'leaving the upload revokes its blob URL');
  assert.deepEqual(s.streams, [['ended:video'], ['live:video']]);

  // --- Camera STOP -> library restored, stream track stopped ---
  await page.click('#btn-cam-toggle');
  s = await waitFor(page, (x) => x.cam === 'Camera' && x.camActive === false, 'camera stopped', 10000);
  assert.equal(s.chips, 1, 'library chip active again after Stop');
  assert.equal(s.vid.visible, false);
  assert.equal(s.vid.mirrored, false);
  assert.equal(s.vid.hasObj, false);
  assert.deepEqual(s.streams, [['ended:video'], ['ended:video']], 'both camera tracks are ended');
  // After Stop the library clock resumes on the next animation frame (it is no longer 'LIVE').
  s = await waitFor(page, (x) => /^\d+\.\d\d \/ \d+\.\d\ds$/.test(x.clock), 'library clock restored', 5000);
  assert.notEqual(s.gloss, 'Camera Active');

  assert.deepEqual(pageErrors, []);
  await page.close();
});

btest('camera: rapid re-entrant clicks while starting do not open a second stream (busy guard)', async () => {
  const { page, pageErrors } = await openPage({ gumDelayMs: 400 });

  // Three clicks in quick succession while getUserMedia is still pending.
  await page.click('#btn-cam-toggle');
  await page.click('#btn-cam-toggle');
  await page.click('#btn-cam-toggle');

  let s = await waitFor(page, (x) => x.cam === 'Stop', 'camera started', 20000);
  await sleep(800);
  s = await snap(page);
  assert.equal(s.cam, 'Stop', 'still in camera mode after the extra clicks');
  assert.equal(s.camActive, true);
  assert.deepEqual(s.streams, [['live:video']], 'exactly one stream was created');
  assert.equal(s.chips, 0);

  // Now a single click stops it.
  await page.click('#btn-cam-toggle');
  s = await waitFor(page, (x) => x.cam === 'Camera', 'camera stopped', 10000);
  assert.deepEqual(s.streams, [['ended:video']]);
  assert.equal(s.chips, 1);

  assert.deepEqual(pageErrors, []);
  await page.close();
});

btest('camera: permission denied -> "Camera permission declined" toast, library stays active', async () => {
  const { page, pageErrors } = await openPage({ denyCamera: true });

  await page.click('#btn-cam-toggle');
  let s = await waitFor(page, (x) => x.toastShown && x.toast.startsWith('Camera permission declined or unavailable'), 'denied toast', 15000);
  assert.match(s.toast, /^Camera permission declined or unavailable \(/);
  s = await waitFor(page, (x) => x.cam === 'Camera' && x.camActive === false && x.chips === 1, 'library stays active', 10000);
  assert.equal(s.streams.length, 0, 'no stream was ever created');
  assert.equal(s.vid.visible, false);
  assert.equal(s.vid.hasObj, false);
  assert.notEqual(s.gloss, 'Camera Active');

  assert.deepEqual(pageErrors, []);
  await page.close();
});

btest('camera: browser without navigator.mediaDevices -> "Camera unavailable in this browser." toast', async () => {
  const { page, pageErrors } = await openPage({ noMedia: true });

  await page.click('#btn-cam-toggle');
  let s = await waitFor(page, (x) => x.toastShown && x.toast.startsWith('Camera unavailable in this browser.'), 'unavailable toast', 8000);
  assert.equal(s.toast, 'Camera unavailable in this browser. Using the 3D library signer.');
  s = await snap(page);
  assert.equal(s.cam, 'Camera');
  assert.equal(s.camActive, false);
  assert.equal(s.chips, 1);
  assert.equal(s.streams.length, 0);

  assert.deepEqual(pageErrors, []);
  await page.close();
});

btest('camera: vision tracker fails to load while the camera track resolves -> track stopped, library restored', async () => {
  // CDN requests (the MediaPipe vision bundle) are aborted; the fake camera still hands out a track.
  const { page, pageErrors } = await openPage({ failTracker: true, gumDelayMs: 150 });

  await page.click('#btn-cam-toggle');
  let s = await waitFor(page, (x) => x.toastShown && x.toast.startsWith('Camera note: the on-device vision tracker failed to load'), 'tracker failure toast', 20000);
  assert.match(s.toast, /^Camera note: the on-device vision tracker failed to load \(/);
  s = await waitFor(page, (x) => x.cam === 'Camera' && x.chips === 1 && x.streams.length === 1 && x.streams[0].every((t) => t.startsWith('ended:')), 'track stopped and library restored', 10000);
  assert.equal(s.camActive, false);
  assert.equal(s.vid.visible, false);
  assert.equal(s.vid.hasObj, false);
  assert.deepEqual(s.streams, [['ended:video']], 'the resolved camera track must be stopped (no leaked camera light)');
  assert.notEqual(s.gloss, 'Camera Active');

  assert.deepEqual(pageErrors, []);
  await page.close();
});
