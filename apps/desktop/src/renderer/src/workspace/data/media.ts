export function workspaceFileUrl(source: { workspaceId: string; relPath: string }) {
  const params = new URLSearchParams({ id: source.workspaceId, path: source.relPath })
  return `sf-media://workspace/view?${params.toString()}`
}

export function thumbnailUrl(name: string) {
  return `sf-media://thumbnails/view?name=${encodeURIComponent(name)}`
}
