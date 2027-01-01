import { NoticeButton } from './NoticeButton';
import { useState } from 'react';
import type { SharedFridgeOffer } from '../../../neighborhood/shared-types';
import { confirmAction, useAction, type NeighborhoodProps } from './shared';

interface Props extends NeighborhoodProps {
  compact?: boolean;
  refreshPantry?(): Promise<void>;
}

export function FridgeSection({ ctx, data, refresh, compact, refreshPantry }: Props) {
  const { run, busy, problem } = useAction();
  const [selected, select] = useState('');
  const [amount, setAmount] = useState('1');
  const [note, setNote] = useState('');
  const [recipient, choose] = useState('');
  const [extraRecipients, setExtraRecipients] = useState<string[]>([]);
  const [takeAmounts, setTakeAmounts] = useState<Record<string, string>>({});
  const [mealFeedback, setMealFeedback] = useState('');
  const [dish, setDish] = useState('');
  const [message, setMessage] = useState('');
  const [hours, setHours] = useState('24');
  const fridge = data.fridge;
  const reviews = fridge?.transfers.filter(t => t.review) ?? [];
  const records = !compact && reviews.length > 0 && <details className="cw-card cw-stack-sm">
    <summary>共享冰箱悬账 · {reviews.length} 笔待人工核对（只读）</summary>
    <small>请双方按交易号核对入库记录。已提交的份数不会自动返还。</small>
    {reviews.map(t => <div key={t.transferId} className="cw-stack-sm">
      <strong>{t.review?.peerName} · {t.ownerPeerId === data.identity.peerId ? '送出' : '领取'} {t.ingredientName ?? t.ingredientId} × {t.quantity}</strong>
      <span>{t.status === 'reserved' ? '已预留' : '已提交'} · {t.reason}</span>
      <small>{new Date(t.createdAt).toLocaleString('zh-CN')} · 交易号 {t.transferId}</small>
    </div>)}
  </details>;
  if (!fridge?.enabled) return compact ? null : <>{records}<div className="cw-card">请先开启朝暮小灶，再使用共享格与暖心捎饭。</div></>;
  const { pantryItems, myOffers, peerOffers, sharedPeers, warmMeals, transfers } = fridge;
  const itemInvalid = Boolean(selected) && !pantryItems.some(i => i.id === selected);
  const item = itemInvalid ? undefined : (pantryItems.find(i => i.id === selected) ?? pantryItems[0]);
  const peerInvalid = Boolean(recipient) && !sharedPeers.some(p => p.peerId === recipient);
  const peerId = peerInvalid ? '' : (sharedPeers.find(p => p.peerId === recipient)?.peerId ?? sharedPeers[0]?.peerId ?? '');
  // 主收件人失效时禁止静默仅发送给附加收件人，避免漏发或误发。
  const mealTargetIds = peerInvalid
    ? []
    : [...new Set([
      ...(peerId ? [peerId] : []),
      ...extraRecipients.filter(id => sharedPeers.some(p => p.peerId === id)),
    ])];
  const active = myOffers.filter(o => o.status === 'active');
  const disabled = busy || data.paused || data.conflict;
  const incoming = transfers.filter(t => !t.review && t.takerPeerId === data.identity.peerId);
  const now = Date.now();
  const activeMeals = warmMeals.filter(m => !m.eatenAt && m.expiresAt > now);
  const historyMeals = warmMeals.filter(m => Boolean(m.eatenAt) || m.expiresAt <= now);
  const meals = compact ? activeMeals.filter(m => m.direction === 'in') : activeMeals;
  const panel = compact ? 'cw-stack-sm' : 'cw-card cw-stack-sm';
  const act = (work: () => Promise<unknown>) => run(async () => {
    try {
      await work();
    } finally {
      await Promise.all([refresh(), refreshPantry?.()]);
    }
  });
  const take = (o: SharedFridgeOffer, quantity: number) => act(() => ctx.invoke('neighborhood_fridge_take', [{
    ownerPeerId: o.ownerPeerId, offerId: o.offerId, expectedRevision: o.revision, quantity,
  }]));

  return <div className="cw-fridge cw-stack-sm">
    {records}
    {compact && <strong>🧺 邻里共享格 &amp; 邻居捎来的饭</strong>}
    {problem}
    {!sharedPeers.length && <small>双方在「邻居与配对」开放共享冰箱后，就能互领食材与捎饭。</small>}
    <div className={compact ? 'cw-stack-sm' : 'cw-nb-grid'}>
      <section className={panel}>
        <strong>我的共享格</strong>
        {!compact && <small>只有放在这里的食材会分享给已开放的邻居。没领走的部分随时可撤回。</small>}
        {pantryItems.length > 0 ? <form className="cw-stack-sm" onSubmit={e => {
          e.preventDefault();
          if (!item) return;
          void act(async () => {
            await ctx.invoke('neighborhood_fridge_offer', [{ ingredientId: item.id, quantity: Number(amount), note: note.trim() }]);
            setAmount('1');
            setNote('');
          });
        }}>
          <div className="cw-chips">
            <select className="cw-input" aria-label="选择内置食材" value={item ? item.id : ''} onChange={e => {
              select(e.target.value);
              setAmount('1');
            }}>
              {itemInvalid && <option value="">原所选食材已不可用，请重选</option>}
              {pantryItems.map(i => <option key={i.id} value={i.id}>{i.name} · 有 {i.quantity} {i.unit}</option>)}
            </select>
            <input className="cw-input" type="number" min={1} max={item?.quantity ?? 1} required aria-label="放入份数"
              disabled={!item} value={amount} onChange={e => setAmount(e.target.value)} />
          </div>
          {itemInvalid && <small role="status">原所选内置食材已用完或变动，已保留备注，请重新选择后再放入。</small>}
          <div className="cw-chips">
            <input className="cw-input" aria-label="共享格备注" maxLength={200} placeholder="备注（选填）"
              value={note} onChange={e => {
                if (!selected && item) select(item.id);
                setNote(e.target.value);
              }} />
            <button className="cw-btn is-primary is-sm" disabled={disabled || !item}>放入共享格</button>
          </div>
        </form> : <small>冰箱里还没有可分享的内置食材。</small>}
        {active.map(o => <div key={o.offerId} className="cw-fridge-row cw-nb-between">
          <span>{o.ingredientName} · 剩 {o.quantity} / {o.initialQuantity} {o.unit}{o.note && <small>{o.note}</small>}</span>
          <button type="button" className="cw-btn is-sm" disabled={disabled}
            onClick={() => act(() => ctx.invoke('neighborhood_fridge_recall', [{ offerId: o.offerId }]))}>撤回剩余</button>
        </div>)}
      </section>
      <section className={panel}>
        <strong>邻居的共享格</strong>
        {!peerOffers.length && <small>暂时没有可以领取的食材。</small>}
        {sharedPeers.map(peer => {
          const offers = peerOffers.filter(o => o.ownerPeerId === peer.peerId);
          return offers.length > 0 && <div className="cw-stack-sm" key={peer.peerId}>
            <b>{peer.displayName}</b>
            {offers.map(o => {
              const pending = incoming.some(t => t.offerId === o.offerId && t.ownerPeerId === peer.peerId && t.status === 'reserved');
              const defaultStr = String(Math.min(2, o.quantity));
              const rawText = takeAmounts[o.offerId] ?? defaultStr;
              const parsed = Number(rawText);
              const qtyValid = rawText.trim() !== '' && Number.isInteger(parsed) && parsed >= 1 && parsed <= o.quantity;
              return <div className="cw-fridge-row cw-nb-between" key={o.offerId}>
                <span>{o.ingredientName} · {o.quantity} {o.unit}{o.note && <small>{o.note}</small>}</span>
                <div className="cw-chips">
                  <button type="button" className="cw-btn is-sm" disabled={disabled || pending}
                    onClick={() => take(o, 1)}>取 1 份</button>
                  {o.quantity > 2 && <>
                    <input
                      className="cw-input"
                      type="number"
                      min={1}
                      max={o.quantity}
                      step={1}
                      aria-label={`领取 ${o.ingredientName} 份数`}
                      style={{ width: 56, padding: '2px 6px' }}
                      value={rawText}
                      onChange={e => setTakeAmounts(cur => ({ ...cur, [o.offerId]: e.target.value }))}
                    />
                    <button type="button" className="cw-btn is-sm" disabled={disabled || pending || !qtyValid}
                      onClick={() => qtyValid && take(o, parsed)}>{qtyValid ? `领 ${parsed} 份` : '份数无效'}</button>
                  </>}
                  {o.quantity > 1 && <button type="button" className="cw-btn is-sm" disabled={disabled || pending}
                    onClick={() => take(o, o.quantity)}>全部领走</button>}
                </div>
              </div>;
            })}
          </div>;
        })}
        {incoming.slice(0, compact ? 1 : 3).map(t => <small key={t.transferId} role="status">
          {data.bindings.find(p => p.peerId === t.ownerPeerId)?.displayName ?? '邻居'} · {t.quantity} 份 · {
            t.status === 'received' ? '已放入私人冰箱' : t.status === 'cancelled' ? t.reason : '正在领取，待邻居确认'}
        </small>)}
      </section>
    </div>
    {(!compact || meals.length > 0) && <section className={panel}>
      <strong>跨宠暖心捎饭</strong>
      {!compact && (sharedPeers.length > 0 || peerInvalid) && <form className="cw-stack-sm" onSubmit={e => {
        e.preventDefault();
        if (!mealTargetIds.length) return;
        void act(async () => {
          const okNames: string[] = [];
          const failedIds: string[] = [];
          const failMsgs: string[] = [];
          for (const targetId of mealTargetIds) {
            const name = sharedPeers.find(p => p.peerId === targetId)?.displayName ?? '邻居';
            try {
              await ctx.invoke('neighborhood_warm_meal_send', [{ peerId: targetId, dishName: dish.trim(), note: message.trim(), ttlHours: Number(hours) }]);
              okNames.push(name);
            } catch (err) {
              failedIds.push(targetId);
              failMsgs.push(`${name}：${err instanceof Error ? err.message : '发送失败'}`);
            }
          }
          if (!failedIds.length && okNames.length) {
            setDish('');
            setMessage('');
            setExtraRecipients([]);
          } else if (failedIds.length) {
            // 部分失败时保留草稿，并自动将待重试收件人收窄为失败项。
            choose(failedIds[0]);
            setExtraRecipients(failedIds.slice(1));
          }
          setMealFeedback([
            okNames.length ? `已捎饭给 ${okNames.join('、')}` : '',
            failMsgs.length ? `未送出（已保留草稿与失败对象）：${failMsgs.join('；')}` : '',
          ].filter(Boolean).join(' · '));
        });
      }}>
        <div className="cw-chips">
          <select className="cw-input" aria-label="捎饭给谁" value={peerId} onChange={e => choose(e.target.value)}>
            {(peerInvalid || !sharedPeers.length) && <option value="">原邻居已不可用，请重新选择</option>}
            {sharedPeers.map(p => <option key={p.peerId} value={p.peerId}>给 {p.displayName}</option>)}
          </select>
          <input className="cw-input" required aria-label="菜名" placeholder="热乎乎的菜名" maxLength={48}
            value={dish} onChange={e => {
              if (!recipient && peerId) choose(peerId);
              setDish(e.target.value);
            }} />
          <label>保鲜 <input className="cw-input" type="number" min={1} max={720} required aria-label="保鲜小时数"
            value={hours} onChange={e => setHours(e.target.value)} /> 小时</label>
        </div>
        {sharedPeers.length > 1 && <div className="cw-chips">
          <small>同时多捎给：</small>
          {sharedPeers.filter(p => p.peerId !== peerId).map(p => <label key={p.peerId} className="cw-chip">
            <input type="checkbox" checked={extraRecipients.includes(p.peerId)} onChange={e =>
              setExtraRecipients(cur => e.target.checked ? [...cur, p.peerId] : cur.filter(id => id !== p.peerId))} />
            {p.displayName}
          </label>)}
        </div>}
        {peerInvalid && <small role="status">原邻居已关闭共享冰箱或解除绑定，已保留菜名与留言，请重新选择收件人。</small>}
        {mealFeedback && <small role="status">{mealFeedback}</small>}
        <div className="cw-chips">
          <input className="cw-input" aria-label="暖心留言" placeholder="趁热吃，别忙过了饭点呀" maxLength={200}
            value={message} onChange={e => {
              if (!recipient && peerId) choose(peerId);
              setMessage(e.target.value);
            }} />
          <button className="cw-btn is-primary is-sm" disabled={disabled || !mealTargetIds.length || !dish.trim()}>
            {mealTargetIds.length > 1 ? `捎给 ${mealTargetIds.length} 位伙伴` : '捎一份'}
          </button>
        </div>
      </form>}
      {!meals.length && !(!compact && historyMeals.length) && <small>收到和捎出的饭会放在这里。</small>}
      {!meals.length && !compact && historyMeals.length > 0 && <small>眼下没有待吃的热饭，过往记录已收在下方折叠区。</small>}
      {meals.map(m => {
        const expired = m.expiresAt <= now;
        const received = m.direction === 'in';
        return <article className="cw-fridge-row cw-nb-between" key={m.shareId}>
          <div className="cw-stack-sm">
            <b>{received ? m.fromName + ' 捎来' : '捎给 ' + m.toName} · {m.dishName}</b>
            {m.note && <span>{m.note}</span>}
            <small>{m.eatenAt ? '已吃掉' : expired ? '已过保鲜期' : '保鲜至 ' + new Date(m.expiresAt).toLocaleString('zh-CN')}</small>
          </div>
          <div className="cw-chips">
            {received && <NoticeButton ctx={ctx} kind="warm_meal" id={m.shareId} petName={data.identity.displayName} disabled={busy} />}
            {received && !expired && !m.eatenAt && <button type="button" className="cw-btn is-primary is-sm" disabled={disabled}
              onClick={() => act(() => ctx.invoke('neighborhood_warm_meal_eat', [{ shareId: m.shareId }]))}>吃掉这一份</button>}
            <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} title="只删除本机记录"
              onClick={() => act(async () => {
                const body = received && !expired && !m.eatenAt
                  ? `「${m.dishName}」还没吃呢，删除后将从本机移除，确定删除吗？`
                  : `删除「${m.dishName}」的本机捎饭记录？不会影响对方。`;
                if (!await confirmAction(ctx, '删除这份捎饭记录？', body)) return;
                await ctx.invoke('neighborhood_warm_meal_delete', [{ shareId: m.shareId }]);
              })}>删除</button>
          </div>
        </article>;
      })}
      {!compact && historyMeals.length > 0 && <details className="cw-stack-sm">
        <summary>历史捎饭记录（已吃掉 / 已过保鲜期 · {historyMeals.length} 份）</summary>
        {historyMeals.map(m => {
          const received = m.direction === 'in';
          return <article className="cw-fridge-row cw-nb-between" key={m.shareId}>
            <div className="cw-stack-sm">
              <b>{received ? m.fromName + ' 捎来' : '捎给 ' + m.toName} · {m.dishName}</b>
              {m.note && <span>{m.note}</span>}
              <small>{m.eatenAt ? '已吃掉' : '已过保鲜期'}</small>
            </div>
            <div className="cw-chips">
              {received && <NoticeButton ctx={ctx} kind="warm_meal" id={m.shareId} petName={data.identity.displayName} disabled={busy} />}
              <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} title="只删除本机记录"
                onClick={() => act(async () => {
                  if (!await confirmAction(ctx, '删除历史捎饭记录？', `删除「${m.dishName}」的本机历史记录？不会影响对方。`)) return;
                  await ctx.invoke('neighborhood_warm_meal_delete', [{ shareId: m.shareId }]);
                })}>删除</button>
            </div>
          </article>;
        })}
      </details>}
    </section>}
  </div>;
}
