// Coordinates are independent of screen size. Both players use the same generated SVG.
export const shapes = {
  pebble: '鹅卵石', circle: '圆形石阵', heart: '爱心', honeycomb: '蜂窝',
  target: '靶盘', triangle: '三角塔', brick: '砖墙'
};

const tau = 2 * Math.PI;
const sequence = (n, fn) => Array.from({length: n}, (_, i) => fn(i));
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const dist = ([x, y], [u, v]) => Math.hypot(x - u, y - v);

export function shuffle(values) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

// Intersect a polygon with the half-plane closer to [x,y] than to [u,v].
function clip(poly, [x, y], [u, v]) {
  const d = ([a, b]) => (a - (x + u) / 2) * (u - x) + (b - (y + v) / 2) * (v - y);
  const result = [];
  let prev = poly[poly.length - 1], p = d(prev);
  for (const curr of poly) {
    const q = d(curr);
    if ((p > 0) !== (q > 0)) {
      const t = p / (p - q);
      result.push(prev.map((a, i) => a + t * (curr[i] - a)));
    }
    if (q <= 0) result.push(curr);
    prev = curr;
    p = q;
  }
  return result;
}

function inside([x, y], polygon) {
  let hit = false, [u, v] = polygon[polygon.length - 1];
  for (const [a, b] of polygon) {
    if ((b > y) !== (v > y) && x < (u - a) * (y - b) / (v - b) + a) hit = !hit;
    [u, v] = [a, b];
  }
  return hit;
}

function centroid(poly) {
  let area = 0, x = 0, y = 0;
  let [a, b] = poly[poly.length - 1];
  for (const [u, v] of poly) {
    const cross = a * v - b * u;
    area += cross;
    x += (a + u) * cross;
    y += (b + v) * cross;
    [a, b] = [u, v];
  }
  return [x / (3 * area), y / (3 * area)];
}

function labelRadius([x, y], polygon) {
  let [a, b] = polygon[polygon.length - 1], radius = Infinity;
  for (const [u, v] of polygon) {
    const length = Math.hypot(u - a, v - b);
    if (length > .0001) radius = Math.min(radius, Math.abs((x - a) * (v - b) - (y - b) * (u - a)) / length);
    [a, b] = [u, v];
  }
  return radius;
}

// Relax a Voronoi mosaic once, reserving its smallest cells as empty stones.
function pebbles(shape, answers) {
  const heart = shape === 'heart';
  const count = Math.max(heart ? 24 : 0, answers + Math.round(answers * .22));
  const r = Math.sqrt(count) * 54;
  const outline = shape === 'pebble' ? rect(-r, -r, 2*r, 2*r) : sequence(120, i => {
    const t = tau * i / 120;
    return heart ? [r * Math.sin(t) ** 3, r / 16 *
      (-13 * Math.cos(t) + 5 * Math.cos(2*t) + 2 * Math.cos(3*t) + Math.cos(4*t))] : polar(r, t);
  });
  // Pin two mirrored sites to split the concave notch down the middle.
  const sites = heart ? [[-32, outline[0][1] + 32], [32, outline[0][1] + 32]] : [];
  while (sites.length < count) {
    let best, score = -1;
    for (let candidate = 0; candidate < 6; candidate++) {
      let q;
      do {
        q = [r * (2 * Math.random() - 1), r * (2.1 * Math.random() - 1)];
      } while (!inside(q, outline));
      const d = Math.min(...sites.map(p => dist(q, p)));
      if (d > score) { best = q; score = d; }
    }
    sites.push(best);
  }
  const divide = points => points.map(site =>
    points.reduce((poly, other) => other === site ? poly : clip(poly, site, other), outline));
  const relaxed = divide(sites).map((poly, i) => {
    const c = centroid(poly);
    return (heart && i < 2) || !inside(c, poly) ? sites[i] : c;
  });
  return divide(relaxed).map((poly, i) => {
    const point = centroid(poly);
    const center = inside(point, poly) ? point : relaxed[i];
    const radius = labelRadius(center, poly);
    return {poly, center, radius, size: Math.min(50, radius * 1.27) * (.83 + Math.random() * .17)};
  }).sort((a, b) => b.radius - a.radius);
}

