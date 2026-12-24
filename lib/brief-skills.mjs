// Brief generation uses pstack's analysis skills directly. The nathan-mode output skills are
// temporarily left out of the prompt for this pure-pstack experiment.

import fs from 'node:fs'
import path from 'node:path'
import { NSTACK_ROOT } from './paths.mjs'

export const PSTACK_SKILLS_BY_DIM = {
  project: ['how', 'why', 'recall', 'in-your-own-words'],
  task: ['how', 'why', 'recall'],
  worktree: ['how', 'recall'],
  branch: ['why', 'how'],
  pr: ['why', 'how', 'blast-radius'],
}

export const OUTPUT_SKILL_BY_DIM = {
  project: 'project-status',
  task: 'task-status',
  worktree: 'worktree-status',
  branch: 'branch-status',
  pr: 'pr-status',
}

function readSkill(name) {
  const file = path.join(NSTACK_ROOT, 'skills', name, 'SKILL.md')
  try {
    return fs.readFileSync(file, 'utf8').trim()
  } catch {
    return ''
  }
}

export function briefSkillNames(dim) {
  const resolved = OUTPUT_SKILL_BY_DIM[dim] ? dim : 'task'
  return [...PSTACK_SKILLS_BY_DIM[resolved]]
}

export function loadBriefSkillText(dim) {
  const resolved = OUTPUT_SKILL_BY_DIM[dim] ? dim : 'task'
  const sections = []
  for (const name of PSTACK_SKILLS_BY_DIM[resolved]) {
    const text = readSkill(name)
    if (text) sections.push(`### pstack skill: ${name}\n\n${text}`)
  }
  return sections.join('\n\n')
}
