import IndoorNavigationMap from '@app-template/components/IndoorNavigationMap';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import ScreenBackground from '@app-template/components/ScreenBackground';
import DockLayout, { DockSlot } from '@app-template/components/DockLayout';

/** Dock of a component (Containers only), and the child wrapped for a dock layout. */
const dockValue = (c) => (c.type === 'Container' && c.props?.dock) || 'none';
const withDock = (c, element) =>
  dockValue(c) === 'none' ? (
    element
  ) : (
    <DockSlot key={c.id} dock={dockValue(c)}>
      {element}
    </DockSlot>
  );
import Button from '@app-template/components/Button';
import Chart from '@app-template/components/Chart';
import Checkbox from '@app-template/components/Checkbox';
import Columns from '@app-template/components/Columns';
import Container from '@app-template/components/Container';
import DataGrid from '@app-template/components/DataGrid';
import Workflow from '@app-template/components/Workflow';
import DatePicker from '@app-template/components/DatePicker';
import DisplayField from '@app-template/components/DisplayField';
import Divider from '@app-template/components/Divider';
import Dropdown from '@app-template/components/Dropdown';
import FileUpload from '@app-template/components/FileUpload';
import Icon from '@app-template/components/Icon';
import ImageView from '@app-template/components/ImageView';
import ListBox from '@app-template/components/ListBox';
import MetricCard from '@app-template/components/MetricCard';
import PopupModal from '@app-template/components/PopupModal';
import ProgressBar from '@app-template/components/ProgressBar';
import RadioGroup from '@app-template/components/RadioGroup';
import SearchBox from '@app-template/components/SearchBox';
import Tabs from '@app-template/components/Tabs';
import TextBlock from '@app-template/components/TextBlock';
import TextBox from '@app-template/components/TextBox';
import ToggleSwitch from '@app-template/components/ToggleSwitch';
import BlinkText from '@app-template/components/BlinkText';
import MarqueeText from '@app-template/components/MarqueeText';
import ProgressLoader from '@app-template/components/ProgressLoader';
import EventCalendar from '@app-template/components/EventCalendar';
import Rating from '@app-template/components/Rating';
import OTPInput from '@app-template/components/OTPInput';
import Accept from '@app-template/components/Accept';
import Reject from '@app-template/components/Reject';
import ApprovalAction from '@app-template/components/ApprovalAction';
import CardList from '@app-template/components/CardList';
import SignaturePad from '@app-template/components/SignaturePad';
import NumberInput from '@app-template/components/NumberInput';
import ChipSelect from '@app-template/components/ChipSelect';
import Accordion from '@app-template/components/Accordion';
import StepWizard from '@app-template/components/StepWizard';
import StatusBadge from '@app-template/components/StatusBadge';
import TrackingMap from '@app-template/components/TrackingMap';
import SeatMap from '@app-template/components/SeatMap';
import LocationCapture from '@app-template/components/LocationCapture';
// Map: MapView.web.jsx in the browser (OpenStreetMap tiles); Google Maps in the app.
import MapView from '@app-template/components/MapView';
import { BarcodeGeneratePreview, BarcodeScanPreview } from '../../screenDesigner/canvas/BarcodeWebPreviews';
import { renderFormula, runWorkflow } from '@app-template/services/actions';
import { emptyGridEdits } from '@app-template/services/gridState';
import { initialDateValue, normalizeParams } from '@app-template/services/runtime';
import { createScreenHost } from './browserScreenHost';
import { fieldRules, clearableComponents } from '@app-template/services/validation';
import {
  DESIGN_ONLY_PROPS,
  EVENT_PROPS,
  VALUE_INPUTS,
  cascadeChildren,
  initialScreenState,
  isDesignExpr,
  screenLoadSources,
  screenStateModel,
  todayPickers,
} from '@app-template/shared/screenRules';
import { theme } from '@app-template/theme/theme';
import PendingPreview from '../../screenDesigner/canvas/PendingPreview';
import { createPreviewDataSources } from './previewDataSources';
import { runScriptInSandbox } from './scriptSandbox';
import { createAppState, createScreenStore, useScreenStore } from './screenStore';

const EMPTY_APP_STATE = createAppState({});

