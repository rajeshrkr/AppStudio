'use strict';

/**
 * TEST / DEMO HARNESS ONLY - an in-memory "business database" for the gateway.
 * Mirrors samples/business-db/MobileCodeSample_BusinessDb.sql (same procedures, parameters and result sets)
 * and implements the businessDbClient interface. Read-only executions discard any changes, like the
 * real client's rolled-back transaction. Procedures marked TEST-ONLY exist only here.
 */
const { AppError } = require('../../src/shared/errors/AppError');
const { parametersFromCatalog } = require('../../src/features/gateway/parameterRules');

const day = (offset) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offset);
  return d;
};

function seedOrders() {
  return [
    [1001, 'WO-1001', 'Sivakasi Printers', 'Open', 0, 3200.0, 'Sivakasi Plant', 'Ravi', '+91 90000 11111'],
    [1002, 'WO-1002', 'Madurai Textiles', 'Open', 1, 1850.5, 'Madurai Depot', 'Meena', '+91 90000 22222'],
    [1003, 'WO-1003', 'Chennai Logistics', 'In Progress', 0, 7400.0, 'Chennai Port', 'Arun', '+91 90000 33333'],
    [1004, 'WO-1004', 'Coimbatore Pumps', 'Open', 3, 950.0, 'Coimbatore Works', 'Divya', '+91 90000 44444'],
    [1005, 'WO-1005', 'Trichy Foods', 'Done', -2, 2100.0, 'Trichy Store', 'Karthik', '+91 90000 55555'],
    [1006, 'WO-1006', 'Salem Steel', 'Open', 5, 5600.75, 'Salem Mill', 'Priya', '+91 90000 66666'],
  ].map(([OrderID, OrderNo, CustomerName, Status, due, EstimatedCost, site, name, phone]) => ({
    OrderID,
    OrderNo,
    CustomerName,
    Status,
    DueDate: day(due),
    EstimatedCost,
    SiteJson: JSON.stringify({ site, contact: { name, phone } }),
  }));
}

/** sp_sproc_columns-shaped rows, so tests exercise the same conversion as the real client. */
const col = (name, type, ordinal, precision = null, columnType = 1) => ({
  COLUMN_NAME: `@${name}`,
  TYPE_NAME: type,
  PRECISION: precision,
  SCALE: null,
  COLUMN_TYPE: columnType,
  NULLABLE: 1,
  ORDINAL_POSITION: ordinal,
});
const RETURN_VALUE = { COLUMN_NAME: '@RETURN_VALUE', TYPE_NAME: 'int', COLUMN_TYPE: 5, NULLABLE: 0, ORDINAL_POSITION: 0 };

const ORDER_COLUMNS = [
  { name: 'OrderID', type: 'int' },
  { name: 'OrderNo', type: 'nvarchar' },
  { name: 'CustomerName', type: 'nvarchar' },
  { name: 'Status', type: 'nvarchar' },
  { name: 'DueDate', type: 'date' },
  { name: 'EstimatedCost', type: 'decimal' },
];

