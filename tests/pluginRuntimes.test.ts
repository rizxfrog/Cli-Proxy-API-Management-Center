import { expect, spyOn, test } from 'bun:test';
import { apiClient } from '@/services/api/client';
import { normalizePluginRuntimes, pluginRuntimesApi } from '@/services/api/pluginRuntimes';

const bun = { runtime: 'bun', supported: true, enabled: true, ready: true };
const first = {
  id: 'pair.first',
  parent: 'pair',
  js_provider: 'first',
  provider: 'magpie-first',
  generation: 7,
  enabled: true,
  ready: true,
  capabilities: ['accounts', 'accounts', 'install', 'execution'],
  limitations: ['trusted_code', '../x'],
  process_metrics: { frames: 15, secret: 1 },
};

test('only active logical children can open an account session; unknown commands are not capabilities', () => {
  const { instances } = normalizePluginRuntimes({
    runtimes: [bun],
    instances: [
      first,
      { ...first, id: 'pair.second' },
      { ...first, id: '../first' },
      { ...first, id: 'other.first' },
      { ...first, id: 'inactive', parent: 'inactive', enabled: 'true' },
      { ...first, id: 'dormant', parent: 'dormant', generation: 0 },
    ],
  });
  expect(instances.map((row) => [row.id, row.ready])).toEqual([
    ['pair.first', true],
    ['inactive', false],
    ['dormant', false],
  ]);
  expect(instances[0]).toMatchObject({
    jsProvider: 'first',
    metrics: { frames: 15 },
    capabilities: ['accounts', 'execution'],
    limitations: ['trusted_code'],
  });
  expect(instances[0].metrics).not.toHaveProperty('secret');
  for (const key of ['enabled', 'supported', 'ready']) {
    expect(
      normalizePluginRuntimes({ runtimes: [{ ...bun, [key]: false }], instances: [first] })
        .instances[0].ready
    ).toBe(false);
  }
});

test('a late runtime probe cannot grant access after reconnecting to the same server', async () => {
  const config = { apiBase: 'https://first.invalid', managementKey: 'test' };
  apiClient.setConfig(config);
  const get = spyOn(apiClient, 'get').mockImplementation(async () => {
    apiClient.setConfig({ ...config, managementKey: 'other' });
    apiClient.setConfig(config);
    return { runtimes: [bun], instances: [first] } as never;
  });
  try {
    await expect(pluginRuntimesApi.list()).rejects.toMatchObject({ name: 'AbortError' });
  } finally {
    get.mockRestore();
    apiClient.setConfig({ apiBase: '', managementKey: '' });
  }
});

test('model refresh targets one registered child and never accepts another child’s result', async () => {
  const post = spyOn(apiClient, 'post').mockResolvedValue({
    status: 'ok',
    plugin_id: 'pair.second',
    registered_models: 4,
  } as never);
  try {
    await expect(pluginRuntimesApi.refreshModels('..')).rejects.toThrow();
    expect(post).not.toHaveBeenCalled();
    await expect(pluginRuntimesApi.refreshModels('pair.first')).rejects.toThrow();
    expect(post).toHaveBeenCalledWith('/plugins/pair.first/models/refresh', {});
  } finally {
    post.mockRestore();
  }
});
