import test from 'node:test';
import assert from 'node:assert/strict';

import { COMPANION_CONFIG_GROUP } from '../src/config.ts';
import { COMPANION_WORLD } from '../src/definition.ts';

test('World ID、展示名与配置组归属统一', () => {
  assert.equal(COMPANION_WORLD.id, 'chaomuwen-xishuwen');
  assert.equal(COMPANION_WORLD.label, '朝暮温-夕拾温');
  assert.equal(COMPANION_CONFIG_GROUP.id, 'world:chaomuwen-xishuwen');
  assert.equal(COMPANION_CONFIG_GROUP.owner, 'world:chaomuwen-xishuwen');
});

test('小数配置直接用原值显示，不用 x-scale 做百分制', () => {
  const props = COMPANION_CONFIG_GROUP.schema.properties;
  for (const key of [
    'worlds.chaomuwen-xishuwen.proactiveClinginess',
    'worlds.chaomuwen-xishuwen.mergeSimilarity',
  ]) {
    const prop = props[key] as Record<string, unknown>;
    assert.equal(prop['x-scale'], undefined, `${key} 不应有 x-scale`);
    assert.equal(prop.multipleOf, 0.05, `${key} 的步进应为 0.05`);
  }
});
