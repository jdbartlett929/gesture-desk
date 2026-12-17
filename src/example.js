const curve = (count, fn) => Array.from({length: count + 1}, (_, i) => fn(i / count));
const ellipse = (cx, cy, rx, ry, tilt, color, width) => ({ color, width, points: curve(112, t => {
  const a = t * 2 * Math.PI;
  const x = rx * Math.cos(a), y = ry * Math.sin(a);
  return {x: cx + x * Math.cos(tilt) - y * Math.sin(tilt), y: cy + x * Math.sin(tilt) + y * Math.cos(tilt)};
})});

// A reproducible, deliberately synthetic hand-motion example.
export const sampleStrokes = [
  ellipse(.49,.49,.31,.15,-.52,'#4d55a8',5),
  ellipse(.49,.49,.31,.15,.52,'#4d55a8',5),
  ellipse(.49,.49,.23,.105,1.48,'#ed795c',5),
  ellipse(.49,.49,.053,.069,0,'#34796e',7),
  ellipse(.74,.34,.014,.019,0,'#4d55a8',6),
  ellipse(.28,.61,.014,.019,0,'#ed795c',6),
];
