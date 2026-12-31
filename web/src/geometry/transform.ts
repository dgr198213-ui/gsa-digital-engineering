import type { Point } from '../domain/model'

export type Transform = { origin: Point; scale: number }

export function worldToScreen(point: Point, transform: Transform, height: number): Point {
  return {
    x: (point.x - transform.origin.x) * transform.scale,
    y: height - (point.y - transform.origin.y) * transform.scale,
  }
}

export function screenToWorld(point: Point, transform: Transform, height: number): Point {
  return {
    x: point.x / transform.scale + transform.origin.x,
    y: (height - point.y) / transform.scale + transform.origin.y,
  }
}

export function normalizeRect(a: Point, b: Point) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  }
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}
