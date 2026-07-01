/**
 * Unit test for the pure caption helpers (SPEC-EDITORIAL §3.3). No browser — pins
 * createTikTokStyleCaptions paging, whitespace handling, and SRT round-trip.
 *
 * Run: pnpm --filter @motioncore/tests captions
 */
import { createTikTokStyleCaptions, parseSrt, serializeSrt, type Caption } from '@motioncore/core';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) process.stdout.write(`  ✓ ${name}\n`);
  else {
    failures++;
    process.stdout.write(`  ✗ ${name}${detail ? ` — ${detail}` : ''}\n`);
  }
}

const words: Caption[] = [
  { text: 'Hello', startMs: 0, endMs: 300, timestampMs: null, confidence: null },
  { text: ' world', startMs: 320, endMs: 600, timestampMs: null, confidence: null },
  { text: ' again', startMs: 2000, endMs: 2300, timestampMs: null, confidence: null },
];

// 1. Low combine threshold keeps a small gap together but splits the big one.
{
  const { pages } = createTikTokStyleCaptions({ captions: words, combineTokensWithinMilliseconds: 400 });
  check('paging: 3 words → 2 pages (gap > 400ms splits)', pages.length === 2, `got ${pages.length}`);
  check('paging: first page has 2 tokens', pages[0]?.tokens.length === 2);
  check('paging: first page text left-trimmed', pages[0]?.text === 'Hello world', `got "${pages[0]?.text}"`);
  check('paging: token whitespace preserved on non-first token', pages[0]?.tokens[1]?.text === ' world');
  check('paging: page timing spans its tokens', pages[0]?.startMs === 0 && pages[0]?.durationMs === 600);
}

// 2. High combine threshold merges everything onto one page.
{
  const { pages } = createTikTokStyleCaptions({ captions: words, combineTokensWithinMilliseconds: 5000 });
  check('paging: high threshold → 1 page', pages.length === 1, `got ${pages.length}`);
  check('paging: one page has all 3 tokens', pages[0]?.tokens.length === 3);
}

// 3. SRT round-trips.
{
  const srt = serializeSrt([
    { text: 'First line', startMs: 0, endMs: 1500, timestampMs: null, confidence: null },
    { text: 'Second line', startMs: 1500, endMs: 3200, timestampMs: null, confidence: null },
  ]);
  check('srt: serialized has arrow + index', /1\n00:00:00,000 --> 00:00:01,500\nFirst line/.test(srt));
  const parsed = parseSrt(srt);
  check('srt: round-trips to 2 captions', parsed.length === 2, `got ${parsed.length}`);
  check('srt: timings preserved', parsed[1]?.startMs === 1500 && parsed[1]?.endMs === 3200);
  check('srt: text preserved', parsed[1]?.text === 'Second line');
}

if (failures === 0) process.stdout.write('\n✔ PASS — caption helpers\n');
else {
  process.stdout.write(`\n✖ FAIL — ${failures} assertion(s)\n`);
  process.exit(1);
}
