import { useEffect, useState } from 'react';
import { CheckSquare, Compass, Mail, Timer, UtensilsCrossed } from 'lucide-react';
import type { DashboardData, FocusNow } from '../../api/types';
import type { ModuleRuntimeProps } from '../../shell/types';

function FocusLabel({ session, refresh }: { session: FocusNow; refresh: ModuleRuntimeProps['refreshDashboard'] }) {
  const [left, setLeft] = useState(session.remainingMs);
  useEffect(() => {
    if (session.status === 'paused') return;
    let timer: number;
    const tick = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const remaining = Math.max(0, session.endsAt - Date.now());
      setLeft(remaining);
      if (remaining > 0) timer = window.setTimeout(tick, Math.min(1000, remaining));
      else void refresh();
    };
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [session.endsAt, session.status, refresh]);
  if (session.status === 'paused') return <>专注已暂停 · {session.taskTitle}</>;
  const seconds = Math.ceil(left / 1000);
  const time = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
  return <>{session.status === 'break' ? '专注小憩中' : `正在专注「${session.taskTitle}」`} · {time}</>;
}

export function NowActivity({ data: d, navigate, refreshDashboard }: {
  data: DashboardData;
} & Pick<ModuleRuntimeProps, 'navigate' | 'refreshDashboard'>) {
  const meal = d.builtins?.dining && d.diningNow;
  const dishes = d.diningNowDetail?.dishes;
  const leftovers = d.diningNowDetail?.leftoversForOwner ?? (meal === 'leftover' ? 1 : 0);
  const trip = d.builtins?.outing && d.outingNow;
  const due = d.dueCapsules ?? 0;
  const unread = Math.max(0, (d.lettersUnreadCount ?? 0) - due);
  const mail = [unread && `未读信 ${unread} 封`, due && `到期胶囊 ${due} 枚`].filter(Boolean).join(' · ');
  const tasks = [d.todayTodos && `待办 ${d.todayTodos}`, d.todayPromises && `约定 ${d.todayPromises}`].filter(Boolean).join(' · ');
  const showMail = d.builtins?.letters && mail;
  const showLeftovers = d.builtins?.dining && leftovers > 0;
  const focus = d.focusNow && (d.focusNow.status === 'paused' || d.focusNow.remainingMs > 0) ? d.focusNow : null;
  if (!meal && !showLeftovers && !trip && !focus && !showMail && !tasks) return null;

  return <nav className="cw-now-activity" aria-label="此刻活态动向">
    {(meal === 'cooking' || meal === 'dining') &&
      <button type="button" className="cw-chip" title="去朝暮小灶" onClick={() => navigate('dining', { subTab: 'table' })}>
        <UtensilsCrossed size={14} />
        {meal === 'cooking' ? '厨房里正飘着香' : '饭菜上桌啦'}
        {!!dishes?.length && ` · 「${dishes[0]}」${dishes.length > 1 ? `等 ${dishes.length} 道` : ''}`}
      </button>}
    {showLeftovers && <button type="button" className="cw-chip" onClick={() => navigate('dining', { subTab: 'pantry' })}>
      <UtensilsCrossed size={14} />她给你留了饭 · {leftovers} 份
    </button>}
    {trip && <button type="button" className="cw-chip" onClick={() => navigate('outing', { subTab: 'city' })}>
      <Compass size={14} />{trip.isMarket ? '买菜中' : '漫游中'} · {trip.placeName}
      {trip.spot && ` · ${trip.spot}`}{trip.companion && ' · 同行中'}
    </button>}
    {focus && <button type="button" className="cw-chip" onClick={() => navigate('todo')}>
      <Timer size={14} /><FocusLabel key={focus.id} session={focus} refresh={refreshDashboard} />
    </button>}
    {showMail && <button type="button" className="cw-chip" onClick={() => navigate('journal', { subTab: 'letters' })}>
      <Mail size={14} />{mail}
    </button>}
    {tasks && <button type="button" className="cw-chip" onClick={() => navigate('todo')}>
      <CheckSquare size={14} />今日{tasks}
    </button>}
  </nav>;
}
