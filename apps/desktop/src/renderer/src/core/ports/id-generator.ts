/** id 端口：会话、消息、生成批次与请求 id 都由运行时注入，测试可替换为可预测序列 */
export interface IdGenerator {
  next(): string
}
