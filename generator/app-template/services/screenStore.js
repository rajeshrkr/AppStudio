import { create } from 'zustand';

/**
 * State of one screen (shared by every generated screen; screens/<screen>.logic.js creates it).
 *
 * Generated code uses the component NAMES you see in the Studio (seatPicker, signInButton).
 * Inside, the state is kept by design id (cmp_...), the same as the Studio preview, so the action steps behave the same.
 *
 *   components  { [designId]: { value, rows, text, loading, error, ... } }  what each component shows
 *   variables   { [variableId]: value }                                        screen variables
 *   pendingRequests                                                           data calls running (loading overlay)
 *
 * @param names        { componentName: designId } of the screen
 * @param initialState () => ({ components, variables }) when the screen opens
 */
export function createScreenStore(names, initialState) {
  const idOf = (name) => {
    const id = names[name];
    if (!id) throw new Error(`This screen has no component named "${name}".`);
    return id;
  };

  return create((set, get) => ({
    ...initialState(),
    pendingRequests: 0,
    requestControllers: new Set(),

    // ---- by name (generated code) ----------------------------------------------------------
    /** Design id of a component name. */
    idOf,
    /** All components by name: { seatPicker: { value, seats, error, ... }, ... } */
    byName: () => componentsByName(get().components, names),
    /** set('mobileNumber', 'value', '98765...') */
    set: (name, prop, value) => get().setComponentProp(idOf(name), prop, value),
    /** setProps('partsGrid', { added: [], ... }) */
    setProps: (name, patch) => get().setComponentProps(idOf(name), patch),

    // ---- by design id (action steps, shared with the Studio preview) ------------------------
    setComponentProp: (id, prop, value) => set((s) => ({ components: { ...s.components, [id]: { ...s.components[id], [prop]: value } } })),
    setComponentProps: (id, patch) => set((s) => ({ components: { ...s.components, [id]: { ...s.components[id], ...patch } } })),
    setVariable: (id, value) => set((s) => ({ variables: { ...s.variables, [id]: value } })),

    // ---- life cycle and data calls ----------------------------------------------------------
    /** Back to the screen's first state; running data calls are cancelled. */
    reset: () => {
      for (const controller of get().requestControllers) controller.abort();
      set({ ...initialState(), pendingRequests: 0, requestControllers: new Set() });
    },
    cancelRequests: () => {
      for (const controller of get().requestControllers) controller.abort();
      set({ pendingRequests: 0, requestControllers: new Set() });
    },
    registerRequest: (controller) =>
      set((s) => {
        const next = new Set([...s.requestControllers, controller]);
        return { requestControllers: next, pendingRequests: next.size };
      }),
    unregisterRequest: (controller) =>
      set((s) => {
        const next = new Set(s.requestControllers);
        next.delete(controller);
        return { requestControllers: next, pendingRequests: next.size };
      }),
    /** ids: components a data call fills; they show a loading state (and lose an old error). */
    setLoading: (ids, loading) =>
      set((s) => {
        const components = { ...s.components };
        ids.forEach((id) => {
          components[id] = { ...components[id], loading, error: loading ? null : components[id] ? components[id].error : null };
        });
        return { components };
      }),
    /** The message is shown once, on the first component; the others just stop loading. */
    setError: (ids, message) =>
      set((s) => {
        const components = { ...s.components };
        ids.forEach((id, index) => {
          components[id] = { ...components[id], loading: false, error: index === 0 ? message : null };
        });
        return { components };
      }),
  }));
}

/** { designId: state } -> { componentName: state } */
export function componentsByName(components, names) {
  const out = {};
  Object.entries(names).forEach(([name, id]) => {
    out[name] = components[id] || {};
  });
  return out;
}
