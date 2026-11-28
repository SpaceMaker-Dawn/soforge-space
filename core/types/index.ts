// 客户端云端 BFF 词表出口。
//
// 业务字段来自手写的 `./schema.ts`（与后端路由表同批维护），
// 本文件只保留两类东西：
//   1. 信封与分页的泛型包装（后端响应统一为 {code,message,data}）；
//   2. 语义别名（把 schema 的类型名映射成视图里好用的名字）。
// 后端字段改名或删除时，需要同批修改 `schema.ts`，否则这里会直接编译失败。
// 桌面端的 `apps/desktop/src/shared/types/*` 是本目录的再导出垫片。

import type { components } from './schema'

export * from './membership'

/** schema 里的业务结构索引。 */
type Schemas = components['schemas']

// 通用响应结构（信封本身不属于任何单个端点，故保留手写泛型）
export interface ApiResponse<T = unknown> {
  code: number
  message: string
  data: T
}

// 分页信封在线上只有一种形状：{list,total,page,pageSize}。
// 分页信封按 schema.ts 中各 *PageResponse / *ListResponse 的 list+page+pageSize+total 手写维护；
// 列表键为 items 的 LandingFeaturesResponse 不是分页信封，不受此约束。
// 列表在 schema 里是 `Array<T> | null`（Go 的 nil 切片序列化成 null），故这里同样可空。

/** 分页信封（字段依据 schema.ts 各 *PageResponse / *ListResponse） */
export interface PageResult<T> {
  list: T[] | null
  total: number
  page: number
  pageSize: number
}

// 分页请求参数（查询串，后端按驼峰接收）
export interface PageParams {
  page?: number
  pageSize?: number
  keyword?: string
}

/** 用户档案（`GET /user/profile`） */
export type User = Schemas['UserProfileResponse']
/** 用户显示设置（`GET /user/settings`） */
export type UserSettings = Schemas['UserSettingsResponse']
/** 用户安全设置（`GET /user/security`） */
export type UserSecurity = Schemas['UserSecurityResponse']
/** 用户统计（`GET /user/statistics`） */
export type UserStatistics = Schemas['UserStatisticsResponse']
/** 成就（`GET /user/achievements`） */
export type Achievement = Schemas['AchievementResponse']
/** 活动日志（`GET /dashboard/activities`，用户维度复用同一结构） */
export type Activity = Schemas['DashboardActivityResponse']
/** 通知（`GET /notifications`） */
export type Notification = Schemas['NotificationResponse']
/** 仪表盘 KPI（`GET /dashboard/kpi`） */
export type DashboardKPI = Schemas['DashboardKPIResponse']
/** 仪表盘活动日志（`GET /dashboard/activities`） */
export type DashboardActivity = Schemas['DashboardActivityResponse']
/** 仪表盘 / 资产管理资产项（`GET /dashboard/assets` 的 list 元素） */
export type DashboardAssetItem = Schemas['DashboardAssetItemResponse']
/** 首页统计（`GET /landing/stats`） */
export type LandingStats = Schemas['LandingStatsResponse']
