export interface ToolContext {
  client: string
  signal: AbortSignal
}

export interface ToolDefinition<Input = unknown, Output = unknown> {
  name: string
  description: string
  /** 供模型与前端展示的参数 schema；执行器只做最小校验。 */
  parameters?: Record<string, unknown>
  invoke(input: Input, context: ToolContext): Promise<Output>
}

export class ToolNotFoundError extends Error {
  readonly code = 'tool_not_found'

  constructor(name: string) {
    super(`未知工具：${name}`)
    this.name = 'ToolNotFoundError'
  }
}

/**
 * 原语注册表（1068 / ARC-07）。
 *
 * 技能执行器、tool-loop 与智能体都通过它取用原语；注册与注销成对，
 * 插件卸载时不会留下半注册的工具。
 */
export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>()

  register(definition: ToolDefinition): () => void {
    if (this.tools.has(definition.name)) {
      throw new Error(`工具已注册：${definition.name}`)
    }
    this.tools.set(definition.name, definition)
    return () => {
      if (this.tools.get(definition.name) === definition) this.tools.delete(definition.name)
    }
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name)
  }

  list(): readonly ToolDefinition[] {
    return [...this.tools.values()]
  }

  async execute<Output = unknown>(
    name: string,
    input: unknown,
    context: ToolContext,
  ): Promise<Output> {
    const tool = this.tools.get(name)
    if (!tool) throw new ToolNotFoundError(name)
    return (await tool.invoke(input, context)) as Output
  }
}

declare module 'cordis' {
  interface Context {
    tools?: ToolRegistry
  }
}
