'use strict';
/**
 * In-memory mock of the Visitor Pass procedures (same rules, columns and messages as sql/01, 02, 04 and 05,
 * and functional-demo/sql/03). Used to run the Studio app without SQL Server. Returns the shape of the Studio
 * SQL test runner: { durationMs, resultSets: [{ rowCount, columns, rows }] }.
 * Changes ARE kept in memory (the real test runner rolls back), so the whole visit can be walked through in
 * Preview. reset() restores the sample data; setClock(fn) replaces the clock (tests).
 */
const crypto = require('crypto');

let clock = () => new Date();
const now = () => clock();
let state;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
/** SQL Server FORMAT() for the patterns the procedures use. */
function format(d, pattern) {
  if (!d) return null;
  const h12 = d.getHours() % 12 || 12;
  const map = {
    dddd: DAYS[d.getDay()],
    yyyy: String(d.getFullYear()),
    MMM: MONTHS[d.getMonth()],
    dd: pad(d.getDate()),
    hh: pad(h12),
    mm: pad(d.getMinutes()),
    tt: d.getHours() < 12 ? 'AM' : 'PM',
  };
  return pattern.replace(/dddd|yyyy|MMM|dd|hh|mm|tt/g, (t) => map[t]);
}
const minutes = (m) => new Date(now().getTime() + m * 60000);
const sameDay = (a, b) => a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const guid = () => crypto.randomUUID().toUpperCase();
const passNo = (id) => `VP-${String(id).padStart(6, '0')}`;

const STATUS_TEXT = { REGISTERED: 'Registered', GATE_IN: 'Checked in', ACCEPTED: 'With host', MEETING: 'In meeting', MEETING_ENDED: 'Ready to leave', GATE_OUT: 'Checked out' };
const STEP_TEXT = {
  REGISTERED: 'Registered',
  NAVIGATION_ASSIGNED: 'Route assigned',
  GATE_IN: 'Checked in at the gate',
  ACCEPT: 'Met the host',
  MEETING_START: 'Meeting started',
  MEETING_END: 'Meeting ended',
  GATE_OUT: 'Checked out',
};
const ON_SITE = ['GATE_IN', 'ACCEPTED', 'MEETING', 'MEETING_ENDED'];

/** Route points text as SQL builds it in 02 (DECIMAL(6,3) values) and 05 (DECIMAL(6,1)). */
const d3 = (n) => Number(n).toFixed(3);
const d1 = (n) => Number(n).toFixed(1);

