#!/usr/bin/env node
// ============================================================
//  ASHGLYPH — voice the story with ElevenLabs.
//  Reads the cast and lines from js/vo.js, writes audio/vo/<id>.mp3 and js/vo-index.js.
//
//    ELEVENLABS_API_KEY=... node tools/voiceover.mjs            # voice new or changed lines
//    ELEVENLABS_API_KEY=... node tools/voiceover.mjs --force    # re-voice everything
//    node tools/voiceover.mjs --only p1,p2 --model eleven_v3    # a few lines, another model
//
//  The key needs the "Text to Speech" permission. Unchanged lines are skipped
//  (a hash of text + voice + settings is kept in the index), so re-runs cost nothing.
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const FORCE = args.includes('--force');
const ONLY = opt('--only')?.split(',');
const MODEL = opt('--model') || process.env.ELEVEN_MODEL || 'eleven_multilingual_v2';
const FORMAT = 'mp3_44100_96';
const KEY = process.env.ELEVENLABS_API_KEY || process.env.XI_API_KEY;
if (!KEY) { console.error('Set ELEVENLABS_API_KEY'); process.exit(1); }

// load VO_CAST / VO_LINES from the game's own source
const src = fs.readFileSync(path.join(ROOT, 'js/vo.js'), 'utf8').split('const VO = {')[0];
const ctx = {}; vm.createContext(ctx);
vm.runInContext(src + '\nthis.VO_CAST = VO_CAST; this.VO_LINES = VO_LINES;', ctx);
const { VO_CAST, VO_LINES } = ctx;

const outDir = path.join(ROOT, 'audio/vo');
fs.mkdirSync(outDir, { recursive: true });
const idxFile = path.join(ROOT, 'js/vo-index.js');
let index = {};
try { index = JSON.parse(fs.readFileSync(idxFile, 'utf8').match(/VO_INDEX = (\{[\s\S]*\});/)[1]); } catch { index = {}; }

const duration = (file) => {
  try { return +(+execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim()).toFixed(2); }
  catch { return +(fs.statSync(file).size * 8 / 96000).toFixed(2); } // 96 kbps estimate
};
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function tts(line, cast) {
  const body = { text: line.text, model_id: MODEL, voice_settings: { use_speaker_boost: true, ...cast.settings } };
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${cast.voice}?output_format=${FORMAT}`, {
      method: 'POST', headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' }, body: JSON.stringify(body),
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    const msg = await res.text();
    if ((res.status === 429 || res.status >= 500) && attempt < 5) { await sleep(1500 * attempt); continue; }
    throw new Error(`${line.id}: HTTP ${res.status} ${msg.slice(0, 300)}`);
  }
}

let made = 0, chars = 0;
for (const line of VO_LINES) {
  if (ONLY && !ONLY.includes(line.id)) continue;
  const cast = VO_CAST[line.who];
  const hash = crypto.createHash('sha1').update(JSON.stringify([line.text, cast.voice, cast.settings, MODEL])).digest('hex').slice(0, 12);
  const file = path.join(outDir, line.id + '.mp3');
  if (!FORCE && index[line.id]?.hash === hash && fs.existsSync(file)) continue;
  process.stdout.write(`${line.id} (${cast.name}, ${line.text.length} chars)… `);
  fs.writeFileSync(file, await tts(line, cast));
  index[line.id] = { dur: duration(file), hash };
  console.log(index[line.id].dur + ' s');
  made++; chars += line.text.length;
}
// drop lines that no longer exist
for (const id of Object.keys(index)) if (!VO_LINES.some(l => l.id === id)) { delete index[id]; fs.rmSync(path.join(outDir, id + '.mp3'), { force: true }); }
fs.writeFileSync(idxFile, `'use strict';\n// recorded voice lines: id -> { dur: seconds }. Rewritten by tools/voiceover.mjs.\nwindow.VO_INDEX = ${JSON.stringify(index, null, 1)};\n`);
console.log(`voiced ${made} line(s), ${chars} characters; ${Object.keys(index).length}/${VO_LINES.length} lines have audio`);
