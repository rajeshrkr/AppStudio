/**
 * Seat Map layout (pure, no React): turns seat rows from a stored procedure into classes, rows and slots.
 *
 * One input row per seat, e.g. { SeatCode: 'C5', RowLabel: 'C', SeatNo: 5, Status: 'Available', SeatClass: 'Gold', Price: 250 }.
 * Seat numbers are aligned in columns across all rows: a missing number leaves an empty slot (a gangway or a
 * shorter row) and "aisle after" numbers add a wider gap. The value of the component is the selected seat codes
 * as text, "C5,C6", so it can go straight into a stored procedure parameter.
 */

/** Status words from SQL -> available | booked | blocked. Anything unknown is treated as not available. */
export function seatState(status) {
  const s = String(status ?? '').trim().toLowerCase();
  if (s === '' || s === 'available' || s === 'a' || s === 'free' || s === 'open' || s === '1' || s === 'true') return 'available';
  if (['booked', 'sold', 'b', 'reserved', 'taken', 'occupied', 'held', 'hold'].includes(s)) return 'booked';
  return 'blocked';
}

/** "C5, C6" / ['C5','C6'] -> ['C5','C6'] (trimmed, no empties, no duplicates, original order). */
export function parseSeatValue(value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',');
  const out = [];
  list.forEach((v) => {
    const t = String(v ?? '').trim();
    if (t && !out.includes(t)) out.push(t);
  });
  return out;
}

/** "4, 10" -> Set{4,10} */
export function parseAisles(aisleAfter) {
  const set = new Set();
  String(aisleAfter ?? '')
    .split(',')
    .map((x) => Number(String(x).trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
    .forEach((n) => set.add(n));
  return set;
}

/**
 * Seats -> { classes: [{ name, price, rows: [{ label, slots: [{ seat | null, aisle }] }] }], seats: Map(code -> seat), minNo, maxNo }.
 * Classes and rows keep the order they first appear in: the procedure decides (e.g. back rows first, so the
 * screen drawn at the bottom is nearest to row A).
 */
export function buildSeatLayout(source, fields = {}, aisleAfter = '') {
  const f = { seat: 'SeatCode', row: 'RowLabel', no: 'SeatNo', status: 'Status', cls: 'SeatClass', price: 'Price', ...fields };
  const raw = Array.isArray(source) ? source : source && Array.isArray(source.items) ? source.items : [];
  const seats = new Map();
  raw.slice(0, 2000).forEach((r) => {
    if (!r || typeof r !== 'object') return;
    const row = String(r[f.row] ?? '').trim();
    const no = Number(r[f.no]);
    const code = String(r[f.seat] ?? (row && Number.isFinite(no) ? `${row}${no}` : '')).trim();
    if (!code || !row || !Number.isInteger(no) || seats.has(code)) return;
    const priceNum = Number(r[f.price]);
    seats.set(code, {
      code,
      row,
      no,
      state: seatState(r[f.status]),
      cls: String(r[f.cls] ?? '').trim(),
      price: Number.isFinite(priceNum) ? priceNum : null,
      raw: r,
    });
  });
  const all = [...seats.values()];
  if (!all.length) return { classes: [], seats, minNo: 0, maxNo: -1 };
  const minNo = Math.min(...all.map((s) => s.no));
  const maxNo = Math.max(...all.map((s) => s.no));
  const aisles = parseAisles(aisleAfter);
  const classOrder = [];
  all.forEach((s) => {
    if (!classOrder.includes(s.cls)) classOrder.push(s.cls);
  });
  const classes = classOrder.map((name) => {
    const inClass = all.filter((s) => s.cls === name);
    const prices = inClass.map((s) => s.price).filter((p) => p !== null);
    const rowLabels = [...new Set(inClass.map((s) => s.row))];
    const rows = rowLabels.map((label) => {
      const byNo = new Map(inClass.filter((s) => s.row === label).map((s) => [s.no, s]));
      const slots = [];
      for (let n = minNo; n <= maxNo && slots.length < 80; n += 1) slots.push({ no: n, seat: byNo.get(n) || null, aisle: aisles.has(n) && n < maxNo });
      return { label, slots };
    });
    return { name, price: prices.length ? Math.min(...prices) : null, rows };
  });
  return { classes, seats, minNo, maxNo };
}

/**
 * Tap on a seat -> next selection, or a reason it cannot change. Booked / blocked seats never toggle; a new seat
 * past maxSelections is refused.
 */
export function toggleSeat(layout, selected, code, maxSelections) {
  const seat = layout.seats.get(code);
  if (!seat) return { next: selected, refused: 'unknown' };
  const on = selected.includes(code);
  if (on) return { next: selected.filter((c) => c !== code) };
  if (seat.state !== 'available') return { next: selected, refused: seat.state };
  if (maxSelections && selected.length >= maxSelections) return { next: selected, refused: 'max' };
  return { next: [...selected, code] };
}

/** { count, total, codes } of the selected seats that exist on the map (prices summed when known). */
export function selectionSummary(layout, selected) {
  const picked = selected.map((c) => layout.seats.get(c)).filter(Boolean);
  const total = picked.reduce((sum, s) => sum + (s.price || 0), 0);
  return { count: picked.length, total, codes: picked.map((s) => s.code), seats: picked };
}

/**
 * Seat size that fits the map into `width` pixels: { seat, gap, aisle, label, font }. Seats shrink to 16 px at most
 * before the map scrolls sideways; on a tablet they grow to 32 px.
 */
export function seatFit(layout, width) {
  const cols = Math.max(1, layout.maxNo - layout.minNo + 1);
  const firstRow = layout.classes[0] && layout.classes[0].rows[0];
  const aisles = firstRow ? firstRow.slots.filter((s) => s.aisle).length : 0;
  const label = 14;
  const usable = Math.max(0, Number(width) || 0) - 2 * label - 16;
  // width = 2 labels + 16 padding + cols x (seat + 2 gaps) + aisles x seat / 2
  const size = (gap) => Math.floor((usable - cols * 2 * gap) / (cols + aisles * 0.5));
  const gap = size(2) >= 24 ? 2 : 1;
  const seat = Math.max(15, Math.min(32, size(gap)));
  return { seat, gap, aisle: Math.round(seat * 0.5), label, font: seat < 20 ? 8 : seat < 24 ? 9 : seat < 28 ? 10 : 11 };
}
