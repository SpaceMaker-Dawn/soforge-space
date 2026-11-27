/**
 * 接口路径的唯一出处。
 *
 * 与后端 router 的路由表同批维护：后端删改路径后这里先编译失败，不会等到运行时 404。
 * 请求层 `baseURL` 仍为 `/api/v1`，因此这里给出剥掉版本前缀的相对路径。
 */
export type ApiPath =
  | '/api/v1/admin/assets/{id}/archive'
  | '/api/v1/admin/assets/{id}/republish'
  | '/api/v1/admin/ticket-types'
  | '/api/v1/admin/ticket-types/{id}'
  | '/api/v1/admin/purchase-channels'
  | '/api/v1/admin/purchase-channels/{id}'
  | '/api/v1/website/purchase-channels'
  | '/api/v1/admin/client-releases'
  | '/api/v1/admin/client-releases/{id}'
  | '/api/v1/admin/client-releases/{id}/publish'
  | '/api/v1/website/client-releases'
  | '/api/v1/payments/products'
  | '/api/v1/me/payments/checkout'
  | '/api/v1/me/payments/orders'
  | '/api/v1/me/payments/orders/{id}'
  | '/api/v1/admin/payment-orders'
  | '/api/v1/admin/payment-orders/{id}'
  | '/api/v1/admin/payment-orders/{id}/retry-fulfill'
  | '/api/v1/admin/payment-channels'
  | '/api/v1/admin/payment-channels/{id}'
  | '/api/v1/admin/payment-channels/{id}/status'
  | '/api/v1/admin/payment-channels/{id}/products'
  | '/api/v1/admin/payment-channels/{id}/products/{productRowId}'
  | '/api/v1/admin/payment-channels/{id}/products/{productRowId}/status'
  | '/api/v1/admin/payment-channels/{id}/products/{productRowId}/verify'
  | '/api/v1/admin/payment-channels/{id}/products/verify'
  | '/api/v1/payments/assets/{assetId}'
  | '/api/v1/me/payments/assets/{assetId}'
  | '/api/v1/me/payments/assets/{assetId}/checkout'
  | '/api/v1/admin/assets/{id}/pricing'
  | '/api/v1/admin/dict-entries'
  | '/api/v1/admin/dict-entries/{id}'
  | '/api/v1/admin/dict/{kind}'
  | '/api/v1/admin/inquiries'
  | '/api/v1/admin/inquiries/{id}'
  | '/api/v1/admin/tickets'
  | '/api/v1/admin/tickets/{id}'
  | '/api/v1/admin/logs'
  | '/api/v1/admin/logs/export'
  | '/api/v1/admin/account/me'
  | '/api/v1/admin/account/overview'
  | '/api/v1/admin/account/accounts'
  | '/api/v1/admin/account/accounts/{id}'
  | '/api/v1/admin/account/accounts/{id}/sessions'
  | '/api/v1/admin/account/accounts/{id}/sessions/{sid}'
  | '/api/v1/admin/account/accounts/{id}/mfa/reset'
  | '/api/v1/admin/account/accounts/{id}/unlock'
  | '/api/v1/admin/account/accounts/{id}/status'
  | '/api/v1/admin/account/stepup'
  | '/api/v1/admin/account/audit'
  | '/api/v1/admin/moments'
  | '/api/v1/admin/moments/{id}'
  | '/api/v1/admin/newsletter-subscribers'
  | '/api/v1/admin/newsletter-subscribers/export'
  | '/api/v1/admin/permissions'
  | '/api/v1/admin/realnames'
  | '/api/v1/admin/realnames/{id}/review'
  | '/api/v1/admin/reports'
  | '/api/v1/admin/social/providers'
  | '/api/v1/admin/social/providers/{provider}'
  | '/api/v1/admin/roles'
  | '/api/v1/admin/roles/{code}'
  | '/api/v1/admin/roles/{code}/permissions'
  | '/api/v1/admin/system/config'
  | '/api/v1/admin/system/security-policy'
  | '/api/v1/admin/users'
  | '/api/v1/admin/users/{id}/role'
  | '/api/v1/admin/users/{id}/status'
  | '/api/v1/admin/users/{id}/mfa/reset'
  | '/api/v1/admin/users/{id}/unlock'
  | '/api/v1/assets'
  | '/api/v1/assets/stats'
  | '/api/v1/assets/{id}'
  | '/api/v1/assets/{id}/access'
  | '/api/v1/assets/{id}/download'
  | '/api/v1/user/assets/entitlements'
  | '/api/v1/auth/access-key'
  | '/api/v1/auth/email-code/send'
  | '/api/v1/auth/forgot-password'
  | '/api/v1/auth/login'
  | '/api/v1/auth/login/mfa'
  | '/api/v1/auth/logout'
  | '/api/v1/auth/mfa/enroll/complete'
  | '/api/v1/auth/mfa/enroll/setup'
  | '/api/v1/auth/social/complete-registration'
  | '/api/v1/auth/social/exchange'
  | '/api/v1/auth/social/pending'
  | '/api/v1/auth/social/providers'
  | '/api/v1/auth/social/{provider}/callback'
  | '/api/v1/auth/social/{provider}/start'
  | '/api/v1/user/permissions'
  | '/api/v1/auth/qrcode/cancel'
  | '/api/v1/auth/qrcode/confirm'
  | '/api/v1/auth/qrcode/issue'
  | '/api/v1/auth/qrcode/preview'
  | '/api/v1/auth/qrcode/status'
  | '/api/v1/auth/refresh-token'
  | '/api/v1/auth/registration-policy'
  | '/api/v1/auth/register'
  | '/api/v1/auth/reset-password'
  | '/api/v1/auth/verify-email'
  | '/api/v1/auth/verify-email/resend'
  | '/api/v1/contact-messages'
  | '/api/v1/ticket-types/options'
  | '/api/v1/dashboard/activities'
  | '/api/v1/dashboard/assets'
  | '/api/v1/dashboard/kpi'
  | '/api/v1/dicts/{type}'
  | '/api/v1/downloads'
  | '/api/v1/downloads/asset/{asset_id}'
  | '/api/v1/downloads/user'
  | '/api/v1/events-stats'
  | '/api/v1/events-auth-ticket'
  | '/api/v1/tickets/inspect'
  | '/api/v1/tickets/redeem'
  | '/api/v1/landing/features'
  | '/api/v1/landing/stats'
  | '/api/v1/moments'
  | '/api/v1/moments/feed'
  | '/api/v1/moments/mine'
  | '/api/v1/moments/{id}'
  | '/api/v1/newsletter/confirm'
  | '/api/v1/newsletter/subscribe'
  | '/api/v1/newsletter/unsubscribe'
  | '/api/v1/notifications'
  | '/api/v1/notifications/read-all'
  | '/api/v1/notifications/unread-count'
  | '/api/v1/notifications/{id}'
  | '/api/v1/notifications/{id}/read'
  | '/api/v1/prompts'
  | '/api/v1/prompts/{id}'
  | '/api/v1/push/subscriptions'
  | '/api/v1/push/vapid-public-key'
  | '/api/v1/reviews'
  | '/api/v1/reviews/asset/{asset_id}'
  | '/api/v1/reviews/reviewer'
  | '/api/v1/site-config'
  | '/api/v1/submissions'
  | '/api/v1/submissions/mine'
  | '/api/v1/submissions/{id}'
  | '/api/v1/submissions/{id}/resubmit'
  | '/api/v1/submissions/{id}/workflow'
  | '/api/v1/upload/chunk/complete'
  | '/api/v1/upload/chunk/init'
  | '/api/v1/upload/chunk/{upload_id}'
  | '/api/v1/upload/chunk/{upload_id}/status'
  | '/api/v1/upload/chunk/{upload_id}/{chunk_index}'
  | '/api/v1/upload/{bucket}'
  | '/api/v1/upload/{bucket}/batch'
  | '/api/v1/upload/{bucket}/{file_key}'
  | '/api/v1/workspaces'
  | '/api/v1/workspaces/{id}'
  | '/api/v1/workspace/sessions/changes'
  | '/api/v1/workspace/sessions/{id}'
  | '/api/v1/workspace/media'
  | '/api/v1/user/account'
  | '/api/v1/user/achievements'
  | '/api/v1/user/avatar'
  | '/api/v1/user/avatar/clear'
  | '/api/v1/user/blocks'
  | '/api/v1/user/blocks/{userId}'
  | '/api/v1/user/favorites'
  | '/api/v1/user/following'
  | '/api/v1/user/history'
  | '/api/v1/user/history/clear'
  | '/api/v1/user/notifications/settings'
  | '/api/v1/admin/oauth/apps'
  | '/api/v1/admin/oauth/apps/{id}/review'
  | '/api/v1/admin/oauth/apps/{id}/suspend'
  | '/api/v1/admin/oauth/apps/{id}/consent-skip'
  | '/api/v1/admin/oauth/developers'
  | '/api/v1/admin/oauth/developers/{id}/review'
  | '/api/v1/developer/profile'
  | '/api/v1/developer/profile/apply'
  | '/api/v1/developer/apps'
  | '/api/v1/developer/apps/{id}'
  | '/api/v1/developer/apps/{id}/access-logs'
  | '/api/v1/developer/apps/{id}/authorizations'
  | '/api/v1/developer/apps/{id}/secret'
  | '/api/v1/developer/apps/{id}/stats'
  | '/api/v1/developer/apps/{id}/submit'
  | '/api/v1/developer/apps/{id}/token-events'
  | '/api/v1/oauth/authorize/decision'
  | '/api/v1/oauth/authorize/request'
  | '/api/v1/user/social/accounts'
  | '/api/v1/user/oauth/authorizations'
  | '/api/v1/user/oauth/authorizations/{clientId}'
  | '/api/v1/user/social/{provider}'
  | '/api/v1/user/social/{provider}/bind'
  | '/api/v1/user/profile'
  | '/api/v1/user/realname'
  | '/api/v1/user/security'
  | '/api/v1/user/security/mfa/disable'
  | '/api/v1/user/security/mfa/enable'
  | '/api/v1/user/security/mfa/setup'
  | '/api/v1/user/security/access-key'
  | '/api/v1/user/sessions'
  | '/api/v1/user/sessions/others'
  | '/api/v1/user/settings'
  | '/api/v1/user/statistics'
  | '/api/v1/user/xp/events'
  | '/api/v1/website/comments/{id}'
  | '/api/v1/website/comments/{id}/like'
  | '/api/v1/website/creators/{id}/follow'
  | '/api/v1/website/reports'
  | '/api/v1/website/works'
  | '/api/v1/website/works/{slug}'
  | '/api/v1/website/works/{slug}/comments'
  | '/api/v1/website/works/{slug}/favorite'
  | '/api/v1/website/works/{slug}/view'
  | '/internal/v1/accounts/{account_id}'
  | '/internal/v1/accounts/{account_id}/profile'
  | '/internal/v1/tickets/{code}/commit'
  | '/internal/v1/tickets/{code}/release'
  | '/internal/v1/tickets/{code}/reserve'
  | '/internal/v1/projections/{account_id}'


