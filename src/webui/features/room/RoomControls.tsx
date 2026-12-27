import { useState } from 'react';
import type {
  RoomCharacterInteraction, RoomIsoConfig, RoomIsoFurnitureKey, RoomSnapshot, RoomSpace, RoomSpacePatch,
} from '../../api/types';
import { useEscapeClose } from '../../utils/hooks';
import { isDiorama, isIso } from '../../../room/diorama.ts';
import { RoomBlueprint } from './RoomBlueprint';

const options = [
  ['wallStyle', '墙面', { wainscot: '半墙护墙板', solid: '纯色', stripe: '竖条壁纸', wood: '暖木板墙' }],
  ['floorStyle', '地板', { plank: '暖橡木拼花', herringbone: '人字纹', tile: '格纹砖', stone: '浅灰微水泥' }],
  ['rugStyle', '地毯', { round: '奶油圆毯', woven: '流苏织毯', star: '星空绒毯', none: '无地毯' }],
  ['windowStyle', '窗户', { bay: '大落地飘窗', arch: '拱形复古窗', grid: '格子木窗' }],
  ['windowScenic', '窗外与屋外风景', { auto: '跟随配色主题', sakura_town: '樱花坡道小镇', neon_city: '霓虹天际都会',
    sunset_sea: '海边日落灯塔', misty_forest: '雨雾森系木屋', aurora_snow: '极光雪原星空', cloud_sea: '浮空云海' }],
  ['exteriorMode', '屋外景致', { world: '微缩实景延展', ambient: '仅远景天幕', minimal: '纯净极简' }],
  ['seasonalDecor', '节气挂件', { auto: '跟随时节', none: '关闭', spring: '春樱', summer: '夏日风铃', autumn: '秋枫暖灯', winter: '冬日灯串', festive: '春节灯笼' }],
] as const;
const holidays = { qingming: '清明谷雨新绿', dragonboat: '端午安康', qixi: '七夕与情人节', winter_solstice: '冬至暖夜', christmas: '圣诞树与彩球', newyear: '跨年星旗与礼盒', midautumn: '中秋月与玉兔', halloween: '万圣南瓜灯' };
const furniture: Record<RoomIsoFurnitureKey, string> = {
  kotatsu: '日式暖被炉', shishiodoshi: '惊鹿流水庭院',
  swing: '藤编吊椅', telescope: '观星望远镜', greenhouse: '多肉鲜花架',
  kitchen: '开放厨房', dining: '双人餐桌', media: '影音游戏柜', tea: '茶角单椅',
  bed: '软床', desk: '原木书桌', sofa: '沙发与茶几', bookshelf: '书架', plant: '盆栽', lamp: '落地灯', cabinet: '珍藏展示柜',
};

