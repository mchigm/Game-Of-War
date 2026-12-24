/**
 * Editor tool registry — the extensibility point for the map editor. Tools are
 * data (id/name + paint behaviour); new tools/custom tiles can be registered
 * without touching the editor loop. Pure, testable.
 */

import { TILE_FLOOR } from '../sim/map.ts';

export interface MapEditorTool {
  id: string;
  name: string;
  /** Map the selected tile to the tile to write; return `null` to not paint (pick). */
  paint(selectedTile: number): number | null;
}

export class ToolRegistry {
  private readonly tools = new Map<string, MapEditorTool>();

  register(tool: MapEditorTool): void {
    this.tools.set(tool.id, tool);
  }

  get(id: string): MapEditorTool | undefined {
    return this.tools.get(id);
  }

  has(id: string): boolean {
    return this.tools.has(id);
  }

  ids(): string[] {
    return [...this.tools.keys()];
  }
}

export const DEFAULT_TOOLS: MapEditorTool[] = [
  { id: 'brush', name: 'Brush', paint: (t) => t },
  { id: 'eraser', name: 'Eraser', paint: () => TILE_FLOOR },
  { id: 'eyedropper', name: 'Eyedropper', paint: () => null },
];

export function defaultRegistry(): ToolRegistry {
  const reg = new ToolRegistry();
  for (const tool of DEFAULT_TOOLS) reg.register(tool);
  return reg;
}
