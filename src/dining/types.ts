import type { PublicSpeechSegment as SpeechMoodSegment } from '../neighborhood/shared-types.ts';
export type { PublicSpeechSegment as SpeechMoodSegment } from '../neighborhood/shared-types.ts';
import type { DeferredOutingSegment } from '../outing/types.ts';

export const CATEGORIES = ['home', 'regional', 'noodle_rice', 'breakfast', 'street', 'world', 'dessert', 'drink'] as const;
export type Category = typeof CATEGORIES[number];
export type Zone = 'fridge' | 'freezer' | 'pantry';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter' | 'all';
export type Weather = 'rain' | 'cold' | 'hot' | 'sunny' | 'mild';
export type Mode = 'cook' | 'delivery' | 'dine_out' | 'leftover';
export type CookRole = 'owner_chef' | 'companion_chef' | 'together';
export const STEPS = ['prep', 'heat', 'season', 'plate'] as const;
export type CookStep = typeof STEPS[number];

export interface Ingredient {
  id: string;
  name: string;
  aliases: string[];
  group: 'veg' | 'meat' | 'dairy' | 'staple' | 'fruit' | 'flavor';
  defaultZone: Zone;
  seasons: Season[];
  weatherBoost?: 'rain' | 'cold' | 'hot';
}
export const TASTE_AXES = ['salty', 'umami', 'sweet', 'sour', 'spicy', 'numbing', 'rich', 'fresh', 'crispy', 'warm'] as const;
export type TasteAxis = typeof TASTE_AXES[number];
export type TasteScores = Record<TasteAxis, number>;
export const TASTE_LABELS: Record<TasteAxis, string> = {
  salty: '咸香', umami: '鲜美', sweet: '甜润', sour: '酸爽', spicy: '香辣', numbing: '麻香',
  rich: '醇厚', fresh: '清爽', crispy: '焦脆', warm: '暖胃',
};
export type ForWho = 'owner' | 'companion' | 'both';
export interface TasteRadar { scores: TasteScores; summary: string }
export interface DishStats {
  eatCount: number;
  lastEatenAt: number | null;
  avgRating: number | null;
  likedByOwner: boolean;
  likedByCompanion: boolean;
  matchScore: number;
}
export interface RecipeDetail {
  tasteScores: TasteScores;
  steps: string[];
  plating: string;
  aftertaste: string;
  eatingMoments: string[];
}
export interface DiningDish extends RecipeDetail {
  id: string;
  name: string;
  category: Category;
  cuisine: string;
  mealSlots: string[];
  temp: '热' | '温' | '凉' | '冰';
  flavors: string[];
  tags?: string[];
  ingredients: string[];
  aroma: string;
  texture: string;
  bite: string;
  weather: Weather[];
  aliases: string[];
  secret?: boolean;
  clue?: string;
  story?: string;
}

export interface PantryItem {
  id: string;
  ingredientId: string;
  name: string;
  zone: Zone;
  qty: number;
  boughtAt: number;
  sourceMarket?: string;
}
export interface DiningLeftover {
  source?: 'neighborhood' | 'neighborhood_meal';
  target?: 'companion' | 'owner';
  id: string;
  dishName: string;
  dishId?: string;
  note: string;
  by: string;
  createdAt: number;
  eatenAt?: number;
  expiresAt?: number;
  roomNoteId?: string;
  dish?: DiningDishRef;
}
export type MarketKind = 'all' | 'market' | 'supermarket' | 'fruit' | 'bakery';
export interface DiningMarket {
  kind?: MarketKind;
  name: string;
  id?: string;
  address?: string;
  distanceM?: number;
  businessHours?: string;
  rating?: string;
  photos: string[];
  sceneRef?: string;
}
export interface Pantry {
  inventoryOperationId?: string;
  favoriteMarket?: DiningMarket;
  items: PantryItem[];
  leftovers: DiningLeftover[];
  marketCache?: { date: string; signature: string; name: string; ingredientIds: string[] };
}

