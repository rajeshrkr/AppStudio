import { createContext, useContext } from 'react';

/**
 * Shared designer state for canvas, outline and panels:
 * { design, selectedId, select, indicator, nameById, layoutWidth, activeTabs, setActiveTab, actions }
 */
export const DesignerContext = createContext(null);

export function useDesigner() {
  const ctx = useContext(DesignerContext);
  if (!ctx) throw new Error('useDesigner must be used inside the designer workspace');
  return ctx;
}

export const ROOT_REF = Object.freeze({ parentId: null, slot: null });
