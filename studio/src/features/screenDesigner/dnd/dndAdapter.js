/**
 * The only module that knows about @dnd-kit (decision D-11). Designer code uses these helpers,
 * so changing the drag-and-drop library later touches this file only.
 */
import { DndContext, DragOverlay, MeasuringStrategy, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';

export { DndContext, DragOverlay, useDraggable, useDroppable };

/**
 * Re-measure drop targets during a drag: the canvas layout shifts while dragging (drop indicators,
 * the dragged component's placeholder, auto-scroll), and stale rectangles would drop one slot off.
 */
export const DESIGNER_MEASURING = { droppable: { strategy: MeasuringStrategy.Always } };

/** Pointer sensor with a small movement threshold so a click still selects. */
export function useDesignerSensors() {
  return useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
}

/** Drag/drop ids and payloads used across the designer. */
export const dndIds = {
  palette: (key) => `palette:${key}`,
  dragNode: (id) => `drag:${id}`,
  dropNode: (id) => `drop:${id}`,
  zone: (ref) => `zone:${ref.parentId || 'root'}:${ref.slot || '_'}`,
};

/**
 * Collision detection: of all drop targets under the pointer, pick the innermost (smallest area),
 * skipping the dragged component and everything inside it.
 */
export function createInnermostCollision(getExcludedOwners) {
  return (args) => {
    const excluded = getExcludedOwners();
    const hits = pointerWithin(args).filter((hit) => {
      const owner = hit.data?.droppableContainer?.data?.current?.ownerId;
      return !owner || !excluded.has(owner);
    });
    return hits
      .map((hit) => {
        const rect = args.droppableRects.get(hit.id);
        return { hit, area: rect ? rect.width * rect.height : Number.MAX_SAFE_INTEGER };
      })
      .sort((a, b) => a.area - b.area)
      .map((x) => x.hit);
  };
}

/** Current pointer position during a drag event. */
export function pointerOf(event) {
  const start = event.activatorEvent;
  if (!start || start.clientY === undefined) return null;
  return { x: start.clientX + event.delta.x, y: start.clientY + event.delta.y };
}
