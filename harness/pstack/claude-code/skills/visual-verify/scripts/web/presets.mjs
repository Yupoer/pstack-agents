// Viewport presets and parsing. A viewport spec is a preset name, "WxH" / "WxH@dpr", or an object
// { name?, preset?, width, height, dpr, mobile, touch, colorScheme }.
export const PRESETS = {
  phone: { width: 390, height: 844, dpr: 3, mobile: true, touch: true },
  'phone-small': { width: 375, height: 667, dpr: 2, mobile: true, touch: true },
  'phone-landscape': { width: 844, height: 390, dpr: 3, mobile: true, touch: true },
  ipad: { width: 1366, height: 1024, dpr: 2, mobile: false, touch: true },          // iPad landscape (Air/Pro 13" class)
  'ipad-portrait': { width: 1024, height: 1366, dpr: 2, mobile: false, touch: true },
  laptop: { width: 1280, height: 800, dpr: 1, mobile: false, touch: false },
  desktop: { width: 1440, height: 900, dpr: 1, mobile: false, touch: false },
  wide: { width: 1920, height: 1080, dpr: 1, mobile: false, touch: false },
};

export function parseViewport(spec) {
  if (typeof spec === 'string') {
    if (PRESETS[spec]) return { name: spec, ...PRESETS[spec] };
    const m = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(spec);
    if (!m) throw new Error(`unknown viewport "${spec}" (presets: ${Object.keys(PRESETS).join(', ')}; or WxH[@dpr])`);
    return { name: spec.replace('@', 'x'), width: +m[1], height: +m[2], dpr: m[3] ? +m[3] : 1, mobile: false, touch: false };
  }
  const base = spec.preset ? { name: spec.preset, ...PRESETS[spec.preset] } : { dpr: 1, mobile: false, touch: false };
  const v = { ...base, ...spec };
  if (!v.width || !v.height) throw new Error(`viewport needs width/height: ${JSON.stringify(spec)}`);
  v.name ??= `${v.width}x${v.height}`;
  return v;
}