/** Design type -> the React Native component the generated app uses (screenRules RN_COMPONENT). */
const COMPONENTS = {
  TextBox,
  Dropdown,
  CascadingDropdown: Dropdown,
  DisplayField,
  DataGrid,
  Workflow,
  ListBox,
  Button,
  Container,
  Tabs,
  Columns,
  DatePicker,
  FileUpload,
  Text: TextBlock,
  Checkbox,
  RadioGroup,
  Switch: ToggleSwitch,
  SearchBox,
  Image: ImageView,
  Icon,
  MetricCard,
  Chart,
  ProgressBar,
  Divider,
  Modal: PopupModal,
  // Components the preview showed as "pending" before Increment 74
  BlinkText,
  MarqueeText,
  ProgressLoader,
  EventCalendar,
  Rating,
  OTPInput,
  Accept,
  Reject,
  ApprovalAction,
  BarcodeGenerate: BarcodeGeneratePreview,
  IndoorNavigationMap,
  BarcodeScan: BarcodeScanPreview,
  // Increment 74
  CardList,
  SignaturePad,
  NumberInput,
  ChipSelect,
  Accordion,
  StepWizard,
  StatusBadge,
  TrackingMap,
  SeatMap,
  LocationCapture,
  Map: MapView,
};

/**
 * Everything one preview screen needs, built once per stack entry: its store (kept while the screen is
 * in the navigation stack, like an Expo Router stack screen), data sources and screen host.
 */
