// Generates packages/tests/src/fixtures/assets/alpha.webm — a 2s 320x180
// VP9-alpha clip (left half fully transparent, right half opaque testsrc2) used
// by media-extract-test.ts as the regression asset for the VP9-alpha decoder
// fix: ffmpeg's NATIVE vp9 decoder silently drops the alpha side stream, so
// only the encoder's libvpx-vp9 retry ladder extracts this clip with its
// transparency intact.
//
// Determinism: a fixed lavfi source (no wall clock, no capture device),
// -threads 1, and bitexact flags (no DateUTC, no random SegmentUID, no encoder
// version strings in the container) — running the script twice produces
// byte-identical output for a given ffmpeg-static binary.
//
//   node packages/tests/scripts/make-alpha-webm.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// ffmpeg-static is a dependency of @motioncore/encoder, not of the tests
// package — resolve it from the encoder package's context (the same idiom
// make-test-font.mjs uses for opentype.js via motion-kernel).
const requireFromEncoder = createRequire(new URL('../../encoder/package.json', import.meta.url));
const ffmpeg = process.env.FFMPEG_BIN ?? requireFromEncoder('ffmpeg-static');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'src', 'fixtures', 'assets', 'alpha.webm');
mkdirSync(path.dirname(OUT), { recursive: true });

const args = [
  '-y',
  '-f', 'lavfi',
  '-i', 'testsrc2=size=320x180:rate=30',
  // Give the frame an alpha plane, then carve it: left half fully transparent
  // (a=0), right half fully opaque (a=255); RGB passes through untouched. The
  // single quotes are consumed by ffmpeg's own filter-arg tokenizer (no shell here).
  '-vf', "format=yuva420p,geq=a='if(gt(X,W/2),255,0)':r='r(X,Y)':g='g(X,Y)':b='b(X,Y)'",
  '-c:v', 'libvpx-vp9',
  '-pix_fmt', 'yuva420p',
  '-threads', '1', // single-threaded encode: byte-stable regardless of core count
  '-t', '2',
  '-fflags', '+bitexact', // muxer: no wall-clock DateUTC / random UIDs
  '-flags:v', '+bitexact',
  OUT,
];

const res = spawnSync(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
if (res.status !== 0) {
  process.stderr.write(String(res.stderr));
  process.stderr.write(`\nffmpeg exited ${res.status}\n`);
  process.exit(1);
}

// Sanity: re-open the clip with the libvpx-vp9 decoder and confirm ffmpeg sees
// an alpha pixel format (yuva420p) — i.e. the alpha side stream really exists.
const probe = spawnSync(
  ffmpeg,
  ['-c:v', 'libvpx-vp9', '-i', OUT, '-frames:v', '1', '-f', 'null', '-'],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
const stderr = String(probe.stderr);
if (!stderr.includes('yuva420p')) {
  process.stderr.write(stderr);
  process.stderr.write('\nExpected yuva420p in the decoded stream info — alpha missing?\n');
  process.exit(1);
}

const bytes = readFileSync(OUT);
const sha = createHash('sha256').update(bytes).digest('hex');
process.stdout.write(`wrote ${OUT} (${bytes.length} bytes, yuva420p confirmed)\nsha256 ${sha}\n`);
