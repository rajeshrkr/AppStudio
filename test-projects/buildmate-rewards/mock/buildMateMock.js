'use strict';
/**
 * In-memory mock of the BuildMate Rewards procedures (same rules, columns and messages as sql/BuildMateRewards.sql).
 * Used by the reference Generic API (../api/server.js) and the tests, so the app runs without SQL Server.
 * execute(procedureName, inputs) -> { durationMs, resultSets: [{ rowCount, columns, rows }] }.
 * reset() restores the sample data; setClock(fn) replaces the clock (tests).
 * Identity: procedures take UserID (the signed-in mobile number) and DeviceID, filled by the Studio server from the
 * app session; the member is found from UserID.
 */
let clock = () => new Date();
const now = () => clock();
let state;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
const n0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const rupee = (v) => `₹${n0(v)}`;
const dateOnly = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, d.getHours(), d.getMinutes(), d.getSeconds());
const addMinutes = (d, m) => new Date(d.getTime() + m * 60000);
const ddMMMyyyy = (d) => `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const time12 = (d) => `${pad(d.getHours() % 12 || 12)}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
const ymd = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const fyStartOf = (d) => new Date(d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1, 3, 1);
const msg = (code, text, extra = {}) => [[{ MsgCode: code, MsgDesc: text, ...extra }]];

const CONFIG = { YearlyLimitNoPan: 20000, MinClaim: 100, DailyScanLimit: 100 };
const PRODUCTS = [
  { ProductID: 1, CodeLetter: 'A', ProductName: 'BuildMate PPC Cement', PackText: '50 kg', Points: 5, CashValue: 10, seeded: 600 },
  { ProductID: 2, CodeLetter: 'B', ProductName: 'BuildMate OPC 53 Cement', PackText: '50 kg', Points: 6, CashValue: 12, seeded: 500 },
  { ProductID: 3, CodeLetter: 'C', ProductName: 'BuildMate Super Plaster', PackText: '40 kg', Points: 8, CashValue: 20, seeded: 1200 },
  { ProductID: 4, CodeLetter: 'D', ProductName: 'BuildMate WaterShield', PackText: '20 L', Points: 10, CashValue: 40, seeded: 300 },
];
const REWARDS = [
  { RewardID: 1, RewardName: 'Measuring tape 5 m', Description: 'Steel tape with lock and belt clip', PointsCost: 1200, Stock: 50 },
  { RewardID: 2, RewardName: 'Spirit level 24 in', Description: 'Aluminium level with 3 vials', PointsCost: 2500, Stock: 30 },
  { RewardID: 3, RewardName: 'Safety helmet', Description: 'ISI marked helmet with adjustable strap', PointsCost: 3000, Stock: 40 },
  { RewardID: 4, RewardName: 'Two-wheeler service voucher', Description: 'One full service at partner garages', PointsCost: 6000, Stock: 25 },
  { RewardID: 5, RewardName: 'Mason tool kit', Description: 'Trowels, float, hammer, line and bag', PointsCost: 8000, Stock: 15 },
  { RewardID: 6, RewardName: 'Mixer grinder', Description: '750 W, 3 jars, 2-year warranty', PointsCost: 15000, Stock: 8 },
];
const product = (id) => state.products.find((p) => p.ProductID === id);
const reward = (id) => state.rewards.find((r) => r.RewardID === Number(id));
const memberOf = (userId) => state.members.find((m) => m.Mobile === String(userId ?? '')) || null;

