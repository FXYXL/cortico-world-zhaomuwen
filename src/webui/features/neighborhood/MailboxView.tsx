import { NoticeButton } from './NoticeButton';
import { useEffect, useState } from 'react';
import { BookOpen, Inbox, MailPlus, Send, Sparkles } from 'lucide-react';
import { ingredientsById } from '../../../dining/ingredients';
import {
  NEIGHBOR_GIFT_CATALOG, type NeighborhoodDiningCatalog, type NeighborhoodRecipeApplyResult,
  type NeighborhoodRecipePreview, type NeighborGiftItem, type NeighborMail,
  type NeighborMailPaper, type NeighborMailSeal, type PublicRecipeCard,
} from '../../../neighborhood/shared-types';
import { confirmAction, useAction, type NeighborhoodProps } from './shared';
import './mailbox.css';

const papers = { cream: '奶油', sakura: '樱粉', starry: '星空', kraft: '牛皮纸' };
const seals = { wax_red: '🔴 红火漆', star: '⭐ 星星', heart: '💗 爱心', cat: '🐱 小猫', whale: '🐳 鲸鱼' };
const kinds = { postcard: '明信片', note: '纸条', gift: '零食伴手礼' };
const sections = [
  ['in', '收件箱', Inbox], ['out', '已寄出', Send], ['write', '寄一张明信片 / 捎份零食', MailPlus],
] as const;
const PAGE_SIZE = 12;

interface MailDraft {
  peerId: string;
  peerIds?: string[];
  kind: NeighborMail['kind'];
  title: string;
  body: string;
  paper: NeighborMailPaper;
  seal: NeighborMailSeal;
  code: NeighborGiftItem['code'] | '';
  quantity: number;
  recipeDishId?: string;
}

function recipeIngredientLabel(id: string) {
  return ingredientsById.get(id)?.name ?? id;
}

export function RecipeCardPreview({ card, warnings }: { card: PublicRecipeCard; warnings?: string[] }) {
  return <div className="cw-nb-recipe-card cw-stack-sm">
    <div className="cw-nb-between">
      <strong><BookOpen size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />手抄私房菜谱 · {card.name}</strong>
      {card.flavors.length > 0 && <div className="cw-chips">
        {card.flavors.map(f => <span key={f} className="cw-pill tone-accent">{f}</span>)}
      </div>}
    </div>
    <div className="cw-chips">
      <small>内置食材：</small>
      {card.ingredientIds.map(id => <span key={id} className="cw-pill">{recipeIngredientLabel(id)}</span>)}
    </div>
    <ol className="cw-nb-recipe-steps">
      {card.steps.map((step, i) => <li key={i}>{step}</li>)}
    </ol>
    {warnings && warnings.length > 0 && <div className="cw-stack-sm">
      {warnings.map((w, i) => <small key={i}>※ {w}</small>)}
    </div>}
  </div>;
}

