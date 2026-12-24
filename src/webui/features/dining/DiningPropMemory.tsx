import { useEffect, useState } from 'react';
import { BookHeart, BookOpen, Heart, MessageCircleHeart, Star, UtensilsCrossed } from 'lucide-react';
import { DINING_MODES } from '../../../dining/types.ts';
import { toErrorMessage } from '../../api/client.ts';
import type { DiningDishDetailResult, WebUiPanelContext } from '../../api/types.ts';
import { OutingDialog } from '../outing/Shared.tsx';

export function DiningPropMemory({
  ctx,
  dishId,
  label,
  cueText,
  petName,
  close,
  onSendCue,
  onOpenMenu,
  onOpenMeal,
}: {
  ctx: WebUiPanelContext;
  dishId: string;
  label: string;
  cueText?: string;
  petName: string;
  close: () => void;
  onSendCue: (text: string) => Promise<void>;
  onOpenMenu: (dishName: string) => void;
  onOpenMeal: (date: string, mealId: string) => void;
}) {
  const [detail, setDetail] = useState<DiningDishDetailResult['detail']>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    void ctx.invoke<DiningDishDetailResult>('dining_dish_detail', [{ dishId }])
      .then((res) => {
        if (alive) setDetail(res.detail ?? null);
      })
      .catch((err) => {
        if (alive) setError(toErrorMessage(err));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [ctx, dishId]);

  const dish = detail?.dish;
  const stats = detail?.stats;
  const latestMeal = detail?.latestMeal;
  const title = dish?.name || label;
  const inviteText = cueText || `看到小房间里的「${title}」摆件，又想和你一起吃啦。`;

  return (
    <OutingDialog title={`美食贴纸 · ${title}`} close={close}>
      {error && <div role="alert" className="cw-banner is-error">{error}</div>}
      {loading && <div className="cw-empty">正在翻看这道菜的记忆…</div>}
      {!loading && !dish && !error && (
        <div className="cw-stack-sm">
          <small>这道菜已不在当前菜谱里，但小房间里的摆件仍为你留着念想。</small>
        </div>
      )}
      {!loading && dish && (
        <div className="cw-stack">
          <div className="cw-outing-row" style={{ alignItems: 'center', gap: 12 }}>
            {detail?.stickerUrl && (
              <img
                src={detail.stickerUrl}
                alt={dish.name}
                style={{ width: 68, height: 68, objectFit: 'contain', borderRadius: 12, background: 'var(--cw-surface-muted)', padding: 4 }}
              />
            )}
            <div className="cw-stack-sm" style={{ flex: 1, minWidth: 0 }}>
              <div className="cw-chips">
                <span className="cw-pill tone-warn"><UtensilsCrossed size={12} /> {dish.cuisine}</span>
                <span className="cw-pill">{dish.temp}食</span>
                {stats && stats.eatCount > 0 && <span className="cw-pill tone-ok">吃过 {stats.eatCount} 次</span>}
                {stats?.avgRating && (
                  <span className="cw-pill tone-accent"><Star size={11} fill="currentColor" /> {stats.avgRating.toFixed(1)}</span>
                )}
                {(stats?.likedByOwner || stats?.likedByCompanion) && (
                  <span className="cw-pill tone-accent"><Heart size={11} fill="currentColor" /> 最爱</span>
                )}
              </div>
              <div className="cw-chips">
                {dish.flavors.slice(0, 5).map((f) => <small key={f} className="cw-pill">{f}</small>)}
              </div>
              {dish.bite && <small>{dish.bite}</small>}
            </div>
          </div>

          {latestMeal && (
            <section className="cw-outing-basket cw-stack-sm">
              <div className="cw-outing-row">
                <strong>最近一次吃这道菜</strong>
                <small>
                  {latestMeal.date} · {DINING_MODES[latestMeal.mode]}
                  {latestMeal.companion ? ` · 和${latestMeal.companion}一起` : ' · 独食'}
                </small>
              </div>
              <div className="cw-outing-quote">{latestMeal.postcard || latestMeal.summary}</div>
            </section>
          )}
        </div>
      )}

      <div className="cw-chips cw-outing-rule" style={{ paddingTop: 10 }}>
        <button
          type="button"
          className="cw-btn is-sm is-primary"
          disabled={sending}
          onClick={async () => {
            setSending(true);
            try {
              await onSendCue(inviteText);
              close();
            } finally {
              setSending(false);
            }
          }}
        >
          <MessageCircleHeart size={14} />{sending ? '发送中…' : `约${petName}再吃一次`}
        </button>
        {dish && (
          <button
            type="button"
            className="cw-btn is-sm"
            onClick={() => {
              close();
              onOpenMenu(dish.name);
            }}
          >
            <BookOpen size={14} />去小灶看食谱 →
          </button>
        )}
        {latestMeal && (
          <button
            type="button"
            className="cw-btn is-sm"
            onClick={() => {
              close();
              onOpenMeal(latestMeal.date, latestMeal.id);
            }}
          >
            <BookHeart size={14} />翻看食记 →
          </button>
        )}
      </div>
    </OutingDialog>
  );
}
