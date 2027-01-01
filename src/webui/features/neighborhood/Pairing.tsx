import { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, SlidersHorizontal, Users } from 'lucide-react';
import type { Invitation, NeighborBinding, NeighborPermissions, NeighborhoodStatus, SharedFridgeTransfer } from '../../../neighborhood/shared-types';
import { Avatar, confirmAction, CopyText, useAction, useSeconds, type NeighborhoodProps } from './shared';

interface PairingProps extends NeighborhoodProps {
  invitation?: Invitation;
  setInvitation(value: Invitation): void;
  enter(roomId: string): void;
}

export function parseInvitation(text: string): Invitation {
  let card;
  try {
    card = JSON.parse(text.trim());
  } catch {
    throw new Error('邀请卡不是有效的 JSON，请完整复制后再试。');
  }
  if (typeof card?.inviteId !== 'string' || typeof card.token !== 'string' || !/^[\w-]{43}$/.test(card.token)
    || typeof card.code !== 'string' || !/^\d{6}$/.test(card.code) || !Number.isSafeInteger(card.expiresAt)
    || card.inviter?.version !== 1 || typeof card.inviter.peerId !== 'string' || typeof card.inviter.bootId !== 'string'
    || typeof card.inviter.displayName !== 'string') throw new Error('邀请卡格式不完整，请检查是否为配对邀请。');
  if (card.expiresAt <= Date.now()) throw new Error('邀请卡已过期，请让对方重新发起邀请。');
  return card;
}

function InvitationCard({ card }: { card: Invitation }) {
  const seconds = useSeconds(card.expiresAt);
  const json = JSON.stringify(card);
  return <>
    <div className="cw-nb-between">
      <div><small>核对码</small><strong className="cw-nb-code">{card.code}</strong></div>
      <span className="cw-pill tone-warn">{seconds} 秒后过期</span>
    </div>
    <textarea className="cw-input" aria-label="一次性邀请卡 JSON" rows={3} value={json} readOnly onFocus={e => e.target.select()} />
    <div className="cw-chips"><CopyText text={json} label="复制邀请卡" /></div>
  </>;
}

function Wizard({ ctx, invitation, setInvitation, refresh, data }: PairingProps) {
  const [raw, setRaw] = useState('');
  const create = useAction();
  const accept = useAction();
  return <div className="cw-nb-grid">
    <section className="cw-card cw-stack-sm">
      <h3 className="cw-card-title"><ArrowUpRight size={17} />01 · 发起邀请</h3>
      <small>在一台实例生成一次性邀请卡，有效期 2 分钟。仅交给要配对的实例，切勿贴进聊天。</small>
      {invitation ? <InvitationCard key={invitation.inviteId} card={invitation} /> :
        <button type="button" className="cw-btn is-primary" disabled={create.busy || data.conflict}
          onClick={() => create.run(async () => setInvitation(await ctx.invoke('neighborhood_invite_create')))}>
          生成一次性邀请卡
        </button>}
      {create.problem}
    </section>
    <section className="cw-card cw-stack-sm">
      <h3 className="cw-card-title"><ArrowDownLeft size={17} />02 · 接受邀请</h3>
      <small>在另一台实例粘贴邀请卡，然后在两端核对昵称，分别输入相同的 6 位核对码。</small>
      <textarea className="cw-input" rows={3} aria-label="粘贴邀请卡" placeholder="粘贴另一实例的邀请卡 JSON"
        autoComplete="off" spellCheck={false} value={raw} onChange={e => setRaw(e.target.value)} />
      <button type="button" className="cw-btn" disabled={data.conflict || !raw.trim() || accept.busy}
        onClick={() => accept.run(async () => {
          await ctx.invoke('neighborhood_invite_accept', [{ invitation: parseInvitation(raw) }]);
          setRaw('');
          await refresh();
        })}>接受邀请</button>
      {accept.problem}
    </section>
  </div>;
}

function Pending({ ctx, item, refresh, data }: NeighborhoodProps & { item: NeighborhoodStatus['pending'][number] }) {
  const [code, setCode] = useState('');
  const { busy, problem, run } = useAction();
  return <div>
    <form className="cw-nb-between" onSubmit={e => {
      e.preventDefault();
      if (code.length !== 6 || item.confirmed || data.conflict) return;
      void run(async () => {
        await ctx.invoke('neighborhood_binding_confirm', [{ inviteId: item.inviteId, code }]);
        await refresh();
      });
    }}>
      <div className="cw-chips">
        <Avatar pet={item.peer} /><strong>{item.peer.displayName}</strong><small>{item.peer.peerId.slice(0, 8)}</small>
        <span className="cw-pill tone-warn">{item.confirmed ? '已确认，等待对方' : '等待本机确认'}</span>
      </div>
      {!item.confirmed && <div className="cw-chips">
        <input className="cw-input cw-nb-digits" inputMode="numeric" maxLength={6} placeholder="6 位核对码"
          aria-label={item.peer.displayName + '的核对码'} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
        <button className="cw-btn is-primary is-sm" disabled={busy || data.conflict || code.length !== 6}>确认绑定</button>
      </div>}
    </form>
    {problem}
  </div>;
}

