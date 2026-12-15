export function linearFit(points, throughOrigin = false) {
  if (points.length < 3) return null;
  const xMean = throughOrigin ? 0 : points.reduce((sum, p) => sum + p.x, 0) / points.length;
  const yMean = throughOrigin ? 0 : points.reduce((sum, p) => sum + p.y, 0) / points.length;
  let xx = 0;
  let xy = 0;
  for (const p of points) {
    xx += (p.x - xMean) ** 2;
    xy += (p.x - xMean) * (p.y - yMean);
  }
  if (!(xx > 0)) return null;
  const slope = xy / xx;
  const intercept = throughOrigin ? 0 : yMean - slope * xMean;
  const actualYMean = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  const total = points.reduce((sum, p) => sum + (p.y - actualYMean) ** 2, 0);
  const residual = points.reduce((sum, p) => sum + (p.y - slope * p.x - intercept) ** 2, 0);
  return { slope, intercept, r2: total > 0 ? 1 - residual / total : NaN };
}
