import type { ReactNode } from 'react';

export type SpeechMoodKind = 'happy' | 'shy' | 'surprised' | 'thinking' | 'sad' | 'love';

export interface SpeechMoodSegment {
  text: string;
  mood?: SpeechMoodKind;
  moodLabel?: string;
}

const MOOD_ICONS: Record<SpeechMoodKind, string> = {
  happy: '☀',
  shy: '🌸',
  surprised: '✦',
  thinking: '💭',
  sad: '💧',
  love: '♡',
};

const MOOD_FALLBACKS: Record<SpeechMoodKind, string> = {
  happy: '开心',
  shy: '害羞',
  surprised: '惊讶',
  thinking: '思考',
  sad: '委屈',
  love: '喜欢',
};

/** 通用单宠对话气泡分段与形象包原装表情徽章渲染（不依赖多宠模块，单宠关闭态完全可用）。 */
export function SpeechSegments({
  segments,
  prefix,
}: {
  segments: readonly SpeechMoodSegment[];
  prefix?: ReactNode;
}) {
  return (
    <div className="cw-speech-segs">
      {segments.map((seg, idx) => (
        <div key={idx} className="cw-speech-seg">
          {idx === 0 && prefix}
          <span>{seg.text}</span>
          {(seg.mood || seg.moodLabel) && (
            <span className="cw-speech-mood" data-mood={seg.mood ?? 'custom'}>
              {seg.mood ? MOOD_ICONS[seg.mood] : '✦'}{' '}
              {seg.moodLabel || (seg.mood ? MOOD_FALLBACKS[seg.mood] : '')}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