const switches = [
  ['visit', '允许串门做客'], ['coVisit', '允许同屋互见与客客轻互动'],
  ['shareSprite', '允许分享自定义贴纸'],
  ['groupPhoto', '允许同框拍立得合影'],
  ['mail', '允许收发信件'], ['gift', '允许互赠伴手礼'],
  ['sharedFridge', '开放共享冰箱与暖心捎饭'],
  ['sharedActivities', '允许共同聚餐与漫游'],
  ['lounge', '允许加入客厅'], ['wake', '允许响应主人唤醒'],
  ['autoReply', '允许自动接话'], ['muted', '静音免打扰'],
] as const;

export function PermissionFields({ value, save, busy, peerId, selfName, peerName }: {
  value: NeighborPermissions;
  save(patch: Partial<NeighborPermissions>): void;
  busy: boolean;
  peerId: string;
  selfName?: string;
  peerName?: string;
}) {
  const actor = selfName ? `「${selfName}」` : '本机桌宠';
  const target = peerName ? `「${peerName}」` : '这位邻居';
  return <fieldset disabled={busy} className="cw-nb-permissions cw-stack-sm">
    {switches.map(([key, label]) => <label key={key} className="cw-nb-between">
      <span>
        {label}
        {key === 'coVisit' && <small>（默认关闭，开启后多人同屋做客时可彼此看见公开昵称与预设形象并互递热茶/挥手，不泄露真实编号与私人贴纸）</small>}
        {key === 'sharedFridge' && <small>（默认关闭，开启后可互领共享格食材与捎饭）</small>}
      </span>
      <input type="checkbox" className="cw-switch" role="switch" checked={value[key] ?? (key === 'groupPhoto')}
        onChange={e => save({ [key]: e.target.checked })} />
    </label>)}
    <strong>公开发布模式（本机出口审核）</strong>
    <div className="cw-chips">
      {(['trusted_auto', 'manual_confirm'] as const).map(mode => <label className="cw-chip" key={mode}>
        <input type="radio" name={'publish-' + peerId} checked={value.publishMode === mode}
          onChange={() => save({ publishMode: mode })} />
        {mode === 'trusted_auto' ? '受信邻里自动发布' : '人工确认后发布'}
      </label>)}
    </div>
    <small>仅控制{actor}在包含{target}的客厅发言时是否先在本机出草稿等你批准；想审核{target}的发言，请在{target}那边对应开启。</small>
  </fieldset>;
}

export function removalWarning(peerId: string, transfers: SharedFridgeTransfer[]) {
  const open = transfers.filter(t => !t.review && (t.ownerPeerId === peerId || t.takerPeerId === peerId)
    && (t.status === 'reserved' || t.status === 'committed'));
  const items = open.map(t => (t.ingredientName ?? t.ingredientId) + ' × ' + t.quantity).join('、');
  const warning = open.length ? '共享冰箱还有 ' + open.length + ' 笔未结清交易（' + items
    + '）。建议等双方在线完成入库确认后再解绑。继续解绑将保留只读悬账，已提交的份数不会自动返还。\n' : '';
  return warning + '将移除本机的配对密钥和相关客厅权限。再次相遇需要重新配对。';
}

