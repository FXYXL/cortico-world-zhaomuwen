import type { CustomDishes, Ingredient, DiningWishItem, TasteProfile } from './dining/types.ts';
import type { RoomState } from './room/types.ts';
import type { OutingPlacesFile } from './outing/types.ts';
import type { StudioPresets, StudioProfile, StudioRefItem, StudioStylePreset } from './studio/imggen-types.ts';
import type { StudioLibraryEntry } from './studio/types.ts';

export type AssetBundleModule =
  | 'imggen_profiles' | 'style_presets' | 'prompt_vocab'
  | 'wardrobe_library' | 'custom_refs' | 'room_layout' | 'outing_places' | 'dining_custom';

export type AssetBundleMode = 'merge' | 'overwrite';
export type AssetBundleFile = { filename: string; base64: string };

export interface AssetBundlePayload {
  version: 1;
  kind: 'zhaomuwen-asset-bundle';
  exportedAt: string;
  modules: AssetBundleModule[];
  data: {
    imggen_profiles?: {
      profiles: StudioProfile[];
      activeProfileId: string;
      comfyAutoStart: boolean;
      comfyStartCommand: string;
      comfyRestartOnArchSwitch: boolean;
      autoWearFromWardrobe: boolean;
      asyncCloudDraw: boolean;
    };
    style_presets?: StudioStylePreset[];
    prompt_vocab?: StudioPresets;
    wardrobe_library?: Array<{
      entry: StudioLibraryEntry;
      files: AssetBundleFile[];
      chibiFiles: AssetBundleFile[];
      chibiOutfitFiles?: Record<string, AssetBundleFile[]>;
    }>;
    custom_refs?: { items: StudioRefItem[]; files: AssetBundleFile[] };
    room_layout?: { state: RoomState; files: AssetBundleFile[] };
    outing_places?: OutingPlacesFile;
    dining_custom?: {
      customIngredients?: Ingredient[];
      customDishes: CustomDishes;
      profile: {
        owner: Omit<TasteProfile, 'flavorScores'>;
        companion: Omit<TasteProfile, 'flavorScores'>;
        wishes: Omit<DiningWishItem, 'mealId'>[];
      };
    };
  };
}

export interface AssetBundleImportResult {
  ok: true;
  mode: AssetBundleMode;
  backupId: string;
  summary: Partial<Record<AssetBundleModule, { added: number; updated: number; skipped: number }>>;
}

export interface BackupSnapshotInfo {
  id: string;
  createdAt: string;
  label?: string;
  locked?: boolean;
  filesCount: number;
  totalBytes: number;
}
