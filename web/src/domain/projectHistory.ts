import type { Project } from './model'

export type ProjectHistory = {
  past: Project[]
  future: Project[]
}

export const emptyProjectHistory = (): ProjectHistory => ({ past: [], future: [] })

export function recordProjectChange(history: ProjectHistory, current: Project, limit = 50): ProjectHistory {
  return { past: [...history.past, current].slice(-limit), future: [] }
}

export function undoProjectChange(history: ProjectHistory, current: Project): { project: Project; history: ProjectHistory } | null {
  if (!history.past.length) return null
  const project = history.past[history.past.length - 1]
  return { project, history: { past: history.past.slice(0, -1), future: [current, ...history.future] } }
}

export function redoProjectChange(history: ProjectHistory, current: Project, limit = 50): { project: Project; history: ProjectHistory } | null {
  if (!history.future.length) return null
  const project = history.future[0]
  return { project, history: { past: [...history.past, current].slice(-limit), future: history.future.slice(1) } }
}
