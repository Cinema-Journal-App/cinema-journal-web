import L from 'leaflet'
import { comparableName } from './brands'
import { regionAliases } from './cinemaLocation'
import type { Point } from './viewingMap'

/** Natural Earth 5.1.1。坐标为 Web Mercator 在第 8 级的世界像素。 */
interface Earth { land: number[][]; lakes: number[][]; rivers: number[][] }
interface Outlines { land: Path2D; lakes: Path2D; rivers: Path2D }

function paths(lines: number[][], closed: boolean) {
  const path = new Path2D()
  for (const line of lines) {
    path.moveTo(line[0], line[1])
    for (let i = 2; i < line.length; i += 2) path.lineTo(line[i], line[i + 1])
    if (closed) path.closePath()
  }
  return path
}

let drawing: Outlines | undefined

class OutlineLayer extends L.GridLayer {
  private drawing: Outlines
  private dark: boolean
  constructor(drawing: Outlines, dark: boolean) {
    super({ attribution: 'Natural Earth', updateWhenIdle: true })
    this.drawing = drawing
    this.dark = dark
  }

  protected createTile({ x, y, z }: L.Coords) {
    const tile = document.createElement('canvas')
    const ratio = Math.min(2, window.devicePixelRatio)
    tile.width = tile.height = 256 * ratio
    const ctx = tile.getContext('2d')!
    const water = this.dark ? '#152737' : '#b9dae9'
    const scale = 2 ** (z - 8)
    ctx.fillStyle = water
    ctx.fillRect(0, 0, tile.width, tile.height)
    ctx.setTransform(ratio * scale, 0, 0, ratio * scale, -x * tile.width, -y * tile.height)
    ctx.fillStyle = this.dark ? '#374438' : '#e6ecd7'
    ctx.fill(this.drawing.land)
    ctx.lineWidth = 0.85 / scale
    ctx.strokeStyle = this.dark ? '#4d6354' : '#bbcdaa'
    ctx.stroke(this.drawing.land)
    ctx.fillStyle = ctx.strokeStyle = water
    ctx.fill(this.drawing.lakes)
    ctx.stroke(this.drawing.rivers)
    return tile
  }
}

export async function outlineLayer(dark: boolean, signal: AbortSignal) {
  if (!drawing) {
    const response = await fetch(import.meta.env.BASE_URL + 'maps/earth.json', { signal })
    const data: Earth = await response.json()
    drawing = { land: paths(data.land, true), lakes: paths(data.lakes, true), rivers: paths(data.rivers, false) }
  }
  return new OutlineLayer(drawing, dark)
}

let centers: Record<string, [number, number]> | undefined

export async function localCenters(cities: string[], signal: AbortSignal) {
  if (!centers) {
    const response = await fetch(import.meta.env.BASE_URL + 'maps/cities.json', { signal })
    centers = await response.json() as Record<string, [number, number]>
  }
  const result: Record<string, Point> = {}
  for (const city of cities) {
    const key = comparableName(city.replace(/市$/, ''))
    const point = centers[key] ?? regionAliases(city).map(k => centers![k]).find(Boolean)
    if (point) result[city] = { latitude: point[0], longitude: point[1] }
  }
  return result
}
