type Note = { myNote: string; pendingNote?: string };

export function updateNote(next: Note, myNote?: string, expectedNote?: string, incoming?: string) {
  if (incoming !== undefined) {
    const combined = [next.myNote, incoming].filter(Boolean).join('\n');
    // 超长感言单独保存在本机，留给主人取舍，不能截掉手写开头。
    if (Array.from(combined).length > 600) next.pendingNote = incoming;
    else next.myNote = combined;
    return;
  }
  if (myNote === undefined) return;
  const current = [next.myNote, next.pendingNote].filter(Boolean).join('\n');
  if (expectedNote !== undefined && expectedNote !== current) throw new Error('感言刚刚更新，请先确认新内容。');
  if (typeof myNote !== 'string' || Array.from(myNote).length > 600) throw new Error('感想请控制在 600 字以内。');
  next.myNote = myNote.trim();
  delete next.pendingNote;
}
