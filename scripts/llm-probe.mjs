#!/usr/bin/env node
/**
 * 模型连通性实点（开发用）：
 *   node --env-file=apps/desktop/.env.local scripts/llm-probe.mjs
 * 只读取环境变量，不写日志文件，不输出密钥。
 */
import { createOpenAiCompatibleLlm } from '../packages/harness-llm/src/index.ts'

const llm = createOpenAiCompatibleLlm({
  baseUrl: process.env.SOFORGE_LLM_BASE_URL,
  apiKey: process.env.SOFORGE_LLM_API_KEY,
  model: process.env.SOFORGE_LLM_MODEL,
})

if (!llm.configured) {
  console.error('模型未配置：需要 SOFORGE_LLM_BASE_URL 与 SOFORGE_LLM_MODEL')
  process.exit(2)
}

console.log(`baseUrl/model: ${process.env.SOFORGE_LLM_BASE_URL} / ${llm.model}`)
const probe = await llm.testConnection()
console.log('probe:', JSON.stringify(probe, null, 2))
if (!probe.ok) process.exit(1)

const structured = await llm.complete({
  messages: [
    { role: 'system', content: '只输出一行合法 JSON，不要代码块与解释。' },
    { role: 'user', content: '给出字段 city（字符串）与 tempC（数字）的示例值，城市用北京。' },
  ],
  maxTokens: 120,
  temperature: 0,
})
console.log('structured:', structured.text)
