# Glossary explainers — inspired by the web's most-loved animated explainers

Five self-contained motioncore compositions, each teaching one term from the
[bitcoinmachine.cc](https://bitcoinmachine.cc) glossary in the visual language of
a different iconic YouTube explainer style. All 1920×1080 @ 30fps, no external
assets (pure inline SVG/CSS), determinism-safe (no `scale()`/blur on text).

| File | Source | Composition id | Term (module) | The idea |
|------|--------|----------------|---------------|----------|
| `01-sha256-kurzgesagt.mp4` | **Kurzgesagt – In a Nutshell** | `sha256` | SHA-256 / hash function (m5) | A friendly one-way *machine*: pour anything in, always 256 bits out, never runs backwards. Parallax starfield, cosmic scale gags, the avalanche effect. |
| `02-cscriptnum-3blue1brown.mp4` | **3Blue1Brown** (Manim) | `cscriptnum` | CScriptNum (m2) | Watch a decimal number *morph* into the little-endian bytes Bitcoin stores. Glowing number line, the single sign-bit, "zero is empty", a pi-creature. |
| `03-multisig-teded.mp4` | **TED-Ed** | `multisig` | OP_CHECKMULTISIG (m8) | A paper-cutout fable: a council of N guardians, any M may open the vault — and the historic dummy-`OP_0` quirk nobody ever fixed. |
| `04-booleans-vox.mp4` | **Vox** | `booleans` | Boolean truthiness (m3) | Editorial motion-graphics: the counterintuitive rule that only `[]` and `[0x80]` are false. Highlighter swipes, hand-drawn annotations, kinetic type. |
| `05-stack-friendly.mp4` | **Dropbox/Airbnb** startup explainer | `stack` | Stack / LIFO (m1) | The cozy stack-of-plates metaphor: push, pop, last-in-first-out, and the `OP_2 OP_3 OP_ADD → 5` money shot. Warm pastel, a rounded character. |

## Bonus — `06-pharma-vox.mp4` (report adaptation)

A **Vox**-style editorial cut of the ΑΣΔΑ report *«Φαρμακευτικά Προϊόντα — Ελληνικές
Εξαγωγές προς Όλες τις Χώρες»* (HS 30 / NACE C21 · ΒΑΑ/ΟΧΕ ΑΣΔΑ · Παρατηρητήριο
Εξωστρέφειας · June 2026), composition id `pharma-vox` (1920×1080 @ 30fps, ~62s). Same
"exercise **every** Vox signature" brief as `booleans-vox`, re-skinned to the report's
navy/gold/teal palette and driven by its real figures: the global giant ($760bn market,
6.3% CAGR), the exporter bar-race, an animated export map (Athens → Germany/US), Greece's
rise ($1.38→$3.04bn, 8.2% CAGR), the re-exports **gotcha** (⅔ are parallel trade; the real
base is €1.3bn GVA vs Germany's €25.7bn), the EU-reform timeline (Bolar/«8+1»), and a CPhI
sign-off. Greek text throughout. Assets under `public/pharma-vox/`: two hand-authored
archival SVG beds + a generated abstract b-roll (`pv-broll.mp4`).

## Source

Each composition lives in `examples/basic-promo/src/<id>.tsx` and registers its
`id` via a side-effect import in `src/index.tsx`.

## Re-render / preview

```sh
# from examples/basic-promo, with MOTIONCORE_CHROME set to your Chrome path
motioncore render sha256 video-out/01-sha256-kurzgesagt.mp4 --concurrency 6
motioncore still  booleans thumb.png --frame 520     # single frame
motioncore studio                                    # scrub any id live in the browser
```

Built with [motioncore](../../..). These are silent by design; a VO/music bed can
be muxed in post (see the `bitcoinmachine` render notes) as a follow-up.
