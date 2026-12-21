const offsets = [
  [0, 0], [-.24, .18], [.24, .18], [-.23, -.2], [.23, -.2],
  [-.44, 0], [.44, 0], [0, -.39], [0, .4],
  [-.4, .35], [.4, .35], [-.43, -.31], [.43, -.31]
];

const openPositions = [
  [0, 0], [-.63, 0], [.63, 0], [0, -.62], [0, .62],
  [-.46, -.43], [.46, -.43], [-.46, .43], [.46, .43],
  [-.28, -.58], [.28, -.58], [-.28, .58], [.28, .58]
];

export function placeFood(catalog, food, add, random) {
  const {layout, regions} = catalog;
  const units = food.reduce((sum, entry) => sum + entry.count, 0);
  const density = units >= 7 ? layout.denseScale : 1;
  const spread = units <= 3 ? layout.sparseSpread : units <= 6 ? layout.normalSpread : layout.denseSpread * .82;
  const placed = [];
  const balanceByRegion = new Map();
  for (const {asset, count, size} of food.sort((a, b) =>
    a.asset.placement.priority - b.asset.placement.priority ||
    b.asset.size.width * b.asset.placement.scale - a.asset.size.width * a.asset.placement.scale ||
    a.asset.id.localeCompare(b.asset.id))) {
    const p = asset.placement;
    const region = regions[p.region];
    const garnish = asset.category === 'garnish';
    const balance = balanceByRegion.get(p.region) ?? {x: 0, y: 0, weight: 0};
    balanceByRegion.set(p.region, balance);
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
      const weight = Math.sqrt(width * height);
      const candidates = offsets.map(([dx, dy]) => [anchorX + dx, anchorY + dy]);
      if (!garnish) {
        const counterX = -balance.x / weight;
        candidates.push(...openPositions, [-anchorX, anchorY],
          [counterX, 0], [counterX, -.54], [counterX, .54]);
      }
      let best;
      for (let [x, y] of candidates) {
        const ry = region.ry * (region.type === 'bezier' ? (y < 0 ? region.top : region.bottom) : 1);
        const limit = Math.min(.82, 1 - .32 * Math.max(width / region.rx, height / ry));
        const radius = Math.hypot(x, y);
        const fit = radius ? Math.min(1, Math.max(.2, limit) / radius) : 1;
        const localX = x * fit;
        const localY = y * fit;
        x = localX * region.rx;
        y = localY * ry;
        const point = {x: region.cx + x * cos - y * sin, y: region.cy + x * sin + y * cos};
        let score = (garnish ? .55 : .20) * ((localX - anchorX) ** 2 + (localY - anchorY) ** 2);
        if (!garnish) {
          const total = balance.weight + weight;
          // Keep the running visual center near the middle of the bowl.
          score += 7 * ((balance.x + localX * weight) / total) ** 2 +
                   1.4 * ((balance.y + localY * weight) / total) ** 2;
        }
        for (const prior of placed) {
          const separation = Math.hypot(
            (point.x - prior.x) / ((width + prior.width) * .43),
            (point.y - prior.y) / ((height + prior.height) * .39)
          );
          score += Math.max(0, (p.priority >= 53 && prior.priority < 53 ? .51 : .77) - separation) ** 2;
        }
        if (!best || score < best.score) best = {...point, score, localX, localY};
      }
      if (!garnish) {
        balance.x += best.localX * weight;
        balance.y += best.localY * weight;
        balance.weight += weight;
      }
      const [min, max] = p.rotation;
      const rotation = asset.rotation + min + random() * (max - min);
      // Placement priority controls how space is allocated. Drawing depth keeps
      // mochi above the other ingredients and finishing touches above mochi.
      const depth = .009 * (best.y - region.cy) + i * .001;
      const finishing = garnish || asset.foodGroup === 'finish';
      const layer = finishing ? 58 : asset.category === 'mochi' ? 55.5 : null;
      const z = layer === null
        ? Math.min(54.5, asset.order + p.priority - 40 + depth)
        : layer + Math.max(-.9, Math.min(.9, depth));
      add(asset, i, {
        x: best.x, y: best.y, scale, rotation,
        z,
        shadow: p.shadow
      });
      placed.push({...best, width, height, priority: p.priority});
    }
  }
}
