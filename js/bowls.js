export function bowlScene(catalog, bowlId) {
  const geometry = catalog.assets.find(asset => asset.id === bowlId)?.bowlGeometry;
  if (!geometry) return catalog;
  return {
    ...catalog,
    regions: {...catalog.regions, ...geometry.regions},
    layout: {...catalog.layout, ...geometry.layout},
    frontMask: geometry.frontMask ?? catalog.frontMask,
    soupPosition: geometry.soupPosition
  };
}

export function bowlOptions(catalog) {
  return catalog.assets.filter(asset => asset.category === 'bowl' && !asset.parent);
}

export function preserveBowlArrangement(catalog, previousId, nextId, items, overrides) {
  const before = bowlScene(catalog, previousId).regions.food;
  const after = bowlScene(catalog, nextId).regions.food;
  const assets = new Map(catalog.assets.map(asset => [asset.id, asset]));
  const result = Object.fromEntries(Object.entries(overrides).filter(([key]) => assets.get(key.split(':')[0])?.category !== 'bowl'));
  for (const item of items) {
    const asset = assets.get(item.assetId);
    if (!['mochi', 'ingredient', 'garnish'].includes(asset.category) || !item.visible) continue;
    const rotation = before.rotation * Math.PI / 180;
    const x = item.x - before.cx, y = item.y - before.cy;
    const localX = (x * Math.cos(rotation) + y * Math.sin(rotation)) * after.rx / before.rx;
    const localY = (-x * Math.sin(rotation) + y * Math.cos(rotation)) * after.ry / before.ry;
    const nextRotation = after.rotation * Math.PI / 180;
    result[item.key] = {
      ...overrides[item.key],
      x: Math.max(-10000, Math.min(10000, after.cx + localX * Math.cos(nextRotation) - localY * Math.sin(nextRotation))),
      y: Math.max(-10000, Math.min(10000, after.cy + localX * Math.sin(nextRotation) + localY * Math.cos(nextRotation))),
      scale: item.scale,
      rotation: (item.rotation + after.rotation - before.rotation) % 360,
      z: item.z
    };
  }
  return result;
}
