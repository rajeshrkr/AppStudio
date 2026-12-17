import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../../shared/auth/AuthContext';
import { useEffect, useMemo, useState } from 'react';
import { componentService } from '../../components/componentService';
import { dndIds, useDraggable } from '../dnd/dndAdapter';
import { customDefaultProps, getDef, paletteGroups } from '../model/catalogModel';
import catalog from '@catalog/componentCatalog.json';
import { useDesigner } from '../DesignerContext';
import FormFromProcedureDialog from './FormFromProcedureDialog';
import DetailFromProcedureDialog from './DetailFromProcedureDialog';

function PaletteItem({ item, onInsert }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: dndIds.palette(item.key),
    data: { kind: 'palette', type: item.type, presetProps: item.presetProps, masterComponentId: item.masterComponentId, label: item.label },
  });
  const pending = item.def.generated === false ? `P${item.def.plannedPhase || 5}` : null;
  return (
    <button
      type="button"
      ref={setNodeRef}
      className={`palette-tile ${isDragging ? 'is-dragging' : ''}`}
      title={
        pending
          ? `${item.label}: designable now; app generation arrives in Phase ${item.def.plannedPhase || 5}`
          : `Drag onto the screen, or click to insert ${item.label}`
      }
      onClick={() => onInsert(item)}
      {...attributes}
      {...listeners}
      data-palette={item.key}
    >
      <i className={`bi ${item.icon}`} aria-hidden="true" />
      <span>{item.label}</span>
      {pending && <em className="palette-pending">{pending}</em>}
    </button>
  );
}

