/**
 * Unit test for the data adapters (SPEC-EDITORIAL §E.2 / §11 batch/matrix). Pure —
 * pins CSV parsing (quotes, coercion) that the matrix runner depends on.
 *
 * Run: pnpm --filter @motioncore/tests data
 */
import { parseCsv } from '@motioncore/data';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) process.stdout.write(`  ✓ ${name}\n`);
  else {
    failures++;
    process.stdout.write(`  ✗ ${name}${detail ? ` — ${detail}` : ''}\n`);
  }
}

// 1. Basic rows + header + numeric coercion.
{
  const rows = parseCsv('id,label,value\npar,Paris,42\ntok,Tokyo,7');
  check('csv: 2 rows', rows.length === 2, `got ${rows.length}`);
  check('csv: header keys', rows[0]!.id === 'par' && rows[0]!.label === 'Paris');
  check('csv: numeric coercion', rows[0]!.value === 42 && typeof rows[0]!.value === 'number');
}

// 2. Quoted fields with commas + escaped quotes.
{
  const rows = parseCsv('name,quote\n"Doe, John","He said ""hi"""');
  check('csv: quoted comma kept', rows[0]!.name === 'Doe, John', `got ${JSON.stringify(rows[0]!.name)}`);
  check('csv: escaped quote', rows[0]!.quote === 'He said "hi"', `got ${JSON.stringify(rows[0]!.quote)}`);
}

// 3. CRLF + trailing newline + booleans.
{
  const rows = parseCsv('a,b\r\n1,true\r\n2,false\r\n');
  check('csv: CRLF → 2 rows', rows.length === 2, `got ${rows.length}`);
  check('csv: boolean coercion', rows[0]!.b === true && rows[1]!.b === false);
}

if (failures === 0) process.stdout.write('\n✔ PASS — data adapters\n');
else {
  process.stdout.write(`\n✖ FAIL — ${failures} assertion(s)\n`);
  process.exit(1);
}
