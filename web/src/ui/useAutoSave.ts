import { useEffect, useRef } from 'react'
import type { Project } from '../domain/model'
import { serializeProject, parseProject } from '../persistence/projectJson'

const STORAGE_KEY = 'res-autosave'
const STORAGE_TIMESTAMP_KEY = 'res-autosave-timestamp'

/**
 * Hook for auto-saving project to localStorage.
 * Saves with debounce to avoid excessive writes.
 */
export function useAutoSave(project: Project, enabled = true) {
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  
  useEffect(() => {
    if (!enabled) return
    
    // Clear existing timeout
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
    }
    
    // Debounce save by 2 seconds
    saveTimeoutRef.current = setTimeout(() => {
      try {
        const serialized = serializeProject(project)
        localStorage.setItem(STORAGE_KEY, serialized)
        localStorage.setItem(STORAGE_TIMESTAMP_KEY, new Date().toISOString())
      } catch (e) {
        console.warn('Auto-save failed:', e)
      }
    }, 2000)
    
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current)
      }
    }
  }, [project, enabled])
}

/**
 * Loads the auto-saved project from localStorage.
 * Returns null if no saved project exists or if parsing fails.
 */
export function loadAutoSavedProject(): Project | null {
  try {
    const serialized = localStorage.getItem(STORAGE_KEY)
    if (!serialized) return null
    return parseProject(serialized)
  } catch {
    return null
  }
}

/**
 * Gets the timestamp of the last auto-save.
 */
export function getAutoSaveTimestamp(): string | null {
  return localStorage.getItem(STORAGE_TIMESTAMP_KEY)
}

/**
 * Clears the auto-saved project.
 */
export function clearAutoSave(): void {
  localStorage.removeItem(STORAGE_KEY)
  localStorage.removeItem(STORAGE_TIMESTAMP_KEY)
}

/**
 * Checks if there is an auto-saved project available.
 */
export function hasAutoSavedProject(): boolean {
  return localStorage.getItem(STORAGE_KEY) !== null
}