function createFakeBusinessDb({ configured = ['Development'], testOnlyProcedures = false } = {}) {
  const db = { orders: seedOrders(), calls: [] };
  const value = (params, name) => {
    const p = params.find((x) => x.name.toLowerCase() === name.toLowerCase());
    return p ? p.value : null;
  };

  const procedures = {
    'dbo.MobileCodeSample_WorkOrder_Listsp': {
      catalog: [RETURN_VALUE, col('Status', 'nvarchar', 1, 20), col('CustomerName', 'nvarchar', 2, 100)],
      run: (params) => {
        const status = value(params, 'Status');
        const customer = value(params, 'CustomerName');
        const rows = db.orders
          .filter((o) => (status == null || o.Status === status) && (customer == null || o.CustomerName.toLowerCase().includes(String(customer).toLowerCase())))
          .sort((a, b) => a.DueDate - b.DueDate || a.OrderNo.localeCompare(b.OrderNo))
          .map(({ SiteJson, ...o }) => o);
        const open = db.orders.filter((o) => o.Status !== 'Done');
        const today = day(0).getTime();
        const summary = {
          totals: {
            open: open.length,
            dueToday: open.filter((o) => o.DueDate.getTime() === today).length,
            openValue: Number(open.reduce((s, o) => s + o.EstimatedCost, 0).toFixed(2)),
          },
        };
        return [
          { columns: ORDER_COLUMNS, rows },
          {
            columns: [
              { name: 'Summary', type: 'nvarchar' },
              { name: 'GeneratedUtc', type: 'datetime2' },
            ],
            rows: [{ Summary: JSON.stringify(summary), GeneratedUtc: new Date() }],
          },
        ];
      },
    },
    'dbo.MobileCodeSample_WorkOrder_GetByIdsp': {
      catalog: [RETURN_VALUE, col('OrderID', 'int', 1, 10)],
      run: (params) => [
        {
          columns: [...ORDER_COLUMNS, { name: 'SiteJson', type: 'nvarchar' }],
          rows: db.orders.filter((o) => o.OrderID === value(params, 'OrderID')).map((o) => ({ ...o })),
        },
      ],
    },
    'dbo.MobileCodeSample_WorkOrder_UpdateStatussp': {
      catalog: [RETURN_VALUE, col('OrderID', 'int', 1, 10), col('Status', 'nvarchar', 2, 20)],
      run: (params) => {
        const status = value(params, 'Status');
        if (!['Open', 'In Progress', 'Done'].includes(status)) {
          const err = new Error('Status must be Open, In Progress or Done.');
          err.number = 50400;
          throw err;
        }
        const order = db.orders.find((o) => o.OrderID === value(params, 'OrderID'));
        if (order) order.Status = status;
        return [{ columns: [{ name: 'UpdatedRows', type: 'int' }], rows: [{ UpdatedRows: order ? 1 : 0 }] }];
      },
    },
    // Visible to discovery but never registered in the demo (AC-BND-002 / J6).
    'dbo.MobileCodeSample_WorkOrder_DeleteAllsp': {
      catalog: [RETURN_VALUE],
      run: () => {
        db.orders = [];
        return [];
      },
    },
  };
  if (testOnlyProcedures) {
    // TEST-ONLY: row-limit and timeout behaviour (NFR-005).
    procedures['dbo.MobileCodeSample_Number_Listsp'] = {
      catalog: [RETURN_VALUE, col('Count', 'int', 1, 10)],
      run: (params) => [{ columns: [{ name: 'N', type: 'int' }], rows: Array.from({ length: value(params, 'Count') || 0 }, (_, i) => ({ N: i + 1 })) }],
    };
    procedures['dbo.MobileCodeSample_Slow_Waitsp'] = { catalog: [RETURN_VALUE], delayMs: 60_000, run: () => [] };
  }

  const find = (name) => Object.entries(procedures).find(([k]) => k.toLowerCase() === String(name).toLowerCase());

  return {
    db,
    isConfigured: (envName) => configured.includes(envName),
    async listProcedures(envName) {
      if (!configured.includes(envName)) throw new AppError(503, 'GATEWAY_NOT_CONFIGURED', `The ${envName} business database is not configured on the server.`);
      return Object.keys(procedures).map((k) => {
        const [schema, name] = k.split('.');
        return { schema, name };
      });
    },
    async getProcedureParameters(envName, schema, name) {
      if (!configured.includes(envName)) throw new AppError(503, 'GATEWAY_NOT_CONFIGURED', `The ${envName} business database is not configured on the server.`);
      const entry = find(`${schema}.${name}`);
      return entry ? parametersFromCatalog(entry[1].catalog) : null;
    },
    async execute(envName, procedureName, params, { timeoutMs, maxRows, readOnly }) {
      db.calls.push({ envName, procedureName, params: params.map((p) => ({ name: p.name, value: p.value })), readOnly });
      const entry = find(procedureName);
      if (!entry) {
        const err = new Error(`Could not find stored procedure '${procedureName}'.`);
        err.number = 2812;
        throw err;
      }
      if (entry[1].delayMs && entry[1].delayMs > timeoutMs) {
        throw new AppError(504, 'GATEWAY_TIMEOUT', `The operation did not finish within ${Math.round(timeoutMs / 1000)} s and was cancelled.`);
      }
      const before = readOnly ? JSON.stringify(db.orders) : null;
      try {
        const sets = entry[1].run(params);
        return {
          resultSets: sets.map((s) => ({ columns: s.columns, rows: s.rows.slice(0, maxRows), rowCount: s.rows.length, truncated: s.rows.length > maxRows })),
          outputParameters: {},
          returnValue: 0,
        };
      } finally {
        if (readOnly) db.orders = JSON.parse(before, (k, v) => (k === 'DueDate' ? new Date(v) : v));
      }
    },
  };
}

