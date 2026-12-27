import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Clock, Mail } from 'lucide-react';
import { LETTER_PAPERS, LETTER_SEALS, type LetterPaperStyle, type LetterSealStyle, type LetterView } from '../../../life/letter-types';
import { toErrorMessage } from '../../api/client';
import type { WebUiPanelContext } from '../../api/types';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { GalleryPickerModal } from '../../components/GalleryPickerModal';
import { PaginationBar } from '../../components/PaginationBar';
import type { ModuleRuntimeProps } from '../../shell/types';
import { confirmAction, useEscapeClose } from '../../utils/hooks';
import { fetchFullGalleryImage, getThumbCache, setThumbCache } from '../../utils/viewCache';

const papers = { cream: '奶油信笺', sakura: '樱花淡粉', starry: '星夜蓝笺', kraft: '复古牛皮纸' };
const seals = { wax_red: '✦', star: '★', heart: '♥', cat: '🐱', whale: '🐳' };
const sealNames = { wax_red: '红蜡', star: '星辰', heart: '爱心', cat: '猫咪', whale: '鲸鱼' };

type Props = Pick<ModuleRuntimeProps, 'ctx' | 'dashboard' | 'refreshDashboard'> & { petName: string };
type Draft = { kind: LetterView['kind']; reply?: LetterView };
type Mailbox = { letters: LetterView[]; tomorrow: string; nowMinute?: string };
type LetterFilter = 'all' | 'from_companion' | 'from_owner' | 'unread';
type CapsuleFilter = 'all' | 'locked' | 'due' | 'opened';

function formatLocalDatetimeInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultCapsuleTime(nowMinute?: string, tomorrow?: string): string {
  if (nowMinute) {
    const parsed = new Date(nowMinute);
    if (Number.isFinite(parsed.getTime())) {
      return formatLocalDatetimeInput(parsed.getTime() + 24 * 60 * 60 * 1000);
    }
  }
  return tomorrow ? `${tomorrow}T09:00` : formatLocalDatetimeInput(Date.now() + 24 * 60 * 60 * 1000);
}

function Seal({ seal }: { seal: LetterSealStyle }) {
  return <span className={`cw-post-seal is-${seal}`} title={sealNames[seal]}>{seals[seal]}</span>;
}

function Photo({ ctx, id, preview }: { ctx: WebUiPanelContext; id: string; preview: (id: string) => void }) {
  const [src, setSrc] = useState(() => getThumbCache(id));
  useEffect(() => {
    if (src) return;
    let live = true;
    void ctx.invoke<{ dataUrl?: string }>('studio_gallery_image', [id, 'thumb']).then(image => {
      if (!live || !image?.dataUrl) return;
      setThumbCache(id, image.dataUrl);
      setSrc(image.dataUrl);
    }).catch(() => {});
    return () => { live = false; };
  }, [ctx, id, src]);
  return <button type="button" className="cw-post-photo" onClick={() => preview(id)} title="查看无损原图">
    {src ? <img src={src} alt="随信照片" /> : '查看原图'}
  </button>;
}