function Neighbor({ ctx, data, peer, refresh, enter }: PairingProps & { peer: NeighborBinding }) {
  const { peerId, displayName } = peer;
  const [value, setValue] = useState<NeighborPermissions>();
  const { run, busy, problem } = useAction();
  const latest = data.permissions?.[peerId];
  useEffect(() => {
    if (latest) setValue(current => current && latest);
  }, [latest]);
  const online = data.online.includes(peerId);
  const disabled = busy || data.conflict;
  const save = (permissions: Partial<NeighborPermissions>) => run(async () => {
    if (permissions.lounge === false && !await confirmAction(ctx, '关闭客厅权限？', '与这位邻居相关的客厅成员关系也会解除。')) return;
    setValue(await ctx.invoke('neighborhood_permissions_save', [{ peerId, permissions }]));
    await refresh();
  });
  return <section className="cw-card cw-stack">
    <div className="cw-nb-between">
      <div className="cw-chips">
        <Avatar pet={peer} />
        <div><strong>{displayName}</strong><small>配对于 {new Date(peer.pairedAt).toLocaleString('zh-CN')}</small></div>
        <span className={'cw-pill' + (online ? ' tone-ok' : '')}>{online ? '在线' : '离线'}</span>
      </div>
      <div className="cw-chips">
        <button type="button" className="cw-btn is-sm is-primary" disabled={disabled || data.paused || (value ?? latest)?.lounge === false}
          title="新建客厅并直接邀请在线邻居（离线时可复制邀请）" onClick={() => run(async () => {
            const room = await ctx.invoke('neighborhood_room_create', [{ peerIds: [peerId], autoInvite: true }]);
            await refresh();
            enter(room.roomId);
          })}>邀进客厅</button>
        <button type="button" className="cw-btn is-sm" aria-expanded={!!value} disabled={busy}
          onClick={() => run(async () => setValue(value ? undefined : await ctx.invoke('neighborhood_permissions_get', [{ peerId }])))}>
          <SlidersHorizontal size={14} />{value ? '收起权限设置' : '展开权限设置'}
        </button>
        <button type="button" className="cw-btn is-danger is-sm" disabled={disabled} onClick={() => run(async () => {
          const fridge = await ctx.invoke('neighborhood_fridge_state');
          if (!await confirmAction(ctx, '解除与「' + displayName + '」的绑定？', removalWarning(peerId, fridge.transfers))) return;
          await ctx.invoke('neighborhood_binding_remove', [{ peerId }]);
          await refresh();
        })}>解除绑定</button>
      </div>
    </div>
    {value && <PermissionFields peerId={peerId} selfName={data.identity.displayName} peerName={displayName}
      value={value} busy={disabled} save={save} />}
    {problem}
  </section>;
}

function Profile({ data, ctx, refresh }: NeighborhoodProps) {
  const { identity, ownerName } = data;
  const [name, setName] = useState<string>();
  const [owner, setOwner] = useState<string>();
  const [saved, setSaved] = useState(false);
  const { run, busy, problem } = useAction();
  const dirty = name !== undefined || owner !== undefined;
  return <form className="cw-card cw-nb-strip cw-stack-sm" onSubmit={event => {
    event.preventDefault();
    if (!dirty || data.conflict) return;
    void run(async () => {
      await ctx.invoke('neighborhood_profile_save', [{
        ...(name === undefined ? {} : { displayName: name.trim() }),
        ...(owner === undefined ? {} : { ownerName: owner.trim() }),
      }]);
      await refresh();
      setName(undefined);
      setOwner(undefined);
      setSaved(true);
    });
  }}>
    <div className="cw-chips">
      <Avatar pet={identity} />
      <div><strong>本机名片 · {identity.displayName}</strong> <code>{identity.peerId.slice(0, 8)}</code>
        <small>两端需使用同一个本地共享目录。在配置中心留空即可使用当前用户的默认目录。</small>
      </div>
    </div>
    <div className="cw-nb-grid">
      <label className="cw-stack-sm">对外昵称
        <input className="cw-input" value={name ?? identity.displayName} disabled={busy}
          placeholder="角色默认名" onChange={event => setName(event.target.value)} />
        <small>最多 32 字，留空恢复角色默认名。保存后同步给邻居。</small>
      </label>
      <label className="cw-stack-sm">主人称呼
        <input className="cw-input" value={owner ?? ownerName} disabled={busy}
          placeholder="主人" onChange={event => setOwner(event.target.value)} />
        <small>最多 24 字，留空使用「主人」。用于本机发送的客厅消息署名。</small>
      </label>
    </div>
    <div className="cw-chips">
      <button className="cw-btn is-primary is-sm" disabled={busy || data.conflict || !dirty}>保存名片</button>
      {saved && !dirty && <small role="status">名片已保存</small>}
    </div>
    {problem}
  </form>;
}

export function Pairing(props: PairingProps) {
  const { pending, bindings } = props.data;
  return <>
    <Profile {...props} />
    <Wizard {...props} />
    {!!pending.length && <section className="cw-card cw-stack-sm">
      <h3 className="cw-card-title">待确认配对</h3>
      {pending.map(item => <Pending key={item.inviteId} {...props} item={item} />)}
    </section>}
    <h3 className="cw-card-title"><Users size={16} />已绑定邻居 · {bindings.length}</h3>
    {bindings.map(peer => <Neighbor key={peer.channelId} {...props} peer={peer} />)}
    {!bindings.length && <div className="cw-empty">两端确认绑定后，新邻居会出现在这里。</div>}
  </>;
}
