/**
 * Turns a design node into props for the shared React Native component in the canvas.
 * Bound values show as {binding} placeholders; data-driven components get sample data.
 */
import { describeExpression, isExpression } from '../model/catalogModel';

const SAMPLE_ROWS = 3;
const SAMPLE_CHART = [
  { label: 'A', value: 4 },
  { label: 'B', value: 7 },
  { label: 'C', value: 5 },
];

function sampleValue(column, row) {
  switch (column.type) {
    case 'number':
      return 100 * (row + 1);
    case 'currency':
      return 1250.5 * (row + 1);
    case 'date':
      return new Date(2026, 9, 20 + row).toISOString();
    case 'boolean':
      return row % 2 === 0;
    default:
      return `${column.header || column.field} ${row + 1}`;
  }
}

export function sampleRows(columns = []) {
  return Array.from({ length: SAMPLE_ROWS }, (_, row) => Object.fromEntries(columns.map((c) => [c.field, sampleValue(c, row)])));
}

/** Live preview values from a data source run replace sample data (same property names the app uses). */
function withLive(props, live) {
  if (!live) return props;
  const next = { ...props, ...live };
  if (live.rows !== undefined && !Array.isArray(live.rows)) next.rows = [];
  return next;
}

export function previewProps(node, ctx) {
  return withLive(basePreviewProps(node, ctx), ctx.live && ctx.live[node.id]);
}

function basePreviewProps(node, { nameById, layoutWidth }) {
  const props = {};
  Object.entries(node.props || {}).forEach(([key, value]) => {
    props[key] = isExpression(value) ? `{${describeExpression(value, nameById)}}` : value;
  });
  const extra = { testID: node.name, layoutWidth, style: node.style, enabled: node.common?.enabled !== false };
  switch (node.type) {
    case 'BarcodeScan':
      return { ...props, ...extra, value: '' };
    case 'OTPInput':
      return { ...props, ...extra, value: '' };
    case 'TextBox':
      return { ...props, ...extra, value: typeof props.defaultValue === 'string' ? props.defaultValue : '' };
    case 'Workflow':
      return { ...props, ...extra, rows: [1,2,3].map(i => ({ [props.nameField || 'name']: `User ${i}`, [props.statusField || 'status']: `Level ${i}`, [props.updatedTimeField || 'updtime']: `20 Jan 2026 11:${49+i} PM`, [props.orderField || 'orderno']: i })) };
    case 'DataGrid':
      return { ...props, ...extra, rows: sampleRows(props.columns || []) };
    case 'CascadingDropdown': {
      const parent = node.props?.parentId ? nameById.get(node.props.parentId) : null;
      return { ...props, ...extra, cascading: true, parentValue: null, parentLabel: parent || 'the parent dropdown' };
    }
    case 'ListBox':
      return { ...props, ...extra, value: props.selection === 'multiple' ? [] : null };
    case 'DisplayField':
      return { ...props, ...extra, value: props.value ?? null, emptyText: props.emptyText || 'Value' };
    case 'Checkbox':
    case 'Switch':
      return { ...props, ...extra, value: node.props?.defaultValue === true };
    case 'RadioGroup':
      return { ...props, ...extra, value: typeof node.props?.defaultValue === 'string' ? node.props.defaultValue : null };
    case 'SearchBox':
      return { ...props, ...extra, value: '' };
    case 'DatePicker':
      return { ...props, ...extra, value: null };
    case 'FileUpload':
      return { ...props, ...extra, value: [] };
    case 'Chart':
      // Bound data shows the catalog's sample rows until a live preview runs.
      return { ...props, ...extra, data: Array.isArray(node.props?.data) ? node.props.data : SAMPLE_CHART };
    case 'MetricCard':
      return { ...props, ...extra, format: isExpression(node.props?.value) ? 'text' : props.format };
    case 'ProgressBar':
      return { ...props, ...extra, value: typeof node.props?.value === 'number' ? node.props.value : 0 };
    case 'CardList': {
      // Sample rows in the columns the list reads, so the designer sees the card layout.
      const sample = [
        ['Pump inspection', 'WO-1001 · Plant A', 'Approved', '₹ 12,500'],
        ['Valve replacement', 'WO-1002 · Plant B', 'Pending', '₹ 4,200'],
        ['Motor service', 'WO-1003 · Plant A', 'Rejected', '₹ 8,750'],
      ];
      const rows = sample.map(([t, sub, status, right], i) => ({
        [props.keyField || 'id']: i + 1,
        [props.titleField || 'title']: t,
        ...(props.subtitleField ? { [props.subtitleField]: sub } : {}),
        ...(props.descriptionField ? { [props.descriptionField]: 'Description text from the data source.' } : {}),
        ...(props.statusField ? { [props.statusField]: status } : {}),
        ...(props.rightField ? { [props.rightField]: right } : {}),
      }));
      return { ...props, ...extra, rows, onItemPress: node.events?.onItemPress ? () => {} : undefined };
    }
    case 'NumberInput':
      return { ...props, ...extra, value: typeof node.props?.defaultValue === 'number' ? node.props.defaultValue : null };
    case 'ChipSelect':
      return { ...props, ...extra, value: [] };
    case 'SeatMap': {
      // Seats come from a stored procedure at run time; the canvas shows a sample layout until then.
      const given = Array.isArray(props.seats) ? props.seats : props.seats && Array.isArray(props.seats.items) ? props.seats.items : [];
      if (given.length) return { ...props, ...extra, value: '' };
      const sample = [];
      [['C', 'Gold', 250], ['B', 'Gold', 250], ['A', 'Silver', 180]].forEach(([row, cls, price]) => {
        for (let n = 1; n <= 12; n += 1) sample.push({ SeatCode: `${row}${n}`, RowLabel: row, SeatNo: n, Status: (n * 7 + row.charCodeAt(0)) % 5 === 0 ? 'Booked' : 'Available', SeatClass: cls, Price: price });
      });
      const f = (key, fallback) => (typeof props[key] === 'string' && props[key] ? props[key] : fallback);
      const seats = sample.map((r) => ({ [f('seatField', 'SeatCode')]: r.SeatCode, [f('rowField', 'RowLabel')]: r.RowLabel, [f('numberField', 'SeatNo')]: r.SeatNo, [f('statusField', 'Status')]: r.Status, [f('classField', 'SeatClass')]: r.SeatClass, [f('priceField', 'Price')]: r.Price }));
      return { ...props, ...extra, seats, value: 'B6,B7' };
    }
    case 'SignaturePad':
    case 'LocationCapture':
      return { ...props, ...extra, value: '' };
    case 'Map':
      // A still picture on the canvas: the component stays selectable and draggable.
      return { ...props, ...extra, staticView: true };
    default:
      return { ...props, ...extra };
  }
}
