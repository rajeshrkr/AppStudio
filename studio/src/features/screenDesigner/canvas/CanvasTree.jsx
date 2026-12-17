import IndoorNavigationMap from '@app-template/components/IndoorNavigationMap';
import BlinkText from '@app-template/components/BlinkText';
import MarqueeText from '@app-template/components/MarqueeText';
import Button from '@app-template/components/Button';
import Columns from '@app-template/components/Columns';
import Container from '@app-template/components/Container';
import DataGrid from '@app-template/components/DataGrid';
import Workflow from '@app-template/components/Workflow';
import DisplayField from '@app-template/components/DisplayField';
import Dropdown from '@app-template/components/Dropdown';
import ListBox from '@app-template/components/ListBox';
import Tabs from '@app-template/components/Tabs';
import TextBox from '@app-template/components/TextBox';
import TextBlock from '@app-template/components/TextBlock';
import Checkbox from '@app-template/components/Checkbox';
import RadioGroup from '@app-template/components/RadioGroup';
import ToggleSwitch from '@app-template/components/ToggleSwitch';
import SearchBox from '@app-template/components/SearchBox';
import ImageView from '@app-template/components/ImageView';
import Icon from '@app-template/components/Icon';
import MetricCard from '@app-template/components/MetricCard';
import Chart from '@app-template/components/Chart';
import ProgressBar from '@app-template/components/ProgressBar';
import ProgressLoader from '@app-template/components/ProgressLoader';
import EventCalendar from '@app-template/components/EventCalendar';
import Rating from '@app-template/components/Rating';
import OTPInput from '@app-template/components/OTPInput';
import { BarcodeGeneratePreview as BarcodeGenerate, BarcodeScanPreview as BarcodeScan } from './BarcodeWebPreviews';
import Accept from '@app-template/components/Accept';
import Reject from '@app-template/components/Reject';
import ApprovalAction from '@app-template/components/ApprovalAction';
import Divider from '@app-template/components/Divider';
import PopupModal from '@app-template/components/PopupModal';
import DatePicker from '@app-template/components/DatePicker';
import FileUpload from '@app-template/components/FileUpload';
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
import { dndIds, useDraggable, useDroppable } from '../dnd/dndAdapter';
import { useDesigner } from '../DesignerContext';
import { getDef, slotNamesFor } from '../model/catalogModel';
import { previewProps } from './previewProps';
import PendingPreview from './PendingPreview';

/**
 * The SAME React Native components that the generator ships (generator/app-template/components),
 * rendered through react-native-web. CascadingDropdown reuses Dropdown, exactly as in generated code.
 */
export const RN_COMPONENTS = {
  BlinkText,
  MarqueeText,
  TextBox,
  Dropdown,
  CascadingDropdown: Dropdown,
  DisplayField,
  DataGrid,
  Workflow,
  ListBox,
  Button,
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
  ProgressLoader,
  EventCalendar,
  Rating,
  OTPInput,
  BarcodeGenerate,
  IndoorNavigationMap,
  BarcodeScan,
  Accept,
  Reject,
  ApprovalAction,
  Divider,
  DatePicker,
  FileUpload,
  CardList,
  SignaturePad,
  NumberInput,
  ChipSelect,
  StatusBadge,
  TrackingMap,
  SeatMap,
  LocationCapture,
  Map: MapView,
};
const PENDING = new Set();

export function DropZone({ refLoc, list, root = false, label }) {
  const ctx = useDesigner();
  const zoneId = dndIds.zone(refLoc);
  const { setNodeRef } = useDroppable({ id: zoneId, data: { kind: 'zone', ref: refLoc, ownerId: refLoc.parentId } });
  const active = ctx.indicator?.kind === 'zone' && ctx.indicator.zoneId === zoneId;
  const items = list || [];
  return (
    <div ref={setNodeRef} className={`dz ${root ? 'dz-root' : ''} ${items.length ? '' : 'dz-empty'} ${active ? 'dz-active' : ''}`} data-zone={zoneId}>
      {items.map((child, index) => (
        <CanvasNode key={child.id} node={child} refLoc={refLoc} index={index} />
      ))}
      {items.length === 0 && <div className="dz-hint">{label || 'Drop components here'}</div>}
    </div>
  );
}