function reset() {
  const gates = [
    { GateID: 1, GateName: 'Main Gate', MapID: 1, PosX: 10, PosY: 85, IsActive: true },
    { GateID: 2, GateName: 'North Gate', MapID: 1, PosX: 85, PosY: 10, IsActive: true },
  ];
  const locations = [
    { LocationID: 1, LocationName: 'Administration Block', MapID: 1, PosX: 42, PosY: 35, IsActive: true },
    { LocationID: 2, LocationName: 'Production Block A', MapID: 1, PosX: 78, PosY: 32, IsActive: true },
    { LocationID: 3, LocationName: 'HR Office', MapID: 1, PosX: 30, PosY: 60, IsActive: true },
    { LocationID: 4, LocationName: 'Conference Hall', MapID: 1, PosX: 65, PosY: 62, IsActive: true },
  ];
  const routes = [
    ...locations.map((l, i) => ({
      RouteID: i + 1,
      GateID: 1,
      LocationID: l.LocationID,
      RoutePoints: `[[10,85],[20,85],[20,${d3(l.PosY)}],[${d3(l.PosX)},${d3(l.PosY)}]]`,
      Instructions: 'Follow marked internal pedestrian route; obey safety signs.',
      IsActive: true,
    })),
    ...locations.map((l, i) => ({
      RouteID: i + 5,
      GateID: 2,
      LocationID: l.LocationID,
      RoutePoints: `[[85,10],[85,20],[${d1(l.PosX)},20],[${d1(l.PosX)},${d1(l.PosY)}]]`,
      Instructions: 'From the North Gate walk along the north road, then follow the marked walkway; obey safety signs.',
      IsActive: true,
    })),
  ];
  state = {
    employees: [
      { EmployeeID: 101, EmployeeName: 'Anita Kumar', Department: 'IT', IsActive: true },
      { EmployeeID: 102, EmployeeName: 'Ravi Shankar', Department: 'Finance', IsActive: true },
      { EmployeeID: 103, EmployeeName: 'Meena Raj', Department: 'HR', IsActive: true },
      { EmployeeID: 104, EmployeeName: 'Karthik S', Department: 'Operations', IsActive: true },
    ],
    users: [
      { UserCode: 'security1', DisplayName: 'Gate Security', UserRole: 'SECURITY', EmployeeID: null, DemoPassword: 'demo123', IsActive: true },
      { UserCode: 'emp101', DisplayName: 'Anita Kumar', UserRole: 'EMPLOYEE', EmployeeID: 101, DemoPassword: 'demo123', IsActive: true },
      { UserCode: 'emp102', DisplayName: 'Ravi Shankar', UserRole: 'EMPLOYEE', EmployeeID: 102, DemoPassword: 'demo123', IsActive: true },
      { UserCode: 'emp103', DisplayName: 'Meena Raj', UserRole: 'EMPLOYEE', EmployeeID: 103, DemoPassword: 'demo123', IsActive: true },
    ],
    gates,
    locations,
    routes,
    passes: [],
    history: [],
    feedback: [],
    photos: [],
  };
  // 01: the demo pass, registered (no route yet).
  addPass({ VisitorName: 'Demo Visitor', MobileNo: '9876543210', EmployeeID: 101, Purpose: 'Project discussion', StatusCode: 'REGISTERED', CreatedOn: minutes(-90) });
  state.history.push(hist(1, 'REGISTERED', 'security1', minutes(-90)));
  // 05: sample visits for today.
  const samples = [
    ['Rahul Verma', '9876501234', 101, 'Product demo', 'REGISTERED', -5, [], 1, 1, null, null],
    ['Suresh Babu', '9840012345', 101, 'Vendor meeting - laptops', 'GATE_IN', -32, [-25], 1, 1, 8 * 60 - 25, null],
    ['Lakshmi Narayanan', '9003456789', 102, 'Audit documents', 'MEETING', -70, [-62, -50, -45], 1, 4, -50, null],
    ['Arjun Mehta', '9123456780', 103, 'Interview - Java developer', 'MEETING_ENDED', -120, [-110, -100, -95, -10], 1, 3, -100, null],
    ['Fatima Sheikh', '9988776655', 101, 'Machine service visit', 'GATE_OUT', -240, [-230, -220, -215, -140, -130], 1, 2, -220, -125],
  ];
  samples.forEach(([VisitorName, MobileNo, EmployeeID, Purpose, StatusCode, created, steps, GateID, LocationID, navExp, fbExp]) => {
    const [gi, ac, ms, me, go] = steps.map((m) => (m === undefined ? null : minutes(m)));
    const p = addPass({
      VisitorName,
      MobileNo,
      EmployeeID,
      Purpose,
      StatusCode,
      CreatedOn: minutes(created),
      GateInOn: gi || null,
      AcceptedOn: ac || null,
      MeetingStartOn: ms || null,
      MeetingEndOn: me || null,
      GateOutOn: go || null,
      GateID,
      LocationID,
      NavigationToken: guid(),
      NavigationExpiresOn: navExp === null ? null : minutes(navExp),
      FeedbackExpiresOn: StatusCode === 'GATE_OUT' ? minutes(fbExp) : null,
    });
    const host = `emp${EmployeeID}`;
    [
      ['REGISTERED', 'security1', p.CreatedOn],
      ['NAVIGATION_ASSIGNED', 'security1', new Date(p.CreatedOn.getTime() + 30000)],
      ['GATE_IN', 'security1', p.GateInOn],
      ['ACCEPT', host, p.AcceptedOn],
      ['MEETING_START', host, p.MeetingStartOn],
      ['MEETING_END', host, p.MeetingEndOn],
      ['GATE_OUT', 'security1', p.GateOutOn],
    ]
      .filter(([, , on]) => on)
      .forEach(([code, by, on]) => state.history.push(hist(p.PassID, code, by, on)));
    if (VisitorName === 'Fatima Sheikh') state.feedback.push({ FeedbackID: 1, PassID: p.PassID, Rating: 5, Remarks: 'Quick entry and clear directions.', SubmittedOn: minutes(-125) });
  });
}

function addPass(fields) {
  const PassID = state.passes.length + 1;
  const p = {
    PassID,
    PassNo: passNo(PassID),
    PhotoData: null,
    CreatedBy: 'security1',
    GateInOn: null,
    AcceptedOn: null,
    MeetingStartOn: null,
    MeetingEndOn: null,
    GateOutOn: null,
    GateID: null,
    LocationID: null,
    NavigationToken: null,
    NavigationExpiresOn: null,
    FeedbackExpiresOn: null,
    FeedbackToken: guid(),
    ...fields,
  };
  state.passes.push(p);
  return p;
}
let historySeq = 0;
const hist = (PassID, ActionCode, ActionBy, ActionOn) => ({ HistoryID: (historySeq += 1), PassID, ActionCode, ActionBy, ActionOn: ActionOn || now(), Remarks: null });

