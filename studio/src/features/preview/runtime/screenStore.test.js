import { describe, expect, test, vi } from 'vitest';
import { createScreenStore } from './screenStore';

vi.mock('../../dataSources/gatewayService', () => ({ gatewayService: { execute: vi.fn() } }));
vi.mock('../../../shared/api/httpClient', () => ({ http: { get: vi.fn(), post: vi.fn() } }));

const { gatewayService } = await import('../../dataSources/gatewayService');
const { http } = await import('../../../shared/api/httpClient');
const { createPreviewDataSources } = await import('./previewDataSources');

const initial = { components: { cmp_grid0001: { rows: [], loading: false, error: null }, cmp_name0001: { value: 'Ravi' } }, variables: { var_x: 1 } };

describe('preview screen store (same contract as the generated Zustand store)', () => {
  test('setters, loading / error targets and reset', () => {
    const store = createScreenStore(initial);
    let calls = 0;
    store.subscribe(() => (calls += 1));
    const st = store.getState();
    st.setComponentProp('cmp_name0001', 'value', 'Asha');
    st.setVariable('var_x', 2);
    st.setLoading([['cmp_grid0001', 'rows']], true);
    expect(store.getState().components.cmp_grid0001.loading).toBe(true);
    st.setError(
      [
        ['cmp_grid0001', 'rows'],
        ['cmp_name0001', 'value'],
      ],
      'Down',
    );
    expect(store.getState().components.cmp_grid0001).toMatchObject({ loading: false, error: 'Down' });
    expect(store.getState().components.cmp_name0001.error).toBe(null);
    expect(store.getState().variables.var_x).toBe(2);
    store.getState().reset();
    expect(store.getState().components.cmp_name0001.value).toBe('Ravi');
    expect(calls).toBe(5);
  });
});

