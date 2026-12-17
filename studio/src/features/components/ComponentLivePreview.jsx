import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { RN_COMPONENTS } from '../screenDesigner/canvas/CanvasTree';
import Container from '@app-template/components/Container';
import Accordion from '@app-template/components/Accordion';
import PopupModal from '@app-template/components/PopupModal';
import Columns from '@app-template/components/Columns';
import Tabs from '@app-template/components/Tabs';
import StepWizard from '@app-template/components/StepWizard';

import { previewProps } from '../screenDesigner/canvas/previewProps';
import { defaultPropsFor, getDef, propDefsFor, slotNamesFor } from '../screenDesigner/model/catalogModel';
import { customizedPropDefs } from '@app-template/shared/componentCustomization';

// Containers are drawn by the canvas itself (with drop zones), so they are not in its registry.
const CONTAINERS = { Container, Accordion, Modal: PopupModal, Columns, Tabs, StepWizard };

/** Props a new component starts with: standard defaults, then the customization's defaults (standard and added). */
export function startingProps(type, customization) {
  const props = defaultPropsFor(type, null);
  if (!customization) return props;
  customizedPropDefs(propDefsFor(type), customization).forEach((p) => {
    const changed = (customization.props && customization.props[p.key] && customization.props[p.key].default !== undefined) || p.custom;
    if (changed && p.default !== undefined) props[p.key] = structuredClone(p.default);
  });
  return props;
}

const Placeholder = ({ text }) => (
  <View style={{ padding: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: '#b9c7da', borderRadius: 6 }}>
    <Text style={{ color: '#6b7a90', fontSize: 12 }}>{text}</Text>
  </View>
);

/**
 * The component as it shows on the designer canvas and in Preview (the same React Native code, sample data),
 * with the library's defaults for a new component. Containers show placeholders for their content.
 * props: the component's props (else the starting props); width: the phone width in dp.
 */
export default function ComponentLivePreview({ type, customization = null, props = null, width = 360 }) {
  const node = useMemo(() => ({ id: 'preview', type, name: 'preview', props: props || startingProps(type, customization) }), [type, customization, props]);
  const Component = RN_COMPONENTS[type] || CONTAINERS[type];
  if (!Component || !getDef(type)) return <div className="text-muted small">No preview for {type}.</div>;
  const pp = previewProps(node, { nameById: new Map(), layoutWidth: width, live: null });
  let element;
  if (type === 'Container') element = <Component {...pp}><Placeholder text="Content of the container" /></Component>;
  else if (type === 'Accordion') element = <Component {...pp} defaultOpen><Placeholder text="Content of the section" /></Component>;
  else if (type === 'Modal') element = <Component {...pp} inline><Placeholder text="Content of the popup" /></Component>;
  else if (type === 'Columns') element = <Component {...pp} slots={slotNamesFor(node).map((s, i) => <Placeholder key={s} text={`Column ${i + 1}`} />)} />;
  else if (type === 'Tabs') {
    const tabs = node.props.tabs || [];
    element = <Component {...pp} activeTab={tabs[0]?.id} onTabChange={() => {}} slots={Object.fromEntries(tabs.map((t) => [t.id, <Placeholder key={t.id} text={`Content of "${t.title}"`} />]))} />;
  } else if (type === 'StepWizard') {
    const steps = node.props.steps || [];
    element = <Component {...pp} activeStep={steps[0]?.id} validateSteps={false} onStepChange={() => {}} slots={Object.fromEntries(steps.map((t) => [t.id, <Placeholder key={t.id} text={`Fields of "${t.title}"`} />]))} />;
  } else element = <Component {...pp} />;
  return (
    <div className="component-live-preview" style={{ width }} aria-label={`${getDef(type).label} preview`}>
      {element}
    </div>
  );
}