export function RoomStyleControls({ room, saving, save }: {
  room: RoomSpace; saving: boolean; save: (patch: RoomSpacePatch, toast?: string) => Promise<boolean>;
}) {
  const config = room.isoConfig ?? {};
  const iso = isIso(room.layoutPreset);
  const diorama = isDiorama(room.layoutPreset);
  const living = diorama && config.customBlueprint?.basePreset
    ? config.customBlueprint.basePreset === 'living'
    : room.layoutPreset === 'iso_living' || room.layoutPreset === 'diorama_living';
  const lounge = room.layoutPreset === 'diorama_lounge' && !config.customBlueprint?.basePreset;
  const terrace = room.layoutPreset === 'diorama_terrace' && !config.customBlueprint?.basePreset;
  const tatami = room.layoutPreset === 'diorama_tatami' && !config.customBlueprint?.basePreset;
  const hidden = new Set<RoomIsoFurnitureKey>(config.hiddenFurniture ?? (living ? ['bed'] : []));
  const update = (patch: RoomIsoConfig) => save({ isoConfig: { ...config, ...patch } });
  return <fieldset disabled={saving} className="cw-room-style cw-stack-sm">
    <legend>{diorama ? '3D 微缩盲盒' : iso ? '2.5D 小方盒深度自定义' : '画面动效'}</legend>
    {diorama && <RoomBlueprint key={room.id} room={room} saving={saving} save={customBlueprint =>
      save({ isoConfig: { ...config, customBlueprint } }, customBlueprint ? '已应用 3D 蓝图' : '已恢复官方默认场景')} />}
    {iso && <>
      <div className="cw-room-materials">
        {options.filter(([key]) => key === 'windowScenic' || key === 'exteriorMode' ? diorama
          : (key !== 'windowStyle' || !terrace) && (!tatami || key === 'seasonalDecor'))
          .map(([key, label, values]) => <label key={key} className="cw-field">
          <span>{label}</span>
          <select className="cw-input" value={config[key] ?? Object.keys(values)[0]}
            onChange={e => update({ [key]: e.target.value })}>
            {Object.entries(key === 'seasonalDecor' && diorama ? { ...values, ...holidays } : values).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </label>)}
      </div>
      <div className="cw-chips">
        {(Object.keys(furniture) as RoomIsoFurnitureKey[]).filter(key => {
          if (tatami) return ['kotatsu', 'shishiodoshi', 'desk', 'lamp', 'cabinet'].includes(key);
          if (key === 'kotatsu' || key === 'shishiodoshi') return false;
          if (['swing', 'greenhouse', 'telescope'].includes(key)) return terrace;
          if (terrace) return ['dining', 'plant', 'lamp', 'cabinet'].includes(key);
          if (key === 'tea') return diorama && living;
          if (key === 'cabinet') return diorama;
          if (['kitchen', 'dining', 'media'].includes(key)) return lounge;
          return !lounge || !['bed', 'desk', 'bookshelf'].includes(key);
        }).map(key => <label key={key} className="cw-chip">
          <input type="checkbox" checked={!hidden.has(key)} onChange={e => {
            if (e.target.checked) hidden.delete(key);
            else hidden.add(key);
            update({ hiddenFurniture: [...hidden] });
          }} />
          {tatami && key === 'desk' ? '茶室书案' : terrace && key === 'dining' ? '下午茶圆桌椅' : furniture[key]}
        </label>)}
      </div>
    </>}
    <div className="cw-chips">
      <label className="cw-chip"><input type="checkbox" checked={config.ambientMotion !== false}
        onChange={e => update({ ambientMotion: e.target.checked })} />微动效</label>
      <label className="cw-chip"><input type="checkbox" checked={config.parallax === true}
        onChange={e => update({ parallax: e.target.checked })} />鼠标微视差</label>
      {iso && <button type="button" className="cw-btn is-sm is-ghost"
        onClick={() => save({ resetIsoSpots: true }, '已对齐内置点位，保留自定义角落')}>{diorama ? '对齐 3D 角色站位' : '一键对齐小方盒点位'}</button>}
    </div>
    {iso && room.background.mode === 'custom' && <small>当前显示自定义底图，切回内置户型即可看到材质与家具。</small>}
  </fieldset>;
}

export function RoomInteractionMenu({ anchor, snap, close, send, saving, error }: {
  anchor: DOMRect; snap: RoomSnapshot; close: () => void; saving: boolean; error: string;
  send: (input: RoomCharacterInteraction) => void;
}) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'pose' | 'beckon' | 'custom'>();
  useEscapeClose(true, close);
  const x = anchor.left > window.innerWidth / 2 ? anchor.left - 284 : anchor.right + 8;
  const title = '和' + snap.sprite.label + '互动';
  return <div className="cw-room-popover-layer" onClick={close}>
    <div role="dialog" aria-label={title} className="cw-card cw-stack-sm cw-room-popover"
      style={{ left: Math.max(8, Math.min(x, window.innerWidth - 284)), top: Math.max(8, Math.min(anchor.top, window.innerHeight - 348)) }}
      onClick={e => e.stopPropagation()}>
      <div className="cw-room-popover-title"><b>{title}</b>
        <button type="button" className="cw-icon-btn" aria-label="关闭互动" onClick={close}>×</button>
      </div>
      {error && <div role="alert" className="cw-banner is-error">{error}</div>}
      <fieldset disabled={saving} className="cw-room-actions">
        <button type="button" className="cw-chip" autoFocus onClick={() => send({ action: 'pet' })}>摸摸头</button>
        <button type="button" className="cw-chip" onClick={() => send({ action: 'tea' })}>递杯热茶</button>
        <button type="button" className="cw-chip" onClick={() => setMode('beckon')}>喊她来这间房</button>
        <button type="button" className="cw-chip" onClick={() => setMode('pose')}>换个姿势</button>
        <button type="button" className="cw-chip" onClick={() => send({ action: 'photo' })}>邀她拍张生活照</button>
        <button type="button" className="cw-chip" onClick={() => setMode('custom')}>对她悄悄说一句</button>
      </fieldset>
      {mode === 'beckon' && <div className="cw-chips">
        <button className="cw-chip" disabled={saving} onClick={() => send({ action: 'beckon' })}>来这里</button>
        {snap.viewingRoom.spots.filter(s => !s.isAway).map(s =>
          <button key={s.id} className="cw-chip" disabled={saving} onClick={() => send({ action: 'beckon', spot: s.id })}>{s.label}</button>)}
      </div>}
      {mode === 'pose' && <div className="cw-chips">
        {snap.activeCharacterPoses.map(p => <button className="cw-chip" key={p.id} disabled={saving}
          onClick={() => send({ action: 'pose', pose: p.id })}>{p.label}</button>)}
      </div>}
      {mode === 'custom' && <form className="cw-stack-sm" onSubmit={e => {
        e.preventDefault();
        if (text.trim() && !saving) send({ action: 'custom', text });
      }}>
        <input autoFocus className="cw-input" placeholder="想对她说的话…" aria-label="悄悄话" value={text} maxLength={240}
          onChange={e => setText(e.target.value)} />
        <button className="cw-btn is-sm is-primary" disabled={saving || !text.trim()}>轻声告诉她</button>
      </form>}
    </div>
  </div>;
}
