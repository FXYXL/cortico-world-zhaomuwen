import { useState } from 'react';
import { creativeDish, tasteScores } from '../../../dining/enrichment.ts';
import { DINING_SLOTS, TASTE_AXES, TASTE_LABELS } from '../../../dining/types.ts';
import type { Category, DiningDish } from '../../api/types.ts';
import { OutingDialog } from '../outing/Shared.tsx';
import type { DiningProps } from './DiningView.tsx';
import { categories, IngredientPicker, Notes, SelectField } from './Shared.tsx';

const senses = { plating: '端上桌摆盘', aroma: '闻起来', texture: '入口感', aftertaste: '余韵', bite: '一口画面' };
const temperatures = { 热: '热', 温: '温', 凉: '凉', 冰: '冰' };

type EditorProps = DiningProps & { dish?: DiningDish; close: () => void };

export function DishEditor(props: EditorProps) {
  const { dish, close } = props;
  const isCustom = !dish || dish.id.startsWith('custom-');
  const title = !dish ? '记一道私房菜' : isCustom ? '编辑私房菜 · ' + dish.name : '编辑公开食谱 · ' + dish.name;
  return <OutingDialog variant="is-dish-editor" title={title} close={close}>
    <DishForm {...props} />
  </OutingDialog>;
}

