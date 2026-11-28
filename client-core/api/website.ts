import { get, post, del, request, requestBlob } from './request'
import { apiPath } from './paths'
import type { PageResult } from '@desktop/shared/types'
import type { components } from '@desktop/shared/types/schema'

type Schemas = components['schemas']

// C 端作品接口的传输结构：一律取 schema 手写结构，不再手写字段。
// 线上字段名是驼峰，蛇形→驼峰的差异转换在 data/websiteAdapter.ts 里完成，视图层不碰 DTO。

/** 线上字段依据 openapi.json 的 WebsiteCodeNameResponse */
export type WebsiteCodeNameDto = Schemas['WebsiteCodeNameResponse']
/** 线上字段依据 openapi.json 的 WebsiteAuthorResponse */
export type WebsiteAuthorDto = Schemas['WebsiteAuthorResponse']
/** 线上字段依据 openapi.json 的 WebsiteStatsResponse */
export type WebsiteStatsDto = Schemas['WebsiteStatsResponse']
/** 线上字段依据 openapi.json 的 WebsiteCategoryTabResponse */
export type WebsiteCategoryTabDto = Schemas['WebsiteCategoryTabResponse']
/** 线上字段依据 openapi.json 的 WebsiteWorkCardResponse */
export type WebsiteWorkCardDto = Schemas['WebsiteWorkCardResponse']
/** 作品列表信封：统一分页字段之外，一并带回筛选与统计所需的派生数据 */
export type WebsiteWorkListDto = PageResult<WebsiteWorkCardDto> & {
  tabs: WebsiteCategoryTabDto[] | null
  styles: WebsiteCodeNameDto[] | null
  stats: WebsiteStatsDto
}
/** 线上字段依据 openapi.json 的 WebsiteFileResponse */
export type WebsiteFileDto = Schemas['WebsiteFileResponse']
/** 线上字段依据 openapi.json 的 WebsitePromptResponse */
export type WebsitePromptDto = Schemas['WebsitePromptResponse']
/** 线上字段依据 openapi.json 的 WebsiteWorkflowResponse */
export type WebsiteWorkflowDto = Schemas['WebsiteWorkflowResponse']
/** 线上字段依据 openapi.json 的 WebsiteSpecResponse */
export type WebsiteSpecDto = Schemas['WebsiteSpecResponse']
/** 线上字段依据 openapi.json 的 WebsitePaletteResponse */
export type WebsitePaletteDto = Schemas['WebsitePaletteResponse']
/** 线上字段依据 openapi.json 的 WebsiteCreatorResponse */
export type WebsiteCreatorDto = Schemas['WebsiteCreatorResponse']
/** 线上字段依据 openapi.json 的 WebsiteWorkDetailResponse */
export type WebsiteWorkDetailDto = Schemas['WebsiteWorkDetailResponse']

// 后端按 code 过滤，'all' 表示不限；排序只有三个白名单值
export interface WebsiteWorksQuery {
  page?: number
  pageSize?: number
  category?: string
  style?: string
  q?: string
  sort?: 'latest' | 'downloads' | 'favorites'
}

export function fetchWebsiteWorks(query: WebsiteWorksQuery = {}): Promise<WebsiteWorkListDto> {
  return get<WebsiteWorkListDto>(apiPath.works, { ...query })
}

export function fetchWebsiteWork(slug: string): Promise<WebsiteWorkDetailDto> {
  return get<WebsiteWorkDetailDto>(apiPath.workDetail(slug))
}

export interface AssetAccessDto {
  accessTier: string
  allowed: boolean
  requiredTier: string
  reason: string
}

export function fetchAssetAccess(assetId: string): Promise<AssetAccessDto> {
  return get<AssetAccessDto>(apiPath.assetAccess(assetId))
}

/** 鉴权下载工作流；普通 <a href> 无法带 Bearer，因此取 Blob 后触发下载。 */
export async function downloadAssetFile(assetId: string): Promise<{ blob: Blob; filename: string }> {
  const response = await requestBlob(apiPath.assetDownload(assetId))
  const disposition = response.headers.get('Content-Disposition') || ''
  const match = /filename="?([^";]+)"?/i.exec(disposition)
  return { blob: await response.blob(), filename: match?.[1] || 'workflow.json' }
}

export interface AssetEntitlementDto {
  assetId: string
  name: string
  slug: string
  thumbnailUrl: string
  status: string
  grantedAt: number
}

export function fetchAssetEntitlements(params?: { page?: number; pageSize?: number }): Promise<PageResult<AssetEntitlementDto>> {
  return get<PageResult<AssetEntitlementDto>>(apiPath.userAssetEntitlements, params)
}

// ---------- C 端互动（登录门槛，账号对自己的动作） ----------

// 收藏 / 取消收藏，返回 { favorited, favorites }
export function favoriteWork(slug: string): Promise<{ favorited: boolean; favorites: number }> {
  return post<{ favorited: boolean; favorites: number }>(apiPath.workFavorite(slug))
}

export function unfavoriteWork(slug: string): Promise<{ favorited: boolean; favorites: number }> {
  return del<{ favorited: boolean; favorites: number }>(apiPath.workFavorite(slug))
}

// 浏览上报，返回 { recorded }
export function reportView(slug: string): Promise<{ recorded: boolean }> {
  return post<{ recorded: boolean }>(apiPath.workView(slug))
}

// 关注 / 取消关注创作者，返回 { following }
export function followCreator(id: string): Promise<{ following: boolean }> {
  return post<{ following: boolean }>(apiPath.creatorFollow(id))
}

