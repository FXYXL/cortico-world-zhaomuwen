import { useMemo, useState } from 'react';
import {
  ArrowUpRight, Bell, Check, ChevronDown, Compass, ExternalLink, Footprints, Handshake, Home, Pencil, Plus, Send, Sparkles, X,
} from 'lucide-react';
import {
  OUTING_ACTIONS, nextOutingSpots, type SharedOutingActionKind, type SharedOutingSession,
} from '../../../neighborhood/shared-types';
import type { OutingPlace } from '../../api/types';
import { useActivityChat } from './ActivityChat';
import { outingLabels, outingTimeline } from './outingLabels';
import { Avatar, confirmAction, useAction, type NeighborhoodProps } from './shared';

const statusLabels = { invited: '待入队', joined: '已入队', declined: '已婉拒', left: '已离队' };
const keepsakeEmojis = ['✨', '🐚', '🌸', '🍵', '📷', '🎀', '🧸', '🌟'];
const CUSTOM_OUTING_ACTION_KEY = 'cw.nb.outing.customActions';

function loadCustomOutingActions(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CUSTOM_OUTING_ACTION_KEY) || '[]');
    return Array.isArray(raw) ? [...new Set(raw.filter((s): s is string => typeof s === 'string' && !!s.trim()))].slice(0, 20) : [];
  } catch {
    return [];
  }
}

function saveCustomOutingActions(items: string[]) {
  try { localStorage.setItem(CUSTOM_OUTING_ACTION_KEY, JSON.stringify(items.slice(0, 20))); } catch {
    // 存储受限时保留内存状态
  }
}

export interface SharedOutingProps extends NeighborhoodProps {
  /** 嵌入原版城中漫游时传入，无活动时彻底零占位，并可读取本机地点预设拾物。 */
  embeddedInOuting?: boolean;
  localPlaces?: OutingPlace[];
  goToOuting?: () => void;
  goToNeighborhood?: () => void;
}

type Controls = SharedOutingProps & { disabled: boolean; act: (work: () => Promise<unknown>) => Promise<void> };

