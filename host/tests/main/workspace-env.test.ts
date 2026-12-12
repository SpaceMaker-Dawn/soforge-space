import { describe, expect, test } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readGitBranch, workspaceEnvOf } from '@host/main/workspace-env'
import type { WorkspaceRecord } from '@soforge/harness-domain'

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'sf-workspace-env-'))
}

function writeGitDir(root: string, target: string, head: string): string {
  const gitDir = join(root, target)
  mkdirSync(gitDir, { recursive: true })
  writeFileSync(join(gitDir, 'HEAD'), head)
  return gitDir
}

describe('readGitBranch', () => {
  test('.git 目录 + ref 分支', () => {
    const root = tempRoot()
    try {
      writeGitDir(root, '.git', 'ref: refs/heads/main\n')
      expect(readGitBranch(root)).toBe('main')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('分支名含斜杠', () => {
    const root = tempRoot()
    try {
      writeGitDir(root, '.git', 'ref: refs/heads/feat/composer-ui\n')
      expect(readGitBranch(root)).toBe('feat/composer-ui')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('worktree gitfile 相对路径解析', () => {
    const root = tempRoot()
    try {
      const worktree = join(root, 'checkout')
      mkdirSync(worktree, { recursive: true })
      const gitDir = writeGitDir(root, join('real-git', 'worktrees', 'wt1'), 'ref: refs/heads/wt-branch\n')
      writeFileSync(join(worktree, '.git'), `gitdir: ${join('..', 'real-git', 'worktrees', 'wt1')}\n`)
      expect(readGitBranch(worktree)).toBe('wt-branch')
      expect(gitDir).toContain('real-git')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('worktree gitfile 绝对路径解析', () => {
    const root = tempRoot()
    try {
      const worktree = join(root, 'checkout-abs')
      mkdirSync(worktree, { recursive: true })
      const gitDir = writeGitDir(root, join('abs-git', 'worktrees', 'wt2'), 'ref: refs/heads/abs-branch\n')
      writeFileSync(join(worktree, '.git'), `gitdir: ${gitDir}\n`)
      expect(readGitBranch(worktree)).toBe('abs-branch')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('detached HEAD 取 7 位短哈希', () => {
    const root = tempRoot()
    try {
      writeGitDir(root, '.git', '0123456789abcdef0123456789abcdef01234567\n')
      expect(readGitBranch(root)).toBe('0123456')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('非 git 目录、HEAD 缺失、内容非法均返回 null', () => {
    const root = tempRoot()
    try {
      expect(readGitBranch(root)).toBeNull()
      mkdirSync(join(root, '.git'))
      expect(readGitBranch(root)).toBeNull()
      writeFileSync(join(root, '.git', 'HEAD'), 'not-a-ref\n')
      expect(readGitBranch(root)).toBeNull()
      writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/remotes/origin/main\n')
      expect(readGitBranch(root)).toBeNull()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('gitfile 目标不可读返回 null', () => {
    const root = tempRoot()
    try {
      writeFileSync(join(root, '.git'), 'gitdir: ./missing-dir\n')
      expect(readGitBranch(root)).toBeNull()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('workspaceEnvOf', () => {
  test('返回目录 basename 与分支', () => {
    const root = tempRoot()
    try {
      const dir = join(root, 'soforge-harness')
      mkdirSync(dir)
      writeGitDir(dir, '.git', 'ref: refs/heads/main\n')
      const record = { path: dir, name: '记录名' } as WorkspaceRecord
      expect(workspaceEnvOf(record)).toEqual({ path: dir, name: 'soforge-harness', branch: 'main' })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
