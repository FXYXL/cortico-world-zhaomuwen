import { NeighborhoodMeals } from '../dining/NeighborhoodMeals';
import { NeighborhoodTrips } from '../outing/NeighborhoodTrips';
import { FridgeSection } from './FridgeSection';
import { SharedDiningSection } from './SharedDiningSection';
import { SharedOutingSection } from './SharedOutingSection';
import { SharedPlansSection } from './SharedPlansSection';
import type { NeighborhoodProps } from './shared';

export function LivingView(props: NeighborhoodProps & {
  goToPlanContext?: () => void;
  goToDining?: () => void;
  goToOuting?: () => void;
}) {
  const { dining, outing, plans } = props.data;
  const diningActive = Boolean(dining?.active || dining?.pending || dining?.invites.length);
  const outingActive = Boolean(outing?.active || outing?.pending || outing?.invites.length);
  const hasPlans = Boolean(plans?.some(p => p.status !== 'cancelled'));
  const fallbackMeals = !props.goToDining && Boolean(dining?.recentMeals?.length);
  const fallbackTrips = !props.goToOuting && Boolean(outing?.recentTrips?.length);
  const fridge = <section aria-label="共享冰箱与暖心捎饭" className="cw-stack-sm">
    <div className="cw-nb-between">
      <strong>🧺 共享冰箱与暖心捎饭</strong>
      <button type="button" className="cw-btn is-sm" onClick={props.refresh}>刷新冰箱</button>
    </div>
    <FridgeSection {...props} />
  </section>;
  return <div className="cw-stack">
    {diningActive && <SharedDiningSection {...props} />}
    {outingActive && <SharedOutingSection {...props} />}
    {hasPlans && <SharedPlansSection {...props} />}
    {fridge}
    {!hasPlans && <SharedPlansSection {...props} />}
    {!diningActive && <SharedDiningSection {...props} />}
    {!outingActive && <SharedOutingSection {...props} />}
    {fallbackMeals && <details className="cw-card cw-stack-sm">
      <summary>🍲 邻里聚餐食记归档（小灶未开启时也可在此查看 · {dining.recentMeals.length} 篇）</summary>
      <NeighborhoodMeals ctx={props.ctx} petName={props.data.identity.displayName} initial={dining.recentMeals} diningEnabled={false} />
    </details>}
    {fallbackTrips && <details className="cw-card cw-stack-sm">
      <summary>🧭 邻里同游手账归档（漫游未开启时也可在此查看 · {outing.recentTrips.length} 篇）</summary>
      <NeighborhoodTrips ctx={props.ctx} petName={props.data.identity.displayName} initial={outing.recentTrips} canPlaceRoom={false} />
    </details>}
  </div>;
}
