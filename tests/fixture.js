// Original synthetic 21-point hand fixture for controller tests and benchmark.
export function demoHand(x, y, kind = 'hover') {
  const folded = kind === 'undo';
  const offsets = [
    [0.015,0.19],[-0.035,0.15],[-0.060,0.105],[-0.055,0.045],kind === 'draw' ? [-0.007,0.009] : [-0.083,0.025],
    [0,0.09],[0,0.05],[0,0.025],[0,0],
    [0.035,0.08],[0.041,0.032],[0.043,-0.002],[0.044,-0.035],
    [0.066,0.09],[0.071,0.05],folded ? [0.065,0.085] : [0.074,0.02],folded ? [0.06,0.105] : [0.075,-0.012],
    [0.09,0.11],[0.10,0.08],folded ? [0.092,0.12] : [0.103,0.05],folded ? [0.085,0.135] : [0.103,0.025],
  ];
  return offsets.map(([dx,dy]) => ({ x: x + dx, y: y + dy, z: 0 }));
}
