import { randomUUID } from 'node:crypto';
import type { PantryBridge } from '../neighborhood/fridge.ts';
import { Area } from '../neighborhood/store.ts';
import { builtin, positive } from '../neighborhood/protocol.ts';
import { ingredientsById } from './ingredients.ts';
import { consumeQuantity } from './market.ts';
import type { Pantry } from './types.ts';

const file = 'dining/pantry.json';

export function createPantryBridge(dir: string, enabled: () => boolean): PantryBridge {
  const local = new Area(dir);
  function read() {
    if (!enabled()) throw new Error('请先开启朝暮小灶与邻里。');
    // 读盘失败必须中止交易，不能拿空冰箱覆盖原文件。
    const pantry = local.read<Pantry>(file, { items: [], leftovers: [] }, Infinity);
    if (!Array.isArray(pantry.items) || !pantry.items.every(i => i && Number.isSafeInteger(i.qty)
      && i.qty > 0 && Number.isSafeInteger(i.boughtAt))) throw new Error('冰箱库存异常，请先检查朝暮小灶。');
    return pantry;
  }

  function apply(id: string, quantity: number, operationId: string, debit: boolean) {
    const pantry = read();
    // 账本每次只允许一笔未完成的本地操作，标识与库存同一次原子替换。
    if (pantry.inventoryOperationId === operationId) return;
    const item = builtin(id);
    positive(quantity);
    if (debit) consumeQuantity(pantry, id, quantity);
    else pantry.items.push({ id: randomUUID(), ingredientId: id, name: item.name, qty: quantity,
      boughtAt: Date.now(), zone: item.defaultZone, sourceMarket: '邻里共享格' });
    local.write(file, { ...pantry, inventoryOperationId: operationId });
  }

  return {
    enabled,
    listBuiltinPantryItems() {
      const totals = new Map<string, number>();
      for (const { ingredientId: id, qty } of read().items) {
        if (ingredientsById.has(id)) totals.set(id, positive((totals.get(id) ?? 0) + qty));
      }
      return [...totals].map(([id, quantity]) => {
        const { name, group } = builtin(id);
        return { id, name, quantity, unit: '份', category: group };
      });
    },
    takeFromLocalPantry(id, quantity, operationId = randomUUID()) {
      apply(id, quantity, operationId, true);
    },
    putIntoLocalPantry(id, quantity, _note, operationId = randomUUID()) {
      apply(id, quantity, operationId, false);
    },
  };
}