function Compose({ ctx, draft, tomorrow, nowMinute, close, sent }: {
  ctx: WebUiPanelContext; draft: Draft; tomorrow: string; nowMinute?: string; close: () => void; sent: (message: string) => void;
}) {
  const capsule = draft.kind === 'capsule';
  const [title, setTitle] = useState(
    draft.reply
      ? (draft.reply.kind === 'capsule' ? '拆封续信 · ' : '回信 · ') + draft.reply.title.replace(/^(?:回信|拆封续信) · /, '')
      : '',
  );
  const [body, setBody] = useState('');
  const [paper, setPaper] = useState<LetterPaperStyle>(draft.reply?.paper ?? 'cream');
  const [seal, setSeal] = useState<LetterSealStyle>('wax_red');
  const [unlockDate, setDate] = useState(() => defaultCapsuleTime(nowMinute, tomorrow));
  const [unlockHint, setHint] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEscapeClose(!picker, close);

  const minDateTime = nowMinute || formatLocalDatetimeInput(Date.now() + 60_000);
  const applyPresetOffset = (offsetMinutes: number) => {
    const base = nowMinute && Number.isFinite(new Date(nowMinute).getTime()) ? new Date(nowMinute).getTime() : Date.now();
    setDate(formatLocalDatetimeInput(base + offsetMinutes * 60_000));
  };
  const applyTonight = () => {
    const todayPrefix = (nowMinute || formatLocalDatetimeInput(Date.now())).slice(0, 10);
    const candidate = `${todayPrefix}T22:00`;
    if (candidate > minDateTime) setDate(candidate);
    else setDate(`${tomorrow}T22:00`);
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const normalizedUnlock = unlockDate.replace('T', ' ');
      const { delivered } = await ctx.invoke<{ delivered: boolean }>('letter_send', [{
        kind: draft.kind, title, body, paper, seal, photoGalleryIds: photos, notify,
        ...(capsule ? { unlockDate: normalizedUnlock, unlockHint } : { replyToId: draft.reply?.id }),
      }]);
      sent((capsule ? '已封存，等到 ' + normalizedUnlock + ' 再见。' : '信已投进她的信箱。')
        + (notify && !delivered ? '即时通知未送达。' : ''));
    } catch (err) {
      setError(toErrorMessage(err));
      setSaving(false);
    }
  }

  const label = capsule
    ? '封存时光胶囊'
    : draft.reply
      ? (draft.reply.kind === 'capsule' ? '写一封拆封续信' : '写回信')
      : '写一封长信';
  return <>
    <div className="cw-studio-lightbox cw-post-overlay">
      <form role="dialog" aria-modal="true" aria-label={label} onSubmit={submit}
        className={`cw-card cw-stack cw-post-sheet cw-post-paper is-${paper}`}>
        <header className="cw-post-row">
          <strong>{label}</strong>
          <button type="button" className="cw-btn is-sm" onClick={close}>关闭</button>
        </header>
        <input className="cw-input" autoFocus required aria-label="标题" placeholder="给这封信起个名字"
          value={title} onChange={e => setTitle(e.target.value)} />
        <textarea className="cw-input cw-post-writing" required rows={capsule ? 5 : 8} aria-label="长信正文"
          placeholder={capsule ? '写给未来的我们…' : '亲爱的，今天想慢慢告诉你…'}
          value={body} onChange={e => setBody(e.target.value)} />
        {capsule && <div className="cw-stack-sm">
          <label className="cw-stack-sm" style={{ gap: 4 }}>
            <span>拆封时刻（精确到分钟）</span>
            <input className="cw-input" type="datetime-local" required min={minDateTime} value={unlockDate}
              onChange={e => setDate(e.target.value)} />
          </label>
          <div className="cw-chips">
            <button type="button" className="cw-chip" onClick={() => applyPresetOffset(30)}>30 分钟后</button>
            <button type="button" className="cw-chip" onClick={() => applyPresetOffset(60)}>1 小时后</button>
            <button type="button" className="cw-chip" onClick={applyTonight}>今晚 22:00</button>
            <button type="button" className="cw-chip" onClick={() => applyPresetOffset(24 * 60)}>明天此时</button>
            <button type="button" className="cw-chip" onClick={() => applyPresetOffset(7 * 24 * 60)}>一周后</button>
          </div>
          <input className="cw-input" aria-label="封存线索" placeholder="封面线索（可选，拆封前双方可见）"
            value={unlockHint} onChange={e => setHint(e.target.value)} />
        </div>}
        <div className="cw-chips">信纸
          {LETTER_PAPERS.map(p => <button key={p} type="button" aria-pressed={p === paper}
            className={`cw-chip cw-post-paper is-${p}`} onClick={() => setPaper(p)}>{papers[p]}</button>)}
        </div>
        <div className="cw-chips">火漆
          {LETTER_SEALS.map(s => <button key={s} type="button" aria-pressed={s === seal}
            className="cw-chip" onClick={() => setSeal(s)}>{seals[s]} {sealNames[s]}</button>)}
        </div>
        <div className="cw-post-row">
          <button type="button" className="cw-btn is-sm" onClick={() => setPicker(true)}>相册配图 · {photos.length}/4</button>
          <label><input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} />
            {notify ? ' 顺便告诉她一声' : ' 静悄悄投进信箱'}</label>
        </div>
        {error && <div className="cw-banner is-error">{error}</div>}
        <button className="cw-btn is-primary" disabled={saving || !body.trim() || !title.trim()}>
          {saving ? '正在投递…' : capsule ? '盖上火漆，封存胶囊' : '寄出长信'}
        </button>
      </form>
    </div>
    {picker && <GalleryPickerModal ctx={ctx} title="随信照片 · 最多四张" mode="multi" maxSelect={4}
      selectedIds={photos} onCancel={() => setPicker(false)} onConfirm={ids => { setPhotos(ids); setPicker(false); }} />}
  </>;
}

