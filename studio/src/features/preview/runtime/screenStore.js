import { useSyncExternalStore } from 'react';

/**
 * Screen state for one preview screen: the same shape and setters as the generated Zustand store
 * (store/<screen>Store.js), so the shared screen host and action steps work unchanged.
 */
export function createScreenStore(initial) {
  const fresh = () => JSON.parse(JSON.stringify(initial));
  const listeners = new Set();
  let state;
  const set = (update) => {
    const patch = typeof update === 'function' ? update(state) : update;
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  state = {
    ...fresh(),
    reset: () => set(fresh()),
    setVariable: (id, value) => set((s) => ({ variables: { ...s.variables, [id]: value } })),
    setComponentProp: (id, prop, value) => set((s) => ({ components: { ...s.components, [id]: { ...s.components[id], [prop]: value } } })),
    setComponentProps: (id, patch) => set((s) => ({ components: { ...s.components, [id]: { ...s.components[id], ...patch } } })),
    setLoading: (targets, loading) =>
      set((s) => {
        const components = { ...s.components };
        targets.forEach(([id]) => {
          components[id] = { ...components[id], loading, error: loading ? null : components[id] ? components[id].error : null };
        });
        return { components };
      }),
    // The message is shown once, on the first target; the other targets just stop loading.
    setError: (targets, message) =>
      set((s) => {
        const components = { ...s.components };
        targets.forEach(([id], index) => {
          components[id] = { ...components[id], loading: false, error: index === 0 ? message : null };
        });
        return { components };
      }),
  };
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Subscribes a component to part of a screen store. */
export function useScreenStore(store, selector) {
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()));
}

/**
 * App variables of the preview (Increment 81): one store for all screens of a preview run, with the same
 * interface as the generated app's services/appState.js (values, setValue, reset).
 */
export function createAppState(initialValues) {
  const fresh = () => JSON.parse(JSON.stringify(initialValues || {}));
  const listeners = new Set();
  let state;
  const set = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  state = {
    values: fresh(),
    setValue: (name, value) => set({ values: { ...state.values, [name]: value } }),
    reset: () => set({ values: fresh() }),
  };
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
