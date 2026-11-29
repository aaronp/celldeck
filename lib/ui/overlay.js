// 2D overlay: icons, labels, connections, packets and selection, drawn over the membranes.
import { ICONS, ICON_KEYS, K, bubbleLayout, cellWalls, clamp, indexOf, linkGeometry, litAlpha, lobeField, membraneBlend, pointAlong, powerHalf, ringRadius } from '../core.js';
import { cellLobes } from './membrane.js';

const iconPaths = Object.fromEntries(ICON_KEYS.map((k) => [k, new Path2D(ICONS[k][1])]));
export function drawOverlay(ctx, rt, scene, ui) {
  const { W, H, dpr, theme, mode, selection, dropTargetId, dropCell, pickMode } = ui;
  const cam = rt.camera;
  const z = cam.zoom;
  const sx = (x) => (x - cam.x) * z + W / 2;
  const sy = (y) => (y - cam.y) * z + H / 2;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const ix = indexOf(scene);
  const c = theme.css;

  // Inner cells: a wall between each pair of touching lobes, from pinch to pinch.
  const cellSites = (b) => cellLobes(scene, b).cells;
  for (const b of Object.values(rt.bubbles)) {
    if (b.dying || !ix.bubbles.has(b.id) || !bubbleLayout(scene, b.id).cells.length) continue;
    const col = c.cells[b.hue];
    ctx.save();
    ctx.globalAlpha = litAlpha(b.lit);
    ctx.lineCap = 'round';
    const { lobes } = cellLobes(scene, b), kb = membraneBlend(ix.bubbles.get(b.id));
    for (const w0 of cellWalls(cellSites(b))) {
      // stop just short of the rim so the wall tucks into the pinch
      const wl = Math.hypot(w0.b.x - w0.a.x, w0.b.y - w0.a.y), tr = Math.min(4, wl / 3), ux = (w0.b.x - w0.a.x) / (wl || 1), uy = (w0.b.y - w0.a.y) / (wl || 1);
      // A rounder membrane fills the waist past the pinch point: carry rim ends (not inner junctions) out to it.
      const reach = (p, dx, dy) => {
        if (lobeField(lobes, kb, p.x, p.y) < -kb / 4 - 6) return 0; // an inner junction
        let t = 0;
        while (t < kb && lobeField(lobes, kb, p.x + dx * (t + 1), p.y + dy * (t + 1)) < 0) t++;
        return t;
      };
      const ta = reach(w0.a, -ux, -uy) - tr, tb = reach(w0.b, ux, uy) - tr;
      const w = { a: { x: w0.a.x - ux * ta, y: w0.a.y - uy * ta }, b: { x: w0.b.x + ux * tb, y: w0.b.y + uy * tb } };
      const line = () => { ctx.beginPath(); ctx.moveTo(sx(w.a.x), sy(w.a.y)); ctx.lineTo(sx(w.b.x), sy(w.b.y)); ctx.stroke(); };
      // a wall is a thin double membrane: soft body, then a rim on each side
      ctx.strokeStyle = col;
      ctx.save(); ctx.globalAlpha *= 0.18; ctx.lineWidth = 10 * z; line(); ctx.restore();
      const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, ox = (-(w.b.y - w.a.y) / len) * 3, oy = ((w.b.x - w.a.x) / len) * 3;
      ctx.save(); ctx.globalAlpha *= 0.7; ctx.lineWidth = 1.4;
      for (const s of [1, -1]) { ctx.beginPath(); ctx.moveTo(sx(w.a.x + s * ox), sy(w.a.y + s * oy)); ctx.lineTo(sx(w.b.x + s * ox), sy(w.b.y + s * oy)); ctx.stroke(); }
      ctx.restore();
    }
    ctx.restore();
  }

  if (mode === 'edit') {
    ctx.save();
    ctx.setLineDash([3, 6]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = c.muted;
    ctx.globalAlpha = 0.45;
    for (const [hubId] of ix.satellites) {
      const hub = rt.bubbles[hubId];
      if (!hub) continue;
      ctx.beginPath(); ctx.arc(sx(hub.x), sy(hub.y), ringRadius(scene, hubId) * z, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  for (const b of Object.values(rt.bubbles)) {
    if (!b.title) continue;
    const n = ix.members.get(b.id)?.length ?? 0;
    const alpha = (b.dying ? clamp(b.r / 40, 0, 1) : 1) * litAlpha(b.lit);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    if (n === 0) {
      ctx.fillStyle = c.fg;
      ctx.font = `700 ${20 * z}px "Bricolage Grotesque", system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(b.title, sx(b.x), sy(b.y), b.r * 1.8 * z);
    } else {
      ctx.fillStyle = c.muted;
      ctx.font = `600 ${12 * z}px "Instrument Sans", system-ui, sans-serif`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${1.2 * z}px`;
      ctx.textBaseline = 'top';
      const lobes = ix.bubbles.has(b.id) ? cellLobes(scene, b).lobes : [];
      const bottom = lobes.length ? Math.max(...lobes.map((l) => l.y + l.r)) : b.y + b.r;
      ctx.fillText(b.title.toUpperCase(), sx(b.x), sy(bottom + 12));
    }
    ctx.restore();
  }

  for (const l of Object.values(rt.links)) {
    const g = linkGeometry(rt, l);
    if (!g) continue;
    const selected = mode === 'edit' && selection?.kind === 'link' && selection.id === l.id;
    const pts = g.pts.map((p) => ({ x: sx(p.x), y: sy(p.y) }));
    ctx.save();
    // A faded or hidden line stays findable while it is selected.
    ctx.globalAlpha = l.a * litAlpha(l.lit) * Math.max(l.op ?? 1, selected ? 0.35 : 0);
    const stroke = selected ? c.accent : c.fg;
    ctx.strokeStyle = stroke; ctx.fillStyle = stroke;
    ctx.lineWidth = 2 * Math.max(z, 0.6);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (l.dash === 'dashed') ctx.setLineDash([8 * z, 7 * z]);
    else if (l.dash === 'flow') { ctx.setLineDash([10 * z, 9 * z]); ctx.lineDashOffset = -rt.t * 38 * z; }
    else if (l.dash !== 'solid') throw new Error(`bug: unknown dash ${l.dash}`);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.setLineDash([]);
    const head = (tip, from) => {
      const ang = Math.atan2(tip.y - from.y, tip.x - from.x);
      const L = 11 * Math.max(z, 0.6), Wd = 0.42;
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(tip.x - L * Math.cos(ang - Wd), tip.y - L * Math.sin(ang - Wd));
      ctx.lineTo(tip.x - L * Math.cos(ang + Wd), tip.y - L * Math.sin(ang + Wd));
      ctx.closePath(); ctx.fill();
    };
    const n = pts.length;
    if (l.head === 'end' || l.head === 'both') head(pts[n - 1], pts[Math.max(0, n - 3)]);
    if (l.head === 'both') head(pts[0], pts[Math.min(n - 1, 2)]);
    if (l.label) {
      const m = { x: sx(g.mid.x), y: sy(g.mid.y) };
      ctx.font = `600 ${12 * z}px "Instrument Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(l.label).width + 14 * z, h = 22 * z;
      ctx.beginPath();
      ctx.roundRect(m.x - w / 2, m.y - h / 2, w, h, h / 2);
      ctx.fillStyle = c.surface; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = selected ? c.accent : c.muted; ctx.stroke();
      ctx.fillStyle = c.fg; ctx.fillText(l.label, m.x, m.y + 0.5 * z);
    }
    ctx.restore();
  }
  if (ui.pendingLink) {
    const from = rt.elements[ui.pendingLink.fromId];
    const to = ui.pendingLink.targetId ? rt.elements[ui.pendingLink.targetId] : null;
    if (from) {
      ctx.save();
      ctx.strokeStyle = c.accent; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(sx(from.x), sy(from.y - 8));
      ctx.lineTo(to ? sx(to.x) : sx(ui.pendingLink.x), to ? sy(to.y - 8) : sy(ui.pendingLink.y));
      ctx.stroke();
      if (to) { ctx.setLineDash([]); ctx.beginPath(); ctx.arc(sx(to.x), sy(to.y - 8), (K.ELEM_R + 6) * z, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    }
  }

  const drawLabel = (e, y, w, lw) => {
    ctx.fillStyle = e.textHue ? c.cells[e.textHue] : c.fg;
    ctx.fillText(e.label, 0, y);
    if (e.strike && e.label) ctx.fillRect(-w / 2, y - lw / 2, w, lw);
  };
  for (const e of Object.values(rt.elements)) {
    if (e.s < 0.02) continue;
    const host = rt.bubbles[e.bubbleId];
    const hue = e.hue ? c.cells[e.hue] : host ? c.cells[host.hue] : c.muted;
    ctx.save();
    // A ghost is a faint wireframe: dashed ring, no chip fill, everything at about a third of its strength.
    ctx.globalAlpha = litAlpha(e.lit) * (e.ghost ? 0.35 : 1);
    const filled = e.fill && !e.ghost;
    ctx.translate(sx(e.x), sy(e.y));
    ctx.scale(z * e.s, z * e.s);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const hasChip = e.imageId || e.icon;
    if (hasChip) {
      if (!e.ghost) { ctx.beginPath(); ctx.arc(0, -8, K.ELEM_R, 0, Math.PI * 2); ctx.fillStyle = filled ? hue : c.surface; ctx.fill(); }
      // ponytail: uploaded images (imageId) are not served by this static page; their chip shows the icon, if any. Restore drawing when assets exist.
      if (e.icon) {
        ctx.save();
        ctx.translate(-12 * 1.1, -8 - 12 * 1.1); ctx.scale(1.1, 1.1);
        ctx.strokeStyle = filled ? c.surface : c.fg; ctx.lineWidth = 1.7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.stroke(iconPaths[e.icon]);
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, -8, K.ELEM_R, 0, Math.PI * 2);
      ctx.strokeStyle = hue; ctx.lineWidth = 1.5;
      if (e.ghost) ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (e.label) {
        ctx.font = '600 13px "Instrument Sans", system-ui, sans-serif';
        const w = ctx.measureText(e.label).width;
        const f = w > 96 ? 96 / w : 1;
        ctx.save(); ctx.scale(f, f);
        drawLabel(e, 32 / f, w, 1.5);
        ctx.restore();
      }
    } else {
      ctx.font = '700 17px "Bricolage Grotesque", system-ui, sans-serif';
      const w = ctx.measureText(e.label || ' ').width;
      const f = w > 92 ? 92 / w : 1;
      ctx.scale(f, f);
      drawLabel(e, 0, w, 2);
    }
    ctx.restore();
  }

  for (const pk of ui.packets) {
    const l = rt.links[pk.linkId];
    const g = l && linkGeometry(rt, l);
    if (!g) continue;
    const raw = clamp((rt.t - pk.start) / pk.dur, 0, 1);
    const p = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
    const at = pointAlong(g.pts, p);
    const x = sx(at.x), y = sy(at.y);
    const fadeIn = clamp(raw * 8, 0, 1);
    ctx.save();
    ctx.globalAlpha = fadeIn;
    ctx.shadowColor = c.accent; ctx.shadowBlur = 16;
    ctx.fillStyle = c.accent;
    ctx.beginPath(); ctx.arc(x, y, 7 * Math.max(z, 0.7), 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = `700 ${12 * Math.max(z, 0.8)}px "Instrument Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(pk.label).width + 16, h = 22 * Math.max(z, 0.8);
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - h - 14, w, h, h / 2);
    ctx.fillStyle = c.accent; ctx.fill();
    ctx.fillStyle = c.surface; ctx.fillText(pk.label, x, y - h / 2 - 14 + 0.5);
    ctx.restore();
  }

  // An element that just fired one of its own actions: a ring that grows and fades.
  for (const p of ui.pulses ?? []) {
    const e = rt.elements[p.id];
    if (!e) continue;
    const k = clamp((rt.t - p.start) / 0.5, 0, 1);
    ctx.save();
    ctx.strokeStyle = c.accent; ctx.lineWidth = 3 * (1 - k) + 0.5; ctx.globalAlpha = 1 - k;
    ctx.beginPath(); ctx.arc(sx(e.x), sy(e.y - 8), (K.ELEM_R + 4 + 22 * k) * z, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  if (mode === 'present' && selection?.kind === 'element' && rt.elements[selection.id]) {
    const e = rt.elements[selection.id];
    ctx.save();
    ctx.strokeStyle = c.accent; ctx.lineWidth = 2; ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.arc(sx(e.x), sy(e.y - 8), (K.ELEM_R + 6) * z, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  if (mode === 'edit' && selection) {
    ctx.save();
    ctx.strokeStyle = c.accent; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
    if (selection.kind === 'bubble' && rt.bubbles[selection.id]) {
      const b = rt.bubbles[selection.id];
      ctx.beginPath(); ctx.arc(sx(b.x), sy(b.y), b.r * z + 8, 0, Math.PI * 2); ctx.stroke();
    } else if (selection.kind === 'element') {
      for (const id of ui.selectedIds) {
        const e = rt.elements[id];
        if (e) { ctx.beginPath(); ctx.arc(sx(e.x), sy(e.y - 8), (K.ELEM_R + 7) * z, 0, Math.PI * 2); ctx.stroke(); }
      }
    }
    ctx.restore();
  }
  if (ui.marquee) {
    const m = ui.marquee, x = Math.min(sx(m.x0), sx(m.x)), y = Math.min(sy(m.y0), sy(m.y));
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = c.accent; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
    ctx.globalAlpha = 0.08; ctx.fillRect(x, y, Math.abs(sx(m.x) - sx(m.x0)), Math.abs(sy(m.y) - sy(m.y0)));
    ctx.globalAlpha = 0.9; ctx.strokeRect(x, y, Math.abs(sx(m.x) - sx(m.x0)), Math.abs(sy(m.y) - sy(m.y0)));
    ctx.restore();
  }
  if (dropTargetId && rt.bubbles[dropTargetId]) {
    const b = rt.bubbles[dropTargetId];
    const sites = cellSites(b), me = sites.find((x) => x.cell === dropCell);
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = c.cells[b.hue]; ctx.lineWidth = 3; ctx.globalAlpha = 0.7;
    if (me) {
      // tint the target compartment: its lobe clipped by the half-plane of each neighbour
      ctx.beginPath(); ctx.arc(sx(me.x), sy(me.y), me.r * z, 0, Math.PI * 2); ctx.clip();
      for (const o of sites) {
        if (o === me) continue;
        const h = powerHalf(me, o), l = Math.hypot(h.nx, h.ny), ux = h.nx / l, uy = h.ny / l, px = (ux * h.k) / l, py = (uy * h.k) / l, L = 1e4;
        ctx.beginPath(); // big quad on the n·p <= k side
        for (const [a, d] of [[-L, 0], [L, 0], [L, -L], [-L, -L]]) ctx.lineTo(sx(px - uy * a + ux * d), sy(py + ux * a + uy * d));
        ctx.clip();
      }
      ctx.globalAlpha = 0.16; ctx.fillRect(0, 0, W, H);
    } else {
      if (dropCell === 'new') ctx.setLineDash([8, 7]);
      ctx.beginPath(); ctx.arc(sx(b.x), sy(b.y), b.r * z + 7, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
  if (pickMode) {
    ctx.save(); ctx.fillStyle = c.accent; ctx.globalAlpha = 0.06; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
}