const user = (code) => state.users.find((u) => u.UserCode === String(code ?? '') && u.IsActive);
const employee = (id) => state.employees.find((e) => e.EmployeeID === Number(id));
const pass = (id) => state.passes.find((p) => p.PassID === Number(id));
const gate = (id) => state.gates.find((g) => g.GateID === Number(id));
const location = (id) => state.locations.find((l) => l.LocationID === Number(id));
const route = (g, l) => state.routes.find((r) => r.GateID === Number(g) && r.LocationID === Number(l) && r.IsActive);
const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const int = (v) => (blank(v) || !/^-?\d+$/.test(String(v).trim()) ? null : Number(v));

const procedures = {
  MobileCode_Visitor_Login_sp({ UserCode, Password }) {
    const u = state.users.find((x) => x.UserCode === String(UserCode ?? '') && x.DemoPassword === String(Password ?? '') && x.IsActive);
    if (!u) return [[{ MsgCode: 1, MsgDesc: 'Invalid login', UserCode: null, DisplayName: null, UserRole: null, EmployeeID: null }]];
    return [[{ MsgCode: 0, MsgDesc: 'Login successful', UserCode: u.UserCode, DisplayName: u.DisplayName, UserRole: u.UserRole, EmployeeID: u.EmployeeID }]];
  },

  MobileCode_Visitor_EmployeeList_sp() {
    return [
      state.employees
        .filter((e) => e.IsActive)
        .sort((a, b) => a.EmployeeName.localeCompare(b.EmployeeName))
        .map((e) => ({ MsgCode: 0, MsgDesc: 'OK', EmployeeID: e.EmployeeID, EmployeeName: e.EmployeeName, Department: e.Department })),
    ];
  },

  MobileCode_Visitor_CreatePass_sp({ VisitorName, MobileNo, EmployeeID, Purpose, CreatedBy, PhotoData }) {
    const mobile = String(MobileNo ?? '');
    const badMobile = !mobile.startsWith('+') && (mobile.length < 10 || /[^0-9]/.test(mobile));
    const creator = user(CreatedBy);
    const emp = employee(int(EmployeeID));
    if (blank(VisitorName) || badMobile || blank(Purpose) || !emp || !emp.IsActive || !creator || creator.UserRole !== 'SECURITY')
      return [[{ MsgCode: 1, MsgDesc: 'Check visitor name, mobile, employee, purpose and security user.', PassID: null, PassNo: null }]];
    const p = addPass({ VisitorName: String(VisitorName), MobileNo: mobile, EmployeeID: emp.EmployeeID, Purpose: String(Purpose), StatusCode: 'REGISTERED', CreatedBy: creator.UserCode, CreatedOn: now(), PhotoData: PhotoData || null });
    state.history.push(hist(p.PassID, 'REGISTERED', creator.UserCode));
    return [[{ MsgCode: 0, MsgDesc: 'Pass created', PassID: p.PassID, PassNo: p.PassNo }]];
  },

  MobileCode_Visitor_Transition_sp({ PassID, Action, UserCode }) {
    const p = pass(int(PassID));
    const u = user(UserCode);
    const a = String(Action ?? '');
    const own = p && u && u.UserRole === 'EMPLOYEE' && p.EmployeeID === u.EmployeeID;
    const sec = u && u.UserRole === 'SECURITY';
    let next = null;
    if (p) {
      if (p.StatusCode === 'REGISTERED' && a === 'GATE_IN' && sec && p.GateID != null && p.LocationID != null) next = 'GATE_IN';
      else if (p.StatusCode === 'GATE_IN' && a === 'ACCEPT' && own) next = 'ACCEPTED';
      else if (p.StatusCode === 'ACCEPTED' && a === 'MEETING_START' && own) next = 'MEETING';
      else if (p.StatusCode === 'MEETING' && a === 'MEETING_END' && own) next = 'MEETING_ENDED';
      else if (p.StatusCode === 'MEETING_ENDED' && a === 'GATE_OUT' && sec) next = 'GATE_OUT';
    }
    if (!next) return [[{ MsgCode: 1, MsgDesc: 'Invalid action, permissions, or missing gate/destination.' }]];
    const t = now();
    p.StatusCode = next;
    if (a === 'GATE_IN') {
      p.GateInOn = t;
      p.NavigationExpiresOn = new Date(t.getTime() + 8 * 3600000);
    }
    if (a === 'ACCEPT') {
      p.AcceptedOn = t;
      p.NavigationExpiresOn = t;
    }
    if (a === 'MEETING_START') p.MeetingStartOn = t;
    if (a === 'MEETING_END') p.MeetingEndOn = t;
    if (a === 'GATE_OUT') {
      p.GateOutOn = t;
      p.NavigationExpiresOn = t;
      p.FeedbackExpiresOn = new Date(t.getTime() + 7 * 86400000);
    }
    state.history.push(hist(p.PassID, a, u.UserCode, t));
    return [[{ MsgCode: 0, MsgDesc: 'Status updated', StatusCode: next }]];
  },

  MobileCode_Visitor_PassList_sp({ UserCode }) {
    const u = user(UserCode);
    if (!u) return [[]];
    const rows = state.passes
      .filter((p) => u.UserRole === 'SECURITY' || (u.UserRole === 'EMPLOYEE' && u.EmployeeID === p.EmployeeID))
      .sort((a, b) => b.PassID - a.PassID)
      .map((p) => {
        const e = employee(p.EmployeeID);
        return {
          MsgCode: 0,
          MsgDesc: 'OK',
          PassID: p.PassID,
          PassNo: p.PassNo,
          VisitorName: p.VisitorName,
          MobileNo: p.MobileNo,
          Purpose: p.Purpose,
          EmployeeName: e.EmployeeName,
          Department: e.Department,
          StatusCode: p.StatusCode,
          CreatedOn: p.CreatedOn,
          GateInOn: p.GateInOn,
          AcceptedOn: p.AcceptedOn,
          MeetingStartOn: p.MeetingStartOn,
          MeetingEndOn: p.MeetingEndOn,
          GateOutOn: p.GateOutOn,
          PhotoData: p.PhotoData,
          FeedbackToken: p.FeedbackToken,
        };
      });
    return [rows];
  },

  MobileCode_Visitor_NavigationMasters_sp() {
    return [
      state.gates.filter((g) => g.IsActive).map((g) => ({ GateID: g.GateID, GateName: g.GateName, MapID: g.MapID })),
      state.locations.filter((l) => l.IsActive).map((l) => ({ LocationID: l.LocationID, LocationName: l.LocationName, MapID: l.MapID })),
    ];
  },

  MobileCode_Visitor_AssignNavigation_sp({ PassID, GateID, LocationID, UserCode }) {
    const u = user(UserCode);
    const g = gate(int(GateID));
    const l = location(int(LocationID));
    const r = g && l && l.MapID === g.MapID && g.IsActive && l.IsActive ? route(g.GateID, l.LocationID) : null;
    const p = pass(int(PassID));
    if (!u || u.UserRole !== 'SECURITY' || !r || !p || !['REGISTERED', 'GATE_IN'].includes(p.StatusCode)) return [[{ MsgCode: 1, MsgDesc: 'Invalid security user, route, or pass state.' }]];
    p.GateID = g.GateID;
    p.LocationID = l.LocationID;
    p.NavigationToken = guid();
    p.NavigationExpiresOn = p.StatusCode === 'GATE_IN' ? new Date(now().getTime() + 8 * 3600000) : null;
    state.history.push(hist(p.PassID, 'NAVIGATION_ASSIGNED', u.UserCode));
    return [[{ MsgCode: 0, MsgDesc: 'Navigation assigned', NavigationToken: p.NavigationToken }]];
  },

  MobileCode_Visitor_NavigationByToken_sp({ Token }) {
    const p = state.passes.find((x) => x.NavigationToken && x.NavigationToken === String(Token ?? '').toUpperCase());
    if (!p || p.GateID == null) return [[]];
    const active = p.StatusCode === 'GATE_IN' && p.NavigationExpiresOn > now();
    const g = gate(p.GateID);
    const l = location(p.LocationID);
    const r = route(p.GateID, p.LocationID);
    if (!r) return [[]];
    return [
      [
        {
          MsgCode: active ? 0 : 1,
          MsgDesc: active ? 'Active' : 'Navigation link expired',
          ImageUrl: active ? '/visitor-assets/factory-map-demo.svg' : null,
          GateName: active ? g.GateName : null,
          LocationName: active ? l.LocationName : null,
          RoutePoints: active ? r.RoutePoints : null,
          Instructions: active ? r.Instructions : null,
        },
      ],
    ];
  },

  MobileCode_Visitor_FeedbackStatus_sp({ Token }) {
    const p = state.passes.find((x) => x.FeedbackToken === String(Token ?? '').toUpperCase());
    if (!p) return [[]];
    const done = state.feedback.some((f) => f.PassID === p.PassID);
    const open = p.StatusCode === 'GATE_OUT' && p.FeedbackExpiresOn > now();
    return [
      [
        {
          MsgCode: open && !done ? 0 : 1,
          MsgDesc: done ? 'Feedback already submitted' : open ? 'Feedback available' : 'Feedback link unavailable or expired',
          PassNo: open && !done ? p.PassNo : null,
        },
      ],
    ];
  },

  MobileCode_Visitor_FeedbackSubmit_sp({ Token, Rating, Remarks }) {
    const p = state.passes.find((x) => x.FeedbackToken === String(Token ?? '').toUpperCase() && x.StatusCode === 'GATE_OUT' && x.FeedbackExpiresOn > now());
    const r = int(Rating);
    if (!p || r === null || r < 1 || r > 5 || state.feedback.some((f) => f.PassID === p.PassID)) return [[{ MsgCode: 1, MsgDesc: 'Feedback link invalid, expired, or already used.' }]];
    state.feedback.push({ FeedbackID: state.feedback.length + 1, PassID: p.PassID, Rating: r, Remarks: blank(Remarks) ? null : String(Remarks), SubmittedOn: now() });
    p.FeedbackExpiresOn = now();
    return [[{ MsgCode: 0, MsgDesc: 'Thank you for your feedback.' }]];
  },

  MobileCode_Visitor_RoutePreview_sp({ GateID, LocationID }) {
    const g = gate(int(GateID));
    const l = location(int(LocationID));
    const r = g && l && g.IsActive && l.IsActive && l.MapID === g.MapID ? route(g.GateID, l.LocationID) : null;
    if (!r) return [[]];
    return [[{ RoutePoints: r.RoutePoints, Instructions: r.Instructions, GateName: g.GateName, LocationName: l.LocationName, ImageUrl: '/visitor-assets/factory-map-demo.svg' }]];
  },

  MobileCode_Visitor_DemoLinks_sp({ PassID, UserCode }) {
    const u = user(UserCode);
    const p = pass(int(PassID));
    if (!p || !u || u.UserRole !== 'SECURITY') return [[]];
    return [
      [
        {
          MsgCode: 0,
          NavigationToken: p.NavigationToken,
          FeedbackToken: p.FeedbackToken,
          NavActive: p.StatusCode === 'GATE_IN' && p.NavigationExpiresOn > now(),
          FeedbackActive: p.StatusCode === 'GATE_OUT' && p.FeedbackExpiresOn > now(),
        },
      ],
    ];
  },

  MobileCode_Visitor_PhotoSave_sp({ Content, FileName, ContentType }) {
    const type = String(ContentType ?? '').trim().toLowerCase();
    const none = { PhotoID: null };
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(type)) return [[{ MsgCode: 1, MsgDesc: 'Use a JPG, PNG or WebP photo.', ...none }]];
    const content = String(Content ?? '');
    if (content.length < 100 || /[^A-Za-z0-9+/=\r\n]/.test(content)) return [[{ MsgCode: 1, MsgDesc: 'The photo could not be read. Take it again.', ...none }]];
    if (content.length > 2800000) return [[{ MsgCode: 1, MsgDesc: 'The photo is too large (2 MB at most).', ...none }]];
    const PhotoID = state.photos.length + 1;
    state.photos.push({ PhotoID, FileName: (blank(FileName) ? 'photo.jpg' : String(FileName).trim()).slice(0, 200), ContentType: type === 'image/jpg' ? 'image/jpeg' : type, ContentBase64: content, PassID: null, UploadedOn: now() });
    return [[{ MsgCode: 0, MsgDesc: 'Photo saved.', PhotoID }]];
  },

  MobileCode_Visitor_GateIn_sp({ PassID, PhotoID, UserCode }) {
    const u = user(UserCode);
    if (!u || u.UserRole !== 'SECURITY') return [[{ MsgCode: 1, MsgDesc: 'Only the security desk can confirm Gate In.' }]];
    const p = pass(int(PassID));
    if (!p || p.StatusCode !== 'REGISTERED') return [[{ MsgCode: 1, MsgDesc: 'This visitor has already checked in, or the pass was not found.' }]];
    if (p.GateID == null || p.LocationID == null) return [[{ MsgCode: 1, MsgDesc: 'Assign the entry gate and the destination first.' }]];
    const ph = state.photos.find((x) => x.PhotoID === int(PhotoID) && (x.PassID === null || x.PassID === p.PassID));
    if (!ph) return [[{ MsgCode: 1, MsgDesc: 'Take the visitor photo before Gate In.' }]];
    ph.PassID = p.PassID;
    p.PhotoData = `data:${ph.ContentType};base64,${ph.ContentBase64}`;
    return procedures.MobileCode_Visitor_Transition_sp({ PassID: p.PassID, Action: 'GATE_IN', UserCode: u.UserCode });
  },

  MobileCode_Visitor_Dashboard_sp({ UserCode }) {
    const u = user(UserCode);
    if (!u) return [[{ MsgCode: 1, MsgDesc: 'Your session has ended. Sign in again.' }]];
    const t = now();
    const hour = t.getHours();
    const mine = state.passes.filter((p) => (u.UserRole === 'SECURITY' || p.EmployeeID === u.EmployeeID) && (p.StatusCode !== 'GATE_OUT' || sameDay(p.GateOutOn, t)));
    const n = (fn) => mine.filter(fn).length;
    return [
      [
        {
          MsgCode: 0,
          MsgDesc: 'OK',
          Greeting: `${hour < 12 ? 'Good morning, ' : hour < 17 ? 'Good afternoon, ' : 'Good evening, '}${u.DisplayName}`,
          TodayText: format(t, 'dddd, dd MMM yyyy'),
          RoleText: u.UserRole === 'SECURITY' ? 'Security desk' : 'Employee',
          ExpectedCount: n((p) => p.StatusCode === 'REGISTERED'),
          ArrivingCount: n((p) => p.StatusCode === 'GATE_IN'),
          OnSiteCount: n((p) => ON_SITE.includes(p.StatusCode)),
          InMeetingCount: n((p) => ['ACCEPTED', 'MEETING'].includes(p.StatusCode)),
          ReadyToLeaveCount: n((p) => p.StatusCode === 'MEETING_ENDED'),
          CheckedOutTodayCount: n((p) => p.StatusCode === 'GATE_OUT' && sameDay(p.GateOutOn, t)),
        },
      ],
    ];
  },

  MobileCode_Visitor_PassSearch_sp({ UserCode, Search, Filter }) {
    const u = user(UserCode);
    if (!u) return [[{ MsgCode: 1, MsgDesc: 'Your session has ended. Sign in again.' }]];
    const s = blank(Search) ? null : String(Search).trim().toLowerCase();
    const f = blank(Filter) ? 'ACTIVE' : String(Filter).trim().toUpperCase();
    const t = now();
    const order = { MEETING_ENDED: 1, GATE_IN: 2, REGISTERED: 3, ACCEPTED: 4, MEETING: 5 };
    const rows = state.passes
      .filter((p) => u.UserRole === 'SECURITY' || p.EmployeeID === u.EmployeeID)
      .filter(
        (p) =>
          f === 'ALL' ||
          (f === 'ACTIVE' && p.StatusCode !== 'GATE_OUT') ||
          (f === 'EXPECTED' && p.StatusCode === 'REGISTERED') ||
          (f === 'ONSITE' && ON_SITE.includes(p.StatusCode)) ||
          (f === 'OUT' && p.StatusCode === 'GATE_OUT'),
      )
      .filter((p) => !s || [p.VisitorName, p.MobileNo, p.PassNo, employee(p.EmployeeID).EmployeeName].some((v) => String(v).toLowerCase().includes(s)))
      .sort((a, b) => (order[a.StatusCode] || 6) - (order[b.StatusCode] || 6) || b.PassID - a.PassID)
      .slice(0, 100)
      .map((p) => {
        const e = employee(p.EmployeeID);
        const l = location(p.LocationID);
        return {
          MsgCode: 0,
          MsgDesc: 'OK',
          PassID: p.PassID,
          PassNo: p.PassNo,
          VisitorName: p.VisitorName,
          SubTitle: u.UserRole === 'SECURITY' ? `Host: ${e.EmployeeName} (${e.Department})` : p.Purpose,
          InfoText: u.UserRole === 'SECURITY' ? `${p.PassNo} - ${p.Purpose}` : `${p.PassNo} - ${l ? l.LocationName : 'Destination not set'}`,
          StatusText: STATUS_TEXT[p.StatusCode] || p.StatusCode,
          TimeText:
            p.StatusCode === 'GATE_OUT'
              ? `Out ${format(p.GateOutOn, 'hh:mm tt')}`
              : p.GateInOn
                ? `In ${format(p.GateInOn, 'hh:mm tt')}`
                : sameDay(p.CreatedOn, t)
                  ? format(p.CreatedOn, 'hh:mm tt')
                  : format(p.CreatedOn, 'dd MMM'),
          StatusCode: p.StatusCode,
        };
      });
    return [rows];
  },

  MobileCode_Visitor_PassGet_sp({ PassID, UserCode, PublicBaseUrl }) {
    const u = user(UserCode);
    const p = pass(int(PassID));
    if (!u || !p || (u.UserRole !== 'SECURITY' && p.EmployeeID !== u.EmployeeID)) return [[{ MsgCode: 1, MsgDesc: 'Visitor pass not found.' }], []];
    let base = blank(PublicBaseUrl) ? 'https://visitor.example.com' : String(PublicBaseUrl).trim();
    while (base.endsWith('/')) base = base.slice(0, -1);
    if (!/^https:\/\//i.test(base)) base = 'https://visitor.example.com';
    const t = now();
    const sec = u.UserRole === 'SECURITY';
    const e = employee(p.EmployeeID);
    const g = p.GateID != null ? gate(p.GateID) : null;
    const l = p.LocationID != null ? location(p.LocationID) : null;
    const r = g && l ? route(g.GateID, l.LocationID) : null;
    const f = state.feedback.find((x) => x.PassID === p.PassID);
    const navActive = p.StatusCode === 'GATE_IN' && p.NavigationToken && p.NavigationExpiresOn > t;
    const fbActive = p.StatusCode === 'GATE_OUT' && p.FeedbackExpiresOn > t && !f;
    const gateName = g ? g.GateName : null;
    const locName = l ? l.LocationName : null;
    const next = {
      REGISTERED: sec ? "Check the visitor's ID and take their photo, then confirm Gate In. The navigation link becomes active at Gate In." : 'Your visitor is registered and expected at the gate.',
      GATE_IN: sec
        ? `Checked in. The visitor is on the way to ${locName ?? ''}; waiting for the host to accept.`
        : `Your visitor checked in at ${gateName ?? ''} and is on the way to ${locName ?? ''}. Accept when you meet them.`,
      ACCEPTED: sec ? 'The host has met the visitor. The navigation link is now closed.' : 'You have met your visitor. Start the meeting when you begin.',
      MEETING: sec ? 'Meeting in progress.' : 'Meeting in progress. End it when you are done; Security will check the visitor out.',
      MEETING_ENDED: sec ? 'The meeting is over. Collect the visitor pass and confirm Gate Out.' : 'Meeting ended. Security will check the visitor out at the gate.',
      GATE_OUT: `Checked out at ${format(p.GateOutOn, 'hh:mm tt')}.${f ? ' Thank you - feedback received.' : ''}`,
    }[p.StatusCode];
    const details = {
      MsgCode: 0,
      MsgDesc: 'OK',
      PassID: p.PassID,
      PassNo: p.PassNo,
      VisitorName: p.VisitorName,
      MobileNo: p.MobileNo,
      Purpose: p.Purpose,
      EmployeeName: e.EmployeeName,
      HostText: `${e.EmployeeName} - ${e.Department}`,
      StatusCode: p.StatusCode,
      StatusText: STATUS_TEXT[p.StatusCode] || p.StatusCode,
      NextStepText: next ?? '',
      RegisteredText: `${format(p.CreatedOn, 'dd MMM yyyy, hh:mm tt')} by ${(state.users.find((x) => x.UserCode === p.CreatedBy) || { DisplayName: p.CreatedBy }).DisplayName}`,
      GateName: gateName,
      LocationName: locName,
      PhotoUri: p.PhotoData,
      ShowPhoto: /^data:image\//.test(p.PhotoData || ''),
      PhotoText: /^data:image\//.test(p.PhotoData || '') ? 'Photo taken at Gate In' : 'No photo',
      RouteText: gateName ? `${gateName} to ${locName}` : 'Route not assigned',
      RoutePoints: r ? r.RoutePoints : null,
      Instructions: r ? r.Instructions : null,
      ShowRoute: Boolean(r),
      CanGateIn: sec && p.StatusCode === 'REGISTERED' && p.GateID != null,
      CanAccept: !sec && p.StatusCode === 'GATE_IN',
      CanStartMeeting: !sec && p.StatusCode === 'ACCEPTED',
      CanEndMeeting: !sec && p.StatusCode === 'MEETING',
      CanGateOut: sec && p.StatusCode === 'MEETING_ENDED',
      ShowNavigationQr: Boolean(navActive && sec),
      NavigationLink: navActive && sec ? `${base}/visitor/navigation?token=${p.NavigationToken}` : null,
      ShowFeedback: Boolean(fbActive && sec),
      FeedbackLink: fbActive && sec ? `${base}/visitor/feedback?token=${p.FeedbackToken}` : null,
      FeedbackToken: fbActive && sec ? p.FeedbackToken : null,
      FeedbackText: f ? `Visitor feedback: ${f.Rating} / 5${f.Remarks ? ` - "${f.Remarks}"` : ''}` : null,
      ShowFeedbackText: Boolean(f),
    };
    const steps = [
      ...state.history
        .filter((h) => h.PassID === p.PassID)
        .map((h) => {
          const by = state.users.find((x) => x.UserCode === h.ActionBy);
          return { on: h.ActionOn, seq: h.HistoryID, StepName: STEP_TEXT[h.ActionCode] || h.ActionCode, StepText: `By ${by ? by.DisplayName : h.ActionBy}` };
        }),
      ...(f ? [{ on: f.SubmittedOn, seq: Number.MAX_SAFE_INTEGER, StepName: 'Feedback received', StepText: `${f.Rating} / 5 stars` }] : []),
    ]
      .sort((a, b) => a.on - b.on || a.seq - b.seq)
      .map((s, i) => ({ StepNo: i + 1, StepName: s.StepName, StepText: s.StepText, StepTime: format(s.on, 'dd MMM, hh:mm tt') }));
    return [[details], steps];
  },
};