/** Components from the shared catalog. Drag onto the canvas, or click to insert at the selection. */
export default function ComponentPalette({ onInsert }) {
  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const designer = useDesigner();
  const {projectId}=useParams();
  const [libraryVersion,setLibraryVersion]=useState('');
  const [published, setPublished] = useState([]);
  const [libraryState, setLibraryState] = useState({loading:true,error:'',assigned:false,count:0});
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let active=true;
    setLibraryState({loading:true,error:'',assigned:false,count:0});
    setPublished([]);
    (async()=>{
      try {
        if (!projectId) throw new Error('Project ID is missing from the designer route.');
        const a=await componentService.projectRelease(projectId);
        if (!active) return;
        const assignment=a?.assignment;
        if (!assignment?.ReleaseID) {
          setLibraryVersion('');
          setLibraryState({loading:false,error:'',assigned:false,count:0});
          return;
        }
        const result=await componentService.releaseItems(assignment.ReleaseID);
        if (!active) return;
        if (!Array.isArray(result?.items)) throw new Error('Library release returned an invalid component list.');
        setPublished(result.items);
        setLibraryVersion(assignment.VersionLabel||String(assignment.ReleaseID));
        setLibraryState({loading:false,error:'',assigned:true,count:result.items.length});
      } catch(e) {
        if(active) {
          setPublished([]);
          setLibraryState({loading:false,error:e?.message||'Unable to load the assigned library.',assigned:false,count:0});
        }
      }
    })();
    return ()=>{active=false;};
  }, [projectId,reloadKey]);
  const shared = useMemo(() => {
    const known = new Set(paletteGroups().flatMap(g=>g.items.map(i=>i.type)));
    const adapterTypes = {TextInput:'TextBox',Label:'DisplayField'};
    // Each library component shows its own catalog icon (e.g. a calendar for Date Picker), not a generic box.
    return published.filter(c=>c.PublishStatus==='Published' && c.SourceType!=='ThirdParty' && known.has(adapterTypes[c.AdapterKey]||c.AdapterKey)).map(c=>{
      const type=adapterTypes[c.AdapterKey]||c.AdapterKey;
      const def=getDef(type);
      // presetProps: the component library's defaults for this master (Admin's component editor).
      return {key:`master:${c.ComponentID}`,masterComponentId:Number(c.ComponentID),type,label:c.DisplayName,icon:def?.icon||'bi-box',group:def?.group||'Other',presetProps:customDefaultProps(Number(c.ComponentID),type),def:{generated:true}};
    });
  },[published]);
  return (
    <div className="palette">
      {!designer.readOnly && (
        <div className="px-2 pt-2">
          <button type="button" className="btn btn-sm form-gen-launch w-100 mb-1" onClick={() => designer.openTemplates()} title="Login, dashboard, list, detail, form, wizard, profile or success layout">
            <i className="bi bi-grid-1x2 me-1" aria-hidden="true" />
            Screen template…
          </button>
          <button type="button" className="btn btn-sm form-gen-launch w-100" onClick={() => setFormOpen(true)} title="Fields, Save button, data source and action from a stored procedure's parameters">
            <i className="bi bi-magic me-1" aria-hidden="true" />
            Form from stored procedure…
          </button>
          <button
            type="button"
            className="btn btn-sm form-gen-launch w-100 mt-1"
            onClick={() => setDetailOpen(true)}
            title="A card of read-only fields filled from a stored procedure's result columns when the screen opens"
          >
            <i className="bi bi-card-text me-1" aria-hidden="true" />
            Details from stored procedure…
          </button>
        </div>
      )}
      <DetailFromProcedureDialog
        show={detailOpen}
        onCancel={() => setDetailOpen(false)}
        onGenerate={(options) => {
          designer.actions.generateDetailFromProcedure(options);
          setDetailOpen(false);
        }}
      />
      <FormFromProcedureDialog
        show={formOpen}
        onCancel={() => setFormOpen(false)}
        onGenerate={(options) => {
          designer.actions.generateFormFromProcedure(options);
          setFormOpen(false);
        }}
      />
      <div className="p-2">
        <input
          type="search"
          className="form-control form-control-sm"
          placeholder="Search components..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search components"
        />
      </div>
      {shared.filter(i=>i.label.toLowerCase().includes(query.trim().toLowerCase())).length>0 && (
        <div>
          <div className="palette-library">Project library {libraryVersion ? (/^v/i.test(libraryVersion) ? libraryVersion : `v${libraryVersion}`) : '(not assigned)'}</div>
          {/* Grouped like the catalog: Basic, Data, Layout (then anything else). */}
          {[...catalog.paletteGroups, 'Other'].map((group) => {
            const items = shared.filter((i) => i.group === group && i.label.toLowerCase().includes(query.trim().toLowerCase()));
            return items.length ? (
              <div key={group}>
                <div className="palette-group">{group}</div>
                <div className="palette-grid">
                  {items.map((item) => (
                    <PaletteItem key={item.key} item={item} onInsert={onInsert} />
                  ))}
                </div>
              </div>
            ) : null;
          })}
        </div>
      )}
      {libraryState.loading && <p className="designer-hint px-3">Loading assigned component library…</p>}
      {!libraryState.loading && libraryState.error && <div className="alert alert-danger mx-2 py-2" role="alert">Component library could not load: {libraryState.error}</div>}
      {!libraryState.loading && !libraryState.error && !libraryState.assigned && <LibraryNotAssigned projectId={projectId} />}
      {!libraryState.loading && !libraryState.error && libraryState.assigned && shared.length === 0 && <div className="alert alert-warning mx-2 py-2" role="status">Assigned release {libraryVersion} contains {libraryState.count} items, but no compatible published built-in components. Check the release contents, adapter keys, and publication status.</div>}
      {!libraryState.loading && shared.length > 0 && query && !shared.some(i=>i.label.toLowerCase().includes(query.trim().toLowerCase())) && <p className="designer-hint px-3">No components match your search.</p>}
      <div className="px-2"><button type="button" className="btn btn-outline-secondary btn-sm w-100" disabled={libraryState.loading} onClick={()=>setReloadKey(v=>v+1)}>Refresh component library</button></div>
      <p className="designer-hint px-3 pb-3 mb-0">Tip: click a component to insert it after the selection, or inside a selected container.</p>
    </div>
  );
}

/**
 * Shown when the project has no component library release: components can only be added once one is assigned.
 * Says who can fix it and links there (the project's Component Library tab).
 */
function LibraryNotAssigned({ projectId }) {
  const { user } = useAuth();
  const isManager = user?.role === 'Project Manager';
  return (
    <div className="alert alert-warning mx-2 py-2 palette-blocked" role="status">
      <div className="fw-semibold mb-1">
        <i className="bi bi-box-seam me-1" aria-hidden="true" />
        No components available yet
      </div>
      <div className="small">
        {isManager
          ? 'This project has no component library version. Choose one, then press Refresh component library.'
          : 'This project has no component library version, so there is nothing to add. Ask your Project Manager to choose one on the project\'s Component Library tab.'}
      </div>
      {isManager && (
        <Link className="btn btn-sm btn-warning mt-2" to={`/projects/${projectId}?tab=component-library`} target="_blank" rel="noreferrer">
          Open Component Library settings
        </Link>
      )}
      <div className="small text-muted mt-1">Tip: an Admin must first publish a library version (Library page).</div>
    </div>
  );
}
