import { useCallback, useEffect, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { normalizeParams, validateRouteParams } from './runtime';
import { createScreenHost } from './screenHost';
import { componentsByName } from './screenStore';
import { useAppState } from './appState';
import { traceNote } from './trace';

/**
 * Connects a screen's UI (screens/<screen>.jsx) to its logic (screens/<screen>.logic.js). Shared by every screen.
 *
 * `logic` is the logic file itself (import * as logic from './seats.logic'). It provides:
 *   SCREEN, NAMES, PARAM_SPEC, PARAM_DEFINITIONS, FIELD_RULES, CLEARABLES, DATA_SOURCES, DATA_SOURCE_IDS, store,
 *   openScreen (when the screen opens) and, if the design has one, showScreen (each time it comes into view).
 *
 * Returns
 *   c                 the components by name: c.seatPicker.value, c.seatPicker.error
 *   set(name, prop, value), setProps(name, patch)   change what a component shows
 *   ctx               { router, params, host } - pass it to every action: logic.onHoldSeats({ ...ctx, event })
 *   params            the screen's parameters (typed)
 *   parameterErrors   missing / wrong parameters (the screen shows them instead of its content)
 *   st                state for formulas: { components (by design id), variables, app }
 */
export function useScreen(logic) {
  const { store } = logic;
  const router = useRouter();
  const navigation = useNavigation();
  const rawParams = useLocalSearchParams();
  const paramsKey = JSON.stringify(rawParams);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const params = useMemo(() => normalizeParams(rawParams, logic.PARAM_SPEC), [paramsKey]);
  const host = useMemo(
    () =>
      createScreenHost({
        store,
        dataSources: logic.DATA_SOURCES || {},
        dataSourceIds: logic.DATA_SOURCE_IDS || {},
        names: logic.NAMES,
        rules: logic.FIELD_RULES,
        clearables: logic.CLEARABLES,
        router,
        navigation,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [router],
  );
  const ctx = useMemo(() => ({ router, params, host }), [router, params, host]);
  const parameterErrors = validateRouteParams(params, logic.PARAM_DEFINITIONS);

  // What the screen shows (re-renders when it changes).
  const components = store((s) => s.components);
  const variables = store((s) => s.variables);
  const appValues = useAppState((s) => s.values);
  const c = useMemo(() => componentsByName(components, logic.NAMES), [components, logic.NAMES]);
  const st = useMemo(() => ({ components, variables, app: appValues }), [components, variables, appValues]);
  const set = store((s) => s.set);
  const setProps = store((s) => s.setProps);

  // Leaving the screen cancels its running data calls.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => store.getState().cancelRequests(), []);
  useEffect(() => {
    if (parameterErrors.length) {
      traceNote(logic.SCREEN, `✗ not opened: ${parameterErrors.join('; ')}`);
      return;
    }
    traceNote(logic.SCREEN, `● opened${Object.keys(params).length ? ` with ${Object.keys(params).join(', ')}` : ''}`);
    logic.openScreen(ctx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey]);
  useFocusEffect(
    useCallback(() => {
      if (logic.showScreen) logic.showScreen(ctx);
      return () => store.getState().cancelRequests();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ctx]),
  );
  return { c, set, setProps, ctx, params, parameterErrors, st };
}