/** Demo registry: what an Administrator would register for the J2 journey. */
async function seedGatewayDemo(executor, businessDb) {
  const u = { UserName: 'admin', CorrelationID: 'seed-gateway', ClientIP: '127.0.0.1' };
  const register = async (OperationKey, ProcedureName, AccessType, AllowedRoles) => {
    const [schema, name] = ProcedureName.split('.');
    const parameters = await businessDb.getProcedureParameters('Development', schema, name);
    const { recordsets } = await executor.call('MobileCode_GatewayOperation_Createsp', {
      OperationKey,
      ProcedureName,
      Environment: 'Development',
      AccessType,
      RiskLevel: 'Low',
      AllowedRoles,
      TimeoutSeconds: 30,
      ParametersJson: JSON.stringify(parameters),
      ...u,
    });
    return recordsets[0][0].OperationID;
  };
  const listId = await register('workorders.list', 'dbo.MobileCodeSample_WorkOrder_Listsp', 'Read', 'Developer,Administrator,Anonymous');
  const getId = await register('workorders.get', 'dbo.MobileCodeSample_WorkOrder_GetByIdsp', 'Read', 'Developer,Administrator,Anonymous');
  await register('workorders.update-status', 'dbo.MobileCodeSample_WorkOrder_UpdateStatussp', 'Write', 'Developer,Administrator');
  const fields = (list) => list.map(([name, type, jsonPaths]) => ({ name, type, isJson: Boolean(jsonPaths), ...(jsonPaths ? { jsonPaths } : {}) }));
  const orderFields = [
    ['OrderID', 'int'],
    ['OrderNo', 'nvarchar'],
    ['CustomerName', 'nvarchar'],
    ['Status', 'nvarchar'],
    ['DueDate', 'date'],
    ['EstimatedCost', 'decimal'],
  ];
  await executor.call('MobileCode_GatewayOperationSchema_Savesp', {
    OperationID: listId,
    ResultSetsJson: JSON.stringify([
      { index: 0, fields: fields(orderFields) },
      {
        index: 1,
        fields: fields([
          ['Summary', 'nvarchar', ['$.totals.dueToday', '$.totals.open', '$.totals.openValue']],
          ['GeneratedUtc', 'datetime2'],
        ]),
      },
    ]),
    SchemaSource: 'Discovered',
    ...u,
  });
  await executor.call('MobileCode_GatewayOperationSchema_Savesp', {
    OperationID: getId,
    ResultSetsJson: JSON.stringify([{ index: 0, fields: fields([...orderFields, ['SiteJson', 'nvarchar', ['$.contact.name', '$.contact.phone', '$.site']]]) }]),
    SchemaSource: 'Discovered',
    ...u,
  });
}

module.exports = { createFakeBusinessDb, seedGatewayDemo };
