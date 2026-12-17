'use strict';
/**
 * In-memory mock of the Certificate Approval Demo stored procedures (same rules, columns and messages as
 * sql/ApprovalDemo.sql). Used to run the demo without SQL Server.
 * Returns the same shape as the Studio SQL test runner: { durationMs, resultSets: [{ rowCount, columns, rows }] }.
 * Like the real test runner (rollback transaction), Authorize / Return are NOT kept between calls.
 */
const crypto = require('crypto');

const hash = (salt, password) =>
  crypto
    .createHash('sha256')
    .update(salt + password, 'utf16le')
    .digest('hex');
const approver = (code, name, password, active) => {
  const salt = crypto.randomUUID().toUpperCase();
  return { ApproverCode: code, ApproverName: name, Salt: salt, Hash: hash(salt, password), IsActive: active };
};

const cert = (
  CertID,
  CertNo,
  Frequency,
  Location,
  CertType,
  WorkCentre,
  WeekNo,
  CertYear,
  RaisedBy,
  ApproverCode,
  PeriodFrom,
  PeriodTo,
  WorkStatus,
  ApprovalStatus = 'PENDING',
  ApprovalRemarks = null,
) => ({
  CertID,
  CertNo,
  Frequency,
  Location,
  CertType,
  WorkCentre,
  WeekNo,
  CertYear,
  RaisedBy,
  ApproverCode,
  PeriodFrom,
  PeriodTo,
  WorkStatus,
  ApprovalStatus,
  ApprovalRemarks,
});

const state = {
  approvers: [
    approver('M01625', 'MUTHUSAMY P', 'Approve@123', true),
    approver('M02210', 'KAVITHA R', 'Approve@123', true),
    approver('M09999', 'RETIRED USER', 'Approve@123', false),
  ],
  certificates: [
    cert(1, 'ALACERT/00850/2023', 'WEEKLY', 'ALA', 'EXTERNAL', 'SRPC', 53, 2023, 'NAGAVARA THARAJAN D', 'M01625', '2023-12-31', '2023-12-31', 'COMPLETED'),
    cert(2, 'ALACERT/00849/2023', 'WEEKLY', 'ALA', 'EXTERNAL', 'SRPC', 52, 2023, 'NAGAVARA THARAJAN D', 'M01625', '2023-12-24', '2023-12-30', 'COMPLETED'),
    cert(3, 'ALACERT/00851/2023', 'WEEKLY', 'ALA', 'INTERNAL', 'MECH', 53, 2023, 'SURESH K', 'M01625', '2023-12-31', '2023-12-31', 'IN PROGRESS'),
    cert(4, 'TUTCERT/00112/2023', 'MONTHLY', 'TUT', 'EXTERNAL', 'SRPC', 52, 2023, 'ANAND M', 'M01625', '2023-12-01', '2023-12-31', 'COMPLETED'),
    cert(
      5,
      'ALACERT/00845/2023',
      'WEEKLY',
      'ALA',
      'EXTERNAL',
      'ELEC',
      51,
      2023,
      'PRIYA S',
      'M01625',
      '2023-12-17',
      '2023-12-23',
      'COMPLETED',
      'AUTHORIZED',
      'Checked on site.',
    ),
    cert(6, 'MDUCERT/00033/2023', 'QUARTERLY', 'MDU', 'EXTERNAL', 'CIVL', 52, 2023, 'RAMESH V', 'M02210', '2023-10-01', '2023-12-31', 'COMPLETED'),
    cert(7, 'MDUCERT/00034/2023', 'WEEKLY', 'MDU', 'INTERNAL', 'SRPC', 53, 2023, 'RAMESH V', 'M02210', '2023-12-31', '2023-12-31', 'COMPLETED'),
  ],
};

