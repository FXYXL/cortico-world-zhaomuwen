import { useMemo, useRef, useState } from 'react';
import { defaultSize, itemKinds, parseBlueprint } from '../../../room/blueprint.ts';
import type { Room3dBlueprint, RoomSpace } from '../../api/types';

const example: Room3dBlueprint = {
  name: '薄荷午后', basePreset: 'empty', roomSize: defaultSize,
  palette: { wall: '#d5ebe2', floor: '#e7bd94', accent: '#ff9980', wood: '#b47a56', skyTop: '#94cbea', skyBottom: '#fff1c7' },
  items: [
    { kind: 'sofa', pos: [-2.2, 0, .4], rotY: 90, color: '#88bcad', secondaryColor: '#f8dcb5' },
    { kind: 'table', pos: [-.3, 0, .4], size: [1.2, .6, .8] },
    { kind: 'plant', pos: [2.3, 0, -2.2] },
    { id: 'pearl', label: '小夜灯', kind: 'sphere', pos: [0, .6, .4], size: [.2, .2, .2],
      color: '#fff3cd', roughness: .4, metalness: .1, emissive: '#ffcb77', emissiveIntensity: 1.5 },
  ],
};

export const blueprintPrompt = [
  '请设计一间温馨、有生活细节的 3D 微缩盲盒小房间。只回复一个合法的 Room3dBlueprint JSON 对象，使用双引号，无注释、代码围栏、额外字段、脚本或外部资源。',
  '顶层必填 items 数组（0 至 60 件）。可选 name（房间名，最多 48 字）、basePreset（empty 空房、bedroom 卧室、living 客厅，省略沿用当前户型。物件叠加在预设上，自由布局建议使用 empty）。',
  '可选 roomSize 对象须同时包含 width 宽、depth 深、height 高。推荐默认尺寸 8.4 × 8.0 × 4.0，宽和深各为 4 至 12，高为 3.2 至 6，兼容 6 × 6 × 3.6。',
  '可选 palette 对象可含 wall 墙、floor 地板、accent 点缀、wood 木材、skyTop 天顶、skyBottom 地平线。所有颜色均为 #RGB 或 #RRGGBB 字符串。',
  '地板中心为原点，默认 x ∈ [-4.2, 4.2], y ∈ [0, 4.0], z ∈ [-4.0, 4.0]。左墙在 x=-4.2，窗墙在 z=-4.0，y 向上。房间尺寸改变时 x、z 范围分别为正负半宽、半深，y 为 0 到房高。请避开墙面和窗户，留足走道，避免穿模。',
  '每件物品必填 kind 和 pos。kind 只能取 ' + itemKinds.join('、') + '。pos 为 [x,y,z] 数字数组，落地家具通常 y=0。',
  '物品可选字段包括 id 和 label（标识和名称，各最多 48 字）、rotY（绕竖轴旋转的角度，-360 至 360）、size（[宽,高,深]，各至少 0.02，最大为房间对应尺寸）、color 主色、secondaryColor 辅色、emissive 自发光颜色、emissiveIntensity 发光强度 0 至 5、roughness 粗糙度和 metalness 金属度各 0 至 1。',
  '示例 JSON', JSON.stringify(example, null, 2),
].join('\n');

function errorMessage(source: string, error: unknown) {
  if (!(error instanceof Error)) return '无法读取蓝图';
  const msg = error.message;
  const lineAt = (offset: number) => source.slice(0, offset).split(/\r\n?|\n/).length;
  if (error instanceof SyntaxError) {
    // 部分 V8 错误只给出出错字符及其上下文，没有行号或 position。
    const token = msg.match(/Unexpected token '(.)', (\.\.\.)?"([\s\S]*)"(?:\.\.\.)? is not valid JSON/);
    const offset = token ? source.indexOf(token[3]) + (token[2] ? 10 : token[3].indexOf(token[1])) : source.length;
    const line = msg.match(/line (\d+)/i)?.[1] ?? lineAt(Number(msg.match(/position (\d+)/i)?.[1] ?? offset));
    return '第 ' + line + ' 行 JSON 语法错误，请检查双引号、逗号和括号。';
  }
  // 语法正确时，跳过字符串中的括号，按校验器的字段路径定位原文。
  const index = msg.match(/^items\[(\d+)\]/)?.[1];
  const field = msg.match(/含未知字段 (.*)/)?.[1] ?? msg.replace(/^items\[\d+\]\./, '').split(' ')[0];
  const start = index === undefined ? 0 : (source.search(/"items"\s*:/) + 1);
  let offset = start, item = -1, depth = 0;
  for (const match of source.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\],]/g)) {
    if (match.index < start) continue;
    const token = match[0];
    if (index !== undefined) {
      if (token === '[' || token === '{') depth++;
      if (token === ']' || token === '}') depth--;
      if (depth === 1 && (token === '[' || token === ',')) item++;
      if (item !== Number(index)) continue;
      if (token === '{' && depth === 2) offset = match.index;
    }
    if (token === JSON.stringify(field)) { offset = match.index; break; }
  }
  return '第 ' + lineAt(offset) + ' 行附近 · ' + msg;
}

