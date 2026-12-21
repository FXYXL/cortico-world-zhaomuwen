/** 提示词保留段落和内部空白，仅统一换行并去除首尾空白。 */
export function cleanPromptText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
}
