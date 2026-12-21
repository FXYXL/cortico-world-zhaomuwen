import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { OUTING_THEME_LABELS } from '../../../outing/types.ts';
import type { OutingKeepsakeSpec, OutingPlace } from '../../api/types.ts';
import { fits, SceneOptions } from './City.tsx';
import type { OutingProps } from './OutingView.tsx';
import { editorHours, giftCategories } from './presentation.ts';
import { GiftIcon, GiftMark, iconLabels, OutingDialog, phases } from './Shared.tsx';

function CategoryCombobox({ value, used, change }: { value: string; used: string[]; change: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const options = giftCategories(used, value);
  const visible = open && options.length > 0;

  return (
    <div className="cw-gift-category" onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
    }} onKeyDown={(e) => {
      if (open && e.key === 'Escape' && !e.nativeEvent.isComposing) {
        e.preventDefault();
        input.current?.focus();
        setOpen(false);
      }
    }}>
      <label htmlFor={id}>分类</label>
      <div className="cw-gift-field">
        <input id={id} ref={input} className="cw-input" role="combobox" aria-expanded={visible}
          aria-controls={visible ? id + '-options' : undefined} aria-autocomplete="list"
          placeholder="可选，也可以自己写" value={value} onFocus={() => setOpen(true)}
          onChange={(e) => { change(e.target.value); setOpen(true); }} />
        <button type="button" className="cw-btn is-sm" aria-label="展开分类" aria-expanded={visible}
          onClick={() => { input.current?.focus(); setOpen(true); }}><ChevronDown size={16} /></button>
      </div>
      {visible && <div id={id + '-options'} role="listbox" className="cw-gift-options">
        {options.map((name) => <button type="button" role="option" key={name} className="cw-chip"
          aria-selected={value === name} onClick={() => {
            change(name);
            input.current?.focus();
            setOpen(false);
          }}>{name}</button>)}
      </div>}
    </div>
  );
}

function GiftPicker({ item, change }: {
  item: OutingKeepsakeSpec; change: (patch: Partial<OutingKeepsakeSpec>) => void;
}) {
  const [open, setOpen] = useState(false);
  const badge = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  function close() {
    setOpen(false);
    badge.current?.focus({ preventScroll: true });
  }

  return (
    <div onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
    }} onKeyDown={(e) => {
      if (open && (e.key === 'Escape' || e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.nativeEvent.isComposing)) {
        e.preventDefault();
        close();
      }
    }}>
      <button type="button" ref={badge} className="cw-btn cw-gift-badge" aria-expanded={open}
        aria-label="选择图标 / Emoji" title="选择图标 / Emoji" onClick={() => setOpen(!open)}>
        <GiftMark item={item} />
      </button>
      {open && <div className="cw-gift-picker cw-stack-sm" ref={panel}>
        <strong>选择图标 / Emoji</strong>
        <div className="cw-chips">
          <input autoFocus className="cw-input cw-outing-fill" aria-label="拾物 Emoji" placeholder="如 🎐 / 🍵 / 🐟"
            value={item.emoji ?? ''} onChange={(e) => change({ emoji: e.target.value })} />
          <button type="button" className="cw-btn is-sm" onClick={() => change({ emoji: '' })}>清空</button>
        </div>
        <div className="cw-gift-icons">
          {Object.entries(iconLabels).map(([icon, label]) => (
            <button type="button" key={icon} className="cw-btn" title={label} aria-label={label}
              aria-pressed={!item.emoji && item.icon === icon} onClick={() => { change({ icon, emoji: '' }); close(); }}>
              <GiftIcon icon={icon} />
            </button>
          ))}
        </div>
      </div>}
    </div>
  );
}

