import { useState, type FormEvent } from 'react';
import { Compass, Heart, Home, Plus, Trash2 } from 'lucide-react';
import type { OutingKeepsakeItem } from '../../api/types.ts';
import { KeepsakeMemory, KeepsakeStamp, StickerButton } from './KeepsakeMemory.tsx';
import type { OutingProps } from './OutingView.tsx';
import { confirmDelete, FilterSelect, Fold, localDateTime, PagedGrid } from './Shared.tsx';

async function saveSticker(run: OutingProps['run'], keepsakeId: string, dataUrl: string, roomId?: string) {
  const saved = await run('outing_keepsake_set_sticker', {
    keepsakeId, dataUrl, placeInRoom: !!roomId, roomId,
  }, '小物贴纸已更新。');
  if (!saved) throw new Error('贴纸保存失败，请稍后重试。');
}

function KeepsakeCard({ ctx, data, builtins, busy, run, item, open }: OutingProps & {
  item: OutingKeepsakeItem; open: () => void;
}) {
  const [placeAfter, setPlaceAfter] = useState(false);
  const rooms = data.roomsSummary;
  const [target, setTarget] = useState('');
  const room = rooms.find((r) => r.id === item.roomPlacement?.roomId);
  const targetId = rooms.find((r) => r.id === target)?.id ?? rooms[0]?.id;
  return (
    <article className="cw-card cw-stack-sm">
      <button className="cw-outing-link cw-stack-sm" onClick={open}>
        <span className="cw-chips">
          <KeepsakeStamp item={item} />
          <strong className="cw-outing-title">{item.name}</strong>
          {item.category && <span className="cw-pill">{item.category}</span>}
        </span>
        <span>{item.story}</span>
        <span>{item.placeName} · {localDateTime(item.collectedAt)} 带回</span>
      </button>
      <div className="cw-chips">
        <StickerButton ai={builtins?.imggen} ctx={ctx} item={item} busy={busy}
          save={(url) => saveSticker(run, item.id, url, !room && placeAfter ? targetId : undefined)} />
        {!room && targetId && <label className="cw-chips">
          <input type="checkbox" checked={placeAfter} onChange={(e) => setPlaceAfter(e.target.checked)} />换图后摆入
        </label>}
      </div>
      {!!rooms.length && (
        <div className="cw-chips" style={{ marginTop: 'auto' }}>
          {room ? (
            <button className="cw-btn is-sm" disabled={busy} onClick={() => run('outing_keepsake_remove_room', item.id)}>
              已摆在 {room.name} · 移出
            </button>
          ) : (
            <>
              <select aria-label="目标房间" className="cw-input" style={{ flex: '1 1 100px' }} value={targetId} onChange={(e) => setTarget(e.target.value)}>
                {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              <button className="cw-btn is-sm" disabled={busy} onClick={() =>
                run('outing_keepsake_place_room', { keepsakeId: item.id, roomId: targetId })}>
                <Home size={14} />摆进小房间
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}

export function KeepsakeShelf(props: OutingProps & { openTrip: (id: string) => void }) {
  const [id, setId] = useState('');
  const [filter, setFilter] = useState('全部');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [place, setPlace] = useState('');
  const items = props.data.keepsakes;
  if (!items.length) return <div className="cw-empty">拾物架还是空的。逛角落时挑一件小物，回家就能在这里见到它。</div>;
  const visible = items.filter((item) => {
    if (category && item.category !== category) return false;
    if (place && item.placeName !== place) return false;
    if (filter === '已摆进房间' && !item.roomPlacement) return false;
    if (filter === '未摆入' && item.roomPlacement) return false;
    return [item.name, item.story, item.placeName, item.category].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  return (
    <>
      <div className="cw-outing-row cw-outing-filters">
        <div className="cw-chips">
          {['全部', '已摆进房间', '未摆入'].map((label) => (
            <button key={label} className={`cw-chip${filter === label ? ' is-active' : ''}`} aria-pressed={filter === label}
              onClick={() => setFilter(label)}>{label}</button>
          ))}
        </div>
        <FilterSelect label="全部分类" options={items.map((k) => k.category)} value={category} change={setCategory} />
        <FilterSelect label="全部地点" options={items.map((k) => k.placeName)} value={place} change={setPlace} />
        <input className="cw-input cw-outing-search" type="search" aria-label="搜索拾物" placeholder="搜名称、物语、地点或分类…"
          value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <PagedGrid items={visible} unit="件" modes={{ 按地点折叠: (item) => item.placeName }}
        filters={JSON.stringify([query, filter, category, place])}
        render={(item) => <KeepsakeCard key={item.id} {...props} item={item} open={() => setId(item.id)} />} />
      {!visible.length && <div className="cw-empty">没找到符合条件的拾物。</div>}
      {id && <KeepsakeMemory ctx={props.ctx} id={id} close={() => setId('')} openTrip={props.openTrip} ai={props.builtins?.imggen}
        saveSticker={(url) => saveSticker(props.run, id, url)} />}
    </>
  );
}

export function Wishes({ data, busy, run, ctx, create, open }: OutingProps & {
  create: (name: string) => void; open: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [placeId, setPlaceId] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');

  async function add(e: FormEvent) {
    e.preventDefault();
    if (await run('outing_wish_add', { ...(placeId ? { placeId } : { placeName: name.trim() }), note })) {
      setName('');
      setPlaceId('');
      setNote('');
    }
  }

  return (
    <>
      <form className="cw-card cw-outing-grid is-small" onSubmit={add}>
        <select className="cw-input" aria-label="关联地点" value={placeId} onChange={(e) => setPlaceId(e.target.value)}>
          <option value="">自由填写或选择地点</option>
          {data.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {!placeId && <input className="cw-input" maxLength={80} placeholder="想去的地方" aria-label="想去的地方" value={name} onChange={(e) => setName(e.target.value)} />}
        <input className="cw-input" maxLength={300} placeholder="心愿备注（选填）" aria-label="心愿备注" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="cw-btn is-primary" disabled={busy || !(placeId || name.trim())}><Plus size={14} />添加心愿</button>
      </form>
      <input type="search" className="cw-input" aria-label="搜索心愿" placeholder="搜地点名或心愿备注…"
        value={query} onChange={(e) => setQuery(e.target.value)} />
      {[false, true].map((done) => {
        const items = data.wishes.filter((w) => w.done === done).map((wish) => ({
          wish,
          place: data.places.find((p) => p.id === wish.placeId)
            ?? data.places.find((p) => p.name === wish.placeName || p.aliases.includes(wish.placeName)),
        })).filter(({ place, wish }) => [place?.name, wish.placeName, wish.note].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
        const title = <strong className="cw-chips"><Heart size={15} />{done ? '已实现' : '未赴约'} · {items.length}</strong>;
        return (
          <Fold key={String(done)} initiallyOpen={!done} title={title}>
            {!items.length && <span>{query ? '没找到匹配的心愿。' : done ? '还没有实现的心愿。' : '还有哪里想一起去？'}</span>}
            {items.map(({ place, wish }) => (
              <div key={wish.id} className="cw-card cw-outing-row cw-outing-wish-card">
                <div>
                  <strong className="cw-outing-title">{place?.name ?? wish.placeName}</strong>
                  {wish.note && <div className="cw-outing-note">{wish.note}</div>}
                </div>
                <div className="cw-chips">
                  {!done && (
                    <button className="cw-btn is-sm is-primary" disabled={busy || !!data.session}
                      onClick={() => place ? open(place.id) : create(wish.placeName)}>
                      <Compass size={14} />去出发
                    </button>
                  )}
                  <button className="cw-btn is-sm" disabled={busy} onClick={() => run('outing_wish_toggle', { id: wish.id, done: !done })}>
                    {done ? '重开' : '标记已赴约'}
                  </button>
                  <button className="cw-btn is-sm is-danger" disabled={busy} onClick={async () => {
                    if (await confirmDelete(ctx, '删除这条心愿？', wish.placeName)) await run('outing_wish_delete', wish.id);
                  }}><Trash2 size={13} />删除</button>
                </div>
              </div>
            ))}
          </Fold>
        );
      })}
    </>
  );
}
