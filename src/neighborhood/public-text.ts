const invitationFields = [/inviteId["']?\s*[:：=]/i, /token["']?\s*[:：=]/i, /code["']?\s*[:：=]/i];

export function plain(value: unknown, max = 240) {
  if (typeof value !== 'string' || !value.trim() || Array.from(value).length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) {
    throw new Error('请使用不超过' + max + '字的纯文本');
  }
  if (/\b(?:sk-[\w-]{16,}|Bearer\s+[\w.-]{12,}|(?:api[_ -]?key|access[_ -]?token)\s*["']?\s*[:=]\s*\S+)/i.test(value)) {
    throw new Error('公开内容疑似包含密钥');
  }
  if (/gallery[ _-]?id|(?:^|[^a-z])[a-z]:[\\/]|\\\\[^\\\s]+\\|file:\/\/|(?:^|[^a-z0-9_/.:])\/[^\s/]+\/[^\s]+|(?:^|[\s"'（(：=])\/[^\s/]+\.(?:png|jpe?g|webp)\b/i.test(value)) {
    throw new Error('公开内容不得包含本机相册编号或文件路径');
  }
  if (invitationFields.every(field => field.test(value))) {
    throw new Error('公开内容疑似包含邀请卡');
  }
  return value.trim();
}

export function publicName(value: unknown, max = 32) {
  return plain(value, max).replace(/\s+/g, ' ');
}
