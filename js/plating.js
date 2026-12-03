const offsets = [
  [0, 0], [-.24, .18], [.24, .18], [-.23, -.2], [.23, -.2],
  [-.44, 0], [.44, 0], [0, -.39], [0, .4],
  [-.4, .35], [.4, .35], [-.43, -.31], [.43, -.31]
];

export function placeFood(catalog, food, add, random) {
  const {layout, regions} = catalog;
  const units = food.reduce((sum, entry) => sum + entry.count, 0);
  const density = units >= 7 ? layout.denseScale : 1;
  const spread = units <= 3 ? layout.sparseSpread : units <= 6 ? layout.normalSpread : layout.denseSpread * .82;
  const placed = [];
  for (const {asset, count, size} of food.sort((a, b) =>
    a.asset.placement.priority - b.asset.placement.priority ||
    b.asset.size.width * b.asset.placement.scale - a.asset.size.width * a.asset.placement.scale ||
    a.asset.id.localeCompare(b.asset.id))) {
    const p = asset.placement;
    const region = regions[p.region];
    const angle = region.rotation * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    for (let i = 0; i < count; i++) {
      const scale = p.scale * size * density;
      const width = asset.size.width * scale;
      const height = asset.size.height * scale;
      const jitterX = (random() - .5) * layout.jitter;
      const jitterY = (random() - .5) * layout.jitter;
      const spacing = asset.category === 'mochi' ? (i - (count - 1) / 2) * layout.mochiSpacing : 0;
      const anchorX = p.anchor[0] * spread + (asset.position.x - 512 + layout.centerX - region.cx + jitterX + spacing) / region.rx;
      const anchorY = p.anchor[1] * spread + (asset.position.y - 525 + layout.centerY - region.cy + jitterY) / region.ry;
      let best;
      for (const [dx, dy] of offsets) {
        let x = anchorX + dx, y = anchorY + dy;
        const ry = region.ry * (region.type === 'bezier' ? (y < 0 ? region.top : region.bottom) : 1);
        const limit = Math.min(.82, 1 - .32 * Math.max(width / region.rx, height / ry));
        const radius = Math.hypot(x, y);
        const fit = radius ? Math.min(1, Math.max(.2, limit) / radius) : 1;
        x *= fit * region.rx;
        y *= fit * ry;
        const point = {x: region.cx + x * cos - y * sin, y: region.cy + x * sin + y * cos};
        let score = .55 * (dx * dx + dy * dy);
        for (const prior of placed) {
          const separation = Math.hypot(
            (point.x - prior.x) / ((width + prior.width) * .43),
            (point.y - prior.y) / ((height + prior.height) * .39)
          );
          score += Math.max(0, (p.priority >= 53 && prior.priority < 53 ? .51 : .77) - separation) ** 2;
        }
        if (!best || score < best.score) best = {...point, score};
      }
      const [min, max] = p.rotation;
      const rotation = asset.rotation + min + random() * (max - min);
      add(asset, i, {
        x: best.x, y: best.y, scale, rotation,
        z: asset.order + p.priority - 40 + .009 * (best.y - region.cy) + i * .001,
        shadow: p.shadow
      });
      placed.push({...best, width, height, priority: p.priority});
    }
  }
}
