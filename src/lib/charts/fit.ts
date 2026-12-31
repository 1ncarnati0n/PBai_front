import type { IChartApi } from 'lightweight-charts';

/** Shows every bar, also in another width later. Hidden or behind another tab a chart has no width to fit them to, so as soon as it has one. */
export function fitAll(chart: IChartApi) {
  const scale = chart.timeScale();
  scale.applyOptions({ lockVisibleTimeRangeOnResize: true });
  if (scale.width()) return scale.fitContent();
  const once = () => {
    scale.unsubscribeSizeChange(once);
    scale.fitContent();
  };
  scale.subscribeSizeChange(once);
}
