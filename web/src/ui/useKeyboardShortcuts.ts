import { useEffect } from 'react'

type ShortcutAction = {
  key: string
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
  action: () => void
  description: string
}

/**
 * Hook for global keyboard shortcuts.
 * Ignores shortcuts when typing in input fields.
 */
export function useKeyboardShortcuts(shortcuts: ShortcutAction[]) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return
      }
      
      for (const shortcut of shortcuts) {
        const keyMatch = event.key.toLowerCase() === shortcut.key.toLowerCase()
        const ctrlMatch = shortcut.ctrl ? (event.ctrlKey || event.metaKey) : !event.ctrlKey && !event.metaKey
        const shiftMatch = shortcut.shift ? event.shiftKey : !event.shiftKey
        const altMatch = shortcut.alt ? event.altKey : !event.altKey
        
        if (keyMatch && ctrlMatch && shiftMatch && altMatch) {
          event.preventDefault()
          shortcut.action()
          return
        }
      }
    }
    
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [shortcuts])
}

/**
 * Default shortcuts for the CAD application.
 */
export function getDefaultShortcuts(actions: {
  undo: () => void
  redo: () => void
  delete: () => void
  duplicate: () => void
  exportDxf: () => void
  exportProject: () => void
  toggle3D: () => void
  fitView: () => void
  newProject: () => void
}): ShortcutAction[] {
  return [
    { key: 'z', ctrl: true, action: actions.undo, description: 'Deshacer' },
    { key: 'y', ctrl: true, action: actions.redo, description: 'Rehacer' },
    { key: 'z', ctrl: true, shift: true, action: actions.redo, description: 'Rehacer' },
    { key: 'Delete', action: actions.delete, description: 'Eliminar selección' },
    { key: 'd', ctrl: true, action: actions.duplicate, description: 'Duplicar selección' },
    { key: 's', ctrl: true, action: actions.exportProject, description: 'Exportar proyecto' },
    { key: 'e', ctrl: true, action: actions.exportDxf, description: 'Exportar DXF' },
    { key: '3', action: actions.toggle3D, description: 'Alternar 2D/3D' },
    { key: 'f', action: actions.fitView, description: 'Encuadrar vista' },
    { key: 'n', ctrl: true, action: actions.newProject, description: 'Nuevo proyecto' },
  ]
}