export function MailRecipeCard({ ctx, refresh, mail }: Pick<NeighborhoodProps, 'ctx' | 'refresh'> & { mail: NeighborMail }) {
  const { busy, problem, run } = useAction();
  const [conflictName, setConflictName] = useState('');
  const [showRename, setShowRename] = useState(false);
  const [feedback, setFeedback] = useState('');
  const recipe = mail.recipe;
  if (!recipe) return null;

  const apply = (action: 'save' | 'wish', newName?: string) => run(async () => {
    setFeedback('');
    const res = await ctx.invoke<NeighborhoodRecipeApplyResult>('neighborhood_mail_recipe_apply', [{
      mailId: mail.id,
      action,
      ...(newName && newName.trim() ? { newName: newName.trim() } : {}),
    }]);
    if (res.state === 'conflict') {
      setShowRename(true);
      setConflictName(prev => prev || `${recipe.name}（${mail.fromName}版）`.slice(0, 24));
      setFeedback(res.message || '已有同名菜谱，请改个名字另存。');
      return;
    }
    setShowRename(false);
    setFeedback(res.message || (res.state === 'saved' ? '已收进本机私房菜谱！' : '已加入馋虫心愿！'));
    await refresh();
  });

  return <div className="cw-stack-sm">
    <RecipeCardPreview card={recipe} />
    {mail.direction === 'in' && <div className="cw-stack-sm">
      <div className="cw-chips">
        {mail.recipeApplied?.action === 'save' ? (
          <span className="cw-pill tone-ok">✓ 已收进私房菜{mail.recipeApplied.savedName ? ` · ${mail.recipeApplied.savedName}` : ''}</span>
        ) : (
          <button type="button" className="cw-btn is-sm is-primary" disabled={busy} onClick={() => apply('save')}>
            <BookOpen size={13} />学做收进私房菜
          </button>
        )}
        {mail.recipeApplied?.action === 'wish' ? (
          <span className="cw-pill tone-accent">✨ 已记进馋虫心愿</span>
        ) : mail.recipeApplied?.action !== 'save' && (
          <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => apply('wish')}>
            <Sparkles size={13} />加入馋虫心愿
          </button>
        )}
      </div>
      {showRename && <div className="cw-chips">
        <input
          className="cw-input"
          aria-label="另存菜谱名称"
          maxLength={24}
          placeholder="输入新菜名（最多 24 字）"
          value={conflictName}
          onChange={e => setConflictName(Array.from(e.target.value).slice(0, 24).join(''))}
        />
        <button type="button" className="cw-btn is-sm is-primary" disabled={busy || !conflictName.trim()}
          onClick={() => apply('save', conflictName)}>改名另存</button>
        <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} onClick={() => setShowRename(false)}>取消</button>
      </div>}
      {feedback && <small role="status">{feedback}</small>}
      <small>学习或另存只保存在本机小灶，不会把你的修改同步给寄件人。</small>
    </div>}
    {problem}
  </div>;
}

export function GiftCard({ ctx, refresh, mail, shelf, petName, onQuickReply }: Pick<NeighborhoodProps, 'ctx' | 'refresh'> & {
  mail: NeighborMail; shelf?: boolean; petName?: string; onQuickReply?(mail: NeighborMail, preset: string): void;
}) {
  const { busy, problem, run } = useAction();
  const gift = mail.gift;
  const item = NEIGHBOR_GIFT_CATALOG.find(i => i.code === gift?.itemCode);
  if (!gift || !item) return null;
  return <div className="cw-nb-gift cw-stack-sm">
    <div className="cw-nb-between">
      <b>{item.emoji} {item.name} × {gift.quantity}</b>
      {shelf && <small>来自 {mail.fromName}</small>}
    </div>
    <small>{shelf ? mail.body : item.desc}</small>
    <div className="cw-chips">
      {mail.direction === 'in' && (mail.tastedAt ? <small>已经尝过啦</small> :
        <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => run(async () => {
          await ctx.invoke(mail.claimedAt ? 'neighborhood_gift_taste' : 'neighborhood_gift_claim', [{ giftId: gift.giftId }]);
          await refresh();
        })}>{mail.claimedAt ? '尝一口' : shelf ? '收下' : '收下礼物'}</button>)}
      {mail.direction === 'in' && onQuickReply && (mail.claimedAt || mail.tastedAt) &&
        <button type="button" className="cw-btn is-sm is-ghost" disabled={busy}
          onClick={() => onQuickReply(mail, mail.tastedAt ? `刚尝了你捎来的${item.name}，好好吃呀，谢谢你~` : `收到你的${item.name}啦，好开心，谢谢你呀~`)}>
          ✉️ 回一张致谢纸条
        </button>}
    </div>
    {mail.direction === 'in' && <NoticeButton ctx={ctx} kind="gift" id={gift.giftId} petName={petName} disabled={busy} />}
    {problem}
  </div>;
}

