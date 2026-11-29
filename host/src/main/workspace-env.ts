import { readFileSync, statSync } from 'node:fs'
import { basename, isAbsolute, join, resolve } from 'node:path'
import type { WorkspaceRecord } from '@spaceforge/harness-domain'
import type { WorkspaceEnvInfo } from '@spaceforge/harness-protocol'

const HEAD_REF_RE = /^ref:\s*refs\/heads\/(.+)$/
const HEAD_HASH_RE = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/i
const GITDIR_RE = /^gitdir:\s*(.+)$/

function readText(file: string): string | null {
  try {
    return readFileSync(file, 'utf8').trim()
  } catch {
    return null
  }
}

/** `.git` 为目录直接返回；为 worktree 指针文件时解析 `gitdir:` 目标 */
function resolveGitDir(workspacePath: string): string | null {
  const dotGit = join(workspacePath, '.git')
  let isDir = false
  let isFile = false
  try {
    const stats = statSync(dotGit)
    isDir = stats.isDirectory()
    isFile = stats.isFile()
  } catch {
    return null
  }
  if (isDir) return dotGit
  if (!isFile) return null
  const content = readText(dotGit)
  const match = content ? GITDIR_RE.exec(content) : null
  const target = match?.[1]?.trim()
  if (!target) return null
  return isAbsolute(target) ? target : resolve(workspacePath, target)
}

/** 只读解析分支名；detached 取 7 位短哈希；任何失败返回 null，不抛错 */
export function readGitBranch(workspacePath: string): string | null {
  const gitDir = resolveGitDir(workspacePath)
  const head = gitDir ? readText(join(gitDir, 'HEAD')) : null
  if (!head) return null
  const ref = HEAD_REF_RE.exec(head)
  if (ref) return ref[1].trim() || null
  return HEAD_HASH_RE.test(head) ? head.slice(0, 7) : null
}

export function workspaceEnvOf(record: WorkspaceRecord): WorkspaceEnvInfo {
  return {
    path: record.path,
    name: basename(record.path) || record.name,
    branch: readGitBranch(record.path),
  }
}