export type DiningDishRef = Pick<DiningDish, 'id' | 'name' | 'flavors' | 'ingredients' | 'aroma' | 'texture' | 'bite' | 'temp'> & {
  customNamed?: boolean;
};
export const DINING_MODES = { cook: '下厨', delivery: '外卖', dine_out: '探店', leftover: '留饭' };
export const DINING_SLOTS: Record<string, string> = {
  breakfast: '早餐', lunch: '午餐', tea: '下午茶', dinner: '晚餐', supper: '夜宵',
};

export interface DiningInteraction {
  segments?: SpeechMoodSegment[];
  by?: 'owner' | 'companion';
  kind?: 'say' | 'action' | 'combo' | 'photo' | 'feed' | 'leftover';
  text?: string;
  action?: string;
  galleryId?: string;
  at: number;
  dishId: string;
  note: string;
  forOwner: boolean;
  target: 'owner' | 'companion';
}
export interface DiningPhotoRecord { id: string; at: number; caption: string }
export interface DiningSession {
  id: string;
  stage: 'cooking' | 'dining';
  mode: Mode;
  cookPace: 'light' | 'guided';
  cookStep?: CookStep;
  cookRole?: CookRole;
  date: string;
  mealSlot: string;
  weatherText: string;
  quickBite?: boolean;
  outingTripId?: string;
  placeName?: string;
  companion: string;
  startedAt: number;
  segmentEndMinutes?: number;
  deferredSegment?: DeferredOutingSegment;
  lastPulseAt?: number;
  pulseCount?: number;
  finishReminded?: boolean;
  dishes: DiningDishRef[];
  usedIngredients: string[];
  deliveryNote?: string;
  kitchenTwist?: string;
  unlockedSecrets: string[];
  interactions: DiningInteraction[];
  photos: DiningPhotoRecord[];
  coverHidden?: boolean;
  note: string;
}
export interface DiningMealRecord extends DiningSession {
  endedAt: number;
  summary: string;
  postcard: string;
  starred: boolean;
  fulfilledWishes: string[];
  visitCount: number;
  rating?: number;
}
export interface DiningState {
  stickers?: Record<string, string>;
  session: DiningSession | null;
  meals: DiningMealRecord[];
  unlockedSecrets: Record<string, { dishId: string; dishName: string; unlockedAt: number; triggerReason: string; mealId?: string }>;
}
export interface DiningWishItem {
  id: string;
  dishName: string;
  dishId?: string;
  note: string;
  createdAt: number;
  done: boolean;
  doneAt?: number;
  mealId?: string;
}
export interface TasteProfile {
  axisAcceptance?: Partial<TasteScores>;
  favoriteDishIds?: string[];
  likes: string[]; dislikes: string[]; flavorScores: Record<string, number>;
}
export interface DiningProfile { companion: TasteProfile; owner: TasteProfile; wishes: DiningWishItem[] }
export interface CustomDishes { custom: DiningDish[]; overrides: Record<string, Partial<DiningDish>> }

const DRINK_NAME_RE = /牛奶|鲜奶|酸奶|羊奶|豆浆|豆奶|奶茶|咖啡|拿铁|美式|摩卡|可可|果汁|橙汁|柠檬水|气泡水|汽水|苏打|酸梅汤|酒酿|红酒|啤酒|清酒|果酒|梅酒|米酒|花茶|红茶|绿茶|乌龙|普洱|抹茶|热茶|冰茶|果茶|奶昔|冰沙|热水|白开水|饮品|特饮/;
const SOLID_FOOD_RE = /蛋|蛋糕|吐司|面包|饼|包|糕|冻|布丁|汤圆|圆子|饭|面|肉|排骨|鸡|鱼|虾/;

/** 按名称判断是否为可直接饮用的饮品，用于切换「喝 / 吃」自然动词。 */
export function isDrinkName(name?: string): boolean {
  const s = String(name ?? '').trim();
  return Boolean(s && DRINK_NAME_RE.test(s) && !SOLID_FOOD_RE.test(s));
}