function Compose({ ctx, data, refresh, reply, draft, setDraft, sent }: NeighborhoodProps & {
  reply?: NeighborMail;
  draft: MailDraft;
  setDraft(patch: Partial<MailDraft>): void;
  sent(id: string): void;
}) {
  const { busy, run, problem } = useAction();
  const [batchResults, setBatchResults] = useState<Array<{ peerId: string; name: string; ok: boolean; error?: string; mailId?: string }>>([]);
  const [sendOpId, setSendOpId] = useState('');
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [catalogDishes, setCatalogDishes] = useState<NeighborhoodDiningCatalog['dishes']>([]);
  const [catalogError, setCatalogError] = useState('');
  const [recipePreviewState, setRecipePreviewState] = useState<{ dishId: string; preview: NeighborhoodRecipePreview } | null>(null);
  const [recipePreviewLoading, setRecipePreviewLoading] = useState(false);
  const [recipePreviewError, setRecipePreviewError] = useState('');
  const peerId = reply?.fromPeerId ?? (draft.peerId || data.bindings[0]?.peerId || '');
  const { kind, title, body, paper, seal, code, quantity, recipeDishId = '' } = draft;
  const recipePreview = recipeDishId && recipePreviewState?.dishId === recipeDishId ? recipePreviewState.preview : null;
  const recipeReady = !recipeDishId || (Boolean(recipePreview) && !recipePreviewLoading && !recipePreviewError);

  const newSendOpId = () => (typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID() : `mail-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  useEffect(() => {
    setBatchResults([]);
    setSendOpId('');
  }, [kind, title, body, paper, seal, code, quantity, recipeDishId, reply?.id]);

  useEffect(() => {
    if (!recipeOpen || catalogDishes.length) return;
    let alive = true;
    ctx.invoke<NeighborhoodDiningCatalog>('neighborhood_dining_catalog', [{}])
      .then(cat => { if (alive) setCatalogDishes(cat.dishes ?? []); })
      .catch(err => { if (alive) setCatalogError(err instanceof Error ? err.message : '无法读取小灶菜谱'); });
    return () => { alive = false; };
  }, [recipeOpen, catalogDishes.length, ctx]);

  useEffect(() => {
    if (!recipeDishId) {
      setRecipePreviewState(null);
      setRecipePreviewError('');
      setRecipePreviewLoading(false);
      return;
    }
    let alive = true;
    // 切换菜谱时立刻清空旧预览，杜绝异步竞态寄出上一道菜。
    setRecipePreviewState(null);
    setRecipePreviewError('');
    setRecipePreviewLoading(true);
    ctx.invoke<NeighborhoodRecipePreview>('neighborhood_recipe_preview', [{ dishId: recipeDishId }])
      .then(res => {
        if (alive) {
          setRecipePreviewState({ dishId: recipeDishId, preview: res });
          setRecipePreviewLoading(false);
        }
      })
      .catch(err => {
        if (alive) {
          setRecipePreviewState(null);
          setRecipePreviewError(err instanceof Error ? err.message : '该菜谱暂不支持手抄分享');
          setRecipePreviewLoading(false);
        }
      });
    return () => { alive = false; };
  }, [recipeDishId, ctx]);
  const pairedIds = new Set(data.bindings.map(p => p.peerId));
  // 区分“尚未初始化（peerIds === undefined）”与“用户显式取消了全部收件人（peerIds: []）”。
  const selectedIds = reply
    ? [reply.fromPeerId]
    : draft.peerIds !== undefined
      ? draft.peerIds.filter(id => pairedIds.has(id))
      : (peerId && pairedIds.has(peerId) ? [peerId] : []);
  const onlineAny = selectedIds.some(id => data.online.includes(id));
  const offlineNames = selectedIds
    .filter(id => !data.online.includes(id))
    .map(id => data.bindings.find(p => p.peerId === id)?.displayName)
    .filter((n): n is string => Boolean(n));
  const paired = selectedIds.length > 0 && selectedIds.every(id => pairedIds.has(id));
  const toggleRecipient = (id: string) => {
    const exists = selectedIds.includes(id);
    const next = exists ? selectedIds.filter(x => x !== id) : [...selectedIds, id];
    setBatchResults([]);
    setSendOpId('');
    setDraft({ peerIds: next });
  };
  const sendToTargets = async (targets: string[]) => {
    if (!recipeReady) throw new Error('菜谱预览尚未就绪或校验失败，请等待预览完成或先移除菜谱附件。');
    const opId = sendOpId || newSendOpId();
    if (!sendOpId) setSendOpId(opId);
    // 始终继承本批已成功投递的收件人，避免再次点击整批提交重复发信。
    const existingByPeer = new Map(batchResults.map(r => [r.peerId, r]));
    const todo = targets.filter(id => !existingByPeer.get(id)?.ok);
    for (const targetId of todo) {
      const targetName = data.bindings.find(p => p.peerId === targetId)?.displayName ?? '邻居';
      try {
        const mail = await ctx.invoke('neighborhood_mail_send', [{
          peerId: targetId, kind, title: title.trim(), body, paper, seal, replyTo: reply?.id,
          gift: code ? { itemCode: code, quantity } : undefined,
          clientRequestId: `${opId}:${targetId}`,
          ...(recipeDishId && recipePreview ? {
            recipeDishId,
            recipePreviewHash: recipePreview.previewHash,
          } : {}),
        }]);
        existingByPeer.set(targetId, { peerId: targetId, name: targetName, ok: true, mailId: mail.id });
      } catch (err) {
        existingByPeer.set(targetId, {
          peerId: targetId, name: targetName, ok: false,
          error: err instanceof Error ? err.message : '投递失败',
        });
      }
    }
    const merged = [...existingByPeer.values()];
    await refresh();
    const failed = merged.filter(r => !r.ok);
    if (!failed.length && merged.length > 0) {
      const firstId = merged.find(r => r.mailId)?.mailId;
      setBatchResults([]);
      setSendOpId('');
      if (firstId) sent(firstId);
    } else {
      setBatchResults(merged);
    }
  };
  if (!data.bindings.length) return <div className="cw-empty">先在「邻居与配对」绑定一位邻居，就能寄信啦。</div>;
  return <form className="cw-nb-paper cw-stack" data-paper={paper} onSubmit={e => {
    e.preventDefault();
    if (!selectedIds.length) return;
    void run(() => sendToTargets(selectedIds));
  }}>
    <fieldset disabled={busy} className="cw-stack-sm">
      {reply ? <label>寄给
        <select className="cw-input" value={peerId} disabled>
          {data.bindings.map(p => <option key={p.peerId} value={p.peerId}>{p.displayName} · {data.online.includes(p.peerId) ? '在线' : '离线'}</option>)}
        </select>
      </label> : <div className="cw-stack-sm">
        <div className="cw-nb-between">
          <small>寄给（已选 {selectedIds.length} 位，可多选群寄明信片/节日祝福）</small>
          {data.bindings.length > 1 && <button type="button" className="cw-link-btn" onClick={() => {
            const all = data.bindings.map(p => p.peerId);
            const next = selectedIds.length === all.length ? [all[0]] : all;
            setBatchResults([]);
            setDraft({ peerIds: next });
          }}>{selectedIds.length === data.bindings.length ? '只选 1 位' : '全选邻居'}</button>}
        </div>
        <div className="cw-chips">
          {data.bindings.map(p => <label key={p.peerId} className="cw-chip">
            <input type="checkbox" checked={selectedIds.includes(p.peerId)} onChange={() => toggleRecipient(p.peerId)} />
            {p.displayName} · {data.online.includes(p.peerId) ? '在线' : '离线'}
          </label>)}
        </div>
      </div>}
      {reply && <small>回信给 {reply.fromName} · {reply.title || reply.body.slice(0, 32)}</small>}
      <div className="cw-chips">
        {(['postcard', 'note', 'gift'] as const).map(k => <button key={k} type="button" className="cw-chip"
          aria-pressed={kind === k} onClick={() => setDraft({ kind: k, ...(k === 'gift' && !code ? { code: 'hot_milk' } : {}) })}>
          {kinds[k]}
        </button>)}
      </div>
      <input className="cw-input" placeholder="标题（选填，最多 60 字）" aria-label="信件标题" value={title}
        onChange={e => setDraft({ title: Array.from(e.target.value).slice(0, 60).join('') })} />
      <textarea className="cw-input" rows={5} required placeholder="写下想捎给邻居的话…" aria-label="信件正文" value={body}
        onChange={e => setDraft({ body: Array.from(e.target.value).slice(0, 600).join('') })} />
      <small>{Array.from(body).length} / 600 字</small>
      <div className="cw-nb-mail-options">
        <label>信纸<select className="cw-input" value={paper} onChange={e => setDraft({ paper: e.target.value as NeighborMailPaper })}>
          {Object.entries(papers).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
        <label>印章<select className="cw-input" value={seal} onChange={e => setDraft({ seal: e.target.value as NeighborMailSeal })}>
          {Object.entries(seals).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
      </div>
      <div className="cw-nb-mail-options">
        <label>虚拟伴手礼<select className="cw-input" value={code} onChange={e => setDraft({ code: e.target.value as MailDraft['code'] })}>
          {kind !== 'gift' && <option value="">不附带</option>}
          {NEIGHBOR_GIFT_CATALOG.map(i => <option key={i.code} value={i.code}>{i.emoji} {i.name}</option>)}
        </select></label>
        {code && <label>数量<select className="cw-input" value={quantity} onChange={e => setDraft({ quantity: Number(e.target.value) })}>
          {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} 份</option>)}
        </select></label>}
      </div>
      {code && <small>{NEIGHBOR_GIFT_CATALOG.find(i => i.code === code)?.desc} 不扣冰箱库存。</small>}
      <div className="cw-stack-sm">
        <div className="cw-nb-between">
          <button type="button" className="cw-btn is-sm is-ghost" aria-expanded={recipeOpen || Boolean(recipeDishId)}
            onClick={() => setRecipeOpen(o => !o)}>
            <BookOpen size={14} />{recipePreview ? `已附带菜谱：${recipePreview.card.name}` : '附带一道手抄私房菜谱（选填）'}
          </button>
          {recipeDishId && <button type="button" className="cw-link-btn" onClick={() => setDraft({ recipeDishId: '' })}>移除菜谱</button>}
        </div>
        {(recipeOpen || Boolean(recipeDishId)) && <div className="cw-stack-sm">
          {catalogError ? <small>{catalogError}</small> : (
            <label>选择本机菜谱
              <select className="cw-input" value={recipeDishId} onChange={e => setDraft({ recipeDishId: e.target.value })}>
                <option value="">不附带菜谱卡</option>
                {catalogDishes.map(d => (
                  <option key={d.id} value={d.id}>{d.custom ? '★ 私房 · ' : ''}{d.name}{d.flavor ? `（${d.flavor}）` : ''}</option>
                ))}
              </select>
            </label>
          )}
          {recipePreviewLoading && <small>正在生成公开手抄菜谱预览…</small>}
          {recipePreviewError && <small role="alert" style={{ color: 'var(--cw-danger)' }}>{recipePreviewError}（如需只寄普通信件，请先点右上角「移除菜谱」）</small>}
          {recipePreview && <RecipeCardPreview card={recipePreview.card} warnings={recipePreview.warnings} />}
        </div>}
      </div>
      {paired && offlineNames.length > 0 && <small>
        {onlineAny ? `${offlineNames.join('、')} 暂时离线，上线后会自动补收（保留 30 天）。` : '邻居暂时离线，上线后会自动补收（保留 30 天）。'}
      </small>}
      {data.paused && <small>邻里已暂停，恢复后就能寄信。</small>}
      <button type="submit" className="cw-btn is-primary" disabled={!paired || !body.trim() || !recipeReady || data.paused || data.conflict}>
        <Send size={15} />{busy ? '投递中…' : selectedIds.length > 1 ? `群寄${kinds[kind]}（${selectedIds.length} 位）` : '寄出' + kinds[kind]}
      </button>
    </fieldset>
    {batchResults.length > 0 && <div className="cw-stack-sm" role="status">
      <strong>群寄回执</strong>
      {batchResults.map(r => <div key={r.peerId} className="cw-nb-between">
        <small>{r.name}：{r.ok ? '✓ 已寄出' : '✗ ' + r.error}</small>
        {!r.ok && <button type="button" className="cw-btn is-sm" disabled={busy || !recipeReady}
          onClick={() => void run(() => sendToTargets([r.peerId]))}>重试</button>}
      </div>)}
    </div>}
    {problem}
  </form>;
}

function status(mail: NeighborMail, online: boolean) {
  if (mail.direction === 'in') return mail.readAt ? '已读' : '未读';
  if (mail.readAt) return mail.recipe && mail.recipeDeliveredAt ? '对方已读 · 菜谱已收' : '对方已读';
  if (mail.deliveredAt) {
    if (mail.recipe) return mail.recipeDeliveredAt ? '已送达 · 菜谱已确认' : '信件已送达（菜谱待确认）';
    return '已送达';
  }
  if (Date.now() - mail.createdAt > 30 * 86400_000) return '投递期已过 · 未收到回执';
  if (mail.recipe && mail.recipeCapabilityPending) return '等待对方上线核验菜谱能力';
  return online ? '已寄出 · 等待送达回执' : '邻居离线 · 等待送达回执';
}

const emptyDraft = (peerId = ''): MailDraft => ({
  peerId, kind: 'postcard', title: '', body: '', paper: 'cream', seal: 'wax_red', code: '', quantity: 1, recipeDishId: '',
});

export function MailboxView(props: NeighborhoodProps) {
  const { ctx, data, refresh } = props;
  const [section, setSection] = useState<typeof sections[number][0]>('in');
  const [filter, setFilter] = useState<'all' | 'unread' | 'gift' | 'recipe'>('all');
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState('');
  const [reply, setReply] = useState<NeighborMail>();
  const [activePeerId, setActivePeerId] = useState<string>(() => data.bindings[0]?.peerId ?? '');
  const [draftsByKey, setDraftsByKey] = useState<Record<string, MailDraft>>({});
  const { busy, problem, run } = useAction();
  const incoming = section === 'in';
  const rawMails = data.mails.filter(m => m.direction === section);
  const mails = incoming ? rawMails.filter(m =>
    filter === 'unread' ? (!m.readAt || m.id === expanded)
      : filter === 'gift' ? Boolean(m.gift)
      : filter === 'recipe' ? Boolean(m.recipe)
      : true) : rawMails;
  const totalPages = Math.max(1, Math.ceil(mails.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageMails = mails.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const draftKey = reply
    ? `reply:${reply.id}`
    : data.bindings.length > 1
      ? 'compose:multi'
      : `peer:${activePeerId || data.bindings[0]?.peerId || ''}`;
  const draft: MailDraft = draftsByKey[draftKey] ?? emptyDraft(reply?.fromPeerId ?? (activePeerId || data.bindings[0]?.peerId || ''));
  const updateDraft = (patch: Partial<MailDraft>) => {
    if (!reply && patch.peerId !== undefined && patch.peerId !== activePeerId) {
      setActivePeerId(patch.peerId);
      const nextKey = `peer:${patch.peerId}`;
      setDraftsByKey(prev => ({
        ...prev,
        [nextKey]: { ...(prev[nextKey] ?? emptyDraft(patch.peerId)), ...patch, peerId: patch.peerId! },
      }));
      return;
    }
    setDraftsByKey(prev => ({
      ...prev,
      [draftKey]: { ...(prev[draftKey] ?? draft), ...patch },
    }));
  };
  const openReply = (target: NeighborMail, presetBody = '') => {
    const replyKey = `reply:${target.id}`;
    setReply(target);
    setActivePeerId(target.fromPeerId);
    setDraftsByKey(prev => {
      const existing = prev[replyKey];
      return {
        ...prev,
        [replyKey]: existing
          ? { ...existing, peerId: target.fromPeerId, ...(presetBody ? { body: presetBody } : {}) }
          : { ...emptyDraft(target.fromPeerId), kind: 'note', body: presetBody },
      };
    });
    setSection('write');
  };
  return <div className="cw-nb-mail cw-stack-sm">
    <div className="cw-chips">
      {sections.map(([id, label, Icon]) => <button key={id} type="button" className="cw-chip" aria-pressed={section === id}
        onClick={() => { setSection(id); setPage(0); setExpanded(''); if (id !== 'write') setReply(undefined); }}>
        <Icon size={14} />{label}{id === 'in' && data.unreadMailCount > 0 && ' · ' + data.unreadMailCount}
      </button>)}
    </div>
    {incoming && rawMails.length > 0 && <div className="cw-chips">
      {([['all', '全部'], ['unread', '只看未读'], ['gift', '含伴手礼'], ['recipe', '含手抄菜谱']] as const).map(([key, label]) =>
        <button key={key} type="button" className="cw-chip" aria-pressed={filter === key}
          onClick={() => { setFilter(key); setPage(0); }}>{label}</button>)}
    </div>}
    {problem}
    {section === 'write' ? <Compose {...props} reply={reply} draft={draft} setDraft={updateDraft} sent={id => {
      setExpanded(id); setSection('out'); setReply(undefined); setPage(0);
      setDraftsByKey(prev => {
        const next = { ...prev };
        delete next[draftKey];
        return next;
      });
    }} /> : <>
      {!mails.length && <div className="cw-empty">{incoming
        ? (filter === 'all' ? '还没有来信，红邮筒在等一声轻响。' : '当前筛选下没有信件。')
        : '还没寄出过信件。'}</div>}
      {pageMails.map(m => {
        const open = expanded === m.id;
        const canReply = incoming && data.bindings.some(p => p.peerId === m.fromPeerId);
        return <article key={m.id} className="cw-nb-paper cw-stack-sm" data-paper={m.paper}>
          <button type="button" className="cw-nb-envelope" aria-expanded={open} disabled={busy} onClick={() => {
            setExpanded(open ? '' : m.id);
            if (!open && incoming && !m.readAt) void run(async () => {
              await ctx.invoke('neighborhood_mail_read', [{ mailId: m.id }]);
              await refresh();
            });
          }}>
            <span className="cw-nb-stamp" title={seals[m.seal]}>{seals[m.seal].split(' ')[0]}</span>
            <span><b>{m.title || kinds[m.kind]}</b>
              <small>{incoming ? '来自 ' + m.fromName : '寄给 ' + m.toName} · {new Date(m.createdAt).toLocaleString('zh-CN')}</small>
            </span>
            <span className="cw-chips">
              {m.recipe && <span className="cw-pill tone-accent" title="附带手抄私房菜谱卡">📖 菜谱</span>}
              {m.gift && <span title="附带伴手礼">🎁{incoming && !m.claimedAt && '待收'}</span>}
              <span className={'cw-pill ' + (m.readAt ? 'tone-ok' : 'tone-accent')}>{status(m, data.online.includes(m.toPeerId))}</span>
            </span>
          </button>
          {open && <>
            <small>{m.replyTo && '回信 · '}{papers[m.paper]}信纸 · {seals[m.seal]}</small>
            <div className="cw-nb-letter">{m.body}</div>
            <MailRecipeCard ctx={ctx} refresh={refresh} mail={m} />
            <GiftCard {...props} mail={m} petName={data.identity.displayName}
              onQuickReply={canReply ? openReply : undefined} />
            {incoming && <NoticeButton ctx={ctx} kind="mail" id={m.id} petName={data.identity.displayName} disabled={busy} />}
            <div className="cw-nb-between">
              {canReply &&
                <button type="button" className="cw-btn is-sm" onClick={() => openReply(m)}>回一张纸条</button>}
              <button type="button" className="cw-link-btn" disabled={busy} onClick={() => run(async () => {
                if (!await confirmAction(ctx, '删除本机记录？', m.gift && incoming && !m.tastedAt
                  ? '这份伴手礼也会从「邻居捎来的」移除。' : '只删除本机的这封信，无法撤回。')) return;
                await ctx.invoke('neighborhood_mail_delete', [{ mailId: m.id }]);
                await refresh();
                setExpanded('');
              })}>删除本机记录</button>
            </div>
          </>}
        </article>;
      })}
      {totalPages > 1 && <div className="cw-nb-between">
        <small>第 {safePage + 1} / {totalPages} 页 · 共 {mails.length} 封</small>
        <div className="cw-chips">
          <button type="button" className="cw-btn is-sm" disabled={safePage <= 0} onClick={() => setPage(p => Math.max(0, p - 1))}>上一页</button>
          <button type="button" className="cw-btn is-sm" disabled={safePage >= totalPages - 1} onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}>下一页</button>
        </div>
      </div>}
    </>}
  </div>;
}
