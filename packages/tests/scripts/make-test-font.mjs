// Generates packages/tests/src/fixtures/assets/test-font.ttf — a tiny,
// fully deterministic TTF used by the tier4-kit continuity fixture
// (TextOutline / ScalePop / ChromeText / OutlineWriteOn need a real font file,
// no font ships in the repo, and the proxy blocks binary downloads).
//
// The glyphs are simple slab/stencil letterforms built from straight-line
// contours (real geometry, not empty boxes): uppercase M O T I N, lowercase
// o p i n, '!', space, .notdef. Enough for the fixture strings
// "MOTION", "pop!", "onion".
//
// Determinism: no randomness, and Date is pinned to a constant for the
// duration of font serialization because opentype.js stamps head.modified
// with wall-clock time. `createdTimestamp: 0` pins head.created. Running the
// script twice produces byte-identical output.
//
//   node packages/tests/scripts/make-test-font.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// opentype.js is a dependency of @motioncore/motion-kernel, not of the tests
// package — resolve it from the motion-kernel package's context.
const requireFromKernel = createRequire(
  new URL('../../motion-kernel/package.json', import.meta.url),
);
const opentype = requireFromKernel('opentype.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'src', 'fixtures', 'assets', 'test-font.ttf');

/* ---------------------------------------------------------------- glyphs --
 * Font units: unitsPerEm 1000, ascender 800, descender -200, y-up,
 * baseline at 0. Cap height 700, x-height 500.
 * Winding: outer contours clockwise (in y-up terms), holes counterclockwise,
 * so nonzero fill renders solids with holes correctly.
 */

/** Append one closed straight-line contour to an opentype Path. */
function poly(p, points) {
  const [first, ...rest] = points;
  p.moveTo(first[0], first[1]);
  for (const [x, y] of rest) p.lineTo(x, y);
  p.close();
}

function makePath(contours) {
  const p = new opentype.Path();
  for (const c of contours) poly(p, c);
  return p;
}

const GLYPHS = [
  {
    name: '.notdef',
    advanceWidth: 600,
    contours: [
      // Hollow box — the conventional .notdef, drawn as a real two-contour ring.
      [[50, 0], [50, 700], [550, 700], [550, 0]],
      [[130, 80], [470, 80], [470, 620], [130, 620]],
    ],
  },
  { name: 'space', unicode: 0x20, advanceWidth: 260, contours: [] },
  {
    name: 'exclam',
    unicode: 0x21, // '!'
    advanceWidth: 240,
    contours: [
      [[0, 240], [0, 700], [120, 700], [120, 240]], // bar
      [[0, 0], [0, 120], [120, 120], [120, 0]], // dot
    ],
  },
  {
    name: 'I',
    unicode: 0x49,
    advanceWidth: 440,
    contours: [
      [[60, 580], [60, 700], [380, 700], [380, 580]], // top serif bar
      [[160, 120], [160, 580], [280, 580], [280, 120]], // stem
      [[60, 0], [60, 120], [380, 120], [380, 0]], // bottom serif bar
    ],
  },
  {
    name: 'M',
    unicode: 0x4d,
    advanceWidth: 640,
    contours: [
      [
        [0, 0], [0, 700], [160, 700], [280, 400], [400, 700], [560, 700],
        [560, 0], [440, 0], [440, 480], [330, 220], [230, 220], [120, 480], [120, 0],
      ],
    ],
  },
  {
    name: 'N',
    unicode: 0x4e,
    advanceWidth: 640,
    contours: [
      [
        [0, 0], [0, 700], [150, 700], [410, 270], [410, 700], [560, 700],
        [560, 0], [410, 0], [150, 430], [150, 0],
      ],
    ],
  },
  {
    name: 'O',
    unicode: 0x4f,
    advanceWidth: 640,
    contours: [
      [[0, 0], [0, 700], [560, 700], [560, 0]],
      [[120, 120], [440, 120], [440, 580], [120, 580]],
    ],
  },
  {
    name: 'T',
    unicode: 0x54,
    advanceWidth: 640,
    contours: [
      [[0, 700], [560, 700], [560, 580], [340, 580], [340, 0], [220, 0], [220, 580], [0, 580]],
    ],
  },
  {
    name: 'i',
    unicode: 0x69,
    advanceWidth: 240,
    contours: [
      [[60, 0], [60, 500], [180, 500], [180, 0]], // stem
      [[60, 580], [60, 700], [180, 700], [180, 580]], // dot
    ],
  },
  {
    name: 'n',
    unicode: 0x6e,
    advanceWidth: 520,
    contours: [
      [[0, 0], [0, 500], [440, 500], [440, 0], [320, 0], [320, 380], [120, 380], [120, 0]],
    ],
  },
  {
    name: 'o',
    unicode: 0x6f,
    advanceWidth: 520,
    contours: [
      [[0, 0], [0, 500], [440, 500], [440, 0]],
      [[110, 110], [330, 110], [330, 390], [110, 390]],
    ],
  },
  {
    name: 'p',
    unicode: 0x70,
    advanceWidth: 520,
    contours: [
      [[0, -200], [0, 500], [120, 500], [120, -200]], // descender stem
      [[0, 0], [0, 500], [440, 500], [440, 0]], // bowl outer (overlaps stem; nonzero fill unions)
      [[120, 110], [320, 110], [320, 390], [120, 390]], // bowl hole
    ],
  },
];

/* ------------------------------------------------------------ build font -- */

const glyphs = GLYPHS.map(
  (g) =>
    new opentype.Glyph({
      name: g.name,
      unicode: g.unicode,
      advanceWidth: g.advanceWidth,
      path: makePath(g.contours),
    }),
);

const font = new opentype.Font({
  familyName: 'MotioncoreTest',
  styleName: 'Regular',
  unitsPerEm: 1000,
  ascender: 800,
  descender: -200,
  createdTimestamp: 0, // pins head.created
  glyphs,
});

// opentype.js stamps head.modified from the wall clock at serialization time.
// Pin Date to a constant while serializing so the output is byte-stable.
const RealDate = Date;
const FIXED_MS = 0; // 1970-01-01T00:00:00Z
class FixedDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(FIXED_MS);
    else super(...args);
  }
  static now() {
    return FIXED_MS;
  }
}
let bytes;
globalThis.Date = FixedDate;
try {
  bytes = Buffer.from(font.toArrayBuffer());
} finally {
  globalThis.Date = RealDate;
}

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, bytes);
const sha = createHash('sha256').update(bytes).digest('hex');
process.stdout.write(`wrote ${OUT} (${bytes.length} bytes, ${glyphs.length} glyphs)\nsha256 ${sha}\n`);