export function DishForm(props: EditorProps) {
  const { dish, close, data, busy, run } = props;
  const isPublicEdit = Boolean(dish && !dish.id.startsWith('custom-'));
  const [name, setName] = useState(dish?.name ?? '');
  const [category, setCategory] = useState<Category>(dish?.category ?? 'home');
  const [cuisine, setCuisine] = useState(dish?.cuisine ?? '');
  const [slot, setSlot] = useState(dish?.mealSlots.length === 1 ? dish.mealSlots[0] : '');
  const [flavors, setFlavors] = useState(dish?.flavors.join('、') ?? '');
  const [tags, setTags] = useState(dish?.tags?.join('、') ?? '');
  const tagList = [...new Set(tags.split(/[,，、]/).map(tag => tag.trim()).filter(Boolean))];
  const invalidTags = tagList.length > 12 || tagList.some(tag => [...tag].length > 30);
  const [temp, setTemp] = useState<DiningDish['temp'] | ''>(dish?.temp ?? '');
  const [sensory, setSensory] = useState({
    plating: dish?.plating ?? '', aroma: dish?.aroma ?? '', texture: dish?.texture ?? '',
    aftertaste: dish?.aftertaste ?? '', bite: dish?.bite ?? '',
  });
  const [steps, setSteps] = useState(dish?.steps.join('\n') ?? '');
  const [eatingMoments, setEatingMoments] = useState(dish?.eatingMoments.join('\n') ?? '');
  const tooMany = eatingMoments.split('\n').filter(line => line.trim()).length > 3;
  const [scores, setScores] = useState(dish?.tasteScores);
  const [ingredients, setIngredients] = useState<string[]>(dish?.ingredients ?? []);
  const index = new Map(data.ingredients.map(item => [item.id, item]));
  const base = dish ?? creativeDish(name, ingredients, '', index);
  const preview = scores ?? tasteScores({
    ...base, name, category, cuisine, ingredients, temp: temp || base.temp,
    flavors: flavors.trim() ? flavors.split(/[、，,；;]/) : base.flavors,
    aroma: sensory.aroma.trim() || base.aroma, texture: sensory.texture.trim() || base.texture,
  }, index);
  return <form className="cw-stack" onSubmit={async e => {
    e.preventDefault();
    if (await run('dining_dish_save', {
      dish: dish?.id ?? name.trim(), category, cuisine, mealSlot: slot, ingredients, like: flavors, tags: tagList,
      temp: temp || undefined, ...sensory, steps, eatingMoments, tasteScores: scores,
    })) close();
  }}>
    <strong>基本信息</strong>
    <div className="cw-dining-columns">
      <label>菜名<input className="cw-input" maxLength={80} value={name} readOnly={!!dish}
        placeholder="取个好记的名字" onChange={e => setName(e.target.value)} /></label>
      <label>菜系<input className="cw-input" maxLength={80} value={cuisine} placeholder="私房菜" onChange={e => setCuisine(e.target.value)} /></label>
      <label>分类<SelectField options={categories} label="分类" value={category} change={setCategory} /></label>
      <label>冷热<SelectField options={{ '': dish ? '沿用原冷热' : '自动推算', ...temperatures }} label="冷热" value={temp} change={setTemp} /></label>
      <label>餐段<SelectField options={{ '': dish ? '沿用原餐段' : '不限餐段', ...DINING_SLOTS }} label="餐段" value={slot} change={setSlot} /></label>
    </div>
    {!dish && <small>同名菜会沿用原菜名并更新公开食谱，公开食谱可随时恢复。</small>}
    {isPublicEdit && <small>修改会直接更新这道公开食谱的本地版本，不会移入「我的私房菜」，随时可点「恢复原食谱」。</small>}
    <label>风味标签<input className="cw-input" maxLength={80} placeholder="鲜香、微辣" value={flavors} onChange={e => setFlavors(e.target.value)} /></label>
    <label>自定义标签（选填）<input className="cw-input" placeholder="冬至、两人一起、纪念日" value={tags}
      aria-invalid={invalidTags} onChange={e => setTags(e.target.value)} /></label>
    {invalidTags && <small role="alert">最多添加 12 个标签，每个标签不超过 30 字。</small>}
    <section className="cw-stack-sm cw-outing-rule">
      <strong>感官与画面</strong>
      <div className="cw-dining-columns">
        {(Object.keys(senses) as (keyof typeof senses)[]).map(key => <label key={key}>{senses[key]}
          <textarea className="cw-input" rows={2} maxLength={2000} placeholder="留空沿用原值或自动补全" value={sensory[key]}
            onChange={e => setSensory({ ...sensory, [key]: e.target.value })} />
        </label>)}
      </div>
      <div className="cw-dining-columns">
        <label>简明做法步骤 · 每行一步<textarea className="cw-input" rows={4} value={steps}
          placeholder="洗净切片&#10;下锅翻炒" onChange={e => setSteps(e.target.value)} /></label>
        <label>吃起来的画面 · 每行一条（1–3 条）<textarea className="cw-input" rows={4} value={eatingMoments}
          aria-invalid={tooMany} placeholder="轻轻咬开，听见脆响…" onChange={e => setEatingMoments(e.target.value)} /></label>
      </div>
      {tooMany && <small role="alert">吃起来的画面最多写 3 条。</small>}
    </section>
    <details className="cw-outing-rule">
      <summary>10 维风味分值 · 0–5（{scores ? '手动调节' : '自动推算，可拖动微调'}）</summary>
      <div className="cw-dining-columns cw-dining-scores">
        {TASTE_AXES.map(axis => <label key={axis}>{TASTE_LABELS[axis]}
          <input type="range" min={0} max={5} step={0.1} value={preview[axis]}
            onChange={e => setScores({ ...preview, [axis]: e.target.valueAsNumber })} />
          <output>{preview[axis]}</output>
        </label>)}
      </div>
      {!dish && scores && <button type="button" className="cw-chip" onClick={() => setScores(undefined)}>恢复自动推算</button>}
    </details>
    <strong className="cw-outing-rule">基础食材</strong>
    <IngredientPicker ingredients={data.ingredients} selected={ingredients} change={setIngredients} />
    <Notes {...props} />
    <button className="cw-btn is-primary" disabled={busy || tooMany || invalidTags || !name.trim() || !ingredients.length}>
      {!dish ? '收进私房菜谱' : isPublicEdit ? '保存食谱修改' : '保存私房菜'}
    </button>
  </form>;
}
