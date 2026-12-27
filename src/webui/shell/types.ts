/**
 * 工作台微模块注册表契约。
 * 后续扩充日程安排、日历、待办、日记、生图工坊等功能时，
 * 只需在 features/ 下新增模块并在 shell/registry.ts 中注册即可自动接入导航与主题。
 */
import type { ComponentType } from 'react';
import type { DashboardData, WebUiPanelContext } from '../api/types';

export type ModuleGroupId = 'daily' | 'memory' | 'studio' | 'extensions';

export type ModuleLayoutMode = 'reading' | 'wide' | 'canvas';

export interface ModuleGroupMeta {
  id: ModuleGroupId;
  label: string;
}

export const MODULE_GROUPS: readonly ModuleGroupMeta[] = [
  { id: 'daily', label: '日常' },
  { id: 'memory', label: '记忆与心绪' },
  { id: 'studio', label: '工坊' },
  { id: 'extensions', label: '扩展' },
];

export interface WorkspaceNavigateOptions {
  subTab?: string;
  date?: string;
  targetId?: string;
}

export interface ModuleRuntimeProps {
  ctx: WebUiPanelContext;
  dashboard: DashboardData | null;
  loadingDashboard: boolean;
  dashboardError: string;
  refreshDashboard: () => Promise<void>;
  navigate: (moduleId: string, options?: WorkspaceNavigateOptions) => void;
  initialSubTab?: string;
  navigationId?: number;
  initialDate?: string;
  targetId?: string;
  petDisplayName: string;
  resolvedTheme: 'light' | 'dark';
}

export interface WorkspaceModule {
  shortTitle?: string;
  /** 模块唯一 ID，用于路由与本地状态记忆。 */
  id: string;
  /** 侧边栏展示名称。 */
  title: string;
  /** 顶栏副标题说明。 */
  subtitle: string;
  /** 所属导航分组。 */
  group: ModuleGroupId;
  /** 导航图标组件。 */
  icon: ComponentType<{ size?: number; strokeWidth?: number }>;
  /** 页面内容区排版模式：阅读行宽 / 宽屏工作台 / 全画布。 */
  layout?: ModuleLayoutMode;
  /** 可选徽标计算函数（如未完成约定数、手记数）。 */
  badge?: (dashboard: DashboardData | null) => string | number | null;
  /** 可选启用条件；未提供默认始终启用。 */
  enabled?: (dashboard: DashboardData | null) => boolean;
  /** 模块主视图组件。 */
  Component: ComponentType<ModuleRuntimeProps>;
}