const p = (name, type, maxLength) => ({ name, type, maxLength, precision: type === 'int' ? 10 : 0, scale: 0, isOutput: false });
/** Parameters of the mocked procedures, as sys.parameters describes them (same as the SQL scripts). */
const PARAMETERS = {
  MobileCode_Visitor_Login_sp: [p('UserCode', 'nvarchar', 50), p('Password', 'nvarchar', 100)],
  MobileCode_Visitor_EmployeeList_sp: [],
  MobileCode_Visitor_CreatePass_sp: [p('VisitorName', 'nvarchar', 120), p('MobileNo', 'nvarchar', 20), p('EmployeeID', 'int', 4), p('Purpose', 'nvarchar', 250), p('CreatedBy', 'nvarchar', 50), p('PhotoData', 'nvarchar', -1)],
  MobileCode_Visitor_Transition_sp: [p('PassID', 'int', 4), p('Action', 'varchar', 25), p('UserCode', 'nvarchar', 50)],
  MobileCode_Visitor_PassList_sp: [p('UserCode', 'nvarchar', 50)],
  MobileCode_Visitor_NavigationMasters_sp: [],
  MobileCode_Visitor_AssignNavigation_sp: [p('PassID', 'int', 4), p('GateID', 'int', 4), p('LocationID', 'int', 4), p('UserCode', 'nvarchar', 50)],
  MobileCode_Visitor_NavigationByToken_sp: [p('Token', 'nvarchar', 36)],
  MobileCode_Visitor_FeedbackStatus_sp: [p('Token', 'nvarchar', 36)],
  MobileCode_Visitor_FeedbackSubmit_sp: [p('Token', 'nvarchar', 36), p('Rating', 'int', 4), p('Remarks', 'nvarchar', 1000)],
  MobileCode_Visitor_RoutePreview_sp: [p('GateID', 'int', 4), p('LocationID', 'int', 4)],
  MobileCode_Visitor_DemoLinks_sp: [p('PassID', 'int', 4), p('UserCode', 'nvarchar', 50)],
  MobileCode_Visitor_PhotoSave_sp: [p('Content', 'nvarchar', -1), p('FileName', 'nvarchar', 200), p('ContentType', 'nvarchar', 100)],
  MobileCode_Visitor_GateIn_sp: [p('PassID', 'int', 4), p('PhotoID', 'int', 4), p('UserCode', 'nvarchar', 50)],
  MobileCode_Visitor_Dashboard_sp: [p('UserCode', 'nvarchar', 50)],
  MobileCode_Visitor_PassSearch_sp: [p('UserCode', 'nvarchar', 50), p('Search', 'nvarchar', 100), p('Filter', 'varchar', 20)],
  MobileCode_Visitor_PassGet_sp: [p('PassID', 'int', 4), p('UserCode', 'nvarchar', 50), p('PublicBaseUrl', 'nvarchar', 200)],
};

const PROCEDURES = Object.keys(procedures);
const set = (rows) => ({ rowCount: rows.length, columns: rows.length ? Object.keys(rows[0]) : [], rows, truncated: false });

/** Runs a mocked procedure. inputs: { ParamName: value } (no @). */
function execute(procedureName, inputs = {}) {
  const fn = procedures[procedureName];
  if (!fn) throw new Error(`Procedure ${procedureName} is not part of the Visitor Pass mock.`);
  if (!state) reset();
  const start = Date.now();
  const recordsets = fn(inputs);
  return { durationMs: Date.now() - start, resultSets: recordsets.map(set), truncated: false, warning: 'Mock data (Visitor Pass). Kept in memory until the server restarts.' };
}

/** Tests: replace the clock (fn returns a Date); call with no argument to go back to the real time. */
function setClock(fn) {
  clock = fn || (() => new Date());
}

reset();
module.exports = { execute, reset, setClock, format, PROCEDURES, PARAMETERS, state: () => state };