function Reader({ ctx, letter, sender, close, reply, remove, error }: {
  ctx: WebUiPanelContext; letter: LetterView; sender: string; close: () => void;
  reply: () => void; remove: () => void; error: string;
}) {
  const [preview, setPreview] = useState<{ id: string; url?: string; failed?: boolean }>();
  useEscapeClose(true, () => preview ? setPreview(undefined) : close());
  async function showPhoto(id: string) {
    setPreview({ id });
    const full = await fetchFullGalleryImage(ctx, id);
    setPreview(old => old?.id === id ? { id, url: full?.dataUrl, failed: !full } : old);
  }

  const canReply = letter.from === 'companion' || letter.kind === 'capsule';
  return <>
    <div className="cw-studio-lightbox cw-post-overlay" onClick={close}>
      <article role="dialog" aria-modal="true" aria-label={letter.title} onClick={e => e.stopPropagation()}
        className={`cw-card cw-stack cw-post-sheet cw-post-paper is-${letter.paper}`}>
        <header className="cw-post-row">
          <span>{sender} · {letter.localTime}</span>
          <button autoFocus className="cw-btn is-sm" onClick={close}>收起信纸</button>
        </header>
        <div className="cw-post-row"><h2>{letter.title}</h2><Seal seal={letter.seal} /></div>
        <div className="cw-post-body">{letter.body}</div>
        <div className="cw-chips">
          {letter.photoGalleryIds?.map(id => <Photo key={id} ctx={ctx} id={id} preview={showPhoto} />)}
        </div>
        {error && <div className="cw-banner is-error">{error}</div>}
        <footer className="cw-post-row">
          <button className="cw-btn is-danger" onClick={remove}>删除信件</button>
          {canReply && <button className="cw-btn is-primary" onClick={reply}>
            {letter.kind === 'capsule' ? '✍️ 写一封拆封续信' : '✍️ 写回信'}
          </button>}
        </footer>
      </article>
    </div>
    {preview && <div className="cw-studio-lightbox cw-post-overlay" role="dialog" aria-modal="true"
      aria-label="随信照片原图" onClick={() => setPreview(undefined)}>
      {preview.url ? <img src={preview.url} alt="随信照片原图" />
        : <div className="cw-card">{preview.failed ? '原图读取失败' : '正在打开原图…'}</div>}
      <button className="cw-btn" autoFocus>关闭原图</button>
    </div>}
  </>;
}

