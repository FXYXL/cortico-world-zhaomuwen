import { useEffect, useState } from 'react';
import { Flower2, Moon, Snowflake, Sparkles, X } from 'lucide-react';
import { resolveCelebration, type Celebration } from '../../life/celebration.ts';
import type { WebUiMemo } from '../api/types';
import type { ModuleRuntimeProps } from './types';
import './celebration.css';

const dismissedKey = 'cw.celebration.dismissed';
const motionKey = 'cw.celebration.motion';
const icons = { spark: Sparkles, snow: Snowflake, petal: Flower2, lantern: Moon };

function read(memo: WebUiMemo | undefined, key: string) {
  try {
    if (memo) return memo.get(key, '');
    return localStorage.getItem(key);
  } catch {
    return '';
  }
}

function write(memo: WebUiMemo | undefined, key: string, value: string) {
  try {
    if (memo) memo.set(key, value);
    else localStorage.setItem(key, value);
  } catch {
    // 存储不可用时，本次打开期间仍能收起和切换动效。
  }
}

function Falling({ kind }: { kind: Celebration['particle'] }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const sync = () => setPaused(document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  return <div aria-hidden="true" className={`cw-falling${paused ? ' is-paused' : ''}`}>
    {Array.from({ length: 12 }, (_, i) => (
      <i key={i} style={{ left: `${3 + i * 8.4}%`, animationDuration: `${7 + (i * 3) % 5}s`, animationDelay: `-${(i * 3.7) % 9}s` }}>
        {kind === 'spark' ? '✦' : kind === 'snow' ? '❄' : ''}
      </i>
    ))}
  </div>;
}

type Props = Pick<ModuleRuntimeProps, 'dashboard' | 'navigate'> & { memo?: WebUiMemo };

export function CelebrationBanner({ dashboard, navigate, memo }: Props) {
  const [dismissed, setDismissed] = useState(() => read(memo, dismissedKey));
  const [motion, setMotion] = useState(() => read(memo, motionKey) !== 'off');
  if (!dashboard || dismissed === dashboard.now.date) return null;
  const date = dashboard.now.date;
  const occasion = resolveCelebration(date, dashboard.upcomingMilestones,
    dashboard.companionDays ?? dashboard.relationship?.daysTogether ?? 0);
  if (!occasion) return null;
  const { label, particle, secondary, greeting } = occasion;
  const Icon = icons[particle];
  const tags = secondary.join(' · ');

  return <section className={`cw-celebration is-${particle}`} aria-label="今日纪念">
    {motion && <Falling kind={particle} />}
    <div className="cw-celebration-text">
      <Icon size={23} aria-hidden />
      <div>
        <div className="cw-celebration-tags">
          <strong title={label}>{label}</strong>
          {tags && <span title={tags}>{tags}</span>}
        </div>
        <div>{greeting}</div>
      </div>
    </div>
    <div className="cw-celebration-actions">
      <button type="button" className="cw-btn is-sm is-primary"
        onClick={() => navigate('calendar', { subTab: 'wall', date })}>✨ 点亮今日纪念卡</button>
      <button type="button" className="cw-btn is-sm is-ghost" aria-pressed={motion}
        onClick={() => {
          setMotion(!motion);
          write(memo, motionKey, motion ? 'off' : 'on');
        }}>{motion ? '关闭飘落' : '开启飘落'}</button>
      <button type="button" className="cw-btn is-sm is-ghost" title="今天不再提醒"
        onClick={() => {
          setDismissed(date);
          write(memo, dismissedKey, date);
        }}>今日收起 <X size={13} aria-hidden /></button>
    </div>
  </section>;
}