export function validateBlueprint(source: string) {
  if (!source.trim()) return { message: '粘贴 JSON 后会在本地自动校验。' };
  try {
    const blueprint = parseBlueprint(JSON.parse(source));
    return { blueprint, message: '校验通过 · ' + blueprint.items.length + ' 件物品。超出范围的数值会自动调整。' };
  } catch (error) {
    return { message: errorMessage(source, error) };
  }
}

function download(blueprint: Room3dBlueprint) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(blueprint, null, 2)], { type: 'application/json' }));
  link.download = 'room-3d-blueprint.json';
  try { link.click(); }
  finally { window.setTimeout(() => URL.revokeObjectURL(link.href), 1000); }
}

export function RoomBlueprint({ room, saving, save }: {
  room: RoomSpace; saving: boolean; save: (blueprint?: Room3dBlueprint) => Promise<boolean>;
}) {
  const current = room.isoConfig?.customBlueprint;
  const dialog = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState('');
  const [copyStatus, setCopyStatus] = useState<'copied' | 'manual'>();
  const [saveError, setSaveError] = useState(false);
  const { blueprint, message } = useMemo(() => validateBlueprint(source), [source]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(blueprintPrompt);
      setCopyStatus('copied');
    } catch { setCopyStatus('manual'); }
  }
  return <div className="cw-blueprint cw-stack-sm">
    <b>AI / 自定义 3D 蓝图</b>
    <small>{current ? (current.name || '自定义场景') + ' · ' + current.items.length + ' 件物品' : '官方预设 · 可在原有家具上添加物件，也可从空房开始。'}</small>
    <div className="cw-chips">
      <button type="button" className="cw-btn is-sm" onClick={copy}>复制 AI 场景提示词</button>
      <button type="button" className="cw-btn is-primary is-sm" onClick={() => {
        setSaveError(false);
        dialog.current?.showModal();
      }}>导入 3D 蓝图 JSON</button>
      <button type="button" className="cw-btn is-sm is-ghost" onClick={() => download(current ?? {
        name: room.name, roomSize: defaultSize, basePreset: ['diorama_terrace', 'diorama_tatami'].includes(room.layoutPreset) ? undefined
          : room.layoutPreset === 'diorama_living' ? 'living' : 'bedroom', items: [],
      })}>导出当前蓝图 JSON</button>
      <button type="button" className="cw-btn is-sm is-ghost" disabled={!current} onClick={async () => {
        if (window.confirm('清除当前蓝图并恢复官方场景？已选的材质和动效会保留。') && await save()) setSource('');
      }}>恢复官方默认场景</button>
    </div>
    {copyStatus && <small role="status">{copyStatus === 'copied' ? '提示词已复制，可直接发给 AI。' : '请选中下方提示词手动复制。'}</small>}
    {copyStatus === 'manual' && <textarea className="cw-input" readOnly aria-label="AI 场景提示词"
      value={blueprintPrompt} onFocus={e => e.target.select()} />}
    <dialog ref={dialog} className="cw-blueprint-dialog" aria-label="导入 3D 蓝图 JSON"
      onCancel={e => { if (saving) e.preventDefault(); }}>
      <div className="cw-stack-sm">
        <div className="cw-room-popover-title"><b>导入 3D 蓝图 JSON</b>
          <button type="button" className="cw-icon-btn" aria-label="关闭蓝图" onClick={() => dialog.current?.close()}>×</button>
        </div>
        <small>仅替换「{room.name}」的 3D 蓝图。最多 60 件，颜色使用 #RGB 或 #RRGGBB。</small>
        <textarea className="cw-input" aria-label="蓝图 JSON" spellCheck={false} autoFocus
          placeholder='{"basePreset":"empty","items":[{"kind":"plant","pos":[1,0,1]}]}'
          value={source} onChange={e => { setSource(e.target.value); setSaveError(false); }}
          aria-invalid={!!source.trim() && !blueprint} />
        <small role="status" className={saveError || (source.trim() && !blueprint) ? 'is-error' : ''}>
          {saveError ? '保存失败，已保留输入，请重试。' : message}
        </small>
        <div className="cw-chips">
          <button type="button" className="cw-btn is-sm is-ghost" onClick={() => dialog.current?.close()}>取消</button>
          <button type="button" className="cw-btn is-sm is-primary" disabled={!blueprint || saving} onClick={async () => {
            if (blueprint && await save(blueprint)) {
              setSource('');
              dialog.current?.close();
            } else setSaveError(true);
          }}>{saving ? '保存中…' : '保存并应用'}</button>
        </div>
      </div>
    </dialog>
  </div>;
}
