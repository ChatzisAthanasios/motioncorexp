// @motioncore/skills — locate and enumerate the shipped agent skills.
import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Absolute path to the directory of shipped skill markdown files. */
export const skillsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills');

export interface SkillInfo {
  name: string;
  description: string;
  file: string;
}

/** List the shipped skills (name + description parsed from front-matter). */
export function listSkills(): SkillInfo[] {
  return readdirSync(skillsDir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const file = path.join(skillsDir, f);
      const text = readFileSync(file, 'utf8');
      const name = /name:\s*(.+)/.exec(text)?.[1]?.trim() ?? path.basename(f, '.md');
      const description = /description:\s*(.+)/.exec(text)?.[1]?.trim() ?? '';
      return { name, description, file };
    });
}
