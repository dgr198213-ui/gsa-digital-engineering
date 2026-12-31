import { describe, expect, it } from 'vitest'
import { createProject } from './model'
import { emptyProjectHistory, recordProjectChange, redoProjectChange, undoProjectChange } from './projectHistory'

describe('project undo and redo history', () => {
  it('records a bounded history and clears redo after a new change', () => {
    const first = createProject('First')
    const second = { ...first, name: 'Second' }
    const third = { ...second, name: 'Third' }
    const history = recordProjectChange(recordProjectChange(emptyProjectHistory(), first), second)
    expect(history.past.map(project => project.name)).toEqual(['First', 'Second'])
    expect(recordProjectChange({ ...history, future: [first] }, third).future).toEqual([])
  })

  it('undoes and redoes changes without losing either snapshot', () => {
    const first = createProject('First')
    const second = { ...first, name: 'Second' }
    const third = { ...second, name: 'Third' }
    const history = recordProjectChange(recordProjectChange(emptyProjectHistory(), first), second)
    const undone = undoProjectChange(history, third)
    expect(undone?.project.name).toBe('Second')
    expect(undone?.history.future.map(project => project.name)).toEqual(['Third'])
    const redone = redoProjectChange(undone!.history, second)
    expect(redone?.project.name).toBe('Third')
    expect(redone?.history.past.map(project => project.name)).toEqual(['First', 'Second'])
  })

  it('returns null when no undo or redo operation is available', () => {
    const project = createProject()
    const history = emptyProjectHistory()
    expect(undoProjectChange(history, project)).toBeNull()
    expect(redoProjectChange(history, project)).toBeNull()
  })
})