const DOCS = [
  ['Work completion report', 'PDF', 245],
  ['Site photographs', 'JPG', 1830],
  ['Measurement sheet', 'XLSX', 64],
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const at = (date, hour) => {
  const [y, m, d] = date.split('-').map(Number);
  const h12 = hour % 12 || 12;
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y} ${String(h12).padStart(2, '0')}:00 ${hour < 12 ? 'AM' : 'PM'}`;
};

const set = (rows) => ({ rowCount: rows.length, columns: Object.keys(rows[0] || {}), rows });
const code = (v) =>
  String(v ?? '')
    .trim()
    .toUpperCase();
const nameOf = (c) => state.approvers.find((a) => a.ApproverCode === c)?.ApproverName || c;

/** Checks shared by Authorize and Return; returns an error row or the certificate. */
function actionable(CertID, ApproverCode) {
  const c = state.certificates.find((x) => x.CertID === Number(CertID));
  if (!c) return { error: 'Certificate not found.' };
  if (c.ApproverCode !== code(ApproverCode)) return { error: 'This certificate is assigned to another approver.' };
  if (c.ApprovalStatus !== 'PENDING') return { error: `${c.CertNo} is already ${c.ApprovalStatus.toLowerCase()}.` };
  return { c };
}

const procedures = {
  MobileCodeSample_Approver_Login_sp({ ApproverCode, Password }) {
    const fail = (MsgDesc) => [[{ MsgCode: 1, MsgDesc, ApproverCode: null, ApproverName: null }]];
    const id = code(ApproverCode);
    if (!id || !Password) return fail('Enter your approver ID and password.');
    const a = state.approvers.find((x) => x.ApproverCode === id);
    if (!a || a.Hash !== hash(a.Salt, String(Password))) return fail('Invalid approver ID or password.');
    if (!a.IsActive) return fail('Your approver account is disabled.');
    return [[{ MsgCode: 0, MsgDesc: `Welcome, ${a.ApproverName}.`, ApproverCode: id, ApproverName: a.ApproverName }]];
  },
  MobileCodeSample_Cert_PendingList_sp({ ApproverCode }) {
    return [
      state.certificates
        .filter((c) => c.ApproverCode === code(ApproverCode) && c.ApprovalStatus === 'PENDING')
        .sort((a, b) => b.PeriodTo.localeCompare(a.PeriodTo) || b.CertNo.localeCompare(a.CertNo))
        .map((c) => ({
          CertID: c.CertID,
          CertTitle: `${c.CertNo} (${c.Frequency})`,
          SubTitle: `${c.Location} · ${c.WorkCentre} · ${c.CertType}`,
          RaisedByText: `Raised by ${c.RaisedBy}`,
          WeekYear: `${c.WeekNo} - ${c.CertYear}`,
          ApprovalStatus: c.ApprovalStatus,
        })),
    ];
  },
  MobileCodeSample_Cert_Get_sp({ CertID, ApproverCode }) {
    const c = state.certificates.find((x) => x.CertID === Number(CertID) && x.ApproverCode === code(ApproverCode));
    if (!c) return [[]];
    return [
      [
        {
          CertID: c.CertID,
          CertTitle: `${c.CertNo} (${c.Frequency})`,
          Location: c.Location,
          CertType: c.CertType,
          WorkCentre: c.WorkCentre,
          WeekYear: `${c.WeekNo} - ${c.CertYear}`,
          RaisedBy: c.RaisedBy,
          ApproverText: `${nameOf(c.ApproverCode)} (${c.ApproverCode})`,
          PeriodText: `${c.PeriodFrom} - ${c.PeriodTo}`,
          WorkStatus: c.WorkStatus,
          ApprovalStatus: c.ApprovalStatus,
        },
      ],
    ];
  },
  MobileCodeSample_Cert_Documents_sp({ CertID }) {
    const c = state.certificates.find((x) => x.CertID === Number(CertID));
    if (!c) return [[]];
    const docs = c.CertNo === 'ALACERT/00851/2023' ? DOCS.slice(0, 1) : DOCS;
    return [
      docs.map(([DocName, DocType, SizeKB], i) => ({
        DocumentID: c.CertID * 10 + i + 1,
        DocName,
        DocInfo: `${DocType} · ${SizeKB >= 1024 ? `${(SizeKB / 1024).toFixed(1)} MB` : `${SizeKB} KB`}`,
        UploadedText: `Uploaded by ${c.RaisedBy}`,
        UploadedOn: c.PeriodTo,
      })),
    ];
  },
  MobileCodeSample_Cert_Trail_sp({ CertID }) {
    const c = state.certificates.find((x) => x.CertID === Number(CertID));
    if (!c) return [[]];
    const last = { PENDING: 'Pending authorization', AUTHORIZED: 'Authorized', RETURNED: 'Returned' }[c.ApprovalStatus];
    return [
      [
        { StepNo: 1, ActorName: c.RaisedBy, StepStatus: 'Raised', ActionTime: at(c.PeriodTo, 9) },
        { StepNo: 2, ActorName: 'JAYAKUMAR T (S00412) — Quantities verified.', StepStatus: 'Verified', ActionTime: at(c.PeriodTo, 15) },
        {
          StepNo: 3,
          ActorName: `${nameOf(c.ApproverCode)} (${c.ApproverCode})${c.ApprovalRemarks ? ` — ${c.ApprovalRemarks}` : ''}`,
          StepStatus: last,
          ActionTime: at(c.PeriodTo, 16),
        },
      ],
    ];
  },
  // Rolled back like the Studio test runner: report the result, keep nothing.
  MobileCodeSample_Cert_Authorize_sp({ CertID, ApproverCode }) {
    const r = actionable(CertID, ApproverCode);
    if (r.error) return [[{ MsgCode: 1, MsgDesc: r.error }]];
    return [[{ MsgCode: 0, MsgDesc: `${r.c.CertNo} authorized.` }]];
  },
  MobileCodeSample_Cert_Return_sp({ CertID, ApproverCode, Reason }) {
    const r = actionable(CertID, ApproverCode);
    if (r.error) return [[{ MsgCode: 1, MsgDesc: r.error }]];
    if (String(Reason ?? '').trim().length < 5) return [[{ MsgCode: 1, MsgDesc: 'Enter the reject reason (at least 5 characters).' }]];
    return [[{ MsgCode: 0, MsgDesc: `${r.c.CertNo} returned to the originator.` }]];
  },
};

const p = (name, type, maxLength) => ({ name, type, maxLength, precision: type === 'int' ? 10 : 0, scale: 0, isOutput: false });
/** Parameters of the mocked procedures, as sys.parameters describes them (same as the SQL script). */
const PARAMETERS = {
  MobileCodeSample_Approver_Login_sp: [p('ApproverCode', 'nvarchar', 20), p('Password', 'nvarchar', 100)],
  MobileCodeSample_Cert_PendingList_sp: [p('ApproverCode', 'nvarchar', 20)],
  MobileCodeSample_Cert_Get_sp: [p('CertID', 'int', 4), p('ApproverCode', 'nvarchar', 20)],
  MobileCodeSample_Cert_Documents_sp: [p('CertID', 'int', 4)],
  MobileCodeSample_Cert_Trail_sp: [p('CertID', 'int', 4)],
  MobileCodeSample_Cert_Authorize_sp: [p('CertID', 'int', 4), p('ApproverCode', 'nvarchar', 20), p('Remarks', 'nvarchar', 500)],
  MobileCodeSample_Cert_Return_sp: [p('CertID', 'int', 4), p('ApproverCode', 'nvarchar', 20), p('Reason', 'nvarchar', 500)],
};

/** Names of the mocked procedures (schema dbo). */
const PROCEDURES = Object.keys(procedures);

/** Runs a mocked procedure. inputs: { ParamName: value } (no @). */
function execute(procedureName, inputs = {}) {
  const fn = procedures[procedureName];
  if (!fn) throw new Error(`Procedure ${procedureName} is not part of the Approval Demo mock.`);
  const start = Date.now();
  const recordsets = fn(inputs);
  return { durationMs: Date.now() - start, resultSets: recordsets.map(set), truncated: false, warning: 'Mock data (Approval Demo). Nothing is saved.' };
}

module.exports = { execute, PROCEDURES, PARAMETERS, state };