function honeycomb(answers) {
  const cells = [];
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) {
    const a = Math.sqrt(3) * 50 * (x + y/2), b = 75 * y;
    const poly = sequence(6, i => [a + 50*Math.sin(tau*i/6), b + 50*Math.cos(tau*i/6)]);
    cells.push({poly, center: [a, b], size: 46, weight: Math.hypot(a, b) + Math.random() * 23});
  }
  cells.sort((a, b) => a.weight - b.weight);
  return shuffle(cells.slice(0, Math.round(answers * 1.12)));
}

function target(answers) {
  const cells = [{poly: sequence(72, i => polar(95, i*tau/72)), center: [0, 0], size: 60}];
  // Split the remaining numbers among concentric rings in proportion to circumference.
  const rings = [];
  let total = 0;
  for (let r = 145; (1 + tau * total / 100) * 1.1 < answers; r += 100) {
    rings.push(r);
    total += r;
  }
  for (const r of rings) {
    const n = Math.round((answers - cells.length) * r / total);
    const offset = Math.random() * tau, step = tau / n;
    total -= r;
    for (let i = 0; i < n; i++) {
      const start = offset + step*i;
      const arc = radius => sequence(13, j => polar(radius, start + step*j/12));
      const poly = [...arc(r + 50), ...arc(r - 50).reverse()];
      cells.push({poly, center: polar(r, start + step/2), size: Math.min(48, r * step * .46)});
    }
  }
  return cells;
}

function triangles(n) {
  const cells = [];
  const h = Math.sqrt(3) * 50;
  for (let row = 0; row < n; row++) for (let j = -row; j <= row; j++) {
    const up = (j + row) % 2 === 0;
    const x = j * 50, y = (row + (up ? 1 : 0)) * h;
    const poly = [[x-50, y], [x, y + (up ? -h : h)], [x+50, y]];
    cells.push({poly, center: centroid(poly), size: 33});
  }
  return cells;
}

function bricks(n) {
  const cells = [];
  for (let y = 0; y < n; y++) {
    let left = 0;
    for (let x = 1; x <= n; x++) {
      const right = 130*x + (x === n ? 0 : (y % 2 ? 1 : -1) * (15 + Math.random() * 26));
      const poly = rect(left, 100*y, right-left, 100);
      cells.push({poly, center: [(left + right)/2, 100*y + 50], size: 48});
      left = right;
    }
  }
  return cells;
}

const point = p => p.map(a => a.toFixed(2)).join(',');
function rounded(poly, radius) {
  return poly.map((p, i) => {
    function cut(q) {
      const t = Math.min(.5, radius / dist(p,q));
      return point(q.map((v, k) => p[k] + t * (v - p[k])));
    }
    const a = cut(poly[(i + poly.length - 1) % poly.length]);
    const b = cut(poly[(i+1) % poly.length]);
    return (i === 0 ? 'M' : 'L') + a + 'Q' + point(p) + ' ' + b;
  }).join('') + 'Z';
}

export function shapeBoard(shape, n, labels = []) {
  const cells = shape === 'honeycomb' ? honeycomb(n*n) : shape === 'target' ? target(n*n)
    : shape === 'triangle' ? triangles(n) : shape === 'brick' ? bricks(n) : pebbles(shape, n*n);
  const radius = {triangle: 11, target: 8, brick: 14, honeycomb: 18}[shape] || 30;
  const vertices = cells.flatMap(c => c.poly);
  const xs = vertices.map(p => p[0]), ys = vertices.map(p => p[1]);
  const x = Math.min(...xs) - 3, y = Math.min(...ys) - 3;
  const width = Math.max(...xs) - x + 3, height = Math.max(...ys) - y + 3;
  const body = cells.map(({poly, center, size}, i) => {
    const label = labels[i];
    const path = '<path d="' + rounded(poly, radius) + '"/>';
    if (!label) return path;
    return `<g data-cell="${i}" role="button" tabindex="0" aria-label="${label}">${path}
      <text x="${center[0]}" y="${center[1] + size*.35}" font-size="${size}">${label}</text></g>`;
  }).join('');
  return `<svg class="tr-shape" viewBox="${x} ${y} ${width} ${height}">${body}</svg>`;
}