function reset() {
  const today = dateOnly(now());
  const fy = fyStartOf(today);
  const days = Math.max(1, Math.round((today - fy) / 86400000));
  const atHour = (d, h) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h);
  state = {
    products: PRODUCTS.map(({ seeded, ...p }) => ({ ...p })),
    rewards: REWARDS.map((r) => ({ ...r, IsActive: true })),
    members: [
      { MemberID: 1, Mobile: '9876543210', MemberName: 'Parthipan', MemberType: 'Contractor', City: 'Madurai', PanNumber: null, PanStatus: 'NotGiven', AadhaarLast4: null, AadhaarStatus: 'NotGiven', EngineerName: 'Karthik', EngineerMobile: '9840012345' },
    ],
    coupons: [],
    claims: [],
    orders: [],
    cart: [],
    notifications: [],
    ids: { member: 1, coupon: 0, claim: 0, order: 0, notification: 0 },
  };
  const coupon = (code, p, extra) => state.coupons.push({ CouponID: ++state.ids.coupon, CouponCode: code, ProductID: p.ProductID, Points: p.Points, CashValue: p.CashValue, ExpiresOn: new Date(today.getFullYear() + 1, today.getMonth(), today.getDate()), IsBlocked: false, ScannedBy: null, ScannedOn: null, ...extra });
  PRODUCTS.forEach((p) => {
    for (let n = 1; n <= p.seeded; n++) coupon(`BM${p.CodeLetter}${String(n).padStart(6, '0')}`, p, { ScannedBy: 1, ScannedOn: addMinutes(addDays(today, -(n % days)), 600 + ((n * 7) % 480)) });
  });
  PRODUCTS.forEach((p) => {
    for (let n = 1; n <= 50; n++) coupon(`BM${p.CodeLetter}${900000 + n}`, p, {});
  });
  coupon('BMA990001', PRODUCTS[0], { ExpiresOn: addDays(today, -1) });
  coupon('BMB990001', PRODUCTS[1], { IsBlocked: true });
  const third = (k) => addDays(fy, Math.floor((days * k) / 3));
  state.claims.push(
    { ClaimID: ++state.ids.claim, MemberID: 1, Amount: 12000, Status: 'Paid', RequestedOn: atHour(third(1), 11), SettledOn: atHour(addDays(third(1), 1), 11), PayoutRef: 'UTR4410023871' },
    { ClaimID: ++state.ids.claim, MemberID: 1, Amount: 7990, Status: 'Paid', RequestedOn: atHour(third(2), 11), SettledOn: atHour(addDays(third(2), 1), 11), PayoutRef: 'UTR4410098112' },
  );
  state.orders.push({ OrderID: ++state.ids.order, MemberID: 1, TotalPoints: 3000, Status: 'Delivered', PlacedOn: atHour(addDays(fy, Math.floor(days / 2)), 15), items: [{ RewardID: 3, Qty: 1, Points: 3000 }] });
  const note = (title, body, read, at) => state.notifications.push({ NotificationID: ++state.ids.notification, MemberID: 1, Title: title, Body: body, IsRead: read, CreatedOn: at });
  note('Welcome to BuildMate Rewards', 'Scan the coupon in every bag to earn points and cash.', true, new Date(fy));
  note('Payment completed', '₹7,990 was paid to your bank account (UTR4410098112).', false, atHour(addDays(third(2), 1), 11));
  note('Update your PAN', 'You have reached the yearly limit of ₹20,000. Update your PAN to claim more.', false, atHour(addDays(third(2), 1), 12));
}

function notify(memberId, title, body) {
  state.notifications.push({ NotificationID: ++state.ids.notification, MemberID: memberId, Title: title, Body: body, IsRead: false, CreatedOn: now() });
}

/** Same numbers as MobileCodeSample_BM_Balance_Get_sp. */
function balance(memberId) {
  const fy = fyStartOf(dateOnly(now()));
  const mine = state.coupons.filter((c) => c.ScannedBy === memberId);
  const earned = mine.reduce((s, c) => s + c.Points, 0);
  const cash = mine.reduce((s, c) => s + c.CashValue, 0);
  const yearPoints = mine.filter((c) => c.ScannedOn >= fy).reduce((s, c) => s + c.Points, 0);
  const spent = state.orders.filter((o) => o.MemberID === memberId && o.Status !== 'Cancelled').reduce((s, o) => s + o.TotalPoints, 0);
  const claims = state.claims.filter((c) => c.MemberID === memberId);
  const sum = (list) => list.reduce((s, c) => s + c.Amount, 0);
  const paidYear = sum(claims.filter((c) => c.Status === 'Paid' && c.RequestedOn >= fy));
  const processingYear = sum(claims.filter((c) => c.Status === 'Processing' && c.RequestedOn >= fy));
  return {
    YearPoints: yearPoints,
    PointsAvailable: earned - spent,
    CashReady: cash - sum(claims.filter((c) => c.Status !== 'Rejected')),
    CashProcessing: sum(claims.filter((c) => c.Status === 'Processing')),
    PaidThisYear: paidYear,
    ClaimedThisYear: paidYear + processingYear,
    FyStart: fy,
  };
}

