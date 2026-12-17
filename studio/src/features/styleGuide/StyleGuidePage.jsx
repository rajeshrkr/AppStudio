import AppCard from '../../shared/components/ui/AppCard';
import AppPageTitle from '../../shared/components/ui/AppPageTitle';
import AppStatus from '../../shared/components/ui/AppStatus';
import AppEmptyState from '../../shared/components/ui/AppEmptyState';

const swatches = [
  ['Primary', 'var(--cb-primary)'], ['Navy', 'var(--cb-navy)'],
  ['Success', 'var(--cb-success)'], ['Warning', 'var(--cb-warning)'],
  ['Danger', 'var(--cb-danger)'], ['Surface', 'var(--cb-surface)'],
];

export default function StyleGuidePage() {
  return <div className="app-style-guide">
    <AppPageTitle title="Studio Style Guide" description="Reusable components, typography and responsive layout reference." />
    <div className="row g-3">
      <div className="col-12 col-xl-6"><AppCard title="Typography" subtitle="System font stack with compact enterprise sizing">
        <h3 className="app-typography-heading">Page heading — 20px</h3>
        <p className="mb-1">Normal body text — 13px. Designed for dense business screens.</p>
        <p className="app-caption mb-0">Secondary caption — 12px</p>
      </AppCard></div>
      <div className="col-12 col-xl-6"><AppCard title="Theme colors">
        <div className="app-swatch-grid">{swatches.map(([name, value]) => <div className="app-swatch" key={name}><span style={{ background: value }}/><small>{name}</small></div>)}</div>
      </AppCard></div>
      <div className="col-12 col-xl-6"><AppCard title="Form controls" subtitle="Consistent spacing and accessible labels">
        <label className="form-label" htmlFor="style-guide-name">Screen title</label>
        <input id="style-guide-name" className="form-control form-control-sm mb-3" defaultValue="Production Summary" />
        <label className="form-label" htmlFor="style-guide-layout">Layout</label>
        <select id="style-guide-layout" className="form-select form-select-sm mb-3" defaultValue="responsive"><option value="responsive">Responsive</option><option value="single">Single column</option></select>
        <div className="d-flex gap-2 flex-wrap"><button type="button" className="btn btn-primary btn-sm">Primary action</button><button type="button" className="btn btn-outline-secondary btn-sm">Secondary action</button></div>
      </AppCard></div>
      <div className="col-12 col-xl-6"><AppCard title="Status and empty state">
        <div className="d-flex gap-2 mb-3 flex-wrap"><AppStatus status="success"/><AppStatus status="failure"/><AppStatus status="pending"/></div>
        <AppEmptyState title="No components selected" description="Select a published component to view its properties."/>
      </AppCard></div>
    </div>
  </div>;
}