describe('preview data sources (same input / output mapping as generated services)', () => {
  const design = {
    dataSources: [
      {
        id: 'bnd_rest0001',
        kind: 'rest',
        endpointId: 3,
        method: 'GET',
        path: '/orders',
        inputs: [
          { param: 'id', from: { type: 'screenParam', name: 'id' } },
          { param: 'q', from: { type: 'component', id: 'cmp_name0001', property: 'value' } },
        ],
        outputs: [{ path: '$.items', target: { component: 'cmp_grid0001', property: 'rows' } }],
      },
      {
        id: 'bnd_post0001',
        kind: 'rest',
        endpointId: 4,
        method: 'POST',
        path: '/orders',
        inputs: [{ param: 'name', from: { type: 'component', id: 'cmp_name0001', property: 'value' } }],
        outputs: [],
      },
      { id: 'bnd_free0001', kind: 'rest', method: 'GET', path: '/anything', inputs: [], outputs: [] },
      { id: 'bnd_path0001', kind: 'rest', endpointId: 5, method: 'GET', path: '/orders/{id}', inputs: [], outputs: [] },
      {
        id: 'bnd_gate0001',
        kind: 'gateway',
        operationId: 'orders.list',
        inputs: [{ param: '@Status', from: 'Open' }],
        outputs: [{ resultSet: 0, path: '$', target: { component: 'cmp_grid0001', property: 'rows' } }],
      },
    ],
  };
  const host = (store) => ({ read: (id, p) => store.getState().components[id]?.[p], getVariable: () => undefined });

  // REST in Preview: only a project-approved endpoint (by ID), run by the backend; Development only.
  const approved = {
    items: [
      { EndpointID: 3, HttpMethod: 'GET', RelativePath: '/orders' },
      { EndpointID: 4, HttpMethod: 'POST', RelativePath: '/orders' },
    ],
  };

  test('REST GET: approved endpoint by ID, inputs as query, output path; failures set the error and ctx.lastError', async () => {
    const store = createScreenStore(initial);
    const confirmWrite = vi.fn();
    const ds = createPreviewDataSources({ design, store, editableGrids: new Set(), projectId: 1, environment: 'development', confirmWrite });
    http.get.mockResolvedValue(approved);
    http.post.mockResolvedValueOnce({ MsgCode: 0, StatusCode: 200, Data: { items: [{ a: 1 }] } });
    expect(await ds.bnd_rest0001({ host: host(store), params: { id: 7 } })).toBe(true);
    expect(http.get).toHaveBeenLastCalledWith('/project-api/1/endpoints');
    expect(http.post).toHaveBeenLastCalledWith('/project-api/1/endpoints/3/execute', { query: { id: 7, q: 'Ravi' } });
    expect(store.getState().components.cmp_grid0001.rows).toEqual([{ a: 1 }]);
    http.post.mockResolvedValueOnce({ MsgCode: 1, StatusCode: 400, Message: 'Bad id.' });
    const ctx = { host: host(store), params: { id: 0 } };
    expect(await ds.bnd_rest0001(ctx)).toBe(false);
    expect(ctx.lastError.message).toBe('Bad id.');
    expect(store.getState().components.cmp_grid0001.error).toBe('Bad id.');
    expect(confirmWrite).not.toHaveBeenCalled();
  });

  test('REST: no approved endpoint, a changed endpoint, path placeholders or Testing are refused before any call', async () => {
    const store = createScreenStore(initial);
    const run = async (id, environment = 'development') => {
      const ds = createPreviewDataSources({ design, store, editableGrids: new Set(), projectId: 1, environment, confirmWrite: vi.fn() });
      const ctx = { host: host(store), params: {} };
      expect(await ds[id](ctx)).toBe(false);
      return ctx.lastError.message;
    };
    http.get.mockResolvedValue({ items: [] });
    http.post.mockClear();
    expect(await run('bnd_free0001')).toMatch(/project-approved REST endpoint/);
    expect(await run('bnd_path0001')).toMatch(/path parameters/);
    expect(await run('bnd_rest0001', 'testing')).toMatch(/limited to Development/);
    expect(await run('bnd_rest0001')).toMatch(/missing, disabled, or changed/);
    expect(http.post).not.toHaveBeenCalled();
  });

  test('writes are confirmed every time; a declined write is not sent', async () => {
    const store = createScreenStore(initial);
    const confirmWrite = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const ds = createPreviewDataSources({ design, store, editableGrids: new Set(), projectId: 1, environment: 'development', confirmWrite });
    http.get.mockResolvedValue(approved);
    http.post.mockClear();
    const ctx = { host: host(store), params: {} };
    expect(await ds.bnd_post0001(ctx)).toBe(false);
    expect(ctx.lastError.message).toBe('Cancelled in preview.');
    expect(http.post).not.toHaveBeenCalled();
    http.post.mockResolvedValueOnce({ MsgCode: 0, StatusCode: 201, Data: { ok: 1 } });
    expect(await ds.bnd_post0001(ctx)).toBe(true);
    expect(http.post).toHaveBeenLastCalledWith('/project-api/1/endpoints/4/execute', { body: { name: 'Ravi' } });
    expect(confirmWrite).toHaveBeenCalledTimes(2);
  });

  test('gateway: parameters without "@", result-set mapping, write operations confirmed', async () => {
    const store = createScreenStore(initial);
    const confirmWrite = vi.fn().mockResolvedValue(true);
    const ops = [{ operationKey: 'orders.list', environment: 'Development', accessType: 'Read' }];
    const ds = createPreviewDataSources({
      design,
      store,
      editableGrids: new Set(),
      projectId: 1,
      environment: 'development',
      gatewayOperations: ops,
      confirmWrite,
    });
    gatewayService.execute.mockResolvedValueOnce({ resultSets: [{ rows: [{ OrderID: 5 }] }] });
    expect(await ds.bnd_gate0001({ host: host(store), params: {} })).toBe(true);
    expect(gatewayService.execute).toHaveBeenLastCalledWith('development', 'orders.list', { Status: 'Open' }, { confirmWrite: false });
    expect(store.getState().components.cmp_grid0001.rows).toEqual([{ OrderID: 5 }]);
    expect(confirmWrite).not.toHaveBeenCalled();
  });
});