const scanFail = (text) => msg(1, text, { ProductName: null, PointsText: null, CashText: null });
const cartTotals = (memberId) => {
  const items = state.cart.filter((c) => c.MemberID === memberId);
  return { items, total: items.reduce((s, c) => s + c.Qty * reward(c.RewardID).PointsCost, 0), count: items.reduce((s, c) => s + c.Qty, 0) };
};
const orderCode = (id) => `RD${String(id).padStart(6, '0')}`;

const procedures = {
  MobileCodeSample_BM_Member_SignIn_sp({ Mobile, MemberName }) {
    const mobile = String(Mobile ?? '').trim();
    const name = String(MemberName ?? '').trim() || null;
    if (!/^[6-9]\d{9}$/.test(mobile)) return msg(1, 'Enter a valid 10-digit mobile number.', { UserID: null, MemberName: null });
    let m = memberOf(mobile);
    if (!m) {
      if (!name) return msg(1, 'New member: enter your name to register.', { UserID: null, MemberName: null });
      m = { MemberID: ++state.ids.member, Mobile: mobile, MemberName: name, MemberType: 'Mason', City: null, PanNumber: null, PanStatus: 'NotGiven', AadhaarLast4: null, AadhaarStatus: 'NotGiven', EngineerName: 'Karthik', EngineerMobile: '9840012345' };
      state.members.push(m);
      notify(m.MemberID, 'Welcome to BuildMate Rewards', 'Scan the coupon in every bag to earn points and cash.');
    }
    return msg(0, `Welcome, ${m.MemberName}!`, { UserID: m.Mobile, MemberName: m.MemberName });
  },

  MobileCodeSample_BM_Home_Get_sp({ UserID }) {
    const m = memberOf(UserID);
    const b = balance(m ? m.MemberID : null);
    const unread = m ? state.notifications.filter((x) => x.MemberID === m.MemberID && !x.IsRead).length : 0;
    return [
      [
        {
          MemberName: m ? m.MemberName : '',
          FinYearText: `Financial Period Apr ${b.FyStart.getFullYear()} - Mar ${b.FyStart.getFullYear() + 1}`,
          PointsText: n0(b.YearPoints),
          AvailableText: `Available to redeem: ${n0(b.PointsAvailable)} points`,
          ReadyText: `₹ ${n0(b.CashReady)}`,
          UnreadText: String(unread),
          ShowUnread: unread > 0,
          EngineerText: `${m ? m.EngineerName || '' : ''} · Technical Engineer`,
          EngineerMobile: m ? m.EngineerMobile || '' : '',
        },
      ],
    ];
  },

  MobileCodeSample_BM_Coupon_Scan_sp({ CouponCode, UserID, DeviceID }) {
    const m = memberOf(UserID);
    let code = String(CouponCode ?? '').trim().replace(/ /g, '').toUpperCase();
    if (code.includes('/')) code = code.slice(code.lastIndexOf('/') + 1);
    const c = state.coupons.find((x) => x.CouponCode === code);
    const today = dateOnly(now());
    if (!m) return scanFail('Sign in again to scan coupons.');
    if (!code) return scanFail('Scan the QR code or type the coupon code.');
    if (!c) return scanFail(`Coupon ${code} was not found. Check the code and try again.`);
    if (c.ScannedBy === m.MemberID) return scanFail(`You already scanned this coupon on ${ddMMMyyyy(c.ScannedOn)}.`);
    if (c.ScannedBy !== null) return scanFail('This coupon was already used by another member.');
    if (c.IsBlocked) return scanFail('This coupon cannot be used. Contact your engineer.');
    if (c.ExpiresOn < today) return scanFail(`This coupon expired on ${ddMMMyyyy(c.ExpiresOn)}.`);
    if (state.coupons.filter((x) => x.ScannedBy === m.MemberID && x.ScannedOn >= today).length >= CONFIG.DailyScanLimit) {
      return scanFail(`You can scan up to ${CONFIG.DailyScanLimit} coupons a day. Try again tomorrow.`);
    }
    Object.assign(c, { ScannedBy: m.MemberID, ScannedOn: now(), DeviceID: DeviceID || null });
    const p = product(c.ProductID);
    const name = `${p.ProductName} ${p.PackText}`;
    notify(m.MemberID, 'Coupon credited', `${name}: +${c.Points} points, ₹${n0(c.CashValue)} ready to claim.`);
    return msg(0, `Coupon credited: +${c.Points} points and ₹${n0(c.CashValue)}.`, { ProductName: name, PointsText: `+${c.Points} points`, CashText: `+ ₹${n0(c.CashValue)}` });
  },

  MobileCodeSample_BM_Wallet_Get_sp({ UserID }) {
    const m = memberOf(UserID);
    const b = balance(m ? m.MemberID : null);
    const pan = m ? m.PanStatus : 'NotGiven';
    const aadhaar = m ? m.AadhaarStatus : 'NotGiven';
    const limit = CONFIG.YearlyLimitNoPan;
    return [
      [
        {
          PaidText: `₹ ${n0(b.PaidThisYear)}`,
          ReadyText: `₹ ${n0(b.CashReady)}`,
          ProcessingText: `₹ ${n0(b.CashProcessing)}`,
          CanClaim: b.CashReady >= CONFIG.MinClaim,
          ShowPanNote: pan !== 'Verified' && b.ClaimedThisYear + CONFIG.MinClaim > limit,
          PanNoteText:
            pan === 'Submitted'
              ? `Note: You have reached the yearly limit of ${rupee(limit)}. Your PAN is being verified; claims open once it is verified.`
              : `Note: You have reached the yearly limit of ${rupee(limit)}. Update your PAN details to proceed with the redemption.`,
          ShowAadhaarLink: ['NotGiven', 'Rejected'].includes(aadhaar),
          LimitText: pan === 'Verified' ? 'PAN verified: no yearly limit.' : `Claimed this year ${rupee(b.ClaimedThisYear)} of ${rupee(limit)} (limit without PAN)`,
        },
      ],
    ];
  },

  MobileCodeSample_BM_Claim_Request_sp({ UserID, DeviceID }) {
    const m = memberOf(UserID);
    if (!m) return msg(1, 'Sign in again to claim.');
    const b = balance(m.MemberID);
    const limit = CONFIG.YearlyLimitNoPan;
    let amount = b.CashReady;
    if (m.PanStatus !== 'Verified' && amount > limit - b.ClaimedThisYear) amount = limit - b.ClaimedThisYear;
    if (b.CashReady < CONFIG.MinClaim) return msg(1, `You need at least ${rupee(CONFIG.MinClaim)} ready to claim.`);
    if (['NotGiven', 'Rejected'].includes(m.AadhaarStatus)) return msg(1, 'Update your Aadhaar details to claim.');
    if (amount < CONFIG.MinClaim && m.PanStatus === 'Submitted') return msg(1, `You have reached the yearly limit of ${rupee(limit)}. Your PAN is being verified; claim again once it is verified.`);
    if (amount < CONFIG.MinClaim) return msg(1, `You have reached the yearly limit of ${rupee(limit)}. Update your PAN details to claim more.`);
    state.claims.push({ ClaimID: ++state.ids.claim, MemberID: m.MemberID, Amount: amount, Status: 'Processing', RequestedOn: now(), SettledOn: null, PayoutRef: null, DeviceID: DeviceID || null });
    notify(m.MemberID, 'Claim received', `Your claim of ${rupee(amount)} is being processed. It is paid to your bank account in 2-3 working days.`);
    return msg(0, `${rupee(amount)} sent for payment.${amount < b.CashReady ? ` The rest (${rupee(b.CashReady - amount)}) needs a verified PAN.` : ''}`);
  },

  MobileCodeSample_BM_Wallet_History_sp({ UserID }) {
    const m = memberOf(UserID);
    const id = m ? m.MemberID : null;
    const days = new Map();
    state.coupons
      .filter((c) => c.ScannedBy === id)
      .forEach((c) => {
        const key = ymd(c.ScannedOn);
        const d = days.get(key) || { count: 0, points: 0, cash: 0, last: c.ScannedOn, date: dateOnly(c.ScannedOn) };
        d.count += 1;
        d.points += c.Points;
        d.cash += c.CashValue;
        if (c.ScannedOn > d.last) d.last = c.ScannedOn;
        days.set(key, d);
      });
    const rows = [
      ...[...days.entries()].map(([key, d]) => ({
        EntryKey: `S${key}`,
        Title: `${d.count}${d.count === 1 ? ' coupon scanned' : ' coupons scanned'}`,
        SubTitle: `${ddMMMyyyy(d.date)} · +${n0(d.points)} points`,
        AmountText: `+ ₹${n0(d.cash)}`,
        StatusText: 'Credited',
        sort: d.last,
      })),
      ...state.claims
        .filter((c) => c.MemberID === id)
        .map((c) => ({ EntryKey: `C${c.ClaimID}`, Title: 'Claim to bank account', SubTitle: `${ddMMMyyyy(c.RequestedOn)}${c.PayoutRef ? ` · ${c.PayoutRef}` : ''}`, AmountText: `- ₹${n0(c.Amount)}`, StatusText: c.Status, sort: c.RequestedOn })),
    ];
    return [rows.sort((a, b) => b.sort - a.sort).slice(0, 100).map(({ sort, ...r }) => r)];
  },

  MobileCodeSample_BM_Purchase_Summary_sp({ UserID }) {
    const m = memberOf(UserID);
    const id = m ? m.MemberID : null;
    const rows = state.products
      .map((p) => {
        const mine = state.coupons.filter((c) => c.ProductID === p.ProductID && c.ScannedBy === id);
        if (!mine.length) return null;
        const last = mine.reduce((a, c) => (c.ScannedOn > a ? c.ScannedOn : a), mine[0].ScannedOn);
        return {
          ProductID: p.ProductID,
          ProductName: `${p.ProductName} ${p.PackText}`,
          BagsText: `${n0(mine.length)}${mine.length === 1 ? ' bag' : ' bags'}`,
          EarnedText: `${n0(mine.reduce((s, c) => s + c.Points, 0))} points · ₹${n0(mine.reduce((s, c) => s + c.CashValue, 0))}`,
          LastText: `Last scanned ${ddMMMyyyy(last)}`,
          count: mine.length,
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.count - a.count || a.ProductID - b.ProductID);
    return [rows.map(({ count, ...r }) => r)];
  },

  MobileCodeSample_BM_Reward_List_sp() {
    return [
      state.rewards
        .filter((r) => r.IsActive)
        .sort((a, b) => a.PointsCost - b.PointsCost || a.RewardID - b.RewardID)
        .map((r) => ({
          RewardID: r.RewardID,
          RewardName: r.RewardName,
          Description: r.Description,
          PointsText: `${n0(r.PointsCost)} points`,
          StockText: r.Stock === 0 ? 'Out of stock' : r.Stock <= 10 ? `Only ${r.Stock} left` : 'In stock',
        })),
    ];
  },

  MobileCodeSample_BM_Cart_Add_sp({ RewardID, UserID }) {
    const m = memberOf(UserID);
    const r = reward(RewardID);
    const item = m && state.cart.find((c) => c.MemberID === m.MemberID && c.RewardID === Number(RewardID));
    const qty = item ? item.Qty : 0;
    if (!m) return msg(1, 'Sign in again.');
    if (!r || !r.IsActive) return msg(1, 'This reward is no longer available.');
    if (r.Stock <= qty) return msg(1, r.Stock === 0 ? `${r.RewardName} is out of stock.` : `Only ${r.Stock} ${r.RewardName} left.`);
    if (qty >= 5) return msg(1, 'You can order up to 5 of one reward.');
    if (item) item.Qty += 1;
    else state.cart.push({ MemberID: m.MemberID, RewardID: r.RewardID, Qty: 1 });
    return msg(0, `${r.RewardName} added to the cart.`);
  },

  MobileCodeSample_BM_Cart_Remove_sp({ RewardID, UserID }) {
    const m = memberOf(UserID);
    const i = m ? state.cart.findIndex((c) => c.MemberID === m.MemberID && c.RewardID === Number(RewardID)) : -1;
    if (i < 0) return msg(1, 'This reward is not in your cart.');
    state.cart.splice(i, 1);
    return msg(0, 'Removed from the cart.');
  },

  MobileCodeSample_BM_Cart_List_sp({ UserID }) {
    const m = memberOf(UserID);
    const { items } = cartTotals(m ? m.MemberID : null);
    return [
      items
        .map((c) => ({ c, r: reward(c.RewardID) }))
        .sort((a, b) => a.r.PointsCost - b.r.PointsCost || a.r.RewardID - b.r.RewardID)
        .map(({ c, r }) => ({ RewardID: r.RewardID, RewardName: r.RewardName, QtyText: `Qty ${c.Qty} × ${n0(r.PointsCost)}`, PointsText: `${n0(c.Qty * r.PointsCost)} pts` })),
    ];
  },

  MobileCodeSample_BM_Cart_Summary_sp({ UserID }) {
    const m = memberOf(UserID);
    const b = balance(m ? m.MemberID : null);
    const { total, count } = cartTotals(m ? m.MemberID : null);
    return [
      [
        {
          TotalText: `${n0(total)} points`,
          AvailableText: `You have ${n0(b.PointsAvailable)} points`,
          CanOrder: count > 0 && total <= b.PointsAvailable,
          HasItems: count > 0,
          NoteText: count === 0 ? 'Your cart is empty. Add rewards from the catalogue.' : total > b.PointsAvailable ? `You need ${n0(total - b.PointsAvailable)} more points. Remove an item or scan more coupons.` : '',
        },
      ],
    ];
  },

  MobileCodeSample_BM_Order_Place_sp({ UserID, DeviceID }) {
    const m = memberOf(UserID);
    if (!m) return msg(1, 'Sign in again.', { OrderCode: null });
    const b = balance(m.MemberID);
    const { items, total } = cartTotals(m.MemberID);
    const short = items.map((c) => reward(c.RewardID)).find((r, i) => r.Stock < items[i].Qty || !r.IsActive);
    if (total === 0) return msg(1, 'Your cart is empty.', { OrderCode: null });
    if (short) return msg(1, `Not enough ${short.RewardName} in stock. Remove it or lower the quantity.`, { OrderCode: null });
    if (total > b.PointsAvailable) return msg(1, `You need ${n0(total - b.PointsAvailable)} more points for this order.`, { OrderCode: null });
    const order = { OrderID: ++state.ids.order, MemberID: m.MemberID, TotalPoints: total, Status: 'Placed', PlacedOn: now(), DeviceID: DeviceID || null, items: items.map((c) => ({ RewardID: c.RewardID, Qty: c.Qty, Points: reward(c.RewardID).PointsCost })) };
    state.orders.push(order);
    items.forEach((c) => (reward(c.RewardID).Stock -= c.Qty));
    state.cart = state.cart.filter((c) => c.MemberID !== m.MemberID);
    const code = orderCode(order.OrderID);
    notify(m.MemberID, 'Reward order placed', `Order ${code} for ${n0(total)} points is placed. Your engineer will deliver it.`);
    return msg(0, `Order ${code} placed.`, { OrderCode: code });
  },

  MobileCodeSample_BM_Order_List_sp({ UserID }) {
    const m = memberOf(UserID);
    return [
      state.orders
        .filter((o) => m && o.MemberID === m.MemberID)
        .sort((a, b) => b.PlacedOn - a.PlacedOn || b.OrderID - a.OrderID)
        .map((o) => ({
          OrderID: o.OrderID,
          OrderCode: orderCode(o.OrderID),
          ItemsText: o.items.map((i) => `${i.Qty} × ${reward(i.RewardID).RewardName}`).join(', '),
          InfoText: `${ddMMMyyyy(o.PlacedOn)} · ${n0(o.TotalPoints)} points`,
          StatusText: o.Status,
        })),
    ];
  },

  MobileCodeSample_BM_Notification_List_sp({ UserID }) {
    const m = memberOf(UserID);
    return [
      state.notifications
        .filter((x) => m && x.MemberID === m.MemberID)
        .sort((a, b) => b.CreatedOn - a.CreatedOn || b.NotificationID - a.NotificationID)
        .slice(0, 50)
        .map((x) => ({ NotificationID: x.NotificationID, Title: x.Title, Body: x.Body, TimeText: `${ddMMMyyyy(x.CreatedOn)}, ${time12(x.CreatedOn)}`, StatusText: x.IsRead ? '' : 'New' })),
    ];
  },

  MobileCodeSample_BM_Notification_ReadAll_sp({ UserID }) {
    const m = memberOf(UserID);
    const unread = state.notifications.filter((x) => m && x.MemberID === m.MemberID && !x.IsRead);
    unread.forEach((x) => (x.IsRead = true));
    return msg(0, unread.length ? 'All notifications marked as read.' : 'No new notifications.');
  },

  MobileCodeSample_BM_Profile_Get_sp({ UserID }) {
    const m = memberOf(UserID);
    if (!m) return [[]];
    const status = (s) => (s === 'NotGiven' ? 'Not given' : s === 'Submitted' ? 'Being verified' : s);
    return [
      [
        {
          MemberName: m.MemberName,
          MobileText: `+91 ${m.Mobile}`,
          MemberTypeText: `${m.MemberType}${m.City ? ` · ${m.City}` : ''}`,
          PanText: m.PanNumber ? `${m.PanNumber.slice(0, 2)}XXXXX${m.PanNumber.slice(-3)}` : 'Not given',
          PanStatusText: status(m.PanStatus),
          AadhaarText: m.AadhaarLast4 ? `XXXX XXXX ${m.AadhaarLast4}` : 'Not given',
          AadhaarStatusText: status(m.AadhaarStatus),
          ShowPanForm: ['NotGiven', 'Rejected'].includes(m.PanStatus),
          ShowAadhaarForm: ['NotGiven', 'Rejected'].includes(m.AadhaarStatus),
          EngineerText: `${m.EngineerName || ''} · +91 ${m.EngineerMobile || ''}`,
        },
      ],
    ];
  },

  MobileCodeSample_BM_Pan_Update_sp({ PanNumber, UserID }) {
    const m = memberOf(UserID);
    const pan = String(PanNumber ?? '').trim().replace(/ /g, '').toUpperCase();
    if (!m) return msg(1, 'Sign in again.');
    if (m.PanStatus === 'Verified') return msg(1, 'Your PAN is already verified.');
    if (m.PanStatus === 'Submitted') return msg(1, 'Your PAN is being verified.');
    if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) return msg(1, 'Enter a valid PAN, e.g. ABCDE1234F.');
    Object.assign(m, { PanNumber: pan, PanStatus: 'Submitted' });
    notify(m.MemberID, 'PAN received', 'We are verifying your PAN. Claims above the yearly limit open once it is verified.');
    return msg(0, 'PAN submitted for verification.');
  },

  MobileCodeSample_BM_Aadhaar_Update_sp({ AadhaarNumber, UserID }) {
    const m = memberOf(UserID);
    const aadhaar = String(AadhaarNumber ?? '').trim().replace(/[ -]/g, '');
    if (!m) return msg(1, 'Sign in again.');
    if (['Submitted', 'Verified'].includes(m.AadhaarStatus)) return msg(1, 'Your Aadhaar is already given.');
    if (!/^[2-9]\d{11}$/.test(aadhaar)) return msg(1, 'Enter your 12-digit Aadhaar number.');
    Object.assign(m, { AadhaarLast4: aadhaar.slice(-4), AadhaarStatus: 'Submitted' });
    return msg(0, 'Aadhaar details saved.');
  },
};

/** Back office (not on the app's allowed list): pay / reject a claim, verify KYC. */
const backOffice = {
  settleClaim(claimId, paid, payoutRef = null) {
    const c = state.claims.find((x) => x.ClaimID === claimId && x.Status === 'Processing');
    if (!c) throw new Error('No claim in Processing with this ID.');
    Object.assign(c, { Status: paid ? 'Paid' : 'Rejected', SettledOn: now(), PayoutRef: payoutRef });
    if (paid) notify(c.MemberID, 'Payment completed', `${rupee(c.Amount)} was paid to your bank account${payoutRef ? ` (${payoutRef})` : ''}.`);
    else notify(c.MemberID, 'Claim not paid', `Your claim of ${rupee(c.Amount)} was not paid. The amount is ready to claim again.`);
  },
  verifyKyc(mobile, { pan, aadhaar } = {}) {
    const m = memberOf(mobile);
    if (!m) throw new Error('No member with this mobile number.');
    if (pan !== undefined && m.PanStatus === 'Submitted') m.PanStatus = pan ? 'Verified' : 'Rejected';
    if (aadhaar !== undefined && m.AadhaarStatus === 'Submitted') m.AadhaarStatus = aadhaar ? 'Verified' : 'Rejected';
  },
};

const p = (name, type, maxLength) => ({ name, type, maxLength, precision: 0, scale: 0, isOutput: false });
const ID = [p('UserID', 'nvarchar', 128), p('DeviceID', 'nvarchar', 128)];
const PARAMETERS = {
  MobileCodeSample_BM_Member_SignIn_sp: [p('Mobile', 'nvarchar', 15), p('MemberName', 'nvarchar', 80), p('DeviceID', 'nvarchar', 128)],
  MobileCodeSample_BM_Home_Get_sp: [...ID],
  MobileCodeSample_BM_Coupon_Scan_sp: [p('CouponCode', 'nvarchar', 40), ...ID],
  MobileCodeSample_BM_Wallet_Get_sp: [...ID],
  MobileCodeSample_BM_Claim_Request_sp: [...ID],
  MobileCodeSample_BM_Wallet_History_sp: [...ID],
  MobileCodeSample_BM_Purchase_Summary_sp: [...ID],
  MobileCodeSample_BM_Reward_List_sp: [...ID],
  MobileCodeSample_BM_Cart_Add_sp: [p('RewardID', 'int', 4), ...ID],
  MobileCodeSample_BM_Cart_Remove_sp: [p('RewardID', 'int', 4), ...ID],
  MobileCodeSample_BM_Cart_List_sp: [...ID],
  MobileCodeSample_BM_Cart_Summary_sp: [...ID],
  MobileCodeSample_BM_Order_Place_sp: [...ID],
  MobileCodeSample_BM_Order_List_sp: [...ID],
  MobileCodeSample_BM_Notification_List_sp: [...ID],
  MobileCodeSample_BM_Notification_ReadAll_sp: [...ID],
  MobileCodeSample_BM_Profile_Get_sp: [...ID],
  MobileCodeSample_BM_Pan_Update_sp: [p('PanNumber', 'nvarchar', 20), ...ID],
  MobileCodeSample_BM_Aadhaar_Update_sp: [p('AadhaarNumber', 'nvarchar', 20), ...ID],
};
const PROCEDURES = Object.keys(procedures);
const set = (rows) => ({ rowCount: rows.length, columns: rows.length ? Object.keys(rows[0]) : [], rows, truncated: false });

reset();

function execute(procedureName, inputs = {}) {
  const name = String(procedureName).replace(/^(\[?dbo\]?\.)/i, '').replace(/[[\]]/g, '');
  const fn = procedures[name];
  if (!fn) throw new Error(`Procedure ${procedureName} is not part of the BuildMate Rewards mock.`);
  const start = Date.now();
  // Parameter names may arrive with "@" (Generic API contract "parameterPrefix").
  const clean = Object.fromEntries(Object.entries(inputs || {}).map(([k, v]) => [k.replace(/^@/, ''), v]));
  const recordsets = fn(clean);
  return { durationMs: Date.now() - start, resultSets: recordsets.map(set), truncated: false };
}

/** Tests: replace the clock (fn returns a Date); call with no argument to go back to the real time. */
function setClock(fn) {
  clock = fn || (() => new Date());
}

module.exports = { execute, reset, setClock, backOffice, PROCEDURES, PARAMETERS, CONFIG, state: () => state };