/** 把 `/api/v1/x/y` 映射为 `/x/y`，并保留键的类型约束。 */
type Relative<P extends ApiPath> = P extends `/api/v1${infer R}` ? R : never

/** 静态路径：编译期校验该路径确实存在于 schema。 */
const rel = <P extends ApiPath>(path: P) => path.slice('/api/v1'.length) as Relative<P>

/** 占位参数类型：`/a/{id}/b/{code}` → `{ id: string; code: string }`。 */
type PathParams<P extends string> = P extends `${string}{${infer K}}${infer R}`
  ? { [key in K]: string } & PathParams<R>
  : unknown

/** 动态路径：模板与参数同样受 schema 键约束。 */
const buildPath = <P extends ApiPath>(template: P, params: PathParams<Relative<P>>): string => {
  const relative = template.slice('/api/v1'.length)
  return relative.replace(/\{([a-zA-Z_]+)\}/g, (_, key: string) =>
    encodeURIComponent((params as Record<string, string>)[key] ?? ''),
  )
}

export const apiPath = {
  // 认证
  login: rel('/api/v1/auth/login'),
  loginMfa: rel('/api/v1/auth/login/mfa'),
  refreshToken: rel('/api/v1/auth/refresh-token'),
  mfaEnrollSetup: rel('/api/v1/auth/mfa/enroll/setup'),
  mfaEnrollComplete: rel('/api/v1/auth/mfa/enroll/complete'),
  adminSecurityPolicy: rel('/api/v1/admin/system/security-policy'),
  registrationPolicy: rel('/api/v1/auth/registration-policy'),
  register: rel('/api/v1/auth/register'),
  verifyEmailResend: rel('/api/v1/auth/verify-email/resend'),
  verifyEmail: rel('/api/v1/auth/verify-email'),
  emailCodeSend: rel('/api/v1/auth/email-code/send'),
  forgotPassword: rel('/api/v1/auth/forgot-password'),
  resetPassword: rel('/api/v1/auth/reset-password'),
  myPermissions: rel('/api/v1/user/permissions'),
  oauthProviders: rel('/api/v1/auth/social/providers'),
  oauthPending: rel('/api/v1/auth/social/pending'),
  oauthStart: (provider: string) => buildPath('/api/v1/auth/social/{provider}/start', { provider }),
  oauthCallback: (provider: string) => buildPath('/api/v1/auth/social/{provider}/callback', { provider }),
  oauthExchange: rel('/api/v1/auth/social/exchange'),
  oauthCompleteRegistration: rel('/api/v1/auth/social/complete-registration'),
  oauthAccounts: rel('/api/v1/user/social/accounts'),
  oauthBind: (provider: string) => buildPath('/api/v1/user/social/{provider}/bind', { provider }),
  oauthUnbind: (provider: string) => buildPath('/api/v1/user/social/{provider}', { provider }),
  qrcodeIssue: rel('/api/v1/auth/qrcode/issue'),
  qrcodeStatus: rel('/api/v1/auth/qrcode/status'),
  qrcodePreview: rel('/api/v1/auth/qrcode/preview'),
  qrcodeConfirm: rel('/api/v1/auth/qrcode/confirm'),
  qrcodeCancel: rel('/api/v1/auth/qrcode/cancel'),
  eventsAuthTicket: rel('/api/v1/events-auth-ticket'),
  pushVapidKey: rel('/api/v1/push/vapid-public-key'),
  pushSubscriptions: rel('/api/v1/push/subscriptions'),

  // 开放平台（1020）
  oauthConsentRequest: rel('/api/v1/oauth/authorize/request'),
  oauthConsentDecision: rel('/api/v1/oauth/authorize/decision'),
  developerProfile: rel('/api/v1/developer/profile'),
  developerProfileApply: rel('/api/v1/developer/profile/apply'),
  developerApps: rel('/api/v1/developer/apps'),
  developerApp: (id: string) => buildPath('/api/v1/developer/apps/{id}', { id }),
  developerAppSecret: (id: string) => buildPath('/api/v1/developer/apps/{id}/secret', { id }),
  developerAppSubmit: (id: string) => buildPath('/api/v1/developer/apps/{id}/submit', { id }),
  developerAuthorizations: (id: string) => buildPath('/api/v1/developer/apps/{id}/authorizations', { id }),
  developerTokenEvents: (id: string) => buildPath('/api/v1/developer/apps/{id}/token-events', { id }),
  developerAccessLogs: (id: string) => buildPath('/api/v1/developer/apps/{id}/access-logs', { id }),
  developerStats: (id: string) => buildPath('/api/v1/developer/apps/{id}/stats', { id }),
  adminOAuthApps: rel('/api/v1/admin/oauth/apps'),
  adminOAuthReview: (id: string) => buildPath('/api/v1/admin/oauth/apps/{id}/review', { id }),
  adminOAuthSuspend: (id: string) => buildPath('/api/v1/admin/oauth/apps/{id}/suspend', { id }),
  adminOAuthConsentSkip: (id: string) => buildPath('/api/v1/admin/oauth/apps/{id}/consent-skip', { id }),
  adminOAuthDevelopers: rel('/api/v1/admin/oauth/developers'),
  adminOAuthDeveloperReview: (id: string) => buildPath('/api/v1/admin/oauth/developers/{id}/review', { id }),
  userOAuthAuthorizations: rel('/api/v1/user/oauth/authorizations'),
  userOAuthAuthorization: (clientId: string) => buildPath('/api/v1/user/oauth/authorizations/{clientId}', { clientId }),

  // 用户中心
  profile: rel('/api/v1/user/profile'),
  userStatistics: rel('/api/v1/user/statistics'),
  userAchievements: rel('/api/v1/user/achievements'),
  userAvatar: rel('/api/v1/user/avatar'),
  userAvatarClear: rel('/api/v1/user/avatar/clear'),
  userFavorites: rel('/api/v1/user/favorites'),
  userHistory: rel('/api/v1/user/history'),
  userHistoryClear: rel('/api/v1/user/history/clear'),
  userFollowing: rel('/api/v1/user/following'),
  userSecurity: rel('/api/v1/user/security'),
  userSecurityMfaSetup: rel('/api/v1/user/security/mfa/setup'),
  userSecurityMfaEnable: rel('/api/v1/user/security/mfa/enable'),
  userSecurityMfaDisable: rel('/api/v1/user/security/mfa/disable'),
  userSettings: rel('/api/v1/user/settings'),
  userNotificationSettings: rel('/api/v1/user/notifications/settings'),
  userAccessKey: rel('/api/v1/user/security/access-key'),
  userSessions: rel('/api/v1/user/sessions'),
  userSessionsOthers: rel('/api/v1/user/sessions/others'),

  // 系统配置、审计日志与站点公开配置（1006）
  adminSystemConfig: rel('/api/v1/admin/system/config'),
  adminAuditLogs: rel('/api/v1/admin/logs'),
  adminAuditLogsExport: rel('/api/v1/admin/logs/export'),
  siteConfig: rel('/api/v1/site-config'),

  // C 端作品与互动
  works: rel('/api/v1/website/works'),
  workDetail: (slug: string) => buildPath('/api/v1/website/works/{slug}', { slug }),
  workFavorite: (slug: string) => buildPath('/api/v1/website/works/{slug}/favorite', { slug }),
  workView: (slug: string) => buildPath('/api/v1/website/works/{slug}/view', { slug }),
  workComments: (slug: string) => buildPath('/api/v1/website/works/{slug}/comments', { slug }),
  creatorFollow: (id: string) => buildPath('/api/v1/website/creators/{id}/follow', { id }),
  comment: (id: string) => buildPath('/api/v1/website/comments/{id}', { id }),
  commentLike: (id: string) => buildPath('/api/v1/website/comments/{id}/like', { id }),
  downloads: rel('/api/v1/downloads'),

  // 账号注销与 UGC 治理（1028）
  deleteAccount: rel('/api/v1/user/account'),
  websiteReports: rel('/api/v1/website/reports'),
  userBlocks: rel('/api/v1/user/blocks'),
  userBlock: (userId: string) => buildPath('/api/v1/user/blocks/{userId}', { userId }),
  adminReports: rel('/api/v1/admin/reports'),

  // 仪表盘与落地页
  dashboardKpi: rel('/api/v1/dashboard/kpi'),
  dashboardActivities: rel('/api/v1/dashboard/activities'),
  dashboardAssets: rel('/api/v1/dashboard/assets'),
  landingStats: rel('/api/v1/landing/stats'),
  landingFeatures: rel('/api/v1/landing/features'),

  // 资产与字典
  assets: rel('/api/v1/assets'),
  assetsStats: rel('/api/v1/assets/stats'),
  asset: (id: string) => buildPath('/api/v1/assets/{id}', { id }),
  assetAccess: (id: string) => buildPath('/api/v1/assets/{id}/access', { id }),
  assetDownload: (id: string) => buildPath('/api/v1/assets/{id}/download', { id }),
  userAssetEntitlements: rel('/api/v1/user/assets/entitlements'),
  assetDict: (kind: string) => buildPath('/api/v1/admin/dict/{kind}', { kind }),
  dictEntries: rel('/api/v1/admin/dict-entries'),
  dictEntry: (id: string) => buildPath('/api/v1/admin/dict-entries/{id}', { id }),
  dictOptions: (type: string) => buildPath('/api/v1/dicts/{type}', { type }),

  // 上传（1059 客户端安装包复用既有文件上传与分片上传链路）
  upload: (bucket: string) => buildPath('/api/v1/upload/{bucket}', { bucket }),
  chunkUploadInit: rel('/api/v1/upload/chunk/init'),
  chunkUploadComplete: rel('/api/v1/upload/chunk/complete'),
  chunkUploadChunk: (uploadId: string, chunkIndex: number) =>
    buildPath('/api/v1/upload/chunk/{upload_id}/{chunk_index}', {
      upload_id: uploadId,
      chunk_index: String(chunkIndex),
    }),
  chunkUploadStatus: (uploadId: string) =>
    buildPath('/api/v1/upload/chunk/{upload_id}/status', { upload_id: uploadId }),
  chunkUploadCancel: (uploadId: string) => buildPath('/api/v1/upload/chunk/{upload_id}', { upload_id: uploadId }),

  // 卡券与券
  ticketTypes: rel('/api/v1/admin/ticket-types'),
  ticketType: (id: string) => buildPath('/api/v1/admin/ticket-types/{id}', { id }),
  ticketTypeOptions: rel('/api/v1/ticket-types/options'),
  purchaseChannels: rel('/api/v1/admin/purchase-channels'),
  purchaseChannel: (id: string) => buildPath('/api/v1/admin/purchase-channels/{id}', { id }),
  publicPurchaseChannels: rel('/api/v1/website/purchase-channels'),

  // 客户端软件分发（1059）
  clientReleases: rel('/api/v1/admin/client-releases'),
  clientRelease: (id: string) => buildPath('/api/v1/admin/client-releases/{id}', { id }),
  clientReleasePublish: (id: string) => buildPath('/api/v1/admin/client-releases/{id}/publish', { id }),
  publicClientReleases: rel('/api/v1/website/client-releases'),

  // 在线支付（1041）
  paymentProducts: rel('/api/v1/payments/products'),
  paymentCheckout: rel('/api/v1/me/payments/checkout'),
  paymentOrders: rel('/api/v1/me/payments/orders'),
  paymentOrder: (id: string) => buildPath('/api/v1/me/payments/orders/{id}', { id }),
  adminPaymentOrders: rel('/api/v1/admin/payment-orders'),
  adminPaymentOrder: (id: string) => buildPath('/api/v1/admin/payment-orders/{id}', { id }),
  adminPaymentOrderRetry: (id: string) => buildPath('/api/v1/admin/payment-orders/{id}/retry-fulfill', { id }),
  paymentChannels: rel('/api/v1/admin/payment-channels'),
  paymentChannel: (id: string) => buildPath('/api/v1/admin/payment-channels/{id}', { id }),
  paymentChannelStatus: (id: string) => buildPath('/api/v1/admin/payment-channels/{id}/status', { id }),
  paymentChannelProducts: (id: string) => buildPath('/api/v1/admin/payment-channels/{id}/products', { id }),
  paymentChannelProduct: (id: string, productRowId: string) =>
    buildPath('/api/v1/admin/payment-channels/{id}/products/{productRowId}', { id, productRowId }),
  paymentChannelProductStatus: (id: string, productRowId: string) =>
    buildPath('/api/v1/admin/payment-channels/{id}/products/{productRowId}/status', { id, productRowId }),
  paymentChannelProductVerify: (id: string, productRowId: string) =>
    buildPath('/api/v1/admin/payment-channels/{id}/products/{productRowId}/verify', { id, productRowId }),
  paymentChannelProductsVerify: (id: string) =>
    buildPath('/api/v1/admin/payment-channels/{id}/products/verify', { id }),
  tickets: rel('/api/v1/admin/tickets'),
  ticket: (id: string) => buildPath('/api/v1/admin/tickets/{id}', { id }),
  redeem: rel('/api/v1/tickets/redeem'),
  inspect: rel('/api/v1/tickets/inspect'),

  // 工作台同步（1052/1054）
  workspaces: rel('/api/v1/workspaces'),
  workspace: (id: string) => buildPath('/api/v1/workspaces/{id}', { id }),
  workspaceSession: (id: string) => buildPath('/api/v1/workspace/sessions/{id}', { id }),
  workspaceSessionChanges: rel('/api/v1/workspace/sessions/changes'),
  workspaceMedia: rel('/api/v1/workspace/media'),

  // 通知
  notifications: rel('/api/v1/notifications'),
  notificationsReadAll: rel('/api/v1/notifications/read-all'),
  notificationsUnread: rel('/api/v1/notifications/unread-count'),
  notificationRead: (id: string) => buildPath('/api/v1/notifications/{id}/read', { id }),
  notification: (id: string) => buildPath('/api/v1/notifications/{id}', { id }),

  // 角色权限（RBAC）
  roles: rel('/api/v1/admin/roles'),
  role: (code: string) => buildPath('/api/v1/admin/roles/{code}', { code }),
  rolePermissions: (code: string) => buildPath('/api/v1/admin/roles/{code}/permissions', { code }),
  permissions: rel('/api/v1/admin/permissions'),
  socialProviders: rel('/api/v1/admin/social/providers'),
  socialProvider: (provider: string) => buildPath('/api/v1/admin/social/providers/{provider}', { provider }),
  users: rel('/api/v1/admin/users'),
  userRole: (id: string) => buildPath('/api/v1/admin/users/{id}/role', { id }),
  userStatus: (id: string) => buildPath('/api/v1/admin/users/{id}/status', { id }),
  userMfaReset: (id: string) => buildPath('/api/v1/admin/users/{id}/mfa/reset', { id }),
  userUnlock: (id: string) => buildPath('/api/v1/admin/users/{id}/unlock', { id }),

  // 审核
  reviews: rel('/api/v1/reviews'),

  // 投稿（作者自服务）
  submissions: rel('/api/v1/submissions'),
  submissionsMine: rel('/api/v1/submissions/mine'),
  submission: (id: string) => buildPath('/api/v1/submissions/{id}', { id }),
  submissionResubmit: (id: string) => buildPath('/api/v1/submissions/{id}/resubmit', { id }),
  submissionWorkflow: (id: string) => buildPath('/api/v1/submissions/{id}/workflow', { id }),

  // 资产生命周期（管理端）
  adminAssetArchive: (id: string) => buildPath('/api/v1/admin/assets/{id}/archive', { id }),
  adminAssetRepublish: (id: string) => buildPath('/api/v1/admin/assets/{id}/republish', { id }),

  // 询盘（1010）
  contactMessages: rel('/api/v1/contact-messages'),
  inquiries: rel('/api/v1/admin/inquiries'),
  inquiry: (id: string) => buildPath('/api/v1/admin/inquiries/{id}', { id }),

  // 每周精选订阅（1016）
  newsletterSubscribe: rel('/api/v1/newsletter/subscribe'),
  newsletterConfirm: rel('/api/v1/newsletter/confirm'),
  newsletterUnsubscribe: rel('/api/v1/newsletter/unsubscribe'),
  newsletterSubscribers: rel('/api/v1/admin/newsletter-subscribers'),
  newsletterSubscribersExport: rel('/api/v1/admin/newsletter-subscribers/export'),

  // 个人中心动态（1011）
  moments: rel('/api/v1/moments'),
  momentsMine: rel('/api/v1/moments/mine'),
  momentsFeed: rel('/api/v1/moments/feed'),
  moment: (id: string) => buildPath('/api/v1/moments/{id}', { id }),
  adminMoments: rel('/api/v1/admin/moments'),
  adminMoment: (id: string) => buildPath('/api/v1/admin/moments/{id}', { id }),

  // 身份门户（1021）
  identityMe: rel('/api/v1/admin/account/me'),
  identityOverview: rel('/api/v1/admin/account/overview'),
  identityAccounts: rel('/api/v1/admin/account/accounts'),
  identityAccount: (id: string) => buildPath('/api/v1/admin/account/accounts/{id}', { id }),
  identityAccountSessions: (id: string) => buildPath('/api/v1/admin/account/accounts/{id}/sessions', { id }),
  identityAccountSession: (id: string, sid: string) =>
    buildPath('/api/v1/admin/account/accounts/{id}/sessions/{sid}', { id, sid }),
  identityAccountMfaReset: (id: string) => buildPath('/api/v1/admin/account/accounts/{id}/mfa/reset', { id }),
  identityAccountUnlock: (id: string) => buildPath('/api/v1/admin/account/accounts/{id}/unlock', { id }),
  identityAccountStatus: (id: string) => buildPath('/api/v1/admin/account/accounts/{id}/status', { id }),
  identityStepup: rel('/api/v1/admin/account/stepup'),
  identityAudit: rel('/api/v1/admin/account/audit'),
  paymentAssetInfo: (assetId: string) => buildPath('/api/v1/payments/assets/{assetId}', { assetId }),
  myPaymentAssetInfo: (assetId: string) => buildPath('/api/v1/me/payments/assets/{assetId}', { assetId }),
  paymentAssetCheckout: (assetId: string) => buildPath('/api/v1/me/payments/assets/{assetId}/checkout', { assetId }),
  adminAssetPricing: (id: string) => buildPath('/api/v1/admin/assets/{id}/pricing', { id }),
} as const
