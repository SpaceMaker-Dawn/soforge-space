export function requireLocalWorkspaceSession(currentUserId: () => string | null): string {
  const userId = currentUserId()
  if (!userId) throw new Error('未登录')
  return userId
}

export function localWorkspaceUser(currentUserId: () => string | null, requestedUserId: unknown): string {
  const userId = requireLocalWorkspaceSession(currentUserId)
  if (typeof requestedUserId !== 'string' || !requestedUserId) throw new Error('缺少用户标识')
  if (requestedUserId !== userId) throw new Error('工作台数据不属于当前登录账号')
  return userId
}