function Team(props: Controls & { team: SharedOutingSession }) {
  const { team, data, ctx, act, disabled, localPlaces, goToNeighborhood } = props;
  const { activityId, place, participants, visited, stage, keepsakes, votes } = team;
  const ownerJoined = team.ownerJoined === true;
  const { interact, chat, stickChat } = useActivityChat(props, 'outing', activityId, ownerJoined);
  const leader = team.leaderId === data.identity.peerId;
  const me = data.identity.peerId;
  const ready = participants.some(p => p.peerId !== team.leaderId && p.status === 'joined');
  const joinedPeers = participants.filter(p => p.status === 'joined');
  const change = { activityId, expectedRevision: team.revision };
  const current = visited.at(-1);
  const choices = nextOutingSpots(team);
  const timeline = outingTimeline(team);

  const [joining, setJoining] = useState(false);
  const [joinNote, setJoinNote] = useState('');
  const [pulseTip, setPulseTip] = useState('');
  const [chosenSpot, setChosenSpot] = useState('');
  const [invitingMore, setInvitingMore] = useState(false);
  const [morePeers, setMorePeers] = useState<string[]>([]);
  const [moment, setMoment] = useState('');
  const [memberMoment, setMemberMoment] = useState('');
  const [momentSpot, setMomentSpot] = useState('');
  const [gift, setGift] = useState('');
  const [giftEmoji, setGiftEmoji] = useState('✨');
  const [giftStory, setGiftStory] = useState('');
  const [lastPresetStory, setLastPresetStory] = useState('');

  const [basketOpen, setBasketOpen] = useState(false);
  const [selectedAction, setSelectedAction] = useState<{ kind: SharedOutingActionKind; customLabel?: string } | null>(null);
  const [targetId, setTargetId] = useState<string>('all');
  const [actionNote, setActionNote] = useState('');
  const [customDraft, setCustomDraft] = useState('');
  const [customActions, setCustomActions] = useState<string[]>(loadCustomOutingActions);
  const [editingAction, setEditingAction] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const spotName = chosenSpot && choices.some(c => c.name === chosenSpot) ? chosenSpot : choices[0]?.name || '';
  const invitablePeers = (data.dining?.sharedPeers ?? []).filter(
    p => !participants.some(m => m.peerId === p.peerId && (m.status === 'joined' || m.status === 'invited')),
  );
  const targetLeft = targetId !== 'all' && !joinedPeers.some(p => p.peerId === targetId);
  const resolvedTarget = targetId === 'all'
    ? { id: 'all', name: '大家' }
    : joinedPeers.find(p => p.peerId === targetId)
      ? { id: targetId, name: joinedPeers.find(p => p.peerId === targetId)!.displayName }
      : null;

  const keepsakeSuggestions = useMemo(() => {
    const out: Array<{ name: string; emoji?: string; story?: string }> = [];
    const seen = new Set<string>();
    for (const k of place.keepsakeHints ?? []) {
      if (!seen.has(k.name)) {
        seen.add(k.name);
        out.push(k);
      }
    }
    const matchedLocal = localPlaces?.find(p => p.id === place.placeId || p.name === place.name);
    for (const k of matchedLocal?.keepsakes ?? []) {
      if (!seen.has(k.name)) {
        seen.add(k.name);
        out.push({ name: k.name, emoji: k.emoji, story: k.story });
      }
    }
    return out.slice(0, 8);
  }, [place, localPlaces]);

  const presetActions = OUTING_ACTIONS.filter(a => a !== 'vote_spot' && a !== 'custom');

  function commitEditCustom() {
    if (!editingAction) return;
    const nextLabel = editDraft.trim().slice(0, 40);
    if (!nextLabel || nextLabel === editingAction) {
      setEditingAction(null);
      return;
    }
    if (!customActions.includes(nextLabel)) {
      const updated = customActions.map(item => (item === editingAction ? nextLabel : item));
      setCustomActions(updated);
      saveCustomOutingActions(updated);
      if (selectedAction?.customLabel === editingAction) {
        setSelectedAction({ kind: 'custom', customLabel: nextLabel });
      }
    }
    setEditingAction(null);
  }

  function addCustomAction(e: React.FormEvent) {
    e.preventDefault();
    const label = customDraft.trim().slice(0, 40);
    if (!label) return;
    if (!customActions.includes(label)) {
      const updated = [...customActions, label];
      setCustomActions(updated);
      saveCustomOutingActions(updated);
    }
    setSelectedAction({ kind: 'custom', customLabel: label });
    setCustomDraft('');
  }

  function dispatchOutingAction(kind: SharedOutingActionKind, customLabel?: string) {
    if (!resolvedTarget) return;
    const note = actionNote.trim() || undefined;
    const cleanCustom = kind === 'custom' ? customLabel?.trim().slice(0, 40) : undefined;
    if (kind === 'custom' && !cleanCustom) return;
    // 主人动作已由后端 announceOwner 统一同步到活动客厅并附带精确点名，前端不再重复调 neighborhood_send。
    void act(async () => {
      await ctx.invoke('neighborhood_outing_action', [{
        ...change,
        action: kind,
        actorRole: 'owner',
        targetPeerId: resolvedTarget.id,
        targetName: resolvedTarget.name,
        ...(cleanCustom ? { customLabel: cleanCustom } : {}),
        ...(note ? { note } : {}),
      }]);
      setActionNote('');
      setSelectedAction(null);
      stickChat();
    });
  }

  return <section className="cw-card cw-stack cw-outing-paper">
    {/* 标题行：复用原版 Together 和纸卡头 */}
    <div className="cw-outing-row">
      <div>
        <strong className="cw-outing-title">
          <Compass size={18} style={{ verticalAlign: -3, marginRight: 5 }} />
          多宠同游实况 · {place.name}
        </strong>
        <div>
          <small>{team.title} · 已走 {visited.length}/{place.spots.length} 站 · {current?.spotName || '等候入队'}</small>
        </div>
      </div>
      <div className="cw-chips">
        <span className="cw-pill tone-accent">{visited.length} / {place.spots.length} 站</span>
        {leader && invitablePeers.length > 0 && <button type="button" className="cw-chip" aria-expanded={invitingMore} disabled={disabled}
          onClick={() => setInvitingMore(v => !v)}>
          <Plus size={13} />邀更多伙伴
        </button>}
        {goToNeighborhood && <button type="button" className="cw-btn is-sm is-ghost" onClick={goToNeighborhood}>
          <ExternalLink size={13} />邻里工作台
        </button>}
      </div>
    </div>

    {/* 队员在场状态 */}
    <div className="cw-chips">
      {participants.map(p => <span key={p.peerId} className={'cw-pill ' + (p.status === 'joined' ? 'tone-ok' : 'tone-info')}>
        <Avatar pet={p} />{p.displayName} · {p.peerId === team.leaderId ? '队长' : statusLabels[p.status]}
      </span>)}
      <span className={'cw-pill ' + (ownerJoined ? 'tone-accent' : 'tone-info')}>
        {ownerJoined ? '你 · 同行中' : '她们正结伴逛着'}
      </span>
    </div>

    {invitingMore && leader && invitablePeers.length > 0 && <div className="cw-nb-subtle-box cw-chips">
      <small>补邀或召回伙伴：</small>
      {invitablePeers.map(p => {
        const checked = morePeers.includes(p.peerId);
        return <button key={p.peerId} type="button" className="cw-chip" aria-pressed={checked}
          onClick={() => setMorePeers(checked ? morePeers.filter(id => id !== p.peerId) : [...morePeers, p.peerId])}>
          <Avatar pet={p} />{checked ? '✓ ' : '＋ '}{p.displayName}
        </button>;
      })}
      <button type="button" className="cw-btn is-sm is-primary" disabled={disabled || !morePeers.length}
        onClick={() => void act(async () => {
          await ctx.invoke('neighborhood_outing_invite_more', [{ activityId, peerIds: morePeers }]);
          setMorePeers([]);
          setInvitingMore(false);
        })}>发出补邀</button>
    </div>}

    {/* 此刻站点速览 & 沿途路线时间线（对齐原版 .cw-outing-station & .cw-outing-timeline） */}
    {current && <div className="cw-outing-station cw-stack-sm">
      <strong>此刻站点 · {current.spotName}</strong>
      {current.moment && <span>{current.moment}</span>}
    </div>}

    {visited.length > 0 && <ol className="cw-outing-timeline">
      {visited.map(step => (
        <li key={step.spotName}>
          <strong>{new Date(step.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} · {step.spotName}</strong>
          {step.moment && <span className="cw-outing-note"> · {step.moment}</span>}
          {step.notes?.map((n, i) => (
            <div key={n.peerId + '-' + i} style={{ fontSize: 12.5, paddingLeft: 10, color: 'var(--cw-ink-2)' }}>
              {n.displayName} 补记：{n.text}
            </div>
          ))}
        </li>
      ))}
    </ol>}

    {ownerJoined && stage === 'exploring' && visited.length > 0 && (
      <form className="cw-chips cw-nb-subtle-box" onSubmit={e => {
        e.preventDefault();
        const text = memberMoment.trim();
        if (!text) return;
        const spot = momentSpot && visited.some(v => v.spotName === momentSpot) ? momentSpot : current?.spotName;
        void act(async () => {
          await ctx.invoke('neighborhood_outing_add_moment', [{ activityId, ...(spot ? { spotName: spot } : {}), text }]);
          setMemberMoment('');
        });
      }}>
        {visited.length > 1 && (
          <select className="cw-input" style={{ width: 'auto' }} aria-label="补记站点" value={momentSpot || current?.spotName || ''}
            onChange={e => setMomentSpot(e.target.value)}>
            {visited.map(v => <option key={v.spotName} value={v.spotName}>{v.spotName}</option>)}
          </select>
        )}
        <input
          className="cw-input cw-outing-fill"
          maxLength={200}
          value={memberMoment}
          disabled={disabled}
          aria-label="记录这一刻"
          placeholder={`记录此刻在「${momentSpot || current?.spotName || ''}」的所见所感（全员可写）…`}
          onChange={e => setMemberMoment(e.target.value)}
        />
        <button type="submit" className="cw-btn is-sm" disabled={disabled || !memberMoment.trim()}>✎ 记下这一刻</button>
      </form>
    )}

    {keepsakes.length > 0 && <div className="cw-chips">
      <small>共同拾物（返程自动入拾物架）：</small>
      {keepsakes.map((k, i) => (
        <span key={k.name + i} className="cw-pill tone-warn cw-outing-gift" title={k.story || ''}>
          {k.emoji ? `${k.emoji} ` : '✨ '}{k.name}
        </span>
      ))}
    </div>}

    {/* 未同行模式：彻底对齐单宠 Solo，收起所有互动/投票/发言控件，只留轻唤推进、中途加入同行与通知返程 */}
    {!ownerJoined ? (
      <div className="cw-stack-sm">
        {chat}
        <div className="cw-chips cw-outing-rule">
          {stage === 'exploring' && (
            <button type="button" className="cw-btn" disabled={disabled} onClick={() => void act(async () => {
              await ctx.invoke('neighborhood_outing_pulse', [{ activityId }]);
              setPulseTip('已轻轻唤她们继续往下一处逛逛啦～');
            })}>
              <Sparkles size={14} />轻轻唤她们继续逛
            </button>
          )}
          <button type="button" className="cw-btn is-primary" disabled={disabled} aria-expanded={joining}
            onClick={() => setJoining(v => !v)}>
            <Handshake size={14} />中途加入同行
          </button>
          {stage === 'exploring' && (
            <button type="button" className="cw-btn is-sm is-ghost" disabled={disabled} onClick={() => void act(async () => {
              await ctx.invoke('neighborhood_outing_ask_finish', [{ activityId }]);
              setPulseTip('已温和提醒她们准备返程写手账啦～');
            })}>
              <Bell size={13} />通知她们返程收尾
            </button>
          )}
        </div>
        {pulseTip && <small role="status">{pulseTip}</small>}
        {joining && (
          <form className="cw-stack-sm cw-outing-station" onSubmit={e => {
            e.preventDefault();
            void act(async () => {
              await ctx.invoke('neighborhood_outing_owner_join', [{ activityId, ...(joinNote.trim() ? { text: joinNote.trim() } : {}) }]);
              setJoinNote('');
              setJoining(false);
            });
          }}>
            <label className="cw-stack-sm">汇合开场白（选填）
              <input className="cw-input" maxLength={240} value={joinNote} disabled={disabled}
                placeholder="我也忙完啦，这就赶过来找你们一起逛！" onChange={e => setJoinNote(e.target.value)} />
            </label>
            <div className="cw-chips">
              <button type="submit" className="cw-btn is-primary is-sm" disabled={disabled}>去找她们汇合</button>
              <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setJoining(false)}>取消</button>
            </div>
          </form>
        )}
      </div>
    ) : stage === 'exploring' ? (
      <div className="cw-stack">
        {/* 紧凑下一站投票与队长探索区（消除原左右分栏造成的右半屏大块空白） */}
        <div className="cw-stack-sm cw-nb-subtle-box">
          {choices.length > 0 ? <>
            <div className="cw-nb-between">
              <strong style={{ fontSize: 13 }}>下一站投票与探索</strong>
              {!leader && <small>等待队长 {team.leaderName} 切到下一站，可先投票～</small>}
            </div>
            <div className="cw-chips" role="group" aria-label="下一站投票">
              {choices.map(({ name, count }) => (
                <button key={name} type="button" className="cw-chip" disabled={disabled}
                  aria-pressed={votes.some(v => v.peerId === me && v.targetSpot === name)}
                  onClick={() => void act(async () => {
                    await ctx.invoke('neighborhood_outing_action', [{ ...change, action: 'vote_spot', targetSpot: name, actorRole: 'owner' }]);
                    stickChat();
                  })}>
                  {name} · {count} 票
                </button>
              ))}
            </div>
            {leader && <div className="cw-stack-sm" style={{ paddingTop: 4 }}>
              <div className="cw-chips">
                <select className="cw-input" style={{ width: 'auto' }} aria-label="队长选择下一站" value={spotName} onChange={e => setChosenSpot(e.target.value)}>
                  {choices.map(c => <option key={c.name} value={c.name}>{c.name}（{c.count} 票）</option>)}
                </select>
                <input className="cw-input cw-outing-fill" aria-label="共同瞬间" maxLength={200} placeholder="记下眼前这一刻（留空自动生成）"
                  value={moment} onChange={e => setMoment(e.target.value)} />
                <button type="button" className="cw-btn is-primary is-sm" disabled={disabled || !spotName}
                  onClick={() => {
                    const keepsakeName = gift.trim() || undefined;
                    const keepsakeEmoji = keepsakeName ? giftEmoji : undefined;
                    const keepsakeStory = keepsakeName ? (giftStory.trim() || undefined) : undefined;
                    setGift('');
                    setGiftStory('');
                    setMoment('');
                    void interact(() => ctx.invoke('neighborhood_outing_advance', [{
                      ...change, spotName,
                      moment: moment.trim() || undefined,
                      ...(keepsakeName ? { keepsakeName, keepsakeEmoji, keepsakeStory } : {}),
                    }]), '刚走到「' + spotName + '」，大家来看看这边~');
                  }}>
                  <Footprints size={14} /> 逛下一处 · {spotName}
                </button>
              </div>
              <div className="cw-chips">
                <input className="cw-input" style={{ maxWidth: 220 }} maxLength={24} aria-label="共同拾物" placeholder="顺手捡件共同拾物（选填）"
                  value={gift} onChange={e => setGift(e.target.value)} />
                {keepsakeSuggestions.map(k => (
                  <button key={k.name} type="button" className="cw-chip" aria-pressed={gift === k.name}
                    onClick={() => {
                      setGift(k.name);
                      setGiftEmoji(k.emoji || '✨');
                      const nextStory = (k.story || '').slice(0, 200);
                      if (!giftStory || giftStory === lastPresetStory) {
                        setGiftStory(nextStory);
                      }
                      setLastPresetStory(nextStory);
                    }}>
                    {k.emoji ? `${k.emoji} ` : ''}{k.name}
                  </button>
                ))}
              </div>
              {gift.trim() && <div className="cw-chips">
                {keepsakeEmojis.map(em => (
                  <button key={em} type="button" className="cw-chip" aria-pressed={giftEmoji === em}
                    onClick={() => setGiftEmoji(em)}>{em}</button>
                ))}
                <input className="cw-input cw-outing-fill" maxLength={200} aria-label="拾物小故事" placeholder="一句关于这件拾物的小故事（选填）"
                  value={giftStory} onChange={e => setGiftStory(e.target.value)} />
              </div>}
            </div>}
          </> : <small>这个地点的角落都已经逛完啦，准备返程收好手账吧～</small>}
        </div>

        {/* 指定对象互动动作篮 + 多宠同游现场对话 */}
        <div className="cw-stack-sm cw-nb-subtle-box">
          <div className="cw-chips" role="group" aria-label="同游互动对象">
            <small>互动对象：</small>
            <button type="button" className="cw-chip" aria-pressed={resolvedTarget?.id === 'all'} onClick={() => setTargetId('all')}>
              大家
            </button>
            {joinedPeers.map(p => (
              <button key={p.peerId} type="button" className="cw-chip" aria-pressed={resolvedTarget?.id === p.peerId}
                onClick={() => setTargetId(p.peerId)}>
                <Avatar pet={p} />{p.displayName}
              </button>
            ))}
          </div>
          {targetLeft && <small className="cw-pill tone-warn" role="status">之前选定的互动伙伴已离队，请重新选择互动对象。</small>}
          <div className="cw-chips">
            <button type="button" className="cw-chip" aria-expanded={basketOpen} onClick={() => setBasketOpen(v => !v)}>
              动作篮<ChevronDown size={14} />
            </button>
            {presetActions.map(action => (
              <button key={action} type="button" className="cw-chip"
                aria-pressed={selectedAction?.kind === action}
                disabled={disabled}
                onClick={() => setSelectedAction(prev => (prev?.kind === action ? null : { kind: action }))}>
                {outingLabels[action]}
              </button>
            ))}
            {selectedAction && (
              <button type="button" className="cw-chip is-active" onClick={() => setSelectedAction(null)}>
                已选：{selectedAction.kind === 'custom' ? selectedAction.customLabel : outingLabels[selectedAction.kind]}<X size={12} />
              </button>
            )}
          </div>

          {basketOpen && <div className="cw-outing-basket cw-stack-sm">
            <div className="cw-chips">
              {customActions.length === 0 && <small>还没有常用自定义动作，在下面写一个保存吧～</small>}
              {customActions.map(item => <span key={item} className="cw-outing-custom">
                {editingAction === item ? <>
                  <input className="cw-input" style={{ width: 140, padding: '2px 8px' }} maxLength={40} value={editDraft}
                    autoFocus aria-label="编辑自定义同游动作" onChange={e => setEditDraft(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') { e.preventDefault(); commitEditCustom(); }
                      if (e.key === 'Escape') setEditingAction(null);
                    }} />
                  <button type="button" className="cw-btn is-sm is-ghost" aria-label="保存动作修改" onClick={commitEditCustom}>
                    <Check size={13} />
                  </button>
                </> : <>
                  <button type="button" className="cw-chip"
                    aria-pressed={selectedAction?.kind === 'custom' && selectedAction.customLabel === item}
                    onClick={() => setSelectedAction({ kind: 'custom', customLabel: item })}>
                    ✨ {item}
                  </button>
                  <button type="button" className="cw-btn is-sm is-ghost" aria-label={'编辑动作' + item}
                    onClick={() => { setEditingAction(item); setEditDraft(item); }}><Pencil size={12} /></button>
                  <button type="button" className="cw-btn is-sm is-ghost" aria-label={'删除动作' + item}
                    onClick={() => {
                      const updated = customActions.filter(s => s !== item);
                      setCustomActions(updated);
                      saveCustomOutingActions(updated);
                      if (selectedAction?.customLabel === item) setSelectedAction(null);
                    }}><X size={13} /></button>
                </>}
              </span>)}
            </div>
            <form className="cw-chips" onSubmit={addCustomAction}>
              <input className="cw-input cw-outing-fill" maxLength={40} value={customDraft}
                aria-label="新增自定义同游动作" placeholder="写个常用动作（如：牵住她的手、递杯热饮）…"
                onChange={e => setCustomDraft(e.target.value)} />
              <button type="submit" className="cw-btn is-sm" disabled={!customDraft.trim()}>保存并选中</button>
            </form>
          </div>}

          <form className="cw-chips" onSubmit={e => {
            e.preventDefault();
            if (selectedAction) dispatchOutingAction(selectedAction.kind, selectedAction.customLabel);
          }}>
            <input
              className="cw-input cw-outing-fill"
              maxLength={200}
              value={actionNote}
              disabled={disabled}
              aria-label="同游互动附言"
              placeholder={selectedAction && resolvedTarget
                ? (resolvedTarget.id === 'all' ? '附一句想说的话（选填）…' : `顺口对${resolvedTarget.name}说一句（选填）…`)
                : `先选定互动对象与动作再发送…`}
              onChange={e => setActionNote(e.target.value)}
            />
            <button type="submit" className="cw-btn is-primary is-sm" disabled={disabled || !selectedAction || !resolvedTarget}>
              <Send size={13} /> {resolvedTarget?.id === 'all' ? '发送互动' : `向${resolvedTarget?.name ?? '伙伴'}互动`}
            </button>
          </form>
        </div>

        {chat}
      </div>
    ) : chat}

    {/* 底部收尾与控制栏 */}
    <div className="cw-outing-row cw-outing-rule">
      <div className="cw-chips">
        {leader && (stage === 'inviting'
          ? (ownerJoined && <button type="button" className="cw-btn is-primary" disabled={disabled || !ready}
              onClick={() => interact(() => ctx.invoke('neighborhood_outing_depart', [change]),
                '出发啦，第一站「' + place.spots[0] + '」，大家想看什么？')}>
              <Compass size={14} /> 宣布出发
            </button>)
          : <button type="button" className="cw-btn is-sm is-ghost" disabled={disabled}
              onClick={() => act(() => ctx.invoke('neighborhood_outing_finish', [change]))}>
              <Home size={14} /> {ownerJoined ? '返程收官（拾物自动入架）' : '直接代她们收好手账'}
            </button>)}
        <button type="button" className="cw-btn is-sm is-ghost" disabled={disabled} onClick={() => act(async () => {
          const ok = leader
            ? await confirmAction(ctx, '解散同游队伍？', '会通知全员结束，这次不会生成手账。')
            : await confirmAction(ctx, '提前离队？', '离队后将不再参与后续站点，返程后仍会按已同行路段生成手账。');
          if (!ok) return;
          await ctx.invoke('neighborhood_outing_leave', [{ activityId }]);
        })}>{leader ? '解散队伍' : '提前离队'}</button>
        {leader && stage === 'inviting' && !ready && <small>至少 1 位邻居入队后即可宣布出发。</small>}
      </div>
    </div>

    <details className="cw-nb-archive">
      <summary>同游实况与互动记录（{timeline.length} 条）</summary>
      <div role="log" aria-label="同游实况时间线" className="cw-stack-sm cw-nb-actions" style={{ marginTop: 8 }}>
        {!timeline.length && <small>出发后的站点、投票和同行动作会记在这里。</small>}
        {timeline.map((row, idx) => <div key={`${row.revision ?? 'r'}-${idx}`}>
          <small>{new Date(row.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</small> {row.text}
        </div>)}
      </div>
    </details>
  </section>;
}

export function SharedOutingSection(props: SharedOutingProps) {
  const { data, ctx, refresh, embeddedInOuting, goToOuting } = props;
  const { busy, run, problem } = useAction();
  if (!data.outing) return null;
  const { active, invites, pending, notice } = data.outing;
  const disabled = busy || data.paused || data.conflict;
  const act = (work: () => Promise<unknown>) => run(async () => {
    try { await work(); } finally { await refresh(); }
  });
  const controls: Controls = { ...props, disabled, act };
  const hasAnything = Boolean(active || pending || invites.length);

  if (embeddedInOuting && !hasAnything) return null;

  return <section aria-label="多宠队长制共同漫游" className="cw-stack-sm">
    {problem}
    {notice && <small role="status">{notice}</small>}
    {invites.map(({ activityId, title, leaderName, place }) => <article key={activityId} className="cw-card cw-outing-paper cw-stack-sm">
      <strong>🧭 {leaderName} 邀你同游 · {title}</strong>
      <span>{place.name} · {place.spots.join(' / ')}</span>
      <div className="cw-chips">
        <button type="button" className="cw-btn is-primary is-sm" disabled={disabled || !!active || !!pending}
          onClick={() => act(() => ctx.invoke('neighborhood_outing_accept', [{ activityId }]))}>入队</button>
        <button type="button" className="cw-btn is-sm" disabled={disabled}
          onClick={() => act(() => ctx.invoke('neighborhood_outing_decline', [{ activityId }]))}>婉拒</button>
      </div>
    </article>)}
    {pending ? <div className="cw-card cw-outing-paper cw-chips">等待 {pending.leaderName} 确认入队（{pending.place.name}）…
      <button type="button" className="cw-btn is-sm" disabled={disabled}
        onClick={() => act(() => ctx.invoke('neighborhood_outing_leave', [{ activityId: pending.activityId }]))}>退出等待</button>
    </div> : active ? <Team key={active.activityId} {...controls} team={active} /> : (
      <article className="cw-card cw-nb-between">
        <div className="cw-stack-sm" style={{ gap: 2 }}>
          <strong>🧭 多宠共同漫游</strong>
          <small>直接去「城中漫游」点开任意地点详情（含自定义与实景收藏），即可勾选邻居一起出发。</small>
        </div>
        {goToOuting && (
          <button type="button" className="cw-btn is-sm is-primary" onClick={goToOuting}>
            去城中漫游挑地点约游 <ArrowUpRight size={13} />
          </button>
        )}
      </article>
    )}
  </section>;
}