function ComponentPreview({ node }) {
  const ctx = useDesigner();
  const pp = previewProps(node, ctx);
  if (PENDING.has(node.type)) return <PendingPreview node={node} />;
  if (node.type === 'Container') {
    return (
      <Container {...pp}>
        <DropZone refLoc={{ parentId: node.id, slot: null }} list={node.children} />
      </Container>
    );
  }
  if (node.type === 'Accordion') {
    // Always shown open on the canvas so its content can be designed.
    return (
      <Accordion {...pp} defaultOpen>
        <DropZone refLoc={{ parentId: node.id, slot: null }} list={node.children} label="Drop the section's content here" />
      </Accordion>
    );
  }
  if (node.type === 'Modal') {
    // Shown in place on the canvas (opened by OpenModal / CloseModal in the app).
    return (
      <PopupModal {...pp} inline>
        <DropZone refLoc={{ parentId: node.id, slot: null }} list={node.children} label="Drop the modal's content here" />
      </PopupModal>
    );
  }
  if (node.type === 'Columns') {
    const slots = slotNamesFor(node).map((slot, i) => (
      <DropZone key={slot} refLoc={{ parentId: node.id, slot }} list={node.slots?.[slot]} label={`Column ${i + 1}`} />
    ));
    return <Columns {...pp} slots={slots} />;
  }
  if (node.type === 'Tabs') {
    const tabs = node.props?.tabs || [];
    const ids = tabs.map((t) => t.id);
    const active = ids.includes(ctx.activeTabs[node.id]) ? ctx.activeTabs[node.id] : ids.includes(node.props?.defaultTab) ? node.props.defaultTab : ids[0];
    const slots = Object.fromEntries(
      tabs.map((t) => [t.id, <DropZone key={t.id} refLoc={{ parentId: node.id, slot: t.id }} list={node.slots?.[t.id]} label={`Drop into "${t.title}"`} />]),
    );
    return <Tabs {...pp} activeTab={active} onTabChange={({ tabId }) => ctx.setActiveTab(node.id, tabId)} slots={slots} />;
  }
  if (node.type === 'StepWizard') {
    const steps = node.props?.steps || [];
    const ids = steps.map((t) => t.id);
    const active = ids.includes(ctx.activeTabs[node.id]) ? ctx.activeTabs[node.id] : ids[0];
    const slots = Object.fromEntries(
      steps.map((t) => [
        t.id,
        <DropZone key={t.id} refLoc={{ parentId: node.id, slot: t.id }} list={node.slots?.[t.id]} label={`Drop the fields of "${t.title}"`} />,
      ]),
    );
    // On the canvas Next / Back only switch steps (no field checks, no Finish action).
    return <StepWizard {...pp} activeStep={active} validateSteps={false} onStepChange={({ stepId }) => ctx.setActiveTab(node.id, stepId)} slots={slots} />;
  }
  const Component = RN_COMPONENTS[node.type];
  return Component ? <Component {...pp} /> : <div className="text-danger small">Unknown component {node.type}</div>;
}

export function CanvasNode({ node, refLoc, index }) {
  const ctx = useDesigner();
  const def = getDef(node.type);
  const drag = useDraggable({ id: dndIds.dragNode(node.id), data: { kind: 'node', id: node.id, type: node.type, label: node.name } });
  const drop = useDroppable({ id: dndIds.dropNode(node.id), data: { kind: 'node', id: node.id, ref: refLoc, index, ownerId: node.id } });
  const setRefs = (el) => {
    drag.setNodeRef(el);
    drop.setNodeRef(el);
  };

  const selected = ctx.selectedId === node.id;
  const indicator = ctx.indicator?.kind === 'node' && ctx.indicator.id === node.id ? ctx.indicator.position : null;
  const hidden = node.common?.visible === false;
  const deviceHidden = (node.common?.responsive === 'phone' && ctx.layoutWidth >= 600) || (node.common?.responsive === 'tablet' && ctx.layoutWidth < 600);

  const onPointerDown = (e) => {
    drag.listeners?.onPointerDown?.(e);
    e.stopPropagation(); // inner components drag themselves, not their containers
  };

  return (
    <div
      ref={setRefs}
      className={[
        'cn',
        def?.container ? 'cn-container' : 'cn-leaf-node',
        selected && 'cn-selected',
        drag.isDragging && 'cn-dragging',
        indicator && `cn-drop-${indicator}`,
        (hidden || deviceHidden) && 'cn-hidden',
      ]
        .filter(Boolean)
        .join(' ')}
      data-node-id={node.id}
      data-node-name={node.name}
      onPointerDown={onPointerDown}
      onClick={(e) => {
        e.stopPropagation();
        ctx.select(node.id);
      }}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${def?.label || node.type} ${node.name}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) {
          e.preventDefault();
          ctx.select(node.id);
        }
      }}
    >
      <span className="cn-chip">
        <i className={`bi ${def?.icon || 'bi-box'}`} aria-hidden="true" /> {node.name}
      </span>
      {(hidden || deviceHidden) && <span className="cn-badge">{hidden ? 'Hidden' : `Only on ${node.common.responsive}`}</span>}
      {node.type === 'Container' && node.props?.dock && node.props.dock !== 'none' && (
        <span className="cn-dock-badge" title="Docked: its place is set by Dock (see Preview for the final layout)">
          <i className="bi bi-pin-angle" aria-hidden="true" /> Dock: {node.props.dock}
        </span>
      )}
      {selected && (
        <span className="cn-toolbar" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            title="Move up (Alt+↑)"
            onClick={(e) => {
              e.stopPropagation();
              ctx.actions.nudge(node.id, -1);
            }}
          >
            <i className="bi bi-arrow-up" />
          </button>
          <button
            type="button"
            title="Move down (Alt+↓)"
            onClick={(e) => {
              e.stopPropagation();
              ctx.actions.nudge(node.id, 1);
            }}
          >
            <i className="bi bi-arrow-down" />
          </button>
          <button
            type="button"
            title="Duplicate (Ctrl+D)"
            onClick={(e) => {
              e.stopPropagation();
              ctx.actions.duplicate(node.id);
            }}
          >
            <i className="bi bi-copy" />
          </button>
          <button
            type="button"
            title="Delete (Del)"
            className="danger"
            onClick={(e) => {
              e.stopPropagation();
              ctx.actions.remove(node.id);
            }}
          >
            <i className="bi bi-trash" />
          </button>
        </span>
      )}
      <div className={def?.container ? 'cn-content' : 'cn-content cn-leaf'}>
        <ComponentPreview node={node} />
      </div>
    </div>
  );
}