export function createPreviewScreen({ design, params, projectId, environment, gatewayOperations, confirmWrite, navigation, trace, debugController, appState }) {
  const model = screenStateModel(design, emptyGridEdits());
  const store = createScreenStore(initialScreenState(model));
  const paramSpec = Object.fromEntries((design.screen.parameters || []).map((p) => [p.name, p.type]));
  const normalized = normalizeParams(params || {}, paramSpec);
  const dataSources = createPreviewDataSources({
    design,
    store,
    editableGrids: model.editableGrids,
    projectId,
    environment,
    gatewayOperations,
    confirmWrite,
    trace,
  });
  const router = {
    push: ({ pathname, params: p }) => navigation.push(pathname.replace(/^\//, ''), p || {}),
    back: () => navigation.back(),
    canGoBack: () => navigation.canGoBack(),
    // replace('/') goes to the start screen; replace({ pathname }) swaps the current screen for that one.
    // reset({ pathname }) makes that screen the only one on the stack.
    reset: (destination) => navigation.reset(destination.pathname.replace(/^\//, ''), destination.params || {}),
    replace: (destination) =>
      destination && typeof destination === 'object' && destination.pathname && destination.pathname !== '/'
        ? navigation.replace(destination.pathname.replace(/^\//, ''), destination.params || {})
        : navigation.home(),
  };
  const host = createScreenHost({ store, dataSources, names: model.names, rules: fieldRules(design), clearables: clearableComponents(design), router, appState });
  host.runScript = (code, app) => runScriptInSandbox(code, app);
  host.trace = (entry) => trace({ ...entry, screen: design.screen.routeName });
  const ctx = { router, params: normalized, host };
  const workflows = new Map((design.workflows || []).map((w) => [w.id, w]));
  const run = (workflowId, event) => {
    const w = workflows.get(workflowId);
    if (!w) return Promise.resolve(true);
    trace({ kind: 'action', workflowId, message: `${w.name}`, screen: design.screen.routeName });
    return runWorkflow(w, { ...ctx, event: event || {}, debugController }).catch((error) => {
      trace({ kind: 'error', workflowId, message: error.message, screen: design.screen.routeName });
      return false;
    });
  };
  return { design, model, store, ctx, run, dataSources, appState };
}

/** Render-time value of a property expression (same rules as compiled JSX in the generated screen). */
function renderValue(value, snapshot, names, params) {
  switch (value.type) {
    case 'component':
      return snapshot.components[value.id]?.[value.property];
    case 'variable':
      return String(value.id).startsWith('app_') ? snapshot.app?.[String(value.id).slice(4)] : snapshot.variables[value.id];
    case 'screenParam':
      return params[value.name];
    case 'formula':
      return renderFormula(value.expr, snapshot, names, params);
    default:
      return undefined;
  }
}

function ComponentNode({ c, screen, snapshot, layoutWidth }) {
  const { model, store, ctx, run, dataSources } = screen;
  const st = store.getState();
  const state = model.state.get(c.id) || {};
  const live = snapshot.components[c.id] || {};
  const props = c.props || {};
  const designOnly = DESIGN_ONLY_PROPS[c.type] || [];
  if (!COMPONENTS[c.type]) return <PendingPreview node={c} />;
  const Tag = COMPONENTS[c.type];
  const attrs = { testID: c.name, layoutWidth };
  if (c.type === 'CascadingDropdown') {
    const parent = model.componentById.get(props.parentId);
    attrs.cascading = true;
    attrs.parentValue = snapshot.components[props.parentId]?.value;
    if (parent && parent.props && typeof parent.props.label === 'string') attrs.parentLabel = parent.props.label;
  }
  Object.keys(props).forEach((k) => {
    if (k in state || designOnly.includes(k)) return;
    const v = props[k];
    attrs[k] = isDesignExpr(v) ? renderValue(v, snapshot, model.names, ctx.params) : v;
  });
  const common = c.common || {};
  ['visible', 'enabled', 'responsive'].forEach((k) => {
    if (common[k] !== undefined && !(k in state)) attrs[k] = isDesignExpr(common[k]) ? renderValue(common[k], snapshot, model.names, ctx.params) : common[k];
  });
  if (c.style && Object.keys(c.style).length) attrs.style = c.style;
  Object.keys(state).forEach((k) => {
    attrs[k] = live[k];
  });
  const ev = c.events || {};
  if (VALUE_INPUTS[c.type]) {
    attrs[VALUE_INPUTS[c.type]] = (value) => {
      st.setComponentProp(c.id, 'value', value);
      // A corrected field drops its validation message at once (it is checked again on the next Validate).
      if ('error' in state && store.getState().components[c.id]?.error) st.setComponentProp(c.id, 'error', null);
      cascadeChildren(model.components, c.id).forEach((childId) => st.setComponentProp(childId, 'value', null));
      if (ev.onChange) run(ev.onChange, { value });
    };
  }
  if (c.type === 'Modal') {
    attrs.onClose = () => {
      st.setComponentProp(c.id, 'open', false);
      if (ev.onClose) run(ev.onClose, {});
    };
  }
  if (model.editableGrids.has(c.id)) attrs.onEdit = (patch) => st.setComponentProps(c.id, patch);
  if (c.type === 'Tabs') {
    attrs.onTabChange = (event) => {
      st.setComponentProp(c.id, 'activeTab', event.tabId);
      if (ev.onTabChange) run(ev.onTabChange, event);
    };
  }
  if (c.type === 'StepWizard') {
    attrs.onStepChange = (event) => {
      st.setComponentProp(c.id, 'activeStep', event.stepId);
      if (ev.onStepChange) run(ev.onStepChange, event);
    };
    // Next checks only the fields of the current step (fieldRules "<id>#<stepId>"), as in the app.
    attrs.onValidateStep = (stepId) => ctx.host.validate(`${c.id}#${stepId}`);
  }
  Object.entries(ev).forEach(([name, wfId]) => {
    const propName = EVENT_PROPS[c.type] && EVENT_PROPS[c.type][name];
    if (!wfId || !propName) return;
    attrs[propName] = (event) => run(wfId, event || {});
  });
  if (c.type === 'DataGrid' && model.dataSourceByTarget.has(c.id)) attrs.onRetry = () => dataSources[model.dataSourceByTarget.get(c.id)](ctx);

  const child = (x) => <ComponentNode key={x.id} c={x} screen={screen} snapshot={snapshot} layoutWidth={layoutWidth} />;
  // Dock (Increment 78): docked Containers are wrapped in DockSlot, as in the generated app.
  if (c.type === 'Container' && c.children && c.children.length) return <Tag {...attrs}>{c.children.map((x) => withDock(x, child(x)))}</Tag>;
  if ((c.type === 'Modal' || c.type === 'Accordion') && c.children && c.children.length) return <Tag {...attrs}>{c.children.map(child)}</Tag>;
  if (c.type === 'StepWizard') {
    const slots = Object.fromEntries(
      (props.steps || []).map((step) => [step.id, <Fragment key={step.id}>{((c.slots && c.slots[step.id]) || []).map(child)}</Fragment>]),
    );
    return <Tag {...attrs} slots={slots} />;
  }
  if (c.type === 'Tabs') {
    const slots = Object.fromEntries(
      (props.tabs || []).map((tab) => [tab.id, <Fragment key={tab.id}>{((c.slots && c.slots[tab.id]) || []).map(child)}</Fragment>]),
    );
    return <Tag {...attrs} slots={slots} />;
  }
  if (c.type === 'Columns') {
    const slots = Array.from({ length: props.count }, (_, i) => (
      <Fragment key={`col${i + 1}`}>{((c.slots && c.slots[`col${i + 1}`]) || []).map(child)}</Fragment>
    ));
    return <Tag {...attrs} slots={slots} />;
  }
  return <Tag {...attrs} />;
}

/**
 * One running screen of the browser preview (FR-PRV-001): the saved design rendered with the app's own
 * components, wired exactly like the generated screen (shared screenRules), with live data and actions.
 */
export default function PreviewScreen({ screen, focused, layoutWidth }) {
  const screenState = useScreenStore(screen.store, (s) => s);
  // App variables (Increment 81): every screen re-renders when one changes, like the generated app.
  const appValues = useScreenStore(screen.appState || EMPTY_APP_STATE, (s) => s.values);
  const snapshot = useMemo(() => ({ ...screenState, app: appValues }), [screenState, appValues]);
  const started = useRef(false);
  const { design, store, ctx, run, dataSources, model } = screen;

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    store.getState().reset();
    todayPickers(model.components).forEach((c) =>
      store.getState().setComponentProp(c.id, 'value', initialDateValue({ mode: c.props.mode || 'date', defaultValue: 'today' })),
    );
    const loaders = screenLoadSources(design).map((d) => dataSources[d.id](ctx));
    const onLoad = design.screen.events && design.screen.events.onLoad;
    if (loaders.length || onLoad) {
      (async () => {
        if (loaders.length) await Promise.all(loaders);
        if (onLoad) await run(onLoad, {});
      })();
    }
  }, [design, store, ctx, run, dataSources, model]);

  // onFocus runs when the screen opens and whenever it comes back to the top of the stack (useFocusEffect).
  const onFocus = design.screen.events && design.screen.events.onFocus;
  useEffect(() => {
    if (focused && onFocus) run(onFocus, {});
  }, [focused, onFocus, run]);

  const leaveRef = useRef(null);
  leaveRef.current = { run, action: design.screen?.events?.onLeave };
  useEffect(() => {
    if (!focused) return undefined;
    return () => {
      const latest = leaveRef.current;
      if (latest?.action) Promise.resolve(latest.run(latest.action, {})).catch(() => {});
    };
  }, [focused]);

  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const jobs = screenLoadSources(design).map((d) => dataSources[d.id](ctx));
      await Promise.all(jobs);
      if (design.screen?.events?.onRefresh) await run(design.screen.events.onRefresh, {});
    } finally { setRefreshing(false); }
  };
  const body = useMemo(() => design.components || [], [design]);
  // Dock (Increment 78): Top / Bottom containers stay fixed; Left / Right / Fill arrange the scrolling content.
  const node = (c) => <ComponentNode key={c.id} c={c} screen={screen} snapshot={snapshot} layoutWidth={layoutWidth} />;
  const tops = body.filter((c) => dockValue(c) === 'top');
  const bottoms = body.filter((c) => dockValue(c) === 'bottom');
  const scrolling = body.filter((c) => !['top', 'bottom'].includes(dockValue(c)));
  const dockLayout = scrolling.some((c) => dockValue(c) !== 'none');
  return (
    <View style={styles.screen}>
      <ScreenBackground background={design.screen?.background} />
      {tops.length ? <View style={styles.dockTop}>{tops.map(node)}</View> : null}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, dockLayout && styles.contentFill]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        testID={`screen-${design.screen.routeName}`}
      >
        {dockLayout ? <DockLayout>{scrolling.map((c) => withDock(c, node(c)))}</DockLayout> : scrolling.map(node)}
      </ScrollView>
      {bottoms.length ? <View style={styles.dockBottom}>{bottoms.map(node)}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Same as the generated screen's styles.
  screen: { flex: 1, backgroundColor: theme.colors.background },
  scroll: { flex: 1 },
  dockTop: { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.xs },
  dockBottom: { paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.sm },
  content: { padding: theme.spacing.md, paddingBottom: theme.spacing.lg * 2 },
  contentFill: { flexGrow: 1 },
});
