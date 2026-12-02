// Single source of truth for world height so terrain, props, water and the
// camera agree. The extracted 1024 mask is a ground-paint map, not elevation,
// so elevation stays procedural (coherent rolling valley).
import { terrainHeight } from '../shaders/noise';

export function setHeightData(_data: Uint8Array, _worldSize: number) { /* retained for API compatibility */ }
export function hasHeightData() { return true; }
export function heightAt(x: number, z: number): number {
  return terrainHeight(x, z);
}
