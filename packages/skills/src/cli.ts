#!/usr/bin/env node
// motioncore-skills — install Motioncore agent skills into Claude Code / Cursor / Codex.
//   npx @motioncore/skills add --all
//   npx @motioncore/skills add faceless-explainer data-recap --target cursor
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { listSkills } from './index.js';

type Target = 'claude' | 'cursor' | 'codex';

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}
function opt(name: string, dflt?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
}

async function writeSkill(target: Target, baseDir: string, name: string, body: string): Promise<string> {
  if (target === 'claude') {
    const dir = path.join(baseDir, '.claude', 'skills', name);
    await mkdir(dir, { recursive: true });
    const out = path.join(dir, 'SKILL.md');
    await writeFile(out, body, 'utf8');
    return out;
  }
  if (target === 'cursor') {
    const dir = path.join(baseDir, '.cursor', 'rules');
    await mkdir(dir, { recursive: true });
    const out = path.join(dir, `${name}.mdc`);
    await writeFile(out, body, 'utf8');
    return out;
  }
  const dir = path.join(baseDir, '.codex', 'skills');
  await mkdir(dir, { recursive: true });
  const out = path.join(dir, `${name}.md`);
  await writeFile(out, body, 'utf8');
  return out;
}

async function main(): Promise<void> {
  const cmd = process.argv[2];
  const skills = listSkills();

  if (cmd === 'list' || !cmd) {
    console.log('Motioncore agent skills:\n');
    for (const s of skills) console.log(`  /${s.name.padEnd(20)} ${s.description.slice(0, 80)}`);
    console.log('\nInstall:  npx @motioncore/skills add --all [--target claude|cursor|codex]');
    return;
  }

  if (cmd === 'add') {
    const target = (opt('target', 'claude') as Target) ?? 'claude';
    const baseDir = path.resolve(opt('dir', process.cwd())!);
    const requested = process.argv.slice(3).filter((a) => !a.startsWith('--') && a !== process.argv[process.argv.indexOf('--target') + 1] && a !== process.argv[process.argv.indexOf('--dir') + 1]);
    const chosen = flag('all') || requested.length === 0 ? skills : skills.filter((s) => requested.includes(s.name));
    if (chosen.length === 0) {
      console.error(`No matching skills. Available: ${skills.map((s) => s.name).join(', ')}`);
      process.exit(1);
    }
    for (const s of chosen) {
      const body = await readFile(s.file, 'utf8');
      const out = await writeSkill(target, baseDir, s.name, body);
      console.log(`✔ /${s.name} → ${path.relative(process.cwd(), out)}`);
    }
    console.log(`\nInstalled ${chosen.length} skill(s) for ${target}. Restart the tool to pick them up.`);
    return;
  }

  console.error(`Unknown command "${cmd}". Use: list | add`);
  process.exit(1);
}

main().catch((err: unknown) => {
  console.error(`✖ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