export function LettersTab({ ctx, dashboard, refreshDashboard, petName }: Props) {
  const [box, setBox] = useState<Mailbox>();
  const [reading, setReading] = useState<LetterView>();
  const [draft, setDraft] = useState<Draft>();
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [letterFilter, setLetterFilter] = useState<LetterFilter>('all');
  const [letterPage, setLetterPage] = useState(1);
  const [capsuleFilter, setCapsuleFilter] = useState<CapsuleFilter>('all');
  const [capsulePage, setCapsulePage] = useState(1);
  const pageSize = 6;
  const sender = (l: LetterView) => l.from === 'owner' ? '我' : petName;

  const allLetters = useMemo(() => box?.letters.filter(l => l.kind === 'letter') ?? [], [box]);
  const allCapsules = useMemo(() => box?.letters.filter(l => l.kind === 'capsule') ?? [], [box]);

  const filteredLetters = useMemo(() => allLetters.filter(l => {
    if (letterFilter === 'from_companion') return l.from === 'companion';
    if (letterFilter === 'from_owner') return l.from === 'owner';
    if (letterFilter === 'unread') return l.from === 'companion' && !l.readAt;
    return true;
  }), [allLetters, letterFilter]);

  const filteredCapsules = useMemo(() => allCapsules.filter(l => {
    if (capsuleFilter === 'locked') return l.locked && !l.due;
    if (capsuleFilter === 'due') return l.due;
    if (capsuleFilter === 'opened') return !l.locked;
    return true;
  }), [allCapsules, capsuleFilter]);

  useEffect(() => { setLetterPage(1); }, [letterFilter]);
  useEffect(() => { setCapsulePage(1); }, [capsuleFilter]);

  const safeLetterPage = Math.min(letterPage, Math.max(1, Math.ceil(filteredLetters.length / pageSize)));
  const safeCapsulePage = Math.min(capsulePage, Math.max(1, Math.ceil(filteredCapsules.length / pageSize)));
  const pagedLetters = filteredLetters.slice((safeLetterPage - 1) * pageSize, safeLetterPage * pageSize);
  const pagedCapsules = filteredCapsules.slice((safeCapsulePage - 1) * pageSize, safeCapsulePage * pageSize);

  useEffect(() => {
    let live = true;
    void ctx.invoke<Mailbox>('letters_list').then(data => {
      if (live) setBox(data);
    }).catch(err => { if (live) setError(toErrorMessage(err)); });
    return () => { live = false; };
  }, [ctx, dashboard]);

  async function read(l: LetterView) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { letter, delivered } = await ctx.invoke<{ letter: LetterView; delivered: boolean }>(
        l.due ? 'letter_open_capsule' : 'letter_read', [{ id: l.id, notify }]);
      if (letter.locked) throw new Error('胶囊仍在封存中。');
      setReading(letter);
      if (l.due && notify && !delivered) setNotice('已拆封，即时通知未送达。');
      await refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(l: LetterView) {
    if (!await confirmAction(ctx, `删除《${l.title}》？`, '双方都将无法再读到它。相册原图会保留。')) return;
    try {
      const { removed } = await ctx.invoke<{ removed: boolean }>('letter_delete', [{ id: l.id }]);
      setReading(undefined);
      setError('');
      setNotice(removed ? '已删除。' : '这封信已不存在。');
      await refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    }
  }

  function renderCards(items: LetterView[], capsule: boolean) {
    return <div className="cw-post-grid">{items.map(l => {
      const unread = !capsule && l.from === 'companion' && !l.readAt;
      const original = l.replyToId && box?.letters.find(r => r.id === l.replyToId);
      const statusText = l.due ? '已到期' : l.locked ? `距拆封${l.remainingText || `还有 ${l.daysLeft} 天`}` : '已拆封';
      return <article key={l.id} className={`cw-card cw-stack-sm cw-envelope cw-post-paper is-${l.paper}${l.due ? ' is-due' : ''}`}>
        <div className="cw-post-row">
          <small>{sender(l)} · {l.localTime}</small>
          {unread && <span className="cw-post-unread">● 未读</span>}
          {!!l.photoGalleryIds?.length && <small>📷 {l.photoGalleryIds.length}</small>}
        </div>
        <div className="cw-post-row"><strong>{l.title}</strong><Seal seal={l.seal} /></div>
        {original && <small>回复《{original.title}》</small>}
        {capsule && <small>{l.unlockDate} · {statusText}</small>}
        {l.locked && l.unlockHint && <div>线索 · {l.unlockHint}</div>}
        <footer className="cw-post-row">
          {l.locked && <button className="cw-btn is-sm is-ghost is-danger" disabled={busy} onClick={() => void remove(l)}>删除胶囊</button>}
          {l.locked && !l.due ? <span className="cw-pill">🔒 密封中</span>
            : <button className={`cw-btn is-sm${l.due || unread ? ' is-primary' : ''}`} disabled={busy} onClick={() => void read(l)}>
              {l.due ? '✨ 一起拆封胶囊' : '展开信纸'}
            </button>}
        </footer>
      </article>;
    })}</div>;
  }

  return <div className="cw-stack">
    <div className="cw-chips">
      <button className="cw-btn is-primary" disabled={!box || busy} onClick={() => setDraft({ kind: 'letter' })}>✍️ 写一封长信</button>
      <button className="cw-btn" disabled={!box || busy} onClick={() => setDraft({ kind: 'capsule' })}>⏳ 封存时光胶囊</button>
    </div>
    {error && !reading && <div className="cw-banner is-error">{error}</div>}
    {notice && <div className="cw-banner">{notice}</div>}
    {!box && !error && <div className="cw-empty">正在打开信箱…</div>}
    {box && <CollapsibleSection title="双向长信箱" icon={<Mail size={14} />} count={allLetters.length} defaultOpen>
      <div className="cw-stack-sm">
        {allLetters.length > 0 && <div className="cw-chips">
          {([
            ['all', `全部 ${allLetters.length}`],
            ['from_companion', `${petName}寄来`],
            ['from_owner', '我寄出的'],
            ['unread', '未读'],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" className={`cw-chip${letterFilter === key ? ' is-active' : ''}`}
              onClick={() => setLetterFilter(key)}>{label}</button>
          ))}
        </div>}
        {!filteredLetters.length
          ? <div className="cw-empty">{allLetters.length ? '这一筛选下没有长信。' : '信箱空空的，写下第一封吧。'}</div>
          : <>
            {renderCards(pagedLetters, false)}
            {filteredLetters.length > pageSize && <PaginationBar page={safeLetterPage} pageSize={pageSize} totalItems={filteredLetters.length}
              onPageChange={setLetterPage} unitLabel="封" />}
          </>}
      </div>
    </CollapsibleSection>}
    {box && <CollapsibleSection title="时光胶囊架" icon={<Clock size={14} />} count={allCapsules.length} defaultOpen
      actions={allCapsules.some(l => l.due) ? <label style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
        <input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} /> 拆封时告诉她
      </label> : undefined}>
      <div className="cw-stack-sm">
        {allCapsules.length > 0 && <div className="cw-chips">
          {([
            ['all', `全部 ${allCapsules.length}`],
            ['due', '已到期'],
            ['locked', '密封中'],
            ['opened', '已拆封'],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" className={`cw-chip${capsuleFilter === key ? ' is-active' : ''}`}
              onClick={() => setCapsuleFilter(key)}>{label}</button>
          ))}
        </div>}
        {!filteredCapsules.length
          ? <div className="cw-empty">{allCapsules.length ? '这一筛选下没有时光胶囊。' : '留给未来的我们，一起等一个日子。'}</div>
          : <>
            {renderCards(pagedCapsules, true)}
            {filteredCapsules.length > pageSize && <PaginationBar page={safeCapsulePage} pageSize={pageSize} totalItems={filteredCapsules.length}
              onPageChange={setCapsulePage} unitLabel="个" />}
          </>}
      </div>
    </CollapsibleSection>}
    {draft && box && <Compose ctx={ctx} draft={draft} tomorrow={box.tomorrow} nowMinute={box.nowMinute} close={() => setDraft(undefined)}
      sent={msg => { setDraft(undefined); setNotice(msg); setError(''); void refreshDashboard(); }} />}
    {reading && <Reader ctx={ctx} letter={reading} sender={sender(reading)} error={error}
      close={() => setReading(undefined)} remove={() => void remove(reading)}
      reply={() => { setDraft({ kind: 'letter', reply: reading }); setReading(undefined); }} />}
  </div>;
}