export function PlaceEditor({ data, run, busy, error, place, wish, close, saved }: OutingProps & {
  place?: OutingPlace; wish?: string; error: string; close: () => void; saved: (p: OutingPlace) => void;
}) {
  const [gifts, setGifts] = useState(place?.keepsakes || []);
  const [warning, setWarning] = useState('');
  const hours = editorHours(place);
  const categories = data.places.flatMap((p) => p.keepsakes.map((gift) => gift.category ?? ''));
  function changeGift(index: number, patch: Partial<OutingKeepsakeSpec>) {
    setGifts(gifts.map((gift, i) => i === index ? { ...gift, ...patch } : gift));
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? '').trim();
    const list = (key: string) => [...new Set(text(key).split(/[、\n]/).map((s) => s.trim()).filter(Boolean))];
    const name = text('name');
    const spots = list('spots');
    const keepsakes = gifts.map((k) => ({ ...k, name: k.name.trim(), story: k.story.trim(), category: k.category?.trim(), emoji: k.emoji?.trim() }));
    if (!name || !spots.length) return setWarning('请写下地点名称和至少一处角落。');
    if (data.places.some((p) => p.id !== place?.id && p.name === name)) return setWarning('地点册里已有这个名字。');
    if (spots.some((s) => s.length > 80)) return setWarning('每处角落的名称最多 80 字。');
    if (keepsakes.some((k) => !k.name) || new Set(keepsakes.map((k) => k.name)).size !== keepsakes.length) {
      return setWarning('请为每件拾物填写不同的名称。');
    }
    setWarning('');
    const timeVibes = Object.fromEntries(Object.keys(phases)
      .filter((key) => text(key) || (place && key in place.timeVibes)).map((key) => [key, text(key)]));
    const res = await run('outing_place_save', {
      id: place?.id, name, theme: text('theme'), customThemeLabel: text('customThemeLabel'), aliases: list('aliases'), tags: list('tags'), desc: text('desc'),
      hours: { open: text('open'), close: text('close') }, weatherFit: text('fit'), timeVibes,
      rainVibe: text('rainVibe'), spots, photoAngles: list('angles'), keepsakes,
      moments: text('moments').split('\n').map((line) => line.trim()).filter(Boolean),
      ...(text('scene') || place?.sceneName ? { sceneName: text('scene') } : {}),
    });
    if (res?.place) saved(res.place);
  }

  return (
    <OutingDialog title={place ? '编辑地点' : '新建地点'} close={close}>
      <form className="cw-stack-sm" onSubmit={save}>
        {wish && <div className="cw-banner">先把心愿收进地点册，保存后再确认出发方式。</div>}
        <div className="cw-outing-grid">
          <label>地点名称<input className="cw-input" required name="name" maxLength={80} defaultValue={place?.name ?? wish} readOnly={!!wish} /></label>
          <label>主题<select className="cw-input" name="theme" defaultValue={place?.theme}>
            {Object.entries(OUTING_THEME_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label>自定义主题展示名<input className="cw-input" name="customThemeLabel" placeholder="留空用默认大类" defaultValue={place?.customThemeLabel} /></label>
          <label>别名<input className="cw-input" name="aliases" placeholder="用顿号分隔" defaultValue={place?.aliases.join('、')} /></label>
          <label>标签<input className="cw-input" name="tags" placeholder="用顿号分隔" defaultValue={place?.tags.join('、')} /></label>
        </div>
        <label>空间描写<textarea className="cw-input" name="desc" rows={2} defaultValue={place?.desc} /></label>
        <label>现场感官瞬间 / 偶遇线索（每行一条）
          <textarea className="cw-input" name="moments" rows={4} defaultValue={place?.moments?.join('\n') ?? ''} />
        </label>
        <div className="cw-outing-grid is-small">
          <label>开门时间<input className="cw-input" type="time" required name="open" defaultValue={hours.open} /></label>
          <label>打烊时间<input className="cw-input" type="time" required name="close" defaultValue={hours.close} /></label>
          <label>天气适配<select className="cw-input" name="fit" defaultValue={place?.weatherFit ?? 'all'}>
            {Object.entries(fits).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
        </div>
        <span>开门与打烊时间相同表示全天开放。</span>
        <div className="cw-outing-grid">
          {Object.entries(phases).map(([key, label]) => (
            <label key={key}>{label}光影
              <input className="cw-input" name={key} defaultValue={place?.timeVibes[key as keyof typeof phases]} />
            </label>
          ))}
          <label>雨天微光<input className="cw-input" name="rainVibe" defaultValue={place?.rainVibe} /></label>
          <label>绑定场景卡<select className="cw-input" name="scene" defaultValue={place?.sceneName}>
            <SceneOptions scenes={data.sceneNames} value={place?.sceneName} />
          </select></label>
          <label>特色角落 · 逐行或用顿号分隔
            <textarea className="cw-input" name="spots" required defaultValue={place?.spots.join('、') ?? '入口、中心、休息角、出口'} />
          </label>
          <label>取景点 · 逐行或用顿号分隔
            <textarea className="cw-input" name="angles" defaultValue={place?.photoAngles.join('、')} />
          </label>
        </div>
        <div className="cw-outing-row">
          <b>特色拾物与物语</b>
          <button type="button" className="cw-btn is-sm" onClick={() => setGifts([...gifts, { name: '', icon: 'charm', story: '' }])}>
            <Plus size={13} />添加拾物
          </button>
        </div>
        {gifts.map((k, i) => (
          <div className="cw-stack-sm cw-outing-rule" key={i}>
            <div className="cw-gift-row">
              <GiftPicker item={k} change={(patch) => changeGift(i, patch)} />
              <input className="cw-input" required maxLength={80} placeholder="拾物名称" aria-label="拾物名称"
                value={k.name} onChange={(e) => changeGift(i, { name: e.target.value })} />
              <button type="button" className="cw-btn is-sm is-danger" aria-label="移除拾物" onClick={() => setGifts(gifts.filter((_, index) => index !== i))}>
                <Trash2 size={14} />
              </button>
            </div>
            <div className="cw-outing-grid is-small">
              <CategoryCombobox value={k.category ?? ''} change={(category) => changeGift(i, { category })}
                used={categories} />
              <label>物语<input className="cw-input" placeholder="小物背后的故事" aria-label="拾物物语" value={k.story} onChange={(e) => changeGift(i, { story: e.target.value })} /></label>
            </div>
          </div>
        ))}
        {(warning || error) && <div className="cw-banner is-error" role="alert">{warning || error}</div>}
        <div className="cw-chips">
          <button className="cw-btn is-primary" disabled={busy}>{wish ? '保存并查看地点' : '保存地点'}</button>
          <button type="button" className="cw-btn" onClick={close}>取消</button>
        </div>
      </form>
    </OutingDialog>
  );
}
