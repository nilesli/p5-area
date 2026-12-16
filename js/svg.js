/* 小五面積温習 · SVG 繪圖（程式繪製，無課本掃描） */
(function (global) {
  const P5Area = global.P5Area = global.P5Area || {};

  const VW = 440;
  const VH = 400;
  const MARGIN = 62;
  const VIEW_PAD = 8;
  const LABEL_GAP = 10;
  const LINE_GAP = 6;

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function mul(v, k) { return [v[0] * k, v[1] * k]; }
  function len(v) { return Math.hypot(v[0], v[1]); }
  function norm(v) {
    const L = len(v) || 1;
    return [v[0] / L, v[1] / L];
  }
  function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1]; }

  function collectPts(geo) {
    const pts = [];
    (geo.vertices || []).forEach(function (p) { pts.push(p); });
    if (geo.heightSeg) {
      pts.push(geo.heightSeg.a, geo.heightSeg.b);
      if (geo.heightSeg.extendBase) {
        pts.push(geo.heightSeg.extendBase[0], geo.heightSeg.extendBase[1]);
      }
    }
    (geo.dimensions || []).forEach(function (d) { pts.push(d.a, d.b); });
    (geo.extras || []).forEach(function (e) { pts.push(e.a, e.b); });
    return pts;
  }

  /* Math (y-up, cm) → SVG (y-down, fitted). */
  function makeTransform(geo, margin) {
    margin = margin == null ? MARGIN : margin;
    const pts = collectPts(geo);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach(function (p) {
      if (!p) return;
      minX = Math.min(minX, p[0]);
      minY = Math.min(minY, p[1]);
      maxX = Math.max(maxX, p[0]);
      maxY = Math.max(maxY, p[1]);
    });
    if (!isFinite(minX)) {
      minX = 0; minY = 0; maxX = 10; maxY = 10;
    }
    /* Pad in cm-space so dimension lines have room after scale. */
    const padCm = 0.7;
    minX -= padCm; minY -= padCm; maxX += padCm; maxY += padCm;
    const w = Math.max(0.5, maxX - minX);
    const h = Math.max(0.5, maxY - minY);
    const innerW = VW - 2 * margin;
    const innerH = VH - 2 * margin;
    const scale = Math.min(innerW / w, innerH / h);
    const ox = margin + (innerW - w * scale) / 2;
    const oy = margin + (innerH - h * scale) / 2;
    function T(p) {
      return [
        ox + (p[0] - minX) * scale,
        VH - (oy + (p[1] - minY) * scale)
      ];
    }
    return { T: T, scale: scale };
  }

  function polyPoints(verts, T) {
    return verts.map(function (p) {
      const q = T(p);
      return q[0].toFixed(2) + ',' + q[1].toFixed(2);
    }).join(' ');
  }

  function lineEl(a, b, attrs) {
    let s = '<line x1="' + a[0].toFixed(2) + '" y1="' + a[1].toFixed(2) +
      '" x2="' + b[0].toFixed(2) + '" y2="' + b[1].toFixed(2) + '"';
    Object.keys(attrs).forEach(function (k) {
      s += ' ' + k + '="' + esc(attrs[k]) + '"';
    });
    return s + ' />';
  }

  function textEl(x, y, str, attrs, box) {
    let s = '<text x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '"';
    Object.keys(attrs).forEach(function (k) {
      s += ' ' + k + '="' + esc(attrs[k]) + '"';
    });
    if (box) {
      s += ' data-lw="' + box.w.toFixed(1) + '" data-lh="' + box.h.toFixed(1) + '"';
    }
    return s + '>' + esc(str) + '</text>';
  }

  function rightAngleMark(ra, T, scale, color, vertsMath, exteriorFoot) {
    if (!ra) return { svg: '', segs: [] };
    let size = Math.max(10, Math.min(18, 0.35 * scale));
    let u = norm(ra.v1);
    let v = norm(ra.v2);
    if (vertsMath && vertsMath.length >= 3) {
      const corner = ra.corner;
      function insideProbe(uu, vv) {
        return pointInPoly(add(corner, add(mul(uu, 0.35), mul(vv, 0.35))), vertsMath);
      }
      if (!insideProbe(u, v)) {
        const trials = [
          [u, mul(v, -1)], [mul(u, -1), v], [mul(u, -1), mul(v, -1)],
          [v, u], [v, mul(u, -1)], [mul(v, -1), u], [mul(v, -1), mul(u, -1)]
        ];
        let found = false;
        for (let ti = 0; ti < trials.length; ti++) {
          const uu = norm(trials[ti][0]);
          const vv = norm(trials[ti][1]);
          if (Math.abs(dot(uu, vv)) > 0.15) continue;
          if (insideProbe(uu, vv)) { u = uu; v = vv; found = true; break; }
        }
        if (!found) {
          /* Exterior height: aim bisector toward the polygon, never
             flip the altitude alone (that draws below the extension). */
          const cen = centroidOf(vertsMath);
          const toCen = sub(cen, corner);
          let bestU = u, bestV = v, bestScore = -Infinity;
          const bases = [[u, v], [v, u]];
          for (let bi = 0; bi < bases.length; bi++) {
            const u0 = bases[bi][0], v0 = bases[bi][1];
            const signs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
            for (let si = 0; si < signs.length; si++) {
              const uu = mul(u0, signs[si][0]);
              const vv = mul(v0, signs[si][1]);
              if (Math.abs(dot(uu, vv)) > 0.15) continue;
              const score = dot(add(uu, vv), toCen);
              if (score > bestScore) {
                bestScore = score;
                bestU = norm(uu);
                bestV = norm(vv);
              }
            }
          }
          u = bestU; v = bestV;
        }
      }
    }
    let c = T(ra.corner);
    let svgStroke = null;
    const uS = [u[0], -u[1]];
    const vS = [v[0], -v[1]];
    /* Exterior feet sit just past a slanted leg. If that leg would cross or
       graze the square (centreline OR stroke), shrink the square IN PLACE at
       the foot. The corner never moves: the mark stays inside the right angle,
       above the extension, on the shape side of the height. (a18 slid marks
       along the extension onto the outside; that is removed.) */
    /* a19b: also covers feet whose height is not flagged exterior (base-side
       s20/s24/s26, trap s6): shrink only when a slant would cross/graze. */
    if (vertsMath && vertsMath.length >= 2) {
      const polySw = 2.6;
      const gap = 0.35;
      /* Thin the marker stroke slightly for small squares so the outline
         stays crisp; never below 1.15 px. */
      function strokeFor(s) {
        return s >= 7 ? 2 : Math.max(1.15, Math.min(1.55, s * 0.3));
      }
      function padFor(s) {
        return strokeFor(s) * 0.5 + polySw * 0.5 + gap;
      }
      function toUV(P, origin) {
        const d = sub(P, origin);
        return [dot(d, uS), dot(d, vS)];
      }
      function distPtSegLocal(p, a, b) {
        const ab = sub(b, a);
        const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
        return len(sub(p, add(a, mul(ab, t))));
      }
      function isArmEdge(A, B, origin) {
        const dir = norm(sub(B, A));
        if (len(dir) < 1e-9) return true;
        const alongU = Math.abs(dot(dir, uS)) > 0.92;
        const alongV = Math.abs(dot(dir, vS)) > 0.92;
        if (!alongU && !alongV) return false;
        return distPtSegLocal(origin, A, B) < 2.5;
      }
      /* Exact min distance from segment AB to the square [0,s]x[0,s] in the
         (uS,vS) frame at origin. 0 = segment touches / enters the square. */
      function ptRect(px, py, s) {
        const cx = Math.max(0, Math.min(s, px));
        const cy = Math.max(0, Math.min(s, py));
        return Math.hypot(px - cx, py - cy);
      }
      function cross(ax, ay, bx, by) { return ax * by - ay * bx; }
      function segHit(p, q, a, b) {
        const d1 = cross(q[0] - p[0], q[1] - p[1], a[0] - p[0], a[1] - p[1]);
        const d2 = cross(q[0] - p[0], q[1] - p[1], b[0] - p[0], b[1] - p[1]);
        const d3 = cross(b[0] - a[0], b[1] - a[1], p[0] - a[0], p[1] - a[1]);
        const d4 = cross(b[0] - a[0], b[1] - a[1], q[0] - a[0], q[1] - a[1]);
        return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
      }
      function segRectDist(p, q, s) {
        const inside = (x, y) => x >= 0 && x <= s && y >= 0 && y <= s;
        if (inside(p[0], p[1]) || inside(q[0], q[1])) return 0;
        const R = [[0, 0], [s, 0], [s, s], [0, s]];
        for (let k = 0; k < 4; k++) {
          if (segHit(p, q, R[k], R[(k + 1) % 4])) return 0;
        }
        let md = Math.min(ptRect(p[0], p[1], s), ptRect(q[0], q[1], s));
        for (let k = 0; k < 4; k++) md = Math.min(md, distPtSegLocal(R[k], p, q));
        return md;
      }
      function minClearance(origin, s) {
        let md = 99;
        for (let i = 0; i < vertsMath.length; i++) {
          const A = T(vertsMath[i]);
          const B = T(vertsMath[(i + 1) % vertsMath.length]);
          if (isArmEdge(A, B, origin)) continue;
          const d = segRectDist(toUV(A, origin), toUV(B, origin), s);
          if (d < md) md = d;
        }
        return md;
      }
      function fits(origin, s) {
        return minClearance(origin, s) >= padFor(s);
      }
      if (!fits(c, size)) {
        let lo = 0, hi = size;
        for (let it = 0; it < 30; it++) {
          const mid = (lo + hi) / 2;
          if (fits(c, mid)) lo = mid;
          else hi = mid;
        }
        const fitted = lo - 0.1;
        /* a19c: a right-angle mark must stay a readable square (~7–10px).
           If the largest clear square at this foot is under 7px, do NOT
           shrink to a dot. Keep the original readable size, inside the
           angle at the same foot (no slide across the height). */
        if (fitted < 7) {
          rightAngleMark.cannotFit = true;
        } else {
          size = fitted;
          rightAngleMark.cannotFit = false;
        }
      }
      rightAngleMark.lastFit = size;
      svgStroke = strokeFor(size);
    }
    const p1 = add(c, mul(uS, size));
    const p2 = add(p1, mul(vS, size));
    const p3 = add(c, mul(vS, size));
    const sw = svgStroke != null ? svgStroke : 2;
    const svg = '<polyline fill="none" stroke="' + color + '" stroke-width="' + sw +
      '" points="' +
      p1[0].toFixed(2) + ',' + p1[1].toFixed(2) + ' ' +
      p2[0].toFixed(2) + ',' + p2[1].toFixed(2) + ' ' +
      p3[0].toFixed(2) + ',' + p3[1].toFixed(2) + '" />';
    return { svg: svg, segs: [[c, p1], [p1, p2], [p2, p3], [p3, c]] };
  }
  function isBaseRole(role) {
    return role === '底' || role === '上底' || role === '下底' || role === '長';
  }

  function isSameSeg(d, seg) {
    if (!d || !seg) return false;
    function near(p, q) {
      return Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.2;
    }
    return (near(d.a, seg.a) && near(d.b, seg.b)) || (near(d.a, seg.b) && near(d.b, seg.a));
  }

  function pointOnSeg(p, a, b, tol) {
    tol = tol == null ? 0.15 : tol;
    return distPtSeg(p, a, b) < tol;
  }

  /* True when the altitude already coincides with a solid polygon side. */
  function heightIsPolygonSide(geo) {
    const h = geo && geo.heightSeg;
    const verts = geo && geo.vertices;
    if (!h || !verts || verts.length < 2) return false;
    for (let i = 0; i < verts.length; i++) {
      const A = verts[i], B = verts[(i + 1) % verts.length];
      if (pointOnSeg(h.a, A, B, 0.15) && pointOnSeg(h.b, A, B, 0.15)) return true;
    }
    return false;
  }

  function measureText(str, fontSize) {
    let w = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charAt(i);
      const code = ch.charCodeAt(0);
      if (ch === ' ') w += fontSize * 0.36;
      else if (code > 127) w += fontSize * 1.08;
      else if (ch >= '0' && ch <= '9') w += fontSize * 0.70;
      else w += fontSize * 0.80;
    }
    return { w: w + 5, h: fontSize * 1.28 + 3 };
  }

  function boxFromCenter(x, y, size) {
    return {
      x: x - size.w / 2,
      y: y - size.h / 2,
      w: size.w,
      h: size.h,
      cx: x,
      cy: y
    };
  }

  function inflate(box, g) {
    return { x: box.x - g, y: box.y - g, w: box.w + 2 * g, h: box.h + 2 * g };
  }

  function boxesOverlap(a, b, gap) {
    const A = inflate(a, gap / 2);
    const B = inflate(b, gap / 2);
    return A.x < B.x + B.w && A.x + A.w > B.x && A.y < B.y + B.h && A.y + A.h > B.y;
  }

  function boxGap(a, b) {
    const gapX = (a.x + a.w <= b.x) ? b.x - (a.x + a.w) : (b.x + b.w <= a.x) ? a.x - (b.x + b.w) : 0;
    const gapY = (a.y + a.h <= b.y) ? b.y - (a.y + a.h) : (b.y + b.h <= a.y) ? a.y - (b.y + b.h) : 0;
    const no = (a.x + a.w <= b.x) || (b.x + b.w <= a.x) || (a.y + a.h <= b.y) || (b.y + b.h <= a.y);
    if (!no) return 0;
    return (gapX === 0 || gapY === 0) ? gapX + gapY : Math.hypot(gapX, gapY);
  }

  function boxInView(box, pad) {
    pad = pad == null ? VIEW_PAD : pad;
    return box.x >= pad && box.y >= pad && box.x + box.w <= VW - pad && box.y + box.h <= VH - pad;
  }

  function distPtSeg(p, a, b) {
    const ab = sub(b, a);
    const L2 = ab[0] * ab[0] + ab[1] * ab[1];
    if (L2 < 1e-9) return len(sub(p, a));
    let t = ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / L2;
    t = Math.max(0, Math.min(1, t));
    return len(sub(p, [a[0] + t * ab[0], a[1] + t * ab[1]]));
  }

  /* Two segments run along the same line (e.g. a right-trapezium leg that is also the height). */
  function segsCoincide(a, b, c, d, tol) {
    tol = tol == null ? 6 : tol;
    return (distPtSeg(a, c, d) < tol && distPtSeg(b, c, d) < tol) ||
      (distPtSeg(c, a, b) < tol && distPtSeg(d, a, b) < tol);
  }

  function pointInRect(p, box) {
    return p[0] >= box.x && p[0] <= box.x + box.w && p[1] >= box.y && p[1] <= box.y + box.h;
  }

  function orient(a, b, c) {
    const v = (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1]);
    if (Math.abs(v) < 1e-9) return 0;
    return v > 0 ? 1 : 2;
  }

  function onSeg(a, b, c) {
    return Math.min(a[0], b[0]) - 1e-6 <= c[0] && c[0] <= Math.max(a[0], b[0]) + 1e-6 &&
      Math.min(a[1], b[1]) - 1e-6 <= c[1] && c[1] <= Math.max(a[1], b[1]) + 1e-6;
  }

  function segsIntersect(p1, q1, p2, q2) {
    const o1 = orient(p1, q1, p2);
    const o2 = orient(p1, q1, q2);
    const o3 = orient(p2, q2, p1);
    const o4 = orient(p2, q2, q1);
    if (o1 !== o2 && o3 !== o4) return true;
    if (o1 === 0 && onSeg(p1, q1, p2)) return true;
    if (o2 === 0 && onSeg(p1, q1, q2)) return true;
    if (o3 === 0 && onSeg(p2, q2, p1)) return true;
    if (o4 === 0 && onSeg(p2, q2, q1)) return true;
    return false;
  }

  function distPtRect(p, box) {
    const cx = Math.max(box.x, Math.min(p[0], box.x + box.w));
    const cy = Math.max(box.y, Math.min(p[1], box.y + box.h));
    return Math.hypot(p[0] - cx, p[1] - cy);
  }

  function segHitsRect(a, b, box) {
    if (pointInRect(a, box) || pointInRect(b, box)) return true;
    const x2 = box.x + box.w, y2 = box.y + box.h;
    return segsIntersect(a, b, [box.x, box.y], [x2, box.y]) ||
      segsIntersect(a, b, [x2, box.y], [x2, y2]) ||
      segsIntersect(a, b, [x2, y2], [box.x, y2]) ||
      segsIntersect(a, b, [box.x, y2], [box.x, box.y]);
  }

  function distBoxSeg(box, a, b) {
    if (segHitsRect(a, b, box)) return 0;
    const corners = [
      [box.x, box.y], [box.x + box.w, box.y],
      [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]
    ];
    let d = Infinity;
    for (let i = 0; i < 4; i++) d = Math.min(d, distPtSeg(corners[i], a, b));
    d = Math.min(d, distPtRect(a, box), distPtRect(b, box));
    return d;
  }

  function svgOutward(d) {
    const a = d._a, b = d._b;
    const along = sub(b, a);
    let n = d.outward ? [d.outward[0], -d.outward[1]] : [-along[1], along[0]];
    return norm(n);
  }

  function formatDimParts(d, showRoles) {
    const unit = P5Area.UNIT;
    const role = (showRoles && d.role && !d.isDistractor) ? d.role : '';
    return { role: role, num: String(d.value), unit: unit };
  }

  function formatDimLabel(d, showRoles) {
    const parts = formatDimParts(d, showRoles);
    const num = parts.num + ' ' + parts.unit;
    if (parts.role) return parts.role + ' ' + num;
    return num;
  }

  function measureStacked(parts, fontSize, flat) {
    flat = flat || !!(parts && parts.flat);
    const lines = [];
    if (flat) {
      /* Keep short altitudes on one line, including reveal role names. */
      const head = parts.role ? (parts.role + ' ') : '';
      lines.push(head + parts.num + ' ' + parts.unit);
    } else {
      if (parts.role) lines.push(parts.role);
      lines.push(parts.num);
      lines.push(parts.unit);
    }
    let maxW = 0;
    for (let i = 0; i < lines.length; i++) {
      const m = measureText(lines[i], fontSize);
      if (m.w > maxW) maxW = m.w;
    }
    const lineH = fontSize * 0.92;
    return { w: maxW + 2, h: lineH * lines.length + 2, lines: lines, lineH: lineH };
  }

  function textStacked(x, y, parts, attrs, box, fontSize) {
    const m = measureStacked(parts, fontSize);
    const lines = m.lines;
    const lineH = m.lineH;
    const top = y - (lines.length - 1) * lineH / 2;
    let out = '<text x="' + x.toFixed(2) + '" y="' + top.toFixed(2) + '"';
    Object.keys(attrs).forEach(function (k) {
      out += ' ' + k + '="' + esc(attrs[k]) + '"';
    });
    if (box) {
      out += ' data-lw="' + box.w.toFixed(1) + '" data-lh="' + box.h.toFixed(1) + '"';
    }
    out += '>';
    for (let i = 0; i < lines.length; i++) {
      if (i === 0) out += esc(lines[i]);
      else out += '<tspan x="' + x.toFixed(2) + '" dy="' + lineH.toFixed(2) + '">' + esc(lines[i]) + '</tspan>';
    }
    return out + '</text>';
  }

  function dimColor(d, reveal) {
    if (reveal && !d.isDistractor && isBaseRole(d.role)) return P5Area.COLOR_BASE;
    if (reveal && !d.isDistractor && d.role === '高') return P5Area.COLOR_HEIGHT;
    return P5Area.COLOR_DIM;
  }

  function dimClass(d, reveal) {
    if (reveal && !d.isDistractor && isBaseRole(d.role)) return P5Area.CLASS_BASE;
    if (reveal && !d.isDistractor && d.role === '高') return P5Area.CLASS_HEIGHT;
    return '';
  }

  function fontFor() {
    return 'Noto Sans CJK TC, Noto Sans TC, PingFang TC, Microsoft JhengHei, sans-serif';
  }

  function buildBracket(a, b, n, offset) {
    const a2 = add(a, mul(n, offset));
    const b2 = add(b, mul(n, offset));
    const tick = 6;
    const u = norm(sub(b, a));
    const segs = [
      [a, a2],
      [b, b2],
      [a2, b2],
      [add(a2, mul(u, -tick / 2)), add(a2, mul(u, tick / 2))],
      [add(b2, mul(u, -tick / 2)), add(b2, mul(u, tick / 2))]
    ];
    return { a2: a2, b2: b2, segs: segs, kind: 'bracket' };
  }

  function buildDoubleArrow(a, b, n, offset) {
    const a2 = add(a, mul(n, offset));
    const b2 = add(b, mul(n, offset));
    const u = norm(sub(b, a));
    const ah = 8;
    const aw = 4;
    const segs = [
      [a2, b2],
      [a2, add(a2, add(mul(u, ah), mul(n, aw)))],
      [a2, add(a2, add(mul(u, ah), mul(n, -aw)))],
      [b2, add(b2, add(mul(u, -ah), mul(n, aw)))],
      [b2, add(b2, add(mul(u, -ah), mul(n, -aw)))]
    ];
    return { a2: a2, b2: b2, segs: segs, kind: 'arrow' };
  }

  function pointInPoly(pt, verts) {
    let inside = false;
    for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
      const xi = verts[i][0], yi = verts[i][1];
      const xj = verts[j][0], yj = verts[j][1];
      const denom = (yj - yi) || 1e-12;
      const intersect = ((yi > pt[1]) !== (yj > pt[1])) &&
        (pt[0] < (xj - xi) * (pt[1] - yi) / denom + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function scoreCandidate(box, prefer, segs, boxes, ownSegs, labelGap, lineGap, extra) {
    extra = extra || {};
    if (!boxInView(box)) return { hard: true, collide: true, score: 1e9 };
    let i;
    let collide = false;
    for (i = 0; i < boxes.length; i++) {
      if (boxesOverlap(box, boxes[i], labelGap)) return { hard: true, collide: true, score: 1e8 };
    }
    let score = 0;
    if (prefer) score += 0.12 * Math.hypot(box.cx - prefer[0], box.cy - prefer[1]);
    function consider(seg, isOwn) {
      const d = distBoxSeg(box, seg[0], seg[1]);
      let need;
      if (isOwn) need = Math.max(4, lineGap - 1);
      else if (extra.softNonOwnGap != null) need = extra.softNonOwnGap;
      else need = lineGap;
      if (d < need) {
        collide = true;
        score += 180 + (need - d) * 24;
      }
      else if (d < need + 6) score += (need + 6 - d) * 2;
    }
    for (i = 0; i < segs.length; i++) consider(segs[i], false);
    if (ownSegs) {
      for (i = 0; i < ownSegs.length; i++) consider(ownSegs[i], true);
    }
    if (extra.hardPolyEdges && extra.hardPolyEdges.length) {
      const gap = extra.hardPolyEdgeGap != null ? extra.hardPolyEdgeGap : 3;
      for (let hi = 0; hi < extra.hardPolyEdges.length; hi++) {
        const hs = extra.hardPolyEdges[hi];
        const hd = distBoxSeg(box, hs[0], hs[1]);
        if (hd < gap) {
          /* Soft but heavy: exterior still needs an arrow-side seat. */
          collide = true;
          score += 900 + (gap - hd) * 90;
        }
      }
    }
    let insideForbidden = false;
    if (extra.preferOutsideVerts && pointInPoly([box.cx, box.cy], extra.preferOutsideVerts)) {
      /* Exterior height length belongs outside the shape, beside the dashed height. */
      insideForbidden = true;
      score += 520;
    }
    if (extra.arrowSideN && extra.anchorSeg) {
      /* Exterior length must sit on the same side of the altitude as the double arrow. */
      const midA = [
        (extra.anchorSeg[0][0] + extra.anchorSeg[1][0]) / 2,
        (extra.anchorSeg[0][1] + extra.anchorSeg[1][1]) / 2
      ];
      const side = (box.cx - midA[0]) * extra.arrowSideN[0] + (box.cy - midA[1]) * extra.arrowSideN[1];
      if (side < 4) {
        return {
          hard: true, collide: true,
          insideForbidden: insideForbidden, outsideForbidden: false,
          score: 2.2e8 + Math.max(0, 4 - side) * 40
        };
      }
    }
    if (extra.banAboveY != null && box.cy < extra.banAboveY) {
      return {
        hard: true, collide: true,
        insideForbidden: insideForbidden, outsideForbidden: false,
        score: 2.5e8 + (extra.banAboveY - box.cy) * 40
      };
    }
    if (extra.banBelowY != null && box.cy > extra.banBelowY) {
      return {
        hard: true, collide: true,
        insideForbidden: insideForbidden, outsideForbidden: false,
        score: 2.5e8 + (box.cy - extra.banBelowY) * 40
      };
    }
    if (extra.bracketSeg) {
      const dBr = distPtSeg([box.cx, box.cy], extra.bracketSeg[0], extra.bracketSeg[1]);
      const bMax = extra.bracketMax != null ? extra.bracketMax : 32;
      if (dBr > bMax) {
        if (extra.bracketHard) {
          return {
            hard: true, collide: true,
            insideForbidden: insideForbidden, outsideForbidden: false,
            score: 2.3e8 + (dBr - bMax) * 30
          };
        }
        score += (dBr - bMax) * 22;
      } else {
        score += dBr * 1.2;
      }
    }
    let outsideForbidden = false;
    if (extra.preferInsideVerts || extra.preferInsideVertsSoft) {
      const poly = extra.preferInsideVerts || extra.preferInsideVertsSoft;
      const softInside = !!extra.preferInsideVertsSoft && !extra.preferInsideVerts;
      if (!pointInPoly([box.cx, box.cy], poly)) {
        /* Interior height stays inside when a clear inside place exists.
           Soft mode (very flat / narrow) allows outside beside the altitude. */
        if (!softInside) {
          outsideForbidden = true;
          score += 1200;
        } else {
          score += 180;
        }
      } else {
        score -= softInside ? 40 : 60;
        const corners = [
          [box.x + 1, box.y + 1],
          [box.x + box.w - 1, box.y + 1],
          [box.x + 1, box.y + box.h - 1],
          [box.x + box.w - 1, box.y + box.h - 1]
        ];
        let cornerOut = 0;
        for (let i = 0; i < 4; i++) {
          if (!pointInPoly(corners[i], poly)) { score += softInside ? 70 : 55; cornerOut++; }
        }
        /* Any corner outside means the glyph may be cut by an edge. */
        if (cornerOut && !softInside) {
          collide = true;
          score += 200 + cornerOut * 40;
        }
        /* Stay off the sides so the height is not read as a side length. */
        let minEdge = Infinity;
        for (let k = 0; k < poly.length; k++) {
          const de = distPtSeg([box.cx, box.cy], poly[k], poly[(k + 1) % poly.length]);
          if (de < minEdge) minEdge = de;
        }
        const edgePad = softInside ? 14 : 20;
        if (minEdge < edgePad) score += (edgePad - minEdge) * (softInside ? 14 : 12);
      }
    }
    if (extra.minOtherGap && boxes && boxes.length) {
      for (i = 0; i < boxes.length; i++) {
        const g = boxGap(box, boxes[i]);
        if (g < extra.minOtherGap) score += 160 + (extra.minOtherGap - g) * 16;
      }
    }
    if (extra.flipPenalty) score += extra.flipPenalty;
    if (extra.keepAlongSeg) {
      const ka = extra.keepAlongSeg[0];
      const kb = extra.keepAlongSeg[1];
      const ab = sub(kb, ka);
      const L2 = ab[0] * ab[0] + ab[1] * ab[1];
      const hlen = Math.sqrt(L2) || 1;
      const t = ((box.cx - ka[0]) * ab[0] + (box.cy - ka[1]) * ab[1]) / (L2 || 1);
      const pad = extra.keepAlongPad != null ? extra.keepAlongPad : 0.12;
      /* Core band (exterior): stay mid-span. When core is 0, pad alone allows
         a short past-foot overhang so a label can sit outside beside the height. */
      const core = extra.keepAlongCore != null ? extra.keepAlongCore : 0;
      let lo = core > 0 ? core : -pad;
      let hi = core > 0 ? (1 - core) : (1 + pad);
      if (extra.keepAlongMinT != null) lo = Math.max(lo, extra.keepAlongMinT);
      if (extra.keepAlongMaxT != null) hi = Math.min(hi, extra.keepAlongMaxT);
      if (t < lo || t > hi) {
        const over = t < lo ? lo - t : t - hi;
        if (extra.keepAlongHard || core > 0) {
          return {
            hard: true, collide: true,
            insideForbidden: insideForbidden, outsideForbidden: outsideForbidden,
            score: 2.4e8 + over * hlen * 30
          };
        }
        score += 1200 + over * hlen * 14;
      } else {
        const midW = extra.keepAlongMidWeight != null ? extra.keepAlongMidWeight : 36;
        score += Math.abs(t - 0.5) * midW;
      }
    }
    if (extra.anchorSeg) {
      const dAnchor = distPtSeg([box.cx, box.cy], extra.anchorSeg[0], extra.anchorSeg[1]);
      const maxD = extra.anchorMax != null ? extra.anchorMax : 46;
      if (dAnchor > maxD) {
        if (extra.anchorHard !== false) {
          return { hard: true, collide: true, insideForbidden: insideForbidden, outsideForbidden: outsideForbidden, score: 1.5e8 + (dAnchor - maxD) * 20 };
        }
        score += (dAnchor - maxD) * 14;
      } else {
        const pull = extra.anchorPull != null ? extra.anchorPull : 0.4;
        score += dAnchor * pull;
      }
      if (extra.polyVerts) {
        const pt = [box.cx, box.cy];
        const poly = extra.polyVerts;
        let minForeign = Infinity;
        for (let k = 0; k < poly.length; k++) {
          const ea = poly[k];
          const eb = poly[(k + 1) % poly.length];
          if (segsCoincide(ea, eb, extra.anchorSeg[0], extra.anchorSeg[1], 6)) continue;
          const skips = extra.skipSegs || [];
          let skipped = false;
          for (let si = 0; si < skips.length; si++) {
            if (segsCoincide(ea, eb, skips[si][0], skips[si][1], 6)) {
              skipped = true;
              break;
            }
          }
          if (skipped) continue;
          const de = distPtSeg(pt, ea, eb);
          if (de < minForeign) minForeign = de;
        }
        const more = extra.foreignSegs || [];
        const skips = extra.skipSegs || [];
        for (let fi = 0; fi < more.length; fi++) {
          const fs = more[fi];
          if (segsCoincide(fs[0], fs[1], extra.anchorSeg[0], extra.anchorSeg[1], 6)) continue;
          let skipped = false;
          for (let si = 0; si < skips.length; si++) {
            if (segsCoincide(fs[0], fs[1], skips[si][0], skips[si][1], 6)) { skipped = true; break; }
          }
          if (skipped) continue;
          const de = distPtSeg(pt, fs[0], fs[1]);
          if (de < minForeign) minForeign = de;
        }
        if (minForeign < Infinity) {
          /* Closer to another edge/bracket than to its own segment looks like a base label. */
          if (minForeign < dAnchor) {
            return { hard: true, collide: true, insideForbidden: insideForbidden, outsideForbidden: outsideForbidden, score: 2e8 + (dAnchor - minForeign) * 20 };
          }
          if (minForeign < dAnchor + 12) score += (dAnchor + 12 - minForeign) * 10;
        }
      }
    }
    return { hard: !!(collide || insideForbidden || outsideForbidden || score >= 1e7), collide: collide, insideForbidden: insideForbidden, outsideForbidden: outsideForbidden, score: score };
  }

  function pickPlacement(cands, segs, boxes, labelGap, lineGap) {
    let best = null;
    let i;
    for (i = 0; i < cands.length; i++) {
      const c = cands[i];
      const ev = scoreCandidate(c.box, c.prefer, segs, boxes, c.ownSegs, labelGap, lineGap, c.extra);
      c._ev = ev;
      if (!best || ev.score < best._ev.score) best = c;
    }
    /* Prefer a placement that does not touch a line or another label.
       Preference penalties can exceed 180 without an actual overlap, so
       do not treat every high score as a collision. */
    let bestClear = null;
    for (i = 0; i < cands.length; i++) {
      const ev = cands[i]._ev;
      if (ev && !ev.collide && !ev.insideForbidden && !ev.outsideForbidden && (!bestClear || ev.score < bestClear._ev.score)) {
        bestClear = cands[i];
      }
    }
    if (bestClear) return bestClear;
    /* No preferred clear spot. Keep a non-overlapping label, even if it is
       on the other side of the outline, before accepting an overlap. */
    let bestOpen = null;
    for (i = 0; i < cands.length; i++) {
      const ev = cands[i]._ev;
      if (ev && !ev.collide && !ev.insideForbidden && (!bestOpen || ev.score < bestOpen._ev.score)) {
        bestOpen = cands[i];
      }
    }
    if (!bestOpen) {
      for (i = 0; i < cands.length; i++) {
        const ev = cands[i]._ev;
        if (ev && !ev.collide && (!bestOpen || ev.score < bestOpen._ev.score)) {
          bestOpen = cands[i];
        }
      }
    }
    if (bestOpen) return bestOpen;
    let bestSoft = null;
    for (i = 0; i < cands.length; i++) {
      if (!cands[i]._ev.hard && (!bestSoft || cands[i]._ev.score < bestSoft._ev.score)) {
        bestSoft = cands[i];
      }
    }
    if (bestSoft) return bestSoft;
    /* Last resort: never pick an insideForbidden seat when any outside cand exists
       (exterior height must not fall inside the polygon). */
    let bestOutside = null;
    for (i = 0; i < cands.length; i++) {
      const ev = cands[i]._ev;
      if (!ev || ev.insideForbidden) continue;
      if (!bestOutside || ev.score < bestOutside._ev.score) bestOutside = cands[i];
    }
    return bestOutside || best;
  }

  function alongCandidates(a, b, n, size, prefer, ownSegs, compact) {
    const out = [];
    const ts = [0.50, 0.38, 0.62, 0.28, 0.72, 0.22, 0.78, 0.16, 0.84, 0.44, 0.56, 0.34, 0.66, 0.12, 0.88];
    const dists = compact
      ? [10, 13, 16, 20, 24, 28, 34, 8]
      : [10, 14, 18, 12, 22, 26, 32, 38];
    const signs = [1, -1];
    let ti, di, si;
    for (ti = 0; ti < ts.length; ti++) {
      const p = add(a, mul(sub(b, a), ts[ti]));
      for (si = 0; si < 2; si++) {
        const nn = mul(n, signs[si]);
        for (di = 0; di < dists.length; di++) {
          const pos = add(p, mul(nn, dists[di]));
          out.push({
            pos: pos,
            box: boxFromCenter(pos[0], pos[1], size),
            prefer: prefer,
            ownSegs: ownSegs,
            offset: dists[di],
            sign: signs[si],
            t: ts[ti]
          });
        }
      }
    }
    return out;
  }

  function centroidOf(verts) {
    let x = 0, y = 0;
    for (let i = 0; i < verts.length; i++) {
      x += verts[i][0];
      y += verts[i][1];
    }
    const n = verts.length || 1;
    return [x / n, y / n];
  }

  /* Height length text prefers the polygon interior so it is not mistaken for a side. */
  function heightCandidates(d, compact, verts, exterior) {
    const out = [];
    const a = d._a, b = d._b;
    const size = d._size;
    const ownSegs = [[a, b]];
    const C = centroidOf(verts);
    const midH = mid(a, b);
    let inward = sub(C, midH);
    const iLen = Math.hypot(inward[0], inward[1]);
    if (iLen < 1.5) {
      inward = mul(d._n, -1);
      if (!pointInPoly(add(midH, mul(inward, 10)), verts)) inward = d._n.slice();
      inward = norm(inward);
    } else {
      inward = mul(inward, 1 / iLen);
    }
    /* If the centroid lies on the altitude, the centroid direction is parallel
       to the height and would leave the label sitting on the dashed line. */
    const hdir = norm(sub(b, a));
    const cross = Math.abs(inward[0] * hdir[1] - inward[1] * hdir[0]);
    if (cross < 0.35) {
      let perp = [-hdir[1], hdir[0]];
      if (!pointInPoly(add(midH, mul(perp, 10)), verts)) perp = mul(perp, -1);
      if (!pointInPoly(add(midH, mul(perp, 10)), verts)) {
        perp = [-hdir[1], hdir[0]];
      }
      inward = norm(perp);
    }
    const sideDir = exterior ? mul(inward, -1) : inward;
    const stepped = add(midH, mul(sideDir, compact ? 16 : 22));
    let prefer;
    if (exterior) {
      prefer = pointInPoly(stepped, verts) ? add(midH, mul(sideDir, compact ? 28 : 36)) : stepped;
    } else {
      prefer = pointInPoly(stepped, verts) ? stepped : C;
    }
    const seen = {};
    function push(pos) {
      const key = Math.round(pos[0]) + ',' + Math.round(pos[1]);
      if (seen[key]) return;
      seen[key] = 1;
      out.push({
        pos: pos,
        box: boxFromCenter(pos[0], pos[1], size),
        prefer: prefer,
        ownSegs: ownSegs
      });
    }
    const ts = compact
      ? [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82]
      : [0.5, 0.4, 0.6, 0.32, 0.68, 0.24, 0.76, 0.16, 0.84, 0.12, 0.88];
    const offs = compact
      ? [10, 14, 18, 22, 26, 32, 40, 50, 62, 8, 74]
      : [12, 16, 20, 24, 28, 34, 42, 52, 64, 80, 10, 96, 112];
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      const p0 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      for (let j = 0; j < offs.length; j++) {
        push(add(p0, mul(sideDir, offs[j])));
        if (exterior) push(add(p0, mul(inward, offs[j])));
      }
    }
    const maxWalk = compact ? 28 : 36;
    const walkSteps = [0.2, 0.35, 0.5, 0.7, 1];
    for (let w = 0; w < walkSteps.length; w++) {
      push(add(midH, mul(sideDir, maxWalk * walkSteps[w])));
    }
    const alongH = norm(sub(b, a));
    const sideSteps = compact ? [0, 8, -8, 16, -16, 24, -24] : [0, 10, -10, 20, -20, 28, -28, 36, -36];
    for (let si = 0; si < sideSteps.length; si++) {
      const lateral = mul(alongH, sideSteps[si]);
      push(add(add(midH, mul(sideDir, compact ? 16 : 22)), lateral));
      push(add(add(midH, mul(sideDir, compact ? 28 : 36)), lateral));
    }
    if (exterior) {
      /* Beside the altitude on the exterior side. Vertical altitudes must NOT
         walk past the feet (that lands above the top base / below the bottom).
         Horizontal altitudes may sit slightly past either end beside the arrow. */
      const hAng = Math.abs(Math.atan2(alongH[1], alongH[0])) * 180 / Math.PI;
      const vertish = Math.min(hAng, 180 - hAng) > 50;
      const farOff = compact
        ? [12, 16, 20, 26, 32, 40, 50, 60]
        : [14, 18, 22, 28, 34, 42, 52, 64, 76];
      const alongTs = vertish
        ? [0.5, 0.38, 0.62, 0.28, 0.72, 0.2, 0.8, 0.84, 0.16]
        : [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9];
      for (let j = 0; j < farOff.length; j++) {
        const off = mul(sideDir, farOff[j]);
        for (let ti = 0; ti < alongTs.length; ti++) {
          const p0 = [a[0] + (b[0] - a[0]) * alongTs[ti], a[1] + (b[1] - a[1]) * alongTs[ti]];
          push(add(p0, off));
        }
      }
      if (!vertish) {
        /* Horizontal only: past-foot seats beside the arrow ends (narrow leanR-baseSide). */
        const extraAlong = compact
          ? [18, 26, 34, 44, 56, 70]
          : [22, 30, 40, 52, 66, 82, 98];
        const extraOff = compact
          ? [10, 14, 18, 24, 30, 38]
          : [12, 16, 20, 26, 32, 40, 50];
        for (let e = 0; e < extraAlong.length; e++) {
          for (let j = 0; j < extraOff.length; j++) {
            const lat = mul(alongH, extraAlong[e]);
            const off = mul(sideDir, extraOff[j]);
            push(add(add(a, lat), off));
            push(add(sub(a, lat), off));
            push(add(add(b, lat), off));
            push(add(sub(b, lat), off));
          }
        }
      }
    } else {
      /* Interior: also try the opposite side and farther out, so a narrow
         wedge can place the length outside beside the dashed height. */
      const outDir = mul(sideDir, -1);
      const farOff = compact
        ? [18, 24, 30, 38, 48, 60, 74, 90, 108]
        : [20, 26, 34, 42, 52, 64, 78, 94, 112, 130, 150];
      for (let j = 0; j < farOff.length; j++) {
        push(add(midH, mul(sideDir, farOff[j])));
        push(add(midH, mul(outDir, farOff[j])));
        push(add(add(midH, mul(sideDir, farOff[j])), mul(alongH, 12)));
        push(add(add(midH, mul(sideDir, farOff[j])), mul(alongH, -12)));
        push(add(add(midH, mul(outDir, farOff[j])), mul(alongH, 12)));
        push(add(add(midH, mul(outDir, farOff[j])), mul(alongH, -12)));
        push(add(add(midH, mul(sideDir, farOff[j])), mul(alongH, 24)));
        push(add(add(midH, mul(sideDir, farOff[j])), mul(alongH, -24)));
        push(add(add(midH, mul(outDir, farOff[j])), mul(alongH, 24)));
        push(add(add(midH, mul(outDir, farOff[j])), mul(alongH, -24)));
      }
    }
    return out;
  }

  function edgeCandidates(a, b, n, size, compact, prefer, polyVerts, useArrow) {
    const out = [];
    const offsets = compact
      ? [14, 18, 22, 26, 30, 10, 36, 44, 54]
      : [18, 22, 16, 26, 30, 12, 36, 44, 52, 62];
    const lifts = compact ? [10, 13, 16, 20, 24, 30, 8] : [12, 16, 20, 24, 28, 10, 34, 44];
    const ts = [0.50, 0.38, 0.62, 0.28, 0.72, 0.20, 0.80, 0.14, 0.86];
    const signs = [1, -1];
    let oi, li, ti, si;
    for (si = 0; si < 2; si++) {
      const nn = mul(n, signs[si]);
      for (oi = 0; oi < offsets.length; oi++) {
        const br = useArrow
          ? buildDoubleArrow(a, b, nn, offsets[oi])
          : buildBracket(a, b, nn, offsets[oi]);
        for (ti = 0; ti < ts.length; ti++) {
          const p0 = add(br.a2, mul(sub(br.b2, br.a2), ts[ti]));
          for (li = 0; li < lifts.length; li++) {
            const pos = add(p0, mul(nn, lifts[li]));
            out.push({
              pos: pos,
              box: boxFromCenter(pos[0], pos[1], size),
              prefer: prefer || add(mid(br.a2, br.b2), mul(n, compact ? 12 : 14)),
              ownSegs: br.segs.concat([[a, b]]),
              bracket: br,
              offset: offsets[oi],
              sign: signs[si],
              t: ts[ti],
              extra: {
                preferOutsideVerts: polyVerts || null,
                flipPenalty: signs[si] < 0 ? 260 : 0
              }
            });
          }
        }
      }
    }
    return out;
  }

  function besideEdgeCandidates(a, b, n, size, compact, prefer, polyVerts) {
    const preferPos = prefer || add(mid(a, b), mul(n, compact ? 16 : 20));
    const cands = alongCandidates(a, b, n, size, preferPos, [[a, b]], compact)
      .filter(function (c) { return c.sign > 0; });
    cands.forEach(function (c) {
      c.extra = {
        anchorSeg: [a, b],
        anchorMax: compact ? 36 : 44,
        anchorHard: true,
        preferOutsideVerts: polyVerts || null,
        minOtherGap: 26,
        flipPenalty: 0
      };
    });
    return cands;
  }


  /**
   * @param {object} geo
   * @param {object} opts
   *   reveal: boolean — apply blue/red AND role names only when true
   *   showRoleLabels: ignored during answering; roles always appear on reveal
   *   compact: tighter layout for results review
   */
  function render(geo, opts) {
    opts = opts || {};
    const reveal = !!opts.reveal;
    const compact = !!opts.compact;
    /* Answering figures: numbers + units only. Role names only after reveal. */
    const showRoles = reveal;
    const C = P5Area;
    const tr = makeTransform(geo, compact ? 46 : MARGIN);
    const T = tr.T;
    const parts = [];
    parts.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + VW + ' ' + VH +
      '" width="100%" height="100%" role="img" aria-label="' + esc(opts.ariaLabel || '面積圖形') + '">');
    parts.push('<rect width="' + VW + '" height="' + VH + '" fill="#ffffff" />');

    parts.push('<polygon points="' + polyPoints(geo.vertices, T) +
      '" fill="' + C.COLOR_FILL + '" stroke="' + C.COLOR_STROKE +
      '" stroke-width="2.6" stroke-linejoin="round" />');

    (geo.extras || []).forEach(function (e) {
      parts.push(lineEl(T(e.a), T(e.b), {
        stroke: C.COLOR_EXTRA,
        'stroke-width': '2.2',
        'stroke-dasharray': e.dashed ? '6 4' : '8 5',
        'stroke-linecap': 'round'
      }));
    });

    if (geo.heightSeg && geo.heightSeg.exterior && geo.heightSeg.extendBase) {
      parts.push(lineEl(T(geo.heightSeg.extendBase[0]), T(geo.heightSeg.extendBase[1]), {
        stroke: C.COLOR_HEIGHT_NEUTRAL,
        'stroke-width': '1.6',
        'stroke-dasharray': '5 4'
      }));
    }

    const heightOnSide = heightIsPolygonSide(geo);
    if (geo.heightSeg && (reveal || !heightOnSide)) {
      /* Answering: do not dash a second altitude on top of a solid side.
         Reveal: still paint that side red as the height. */
      const hAttrs = reveal
        ? { stroke: C.COLOR_HEIGHT, 'stroke-width': '4', 'stroke-linecap': 'round', 'class': C.CLASS_HEIGHT }
        : { stroke: C.COLOR_HEIGHT_NEUTRAL, 'stroke-width': '2.2', 'stroke-dasharray': '7 5', 'stroke-linecap': 'round' };
      parts.push(lineEl(T(geo.heightSeg.a), T(geo.heightSeg.b), hAttrs));
    }

    if (reveal) {
      (geo.bases || []).forEach(function (b) {
        parts.push(lineEl(T(b.a), T(b.b), {
          stroke: C.COLOR_BASE,
          'stroke-width': '4.5',
          'stroke-linecap': 'round',
          'class': C.CLASS_BASE
        }));
      });
    }

    const raList = [];
    if (geo.rightAngles && geo.rightAngles.length) {
      geo.rightAngles.forEach(function (ra) { raList.push(ra); });
    } else if (geo.rightAngle) {
      raList.push(geo.rightAngle);
    }
    const raSegs = [];
    raList.forEach(function (ra) {
      const raMark = rightAngleMark(
        ra,
        T,
        tr.scale,
        reveal ? C.COLOR_HEIGHT : C.COLOR_STROKE,
        geo.vertices,
        !!(geo.heightSeg && geo.heightSeg.exterior)
      );
      parts.push(raMark.svg);
      raMark.segs.forEach(function (s) { raSegs.push(s); });
    });

    /* ---- label layout ---- */
    const baseSegs = [];
    const verts = (geo.vertices || []).map(T);
    for (let i = 0; i < verts.length; i++) {
      baseSegs.push([verts[i], verts[(i + 1) % verts.length]]);
    }
    (geo.extras || []).forEach(function (e) { baseSegs.push([T(e.a), T(e.b)]); });
    if (geo.heightSeg) baseSegs.push([T(geo.heightSeg.a), T(geo.heightSeg.b)]);
    if (geo.heightSeg && geo.heightSeg.extendBase) {
      baseSegs.push([T(geo.heightSeg.extendBase[0]), T(geo.heightSeg.extendBase[1])]);
    }
    raSegs.forEach(function (s) { baseSegs.push(s); });

    const rawDims = (geo.dimensions || []).filter(function (d) {
      /* A distractor on the height itself would print a second length on the height label. */
      return !(d && d.isDistractor && isSameSeg(d, geo.heightSeg));
    }).map(function (d, idx) {
      const local = Object.assign({}, d);
      local._a = T(d.a);
      local._b = T(d.b);
      local._idx = idx;
      if (reveal && d.role === '邊長') {
        if (isSameSeg(d, geo.heightSeg)) local.role = '高';
        else if ((geo.bases || []).some(function (b) { return isSameSeg(d, b); })) local.role = '底';
      }
      local._isHeight = isSameSeg(d, geo.heightSeg);
      local._heightOnSide = !!(local._isHeight && heightOnSide);
      local._exteriorHeight = !!(local._isHeight && geo.heightSeg && geo.heightSeg.exterior);
      /* Worksheet style: edge lengths sit beside the edge (no bracket).
         Height uses the altitude line; exterior height gets a double arrow.
         Only non-edge distractors stay as inline marks. */
      local._besideEdge = !local._isHeight && (!d.isDistractor || !!d.onEdge);
      local._inline = !!(d.isDistractor && d.inline !== false && !d.onEdge) || local._isHeight;
      local._parts = formatDimParts(local, showRoles);
      local._label = formatDimLabel(local, showRoles);
      local._font = compact
        ? (d.isDistractor ? 11 : 12)
        : (d.isDistractor ? 13 : 14);
      local._size = measureStacked(local._parts, local._font);
      local._n = svgOutward(local);
      local._color = dimColor(local, reveal);
      local._cls = dimClass(local, reveal);
      return local;
    });

    const labelGap = compact ? 6 : LABEL_GAP;
    const lineGap = compact ? 5 : LINE_GAP;

    function bracketInView(br) {
      function ok(p) {
        return p[0] >= VIEW_PAD && p[1] >= VIEW_PAD && p[0] <= VW - VIEW_PAD && p[1] <= VH - VIEW_PAD;
      }
      return ok(br.a2) && ok(br.b2);
    }

    /* Prefetch a double-arrow span for exterior heights so other labels avoid it. */
    rawDims.forEach(function (d) {
      if (!d._exteriorHeight || len(sub(d._b, d._a)) < 1e-3) return;
      const offsets = compact ? [10, 14, 18, 22, 8, 26] : [12, 16, 20, 10, 24, 30];
      let chosen = null;
      let s, o;
      const signs = [1, -1];
      for (s = 0; s < signs.length && !chosen; s++) {
        const nn = mul(d._n, signs[s]);
        for (o = 0; o < offsets.length; o++) {
          const br = buildDoubleArrow(d._a, d._b, nn, offsets[o]);
          if (bracketInView(br)) {
            chosen = { bracket: br, n: nn, offset: offsets[o], sign: signs[s] };
            break;
          }
        }
      }
      if (!chosen) {
        chosen = {
          bracket: buildDoubleArrow(d._a, d._b, d._n, compact ? 12 : 16),
          n: d._n, offset: compact ? 12 : 16, sign: 1
        };
      }
      d._prefN = chosen.n;
      d._prefOffset = chosen.offset;
      d._prefBracket = chosen.bracket;
    });

    function currentSegs(ignoreIdx) {
      const s = baseSegs.slice();
      rawDims.forEach(function (d, i) {
        if (i === ignoreIdx) return;
        const p = placements[i];
        const br = (p && p.bracket) || d._prefBracket;
        if (br) br.segs.forEach(function (seg) { s.push(seg); });
      });
      return s;
    }

    function candidatesFor(d) {
      if (d._besideEdge) {
        const prefer = add(mid(d._a, d._b), mul(d._n, compact ? 16 : 20));
        return besideEdgeCandidates(d._a, d._b, d._n, d._size, compact, prefer, verts);
      }
      if (d._inline) {
        if (d._isHeight && d._heightOnSide) {
          const prefer = add(mid(d._a, d._b), mul(d._n, compact ? 16 : 20));
          const cands = alongCandidates(d._a, d._b, d._n, d._size, prefer, [[d._a, d._b]], compact)
            .filter(function (c) { return c.sign > 0; });
          cands.forEach(function (c) {
            c.extra = {
              anchorSeg: [d._a, d._b],
              anchorMax: compact ? 32 : 40,
              anchorHard: true,
              preferOutsideVerts: verts,
              minOtherGap: 22
            };
          });
          return cands;
        }
        if (d._isHeight) {
          const exterior = !!d._exteriorHeight;
          const hLen = len(sub(d._b, d._a));
          /* Flat altitude: stacked "3/cm" is almost as tall as the segment. */
          const tight = hLen < (d._size.h + 18);
          if (tight) {
            d._parts.flat = true;
            /* Flat figures: shrink so a one-line length fits the thin corridor. */
            d._font = Math.min(d._font, 9);
            d._size = measureStacked(d._parts, d._font, true);
          }
          const cands = heightCandidates(d, compact, verts, exterior);
          if (tight && !exterior) {
            const midH = mid(d._a, d._b);
            const hdir = norm(sub(d._b, d._a));
            const perp = [-hdir[1], hdir[0]];
            /* Past either foot along the altitude, and aside at each foot —
               needed when the polygon is a thin corridor around a short height. */
            const footOffs = [14, 18, 22, 26, 30, 36, 42, 50];
            const sideOffs = [0, 8, -8, 14, -14, 20, -20];
            function pushPrefer(pos, prefer) {
              cands.push({
                pos: pos,
                box: boxFromCenter(pos[0], pos[1], d._size),
                prefer: prefer,
                ownSegs: [[d._a, d._b]]
              });
            }
            footOffs.forEach(function (fo) {
              sideOffs.forEach(function (so) {
                const pastB = add(add(d._b, mul(hdir, fo)), mul(perp, so));
                const pastA = add(add(d._a, mul(hdir, -fo)), mul(perp, so));
                const preferB = add(d._b, mul(hdir, 22));
                const preferA = add(d._a, mul(hdir, -22));
                /* Prefer the past-foot side that lies outside the polygon. */
                if (!pointInPoly(preferB, verts)) pushPrefer(pastB, preferB);
                if (!pointInPoly(preferA, verts)) pushPrefer(pastA, preferA);
                /* Also try perpendicular outside at mid. */
                const midOut = add(midH, mul(perp, fo));
                const midOut2 = add(midH, mul(perp, -fo));
                if (!pointInPoly(midOut, verts)) pushPrefer(add(midOut, mul(hdir, so)), midOut);
                if (!pointInPoly(midOut2, verts)) pushPrefer(add(midOut2, mul(hdir, so)), midOut2);
              });
            });
          }
          const hDir0 = norm(sub(d._b, d._a));
          const hAng0 = Math.abs(Math.atan2(hDir0[1], hDir0[0])) * 180 / Math.PI;
          const vertishExt = exterior && Math.min(hAng0, 180 - hAng0) > 50;
          if (exterior && d._prefBracket) {
            /* Seed seats beside the exterior double arrow shaft (arrow side only).
               Vertical: lower half, far enough out to clear the near slant.
               Horizontal: past an arrowhead at shaft height (a12 leanR-bs-3). */
            const br = d._prefBracket;
            const bn = d._prefN || d._n;
            const alongB = norm(sub(br.b2, br.a2));
            const bts = vertishExt
              ? [0.82, 0.76, 0.88, 0.70, 0.64, 0.58, 0.90, 0.52]
              : [0.08, 0.15, 0.22, 0.5, 0.78, 0.88, 0.94];
            const lifts = vertishExt
              ? (tight ? [18, 24, 30, 38, 46, 56, 68, 82, 96] : [20, 26, 32, 40, 48, 58, 70, 84, 100])
              : (tight ? [0, 2, 4, 6, 8, 11, 14] : [0, 2, 4, 6, 8, 10, 13, 16]);
            let preferBr;
            if (vertishExt) {
              preferBr = add(
                add(br.a2, mul(sub(br.b2, br.a2), 0.78)),
                mul(bn, tight ? 36 : 42)
              );
            } else {
              /* Left arrowhead exterior, same height as shaft. */
              preferBr = add(add(br.a2, mul(alongB, -26)), mul(bn, 4));
            }
            for (let ti = 0; ti < bts.length; ti++) {
              const p0 = add(br.a2, mul(sub(br.b2, br.a2), bts[ti]));
              for (let li = 0; li < lifts.length; li++) {
                const pos = add(p0, mul(bn, lifts[li]));
                cands.push({
                  pos: pos,
                  box: boxFromCenter(pos[0], pos[1], d._size),
                  prefer: preferBr,
                  ownSegs: [[d._a, d._b]].concat(br.segs)
                });
              }
            }
            if (vertishExt) {
              /* Far seats past a crossing slant (leanR-bb / trap longTop pocket). */
              const farTs = [0.72, 0.82, 0.62, 0.5, 0.9, 0.4];
              const farLifts = tight
                ? [48, 60, 72, 88, 104, 124, 148]
                : [52, 64, 78, 94, 112, 132, 156];
              for (let ti = 0; ti < farTs.length; ti++) {
                const p0 = add(br.a2, mul(sub(br.b2, br.a2), farTs[ti]));
                for (let li = 0; li < farLifts.length; li++) {
                  cands.push({
                    pos: add(p0, mul(bn, farLifts[li])),
                    box: boxFromCenter(0, 0, d._size),
                    prefer: preferBr,
                    ownSegs: [[d._a, d._b]].concat(br.segs)
                  });
                }
              }
            }
            if (!vertishExt) {
              /* Horizontal: prioritize past-left (and past-right) seats at shaft y. */
              const endLifts = [0, 2, 4, 6, 8, 11, 14, 18];
              [10, 16, 22, 28, 36, 46, 58, 72].forEach(function (along) {
                endLifts.forEach(function (lift) {
                  const off = mul(bn, lift);
                  [-4, 0, 4].forEach(function (w) {
                    const wob = mul(alongB, w);
                    cands.push({
                      pos: add(add(add(br.a2, mul(alongB, -along)), off), wob),
                      box: boxFromCenter(0, 0, d._size),
                      prefer: preferBr,
                      ownSegs: [[d._a, d._b]].concat(br.segs)
                    });
                    cands.push({
                      pos: add(add(add(br.b2, mul(alongB, along)), off), wob),
                      box: boxFromCenter(0, 0, d._size),
                      prefer: add(add(br.b2, mul(alongB, 26)), mul(bn, 4)),
                      ownSegs: [[d._a, d._b]].concat(br.segs)
                    });
                  });
                });
              });
            }
          }
          cands.forEach(function (c) {
            c.box = boxFromCenter(c.pos[0], c.pos[1], d._size);
            const extra = {
              anchorSeg: [d._a, d._b],
              /* Vertical exterior may sit past a near slant (leanR-bb-1 style),
                 so allow a longer reach from the dashed altitude. */
              anchorMax: exterior ? (vertishExt ? (tight ? 88 : 78) : (tight ? 64 : 56)) : (tight ? 48 : 96),
              anchorHard: true,
              minOtherGap: exterior ? 18 : 26,
              keepAlongSeg: [d._a, d._b],
              keepAlongPad: exterior ? (vertishExt ? 0.08 : (tight ? 0.9 : 0.6)) : (tight ? 1.15 : 0.18),
              keepAlongHard: !!(exterior || tight),
              /* Vertical exterior: stay on the arrow shaft — never past the feet. */
              keepAlongCore: exterior ? (vertishExt ? 0.18 : 0) : 0,
              keepAlongMidWeight: exterior ? (vertishExt ? 14 : (tight ? 18 : 28)) : (tight ? 70 : 36)
            };
            /* Text box must clear every polygon edge (interior and exterior). */
            extra.hardPolyEdges = [];
            for (let ei = 0; ei < verts.length; ei++) {
              extra.hardPolyEdges.push([verts[ei], verts[(ei + 1) % verts.length]]);
            }
            extra.hardPolyEdgeGap = exterior ? (tight ? 8 : 10) : (tight ? 6 : 4);
            if (exterior) {
              extra.preferOutsideVerts = verts;
              /* Exterior length must not graze figure edges / other brackets. */
              extra.softNonOwnGap = tight ? 5.0 : 6.0;
              extra.anchorPull = vertishExt ? 1.6 : 2.2;
              if (d._prefN) extra.arrowSideN = d._prefN;
              if (d._prefBracket) {
                c.bracket = d._prefBracket;
                /* Pull toward the double-arrow shaft, not just the dashed height. */
                extra.bracketSeg = [d._prefBracket.a2, d._prefBracket.b2];
                /* Allow past-slant seats for vertical; keep horizontal near shaft ends. */
                extra.bracketMax = vertishExt ? (tight ? 64 : 56) : (tight ? 36 : 30);
                extra.bracketHard = true;
                if (!vertishExt) {
                  extra.keepAlongSeg = [d._prefBracket.a2, d._prefBracket.b2];
                  /* Favour past the ends (negative t / >1) at shaft height. */
                  extra.keepAlongPad = tight ? 1.1 : 0.95;
                  extra.keepAlongCore = 0;
                  extra.keepAlongMidWeight = 12;
                  /* Soft-ban the mid-span above-shaft band that hits the upper slant. */
                  extra.keepAlongMinT = -0.85;
                  extra.keepAlongMaxT = 1.85;
                }
              }
              if (vertishExt) {
                /* Hard-ban sitting above the top base or below the bottom base. */
                let minY = Infinity, maxY = -Infinity;
                for (let vi = 0; vi < verts.length; vi++) {
                  if (verts[vi][1] < minY) minY = verts[vi][1];
                  if (verts[vi][1] > maxY) maxY = verts[vi][1];
                }
                extra.banAboveY = minY + 2;
                extra.banBelowY = maxY - 2;
                /* Tall vertical exterior: lower half beside arrow (leanR-bb / trap). */
                if (hLen > 70) {
                  /* Tall: allow mid-to-lower; crossing slants need mid seats too. */
                  extra.keepAlongMinT = 0.35;
                  extra.keepAlongMaxT = 0.92;
                  extra.keepAlongHard = true;
                } else if (hLen > 40) {
                  extra.keepAlongMinT = 0.28;
                  extra.keepAlongMaxT = 0.92;
                  extra.keepAlongHard = true;
                } else {
                  /* Short exterior (trap 6cm / 01-s6): whole shaft is fair game. */
                  extra.keepAlongMinT = 0.12;
                  extra.keepAlongMaxT = 0.92;
                  extra.keepAlongHard = true;
                }
              }
            } else if (tight) {
              /* Prefer a clear interior pocket with the shrunken glyph; fall back
                 outside beside the altitude if every interior spot hits a side. */
              extra.preferInsideVertsSoft = verts;
              extra.softNonOwnGap = 3.0;
              extra.hardPolyEdgeGap = 4;
            } else {
              /* Soft-prefer inside: a clear interior pocket still wins, but a
                 clear outside spot beside the altitude beats overlapping a slant
                 or the dashed height (narrow triangle / tilted trapezium). */
              extra.preferInsideVertsSoft = verts;
              extra.softNonOwnGap = 2.4;
            }
            c.extra = extra;
            if (exterior && d._prefBracket && !c.bracket) c.bracket = d._prefBracket;
            if (exterior && d._prefBracket && d._prefBracket.segs) {
              c.ownSegs = (c.ownSegs || []).concat(d._prefBracket.segs);
            }
            /* Inflate own altitude clearance so the glyph does not sit on the dash. */
            if (!c._heightPadOwn) {
              c._heightPadOwn = true;
              const a = d._a, b = d._b;
              const n = norm(sub(b, a));
              const perp = [-n[1], n[0]];
              /* Virtual thicker own segment via parallel offsets scored as own. */
              c.ownSegs = (c.ownSegs || [[a, b]]).concat([
                [add(a, mul(perp, 3)), add(b, mul(perp, 3))],
                [add(a, mul(perp, -3)), add(b, mul(perp, -3))]
              ]);
            }
          });
          return cands;
        }
        const prefer = add(mid(d._a, d._b), mul(d._n, compact ? 14 : 18));
        const cands = alongCandidates(d._a, d._b, d._n, d._size, prefer, [[d._a, d._b]], compact);
        const heightView = geo.heightSeg ? [T(geo.heightSeg.a), T(geo.heightSeg.b)] : null;
        const foreignSegs = [];
        rawDims.forEach(function (od) {
          if (od === d) return;
          foreignSegs.push([od._a, od._b]);
          if (od._prefBracket) foreignSegs.push([od._prefBracket.a2, od._prefBracket.b2]);
        });
        cands.forEach(function (c) {
          c.extra = {
            anchorSeg: [d._a, d._b],
            anchorMax: compact ? 32 : 36,
            anchorHard: true,
            polyVerts: verts,
            skipSegs: heightView ? [heightView] : [],
            foreignSegs: foreignSegs
          };
        });
        return cands;
      }
      /* Fallback (should be rare): offset dimension with double arrow. */
      const n = d._prefN || d._n;
      const prefer = add(mid(d._a, d._b), mul(n, (d._prefOffset || (compact ? 16 : 20)) + 14));
      return edgeCandidates(d._a, d._b, n, d._size, compact, prefer, verts, true);
    }

    /* Tight / exterior heights first so base labels do not claim the only
       mid-span pocket beside a very short altitude; then other edges; then aux. */
    const order = rawDims.map(function (d, i) { return i; });
    order.sort(function (ia, ib) {
      const a = rawDims[ia], b = rawDims[ib];
      function rank(d) {
        if (d._isHeight) {
          const hLen = len(sub(d._b, d._a));
          const tight = hLen < (d._size.h + 18);
          if (d._exteriorHeight || tight) return 0;
          return 1;
        }
        if (d._besideEdge) return 2;
        return 3;
      }
      const ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      return len(sub(a._a, a._b)) - len(sub(b._a, b._b));
    });

    const placements = new Array(rawDims.length);

    function boxesExcept(idx) {
      const out = [];
      for (let i = 0; i < placements.length; i++) {
        if (i === idx || !placements[i]) continue;
        out.push(placements[i].box);
      }
      return out;
    }

    function isMisleading(d, picked) {
      if (!d || !picked || !picked._ev) return false;
      if (picked._ev.hard) {
        if (d.isDistractor && !d._isHeight) return true;
        if (d._inline && !d._isHeight && !d._besideEdge && picked._ev.score >= 1.5e8) return true;
      }
      return false;
    }

    function applyPick(idx, picked) {
      const d = rawDims[idx];
      placements[idx] = isMisleading(d, picked) ? null : picked;
      if (placements[idx] && d._exteriorHeight && !placements[idx].bracket && d._prefBracket) {
        placements[idx].bracket = d._prefBracket;
      }
      if (placements[idx] && placements[idx].bracket) {
        const br = placements[idx].bracket;
        const own = (placements[idx].ownSegs || []).slice();
        br.segs.forEach(function (seg) { own.push(seg); });
        placements[idx].ownSegs = own;
      }
    }

    order.forEach(function (idx) {
      const d = rawDims[idx];
      if (len(sub(d._b, d._a)) < 1e-3) {
        placements[idx] = null;
        return;
      }
      const picked = pickPlacement(candidatesFor(d), currentSegs(idx), boxesExcept(idx), labelGap, lineGap);
      applyPick(idx, picked);
    });

    let pass;
    for (pass = 0; pass < 4; pass++) {
      let moved = false;
      order.forEach(function (idx) {
        const p = placements[idx];
        if (!p) return;
        const ev = scoreCandidate(p.box, p.prefer, currentSegs(idx), boxesExcept(idx), p.ownSegs, labelGap, lineGap, p.extra);
        if (!ev.hard) return;
        const d = rawDims[idx];
        if (!d || len(sub(d._b, d._a)) < 1e-3) return;
        const picked = pickPlacement(candidatesFor(d), currentSegs(idx), boxesExcept(idx), labelGap, lineGap);
        if (picked) {
          applyPick(idx, picked);
          moved = true;
        }
      });
      if (!moved) break;
    }

    /* a13: horizontal interior height (e.g. narrow triangle, base on a side)
       whose length fell outside a slant and reads as that side's length.
       Move it beside the dashed height: single line, inside if it fits,
       otherwise outside only where no edge lies between it and the height. */
    function segCross(p1, p2, p3, p4) {
      const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
      if (Math.abs(d) < 1e-9) return false;
      const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
      const u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
      return t > 0.001 && t < 0.999 && u >= 0 && u <= 1;
    }
    function footOn(p, a, b) {
      const vx = b[0] - a[0], vy = b[1] - a[1];
      const L2 = vx * vx + vy * vy || 1;
      let t = ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L2;
      t = Math.max(0, Math.min(1, t));
      return [a[0] + vx * t, a[1] + vy * t];
    }
    function edgeBetween(c, hseg) {
      const f = footOn(c, hseg[0], hseg[1]);
      for (let k = 0; k < verts.length; k++) {
        if (segCross(c, f, verts[k], verts[(k + 1) % verts.length])) return true;
      }
      return false;
    }
    rawDims.forEach(function (d, idx) {
      const p = placements[idx];
      if (!p || !d._isHeight || d._exteriorHeight || d._heightOnSide) return;
      const hv = sub(d._b, d._a);
      const ang = Math.abs(Math.atan2(hv[1], hv[0])) * 180 / Math.PI;
      if (Math.min(ang, 180 - ang) >= 25) return;
      if (pointInPoly(p.pos, verts)) return;
      const hseg = [d._a, d._b];
      if (!edgeBetween(p.pos, hseg)) return;
      const others = boxesExcept(idx);
      const obstacles = currentSegs(idx).slice();
      for (let k = 0; k < verts.length; k++) obstacles.push([verts[k], verts[(k + 1) % verts.length]]);
      const fontTry = [d._font, 12, 11, 10];
      const hdir = norm(hv);
      const perp = [-hdir[1], hdir[0]];
      let best = null;
      for (let fi = 0; fi < fontTry.length && !best; fi++) {
        const font = Math.min(d._font, fontTry[fi]);
        const size = measureStacked(d._parts, font, true);
        for (let ti = 0; ti <= 12 && !best; ti++) {
          const t = 0.2 + ti * 0.05;
          const base = add(d._a, mul(hv, t));
          for (let oi = 0; oi < 14 && !best; oi++) {
            const off = 9 + oi * 3;
            for (let si = 0; si < 2; si++) {
              const pos = add(base, mul(perp, si ? -off : off));
              const box = boxFromCenter(pos[0], pos[1], size);
              if (!boxInView(box, 4)) continue;
              let bad = false;
              for (let oi2 = 0; oi2 < obstacles.length && !bad; oi2++) {
                if (distBoxSeg(box, obstacles[oi2][0], obstacles[oi2][1]) < 4) bad = true;
              }
              for (let bi = 0; bi < others.length && !bad; bi++) {
                if (boxesOverlap(box, others[bi], 6)) bad = true;
              }
              if (bad) continue;
              const inside = pointInPoly(pos, verts);
              if (inside) {
                const corners = [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]];
                for (let ci = 0; ci < 4; ci++) if (!pointInPoly(corners[ci], verts)) { bad = true; break; }
              } else if (edgeBetween(pos, hseg)) {
                bad = true;
              }
              if (bad) continue;
              const dH = distPtSeg(pos, d._a, d._b);
              const score = dH + Math.abs(t - 0.5) * 30 + (inside ? 0 : 14) + (d._font - font) * 3;
              if (!best || score < best.score) best = { pos: pos, box: box, score: score, font: font, size: size };
            }
          }
          if (best) break;
        }
      }
      if (best) {
        d._parts.flat = true;
        d._font = best.font;
        d._size = best.size;
        p.pos = best.pos;
        p.box = best.box;
        p.relocatedBesideHeight = true;
      }
    });

    /* a17: vertical-ish exterior height whose length sits on / beside a slanted
       leg or inside the shape. Re-seat it in the outside pocket beside the
       exterior double arrow, between the two base lines. If the stacked label
       cannot get close to the arrow without nearing the slant, use a one-line
       label, which fits the narrow pocket beside the arrow foot. */
    rawDims.forEach(function (d, idx) {
      const p = placements[idx];
      if (!p || !d._isHeight || !d._exteriorHeight || !d._prefBracket) return;
      const hv = sub(d._b, d._a);
      const ang = Math.abs(Math.atan2(hv[1], hv[0])) * 180 / Math.PI;
      if (Math.min(ang, 180 - ang) <= 50) return;
      const br = p.bracket || d._prefBracket;
      const bseg = [br.a2, br.b2];
      const edges = [];
      for (let k = 0; k < verts.length; k++) edges.push([verts[k], verts[(k + 1) % verts.length]]);
      function minEdgeD(box) {
        let m = Infinity;
        for (let k = 0; k < edges.length; k++) m = Math.min(m, distBoxSeg(box, edges[k][0], edges[k][1]));
        return m;
      }
      function boxInsideAny(box) {
        const pts = [[box.cx, box.cy], [box.x, box.y], [box.x + box.w, box.y],
          [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]];
        for (let k = 0; k < pts.length; k++) if (pointInPoly(pts[k], verts)) return true;
        return false;
      }
      const alreadyFlat = !!(d._parts && d._parts.flat);
      const curEdge = minEdgeD(p.box);
      const curArrowGap = distBoxSeg(p.box, bseg[0], bseg[1]);
      const curArrow = distPtSeg([p.box.cx, p.box.cy], bseg[0], bseg[1]);
      let nearSlant = Infinity;
      for (let k = 0; k < edges.length; k++) {
        const e = edges[k];
        const ea = Math.abs(Math.atan2(e[1][1] - e[0][1], e[1][0] - e[0][0])) * 180 / Math.PI;
        const eMin = Math.min(ea, 180 - ea);
        if (eMin < 12 || eMin > 78) continue;
        nearSlant = Math.min(nearSlant, distBoxSeg(p.box, e[0], e[1]));
      }
      if (alreadyFlat && curEdge >= 3 && !boxInsideAny(p.box)) return;
      const bad = curEdge < 7 || boxInsideAny(p.box) ||
        (curArrow > 34 && nearSlant < curArrow * 0.6);
      if (!bad) return;

      const others = boxesExcept(idx);
      const obstacles = currentSegs(idx).slice();
      edges.forEach(function (e) { obstacles.push(e); });
      const hdir = norm(sub(br.b2, br.a2));
      const bn = d._prefN || [-hdir[1], hdir[0]];
      const bLen = len(sub(br.b2, br.a2));
      const footS = T(geo.heightSeg.b);
      const footIsB = Math.hypot(br.b2[0] - footS[0], br.b2[1] - footS[1]) <
        Math.hypot(br.a2[0] - footS[0], br.a2[1] - footS[1]);
      function search(size, gap) {
        let best = null;
        for (let ti = 0; ti <= 48; ti++) {
          const t = ti / 48;
          const base = add(br.a2, mul(sub(br.b2, br.a2), t));
          for (let oi = 0; oi <= 30; oi++) {
            const off = 14 + oi * 2;
            const pos = add(base, mul(bn, off));
            const box = boxFromCenter(pos[0], pos[1], size);
            if (!boxInView(box, 4)) continue;
            if (boxInsideAny(box)) continue;
            let badc = false;
            for (let k = 0; k < obstacles.length && !badc; k++) {
              if (distBoxSeg(box, obstacles[k][0], obstacles[k][1]) < gap) badc = true;
            }
            for (let k = 0; k < others.length && !badc; k++) {
              if (boxesOverlap(box, others[k], 6)) badc = true;
            }
            if (badc) continue;
            const corners = [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]];
            for (let k = 0; k < 4 && !badc; k++) {
              const s = dot(sub(corners[k], br.a2), hdir);
              if (s < 1 || s > bLen - 1) badc = true;
            }
            if (badc) continue;
            const dArr = distBoxSeg(box, bseg[0], bseg[1]);
            const tFoot = footIsB ? (1 - t) : t;
            const score = dArr + tFoot * 6;
            if (!best || score < best.score) best = { pos: pos, box: box, score: score, dArr: dArr };
          }
        }
        return best;
      }
      const stacked = search(d._size, 5);
      let chosen = stacked;
      let useFlat = false;
      let flatSize = null;
      const stackedGap = stacked ? stacked.dArr : curArrowGap;
      const stackedEdge = stacked ? minEdgeD(stacked.box) : curEdge;
      if (!alreadyFlat && (stackedGap > 22 || stackedEdge < 7)) {
        const font = Math.min(d._font, 11);
        flatSize = measureStacked(d._parts, font, true);
        const flat = search(flatSize, 4);
        if (flat && (!stacked || flat.dArr + 6 < stackedGap)) {
          chosen = flat;
          useFlat = true;
          d._font = font;
        }
      }
      if (chosen) {
        if (useFlat) {
          d._parts.flat = true;
          d._size = flatSize;
        }
        p.pos = chosen.pos;
        p.box = chosen.box;
        p.reseatedExterior = true;
      }
    });
    const layoutLabels = [];
    const allSegsForAudit = currentSegs(-1);
    rawDims.forEach(function (d, idx) {
      const p = placements[idx];
      if (!p) return;
      layoutLabels.push({
        text: d._label,
        role: d.role || '',
        box: p.box,
        isDistractor: !!d.isDistractor,
        inline: !!d._inline,
        besideEdge: !!d._besideEdge,
        exteriorHeight: !!d._exteriorHeight,
        ownSegs: p.ownSegs || []
      });
    });

    rawDims.forEach(function (d, idx) {
      const p = placements[idx];
      if (!p) return;
      const attrs = { stroke: d._color, 'stroke-width': '1.4', fill: 'none' };
      if (d._cls) attrs['class'] = d._cls;
      if (p.bracket) {
        p.bracket.segs.forEach(function (sg) { parts.push(lineEl(sg[0], sg[1], attrs)); });
      }
      const textAttrs = {
        'text-anchor': 'middle',
        'dominant-baseline': 'middle',
        'font-size': String(d._font),
        'font-weight': '700',
        fill: d._color,
        'font-family': fontFor()
      };
      if (d._cls) textAttrs['class'] = d._cls;
      parts.push(textStacked(p.pos[0], p.pos[1], d._parts, textAttrs, p.box, d._font));
    });

    parts.push('</svg>');
    const svg = parts.join('');

    const collisions = findCollisions(layoutLabels, allSegsForAudit, labelGap, lineGap);
    layoutLabels.forEach(function (L) {
      L.inside = pointInPoly([L.box.cx, L.box.cy], verts);
    });
    const heightLabs = layoutLabels.filter(function (L) { return L.role === '高'; });
    const exteriorH = !!(geo.heightSeg && geo.heightSeg.exterior);
    let arrowSegs = 0;
    let bracketSegs = 0;
    rawDims.forEach(function (d, idx) {
      const p = placements[idx];
      if (!p || !p.bracket) return;
      if (p.bracket.kind === 'arrow') arrowSegs++;
      else bracketSegs++;
    });
    P5Area.svg.lastLayout = {
      labels: layoutLabels,
      collisions: collisions,
      viewBox: [VW, VH],
      verts: verts,
      heightOnSide: heightOnSide,
      heightExterior: exteriorH,
      heightInside: heightLabs.length === 0 || heightLabs.every(function (L) { return L.inside; }),
      arrowCount: arrowSegs,
      bracketCount: bracketSegs
    };
    return svg;
  }


  function isOwnSeg(label, seg) {
    const own = label.ownSegs || [];
    function near(p, q) { return Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.8; }
    for (let i = 0; i < own.length; i++) {
      const o = own[i];
      if ((near(o[0], seg[0]) && near(o[1], seg[1])) || (near(o[0], seg[1]) && near(o[1], seg[0]))) {
        return true;
      }
    }
    return false;
  }

  function findCollisions(labels, segs, labelGap, lineGap) {
    const out = [];
    let i, j;
    for (i = 0; i < labels.length; i++) {
      if (!boxInView(labels[i].box)) {
        out.push({ type: 'clip', a: labels[i].text });
      }
      for (j = i + 1; j < labels.length; j++) {
        if (boxesOverlap(labels[i].box, labels[j].box, labelGap)) {
          out.push({ type: 'label', a: labels[i].text, b: labels[j].text });
        }
      }
      for (j = 0; j < segs.length; j++) {
        if (isOwnSeg(labels[i], segs[j])) continue;
        const d = distBoxSeg(labels[i].box, segs[j][0], segs[j][1]);
        if (d < lineGap - 0.5) {
          out.push({
            type: 'line',
            a: labels[i].text,
            dist: Math.round(d * 10) / 10
          });
        }
      }
    }
    return out;
  }

  function svgTextContent(svgString) {
    const s = svgString || '';
    const out = [];
    const re = /<text\b[^>]*>([\s\S]*?)<\/text>/g;
    let m;
    while ((m = re.exec(s))) {
      const inner = m[1]
        .replace(/<tspan\b[^>]*>/g, ' ')
        .replace(/<\/tspan>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/\s+/g, ' ')
        .trim();
      if (inner) out.push(inner);
    }
    return out;
  }


  function hasRoleNameInText(svgString) {
    const texts = svgTextContent(svgString);
    const roles = ['上底', '下底', '邊長', '底', '高', '長', '闊'];
    for (let i = 0; i < texts.length; i++) {
      for (let r = 0; r < roles.length; r++) {
        if (texts[i].indexOf(roles[r]) !== -1) return true;
      }
    }
    return false;
  }

  function hasRevealColors(svgString) {
    const s = svgString || '';
    return s.indexOf(P5Area.COLOR_BASE) !== -1 ||
      s.indexOf(P5Area.COLOR_HEIGHT) !== -1 ||
      s.indexOf(P5Area.CLASS_BASE) !== -1 ||
      s.indexOf(P5Area.CLASS_HEIGHT) !== -1;
  }

  P5Area.svg = {
    render: render,
    hasRevealColors: hasRevealColors,
    hasRoleNameInText: hasRoleNameInText,
    svgTextContent: svgTextContent,
    VW: VW,
    VH: VH
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = P5Area;
})(typeof globalThis !== 'undefined' ? globalThis : this);