export function unfollowCreator(id: string): Promise<{ following: boolean }> {
  return del<{ following: boolean }>(apiPath.creatorFollow(id))
}

// 下载上报，返回 { recorded }
/** 线上字段依据 openapi.json 的 DownloadRecordInputBody */
export type DownloadReportDto = Schemas['DownloadRecordInputBody']

export function reportDownload(data: DownloadReportDto): Promise<{ recorded: boolean }> {
  return post<{ recorded: boolean }>(apiPath.downloads, data)
}

// 投稿（创作者提交作品，multipart：文字字段 + 可选视图/工作流文件 + 三组提示词，资产先落 pending 待审核）
// 注意：这里的键最终作为 multipart 表单字段名上送，后端 asset/api 的 form 标签仍是蛇形
// （form:"name_en" / form:"category_code" / form:"prompt_main_positive"），不随 JSON 字段一起改名。
export interface SubmitPromptDto {
  type: 'main' | 'turnaround' | 'breakdown'
  positive: string
  negative: string
}

export interface SubmitWorkDto {
  name: string
  name_en?: string
  category_code: string
  access_tier?: 'free' | 'vip' | 'svip'
  style_code?: string
  tagline?: string
  description?: string
  tags?: string[]
  main?: File
  turnaround?: File
  breakdown?: File
  workflow?: File
  prompts?: SubmitPromptDto[]
}

export interface SubmitWorkResult {
  id: string
  slug: string
  name: string
  status: string
  displayNo: number
}

function buildSubmissionForm(data: SubmitWorkDto): FormData {
  const form = new FormData()
  form.append('name', data.name)
  if (data.name_en) form.append('name_en', data.name_en)
  form.append('category_code', data.category_code)
  form.append('access_tier', data.access_tier || 'free')
  if (data.style_code) form.append('style_code', data.style_code)
  if (data.tagline) form.append('tagline', data.tagline)
  if (data.description) form.append('description', data.description)
  if (data.tags?.length) form.append('tags', data.tags.join(','))
  if (data.main) form.append('main', data.main)
  if (data.turnaround) form.append('turnaround', data.turnaround)
  if (data.breakdown) form.append('breakdown', data.breakdown)
  if (data.workflow) form.append('workflow', data.workflow)
  for (const p of data.prompts ?? []) {
    form.append(`prompt_${p.type}_positive`, p.positive)
    form.append(`prompt_${p.type}_negative`, p.negative)
  }
  return form
}

export function submitWork(data: SubmitWorkDto): Promise<SubmitWorkResult> {
  return request<SubmitWorkResult>(apiPath.submissions, { method: 'POST', body: buildSubmissionForm(data) })
}

// 改稿重投（作者整表单覆盖自己的待审或被驳回稿件，被驳回稿回到 pending）
export function resubmitWork(assetId: string, data: SubmitWorkDto): Promise<SubmitWorkResult> {
  return request<SubmitWorkResult>(apiPath.submissionResubmit(assetId), {
    method: 'POST',
    body: buildSubmissionForm(data),
  })
}

// 我的投稿（作者查看自己稿件的状态与最新审核结果）
export interface SubmissionReviewDto {
  result: 'rejected' | 'changes_requested'
  comment: string
  reviewedAt: number
}

export interface MySubmissionItemDto {
  id: string
  slug: string
  name: string
  nameEn: string
  accessTier: 'free' | 'vip' | 'svip'
  status: 'pending' | 'published' | 'rejected' | 'archived'
  thumbnailUrl: string
  category: WebsiteCodeNameDto
  style: WebsiteCodeNameDto
  createdAt: number
  updatedAt: number
  publishedAt: number
  downloads: number
  favorites: number
  views: number
  review: SubmissionReviewDto | null
}

// 投稿列表走信封接口（data 未在 schema 里定型），分页字段按统一驼峰信封具名
export type MySubmissionListDto = PageResult<MySubmissionItemDto>

export interface MySubmissionFileDto {
  role: string
  url: string
  fileName: string
  mimeType: string
  sizeBytes: number
}

export interface MySubmissionPromptDto {
  type: 'main' | 'turnaround' | 'breakdown'
  positive: string
  negative: string
}

export interface MySubmissionDetailDto extends MySubmissionItemDto {
  categoryCode: string
  styleCode: string
  tagline: string
  description: string
  tags: string[]
  files: MySubmissionFileDto[]
  prompts: MySubmissionPromptDto[]
  workflow: MySubmissionFileDto | null
}

export function getMySubmissions(params?: {
  page?: number
  pageSize?: number
  status?: string
}): Promise<MySubmissionListDto> {
  return get<MySubmissionListDto>(apiPath.submissionsMine, params)
}

export function getMySubmission(assetId: string): Promise<MySubmissionDetailDto> {
  return get<MySubmissionDetailDto>(apiPath.submission(assetId))
}

// 撤回投稿（仅待审与被驳回稿件；撤回后需重新投稿，不可恢复）
export function withdrawSubmission(assetId: string): Promise<{ status: string }> {
  return del<{ status: string }>(apiPath.submission(assetId))
}

// 补充工作流（作者本人给已投稿作品补充 / 覆盖 ComfyUI 工作流，multipart：workflow 文件）
export function addWorkflow(assetId: string, workflow: File): Promise<{ status: string }> {
  const form = new FormData()
  form.append('workflow', workflow)
  return request<{ status: string }>(apiPath.submissionWorkflow(assetId), {
    method: 'POST',
    body: form,
  })
}
