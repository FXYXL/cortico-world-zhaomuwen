import { chinese } from './dishes-chinese.ts';
import { grains } from './dishes-grains.ts';
import { travel } from './dishes-travel.ts';
import { sweets } from './dishes-sweets.ts';

export const BUILTIN_DISHES = [...chinese, ...grains, ...travel, ...sweets];
