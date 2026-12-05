// Share card renderer. Inlined into the Card IIFE in template.html (replaces the old fixed draw()).
// Uses from the surrounding scope: THEMES, STR_CARD, cardGenre, imgs, load, theme, roundRect, RTL, LANG, hasHeb,
// firstName, covFull, covSinceShort, STR_COVERAGE, YEAR, D, and the inlined cardblocks.mjs (CARD_*, card*).
const STR_CARD2 = L({
  en: { receiptTitle: 'YOUR YEAR WITH CLAUDE', receiptThanks: '*** THANK YOU, COME AGAIN ***', remix: 'Remix' },
  he: { receiptTitle: 'השנה עם Claude', receiptThanks: '*** תודה שבאתם, להתראות ***', remix: 'ערבוב' },
});
const CARD_W = 1080, CARD_H = 1920;

function cardInitialTheme() {
  const t = new URLSearchParams(location.search).get('ctheme') || D.story?.card?.theme;
  const i = THEMES.findIndex(z => z.name === t || String(THEMES.indexOf(z)) === t);
  return i >= 0 ? i : cardSeed((D.name || '') + YEAR + 't') % THEMES.length;
}

// What to draw: Claude's choice (validated at build time) with safe fallbacks; ?clayout= / ?cblocks= override for previews.
// `pick` is the format the person chose on the share screen; the blocks are re-fitted to that layout's range.
function cardLayoutDefault() {
  const l = new URLSearchParams(location.search).get('clayout') || D.story?.card?.layout;
  return CARD_LAYOUTS[l] ? l : 'grid';
}
function cardSpec(pick) {
  const q = new URLSearchParams(location.search), cs = D.story?.card || {};
  const avail = cardAvailable(D, LANG);
  let layout = CARD_LAYOUTS[pick] ? pick : cardLayoutDefault();
  const wanted = (q.get('cblocks') ? q.get('cblocks').split(',') : cs.blocks) || [];
  let ids = [...new Set(wanted)].filter(id => avail.includes(id));
  const lim = CARD_LAYOUTS[layout];
  for (const id of ['hours', 'prompts', 'days', 'band', 'tokens', 'commits', 'streak', 'projects']) { if (ids.length >= Math.max(lim.min, 4)) break; if (avail.includes(id) && !ids.includes(id)) ids.push(id); }
  ids = ids.slice(0, lim.max);
  let bs = ids.map(id => ({ id, ...cardBlockValue(id, D, LANG) }));
  if (layout === 'hero') { const k = bs.findIndex(b => b.kind !== 'text' && b.kind !== 'genre' && String(b.v).length <= 7); if (k > 0) bs.unshift(bs.splice(k, 1)[0]); }
  return { layout, bs, caption: cs.caption || D.story?.persona?.tagline || D.personality?.tagline || '', seed: cardSeed((D.name || '') + YEAR + (D.personality?.key || '')) };
}

async function draw(over) {
  const spec = Object.assign(cardSpec(over && over.layout), over || {});
  const th0 = THEMES[over && over.themeIndex != null ? over.themeIndex : theme];
  const th = Waves.on ? Object.assign({}, th0, { bg: WAVE_BASE, fg: '#F6F1FF', wave: th0.name }) : th0;
  const c = document.createElement('canvas'); c.width = CARD_W; c.height = CARD_H; const x = c.getContext('2d');
  try { await document.fonts.load('800 100px "Bricolage Grotesque"'); await document.fonts.load('700 30px "JetBrains Mono"'); } catch {}
  const FB = RTL ? ', "Heebo", "Rubik", "Assistant", "Arial Hebrew", "Segoe UI"' : '';
  const F = (w, s, fam = 'Bricolage Grotesque') => `${w} ${s}px "${fam}"${FB}, Arial, sans-serif`;
  const M = (w, s) => F(w, s, 'JetBrains Mono');
  const LRM = String.fromCharCode(0x200E);
  const px = v => (RTL ? CARD_W - v : v);
  const rx = (X, w) => (RTL ? CARD_W - X - w : X);
  const ft = (t, X, Y) => x.fillText(t, px(X), Y);
  const LR = s => (RTL && !hasHeb(s) ? LRM + s + LRM : s);
  const setAlign = a => { x.textAlign = a; };
  const startAlign = RTL ? 'right' : 'left', endAlign = RTL ? 'left' : 'right';
  x.direction = RTL ? 'rtl' : 'ltr'; setAlign(startAlign);
  const fit = (txt, w, max, min, weight = 800) => { let s = max; x.font = F(weight, s); while (s > min && x.measureText(txt).width > w) { s -= 2; x.font = F(weight, s); } return s; };
  const ell = (txt, w) => { if (x.measureText(txt).width <= w) return txt; while (txt.length > 1 && x.measureText(txt + '...').width > w) txt = txt.slice(0, -1); return txt + '...'; };
  const wrapText = (txt, maxW, maxLines) => {
    const words = String(txt).split(/\s+/).filter(Boolean), lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { const kept = lines.slice(0, maxLines); kept[maxLines - 1] = ell(kept[maxLines - 1] + ' ' + lines.slice(maxLines).join(' '), maxW); return kept; }
    return lines;
  };
  const fitLines = (txt, maxW, maxFS, minFS, maxLines, weight = 800, maxH = 9999) => {
    for (let s = maxFS; s >= minFS; s -= 4) { x.font = F(weight, s); const lines = wrapText(txt, maxW, 9); if (lines.length <= maxLines && lines.length * s * 1.04 <= maxH && lines.every(l => x.measureText(l).width <= maxW)) return { s, lines }; }
    x.font = F(weight, minFS); return { s: minFS, lines: wrapText(txt, maxW, maxLines) };
  };
  const valTxt = b => (b.kind === 'genre' ? cardGenre(b.v) : b.kind === 'latin' ? LR(b.v) : b.v);
  const hexRgb = h => { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
  const rng = seed => { let s = seed >>> 0 || 1; return () => { s = Math.imul(s ^ (s >>> 15), 2246822507) >>> 0; s = (Math.imul(s ^ (s >>> 13), 3266489909) ^ (s >>> 16)) >>> 0; return s / 4294967296; }; };

  // ---------- personality symbol: the user's PNG (black glyph on white or transparent) tinted to the theme, else a generated emblem ----------
  const p = D.personality || {}, pkey = D.story?.persona?.key || p.key || 'persona';
  const symImg = (D.symbols && D.symbols[pkey]) ? (imgs['sym:' + pkey] ||= await load(D.symbols[pkey])) : null;
  function tinted(img, color, size) {
    const k = `${pkey}|${color}|${size}`; if (imgs[k]) return imgs[k];
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, size, size); const id = g.getImageData(0, 0, size, size), d = id.data, [r, gg, b] = hexRgb(color);
    for (let i = 0; i < d.length; i += 4) { const lum = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; const a = Math.max(0, Math.min(255, (255 - lum - 10) * 1.12)) * (d[i + 3] / 255); d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = a; }
    g.putImageData(id, 0, 0); return (imgs[k] = cv);
  }
  function emblem(cx, cy, R, color) { // generated, stable per personality
    const rnd = rng(cardSeed(pkey)), n = 5 + Math.floor(rnd() * 5), inner = .12 + rnd() * .08, lens = .26 + rnd() * .1;
    x.save(); x.translate(cx, cy); x.fillStyle = color; x.strokeStyle = color; x.lineWidth = Math.max(6, R * .045);
    x.beginPath(); x.arc(0, 0, R * .94, 0, Math.PI * 2); x.stroke();
    if (rnd() > .5) { x.setLineDash([R * .06, R * .1]); x.beginPath(); x.arc(0, 0, R * .8, 0, Math.PI * 2); x.stroke(); x.setLineDash([]); }
    for (let i = 0; i < n; i++) { x.save(); x.rotate(i * Math.PI * 2 / n + rnd() * .02); x.beginPath(); x.ellipse(R * .5, 0, R * .34, R * lens * .5, 0, 0, Math.PI * 2); x.fill(); x.restore(); }
    x.beginPath(); x.arc(0, 0, R * inner, 0, Math.PI * 2); x.fill();
    for (let i = 0; i < n; i++) { const a = (i + .5) * Math.PI * 2 / n; x.beginPath(); x.arc(Math.cos(a) * R * .8, Math.sin(a) * R * .8, R * .035, 0, Math.PI * 2); x.fill(); }
    x.restore();
  }
  const drawSymbol = (cx, cy, size, color) => { if (symImg) x.drawImage(tinted(symImg, color, Math.min(1024, Math.round(size * 1.6))), cx - size / 2, cy - size / 2, size, size); else emblem(cx, cy, size / 2, color); };

  // ---------- background + header ----------
  x.fillStyle = th.bg; x.fillRect(0, 0, CARD_W, CARD_H);
  if (th.wave) {
    const wc = document.createElement('canvas'); wc.width = 135; wc.height = 240; const wx = wc.getContext('2d'), wi = wx.createImageData(135, 240);
    waveFrame(wi, 2 + (spec.seed % 9) * .7, waveLutFor(th.wave), 1 + (spec.seed % 11), spec.seed % 3); wx.putImageData(wi, 0, 0);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(wc, 0, 0, CARD_W, CARD_H);
    const gc = document.createElement('canvas'); gc.width = gc.height = 256; const gx = gc.getContext('2d'), gi = gx.createImageData(256, 256), gr = rng(spec.seed + 7);
    for (let i = 0; i < gi.data.length; i += 4) { const v = gr() * 255; gi.data[i] = gi.data[i + 1] = gi.data[i + 2] = v; gi.data[i + 3] = 34; } gx.putImageData(gi, 0, 0);
    x.fillStyle = x.createPattern(gc, 'repeat'); x.globalCompositeOperation = 'overlay'; x.fillRect(0, 0, CARD_W, CARD_H); x.globalCompositeOperation = 'source-over';
  }
  const variant = th.wave ? -1 : spec.layout === 'poster' ? 99 : spec.seed % 4;
  if (variant === 0) {
    x.fillStyle = th.panel; x.globalAlpha = .9; x.beginPath(); x.arc(px(980), 170, 230, 0, Math.PI * 2); x.fill(); x.globalAlpha = 1;
    x.fillStyle = th.ac; x.beginPath(); for (let i = 0; i <= 72; i++) { const a = i / 72 * Math.PI * 2, r = 70 + 16 * Math.sin(a * 6); x.lineTo(px(980) + r * Math.cos(a), 170 + r * Math.sin(a)); } x.fill();
  } else if (variant === 1) {
    x.save(); x.translate(px(930), 150); x.rotate(.4); x.fillStyle = th.panel; x.globalAlpha = .92; roundRect(x, -165, -165, 330, 330, 52); x.fill(); x.restore(); x.globalAlpha = 1;
    x.fillStyle = th.ac; x.beginPath(); x.arc(px(800), 330, 44, 0, Math.PI * 2); x.fill(); x.beginPath(); x.arc(px(990), 345, 20, 0, Math.PI * 2); x.fill();
  } else if (variant === 2) {
    [260, 190, 120, 54].forEach((r, i) => { x.fillStyle = i % 2 ? th.ac : th.panel; x.globalAlpha = i % 2 ? 1 : .92; x.beginPath(); x.arc(px(1000), 130, r, 0, Math.PI * 2); x.fill(); }); x.globalAlpha = 1;
  } else if (variant === 3) {
    x.fillStyle = th.panel; x.globalAlpha = .92; x.beginPath(); x.arc(px(1020), 0, 320, 0, Math.PI * 2); x.fill(); x.globalAlpha = 1;
    x.strokeStyle = th.ac; x.lineWidth = 16; x.lineCap = 'round'; for (let i = 0; i < 3; i++) { x.beginPath(); for (let t = 0; t <= 1; t += .05) { const X = px(560 + t * 220), Y = 300 + i * 34 + Math.sin(t * 9 + i) * 12; t ? x.lineTo(X, Y) : x.moveTo(X, Y); } x.stroke(); } x.lineCap = 'butt';
  }
  const poster = spec.layout === 'poster';
  x.fillStyle = th.fg; x.font = M(700, 30); setAlign(poster ? 'center' : startAlign);
  const kick = covFull || !covSinceShort ? `CLAUDE WRAPPED ${YEAR}` : `CLAUDE WRAPPED ${YEAR} · ${STR_COVERAGE.cardSince(covSinceShort)}`;
  if (poster) x.fillText(kick, CARD_W / 2, 104); else ft(kick, 80, 120);
  const nm = firstName ? STR_CARD.yearName(firstName) : STR_CARD.yearMine;
  if (poster) { const t = `${nm} ${STR_CARD.withClaude}`; const s = fit(t, 900, 76, 40); x.font = F(800, s); x.fillText(t, CARD_W / 2, 196); }
  else { x.font = F(800, 96); ft(ell(nm, 720), 80, 230); x.font = F(800, 96); ft(STR_CARD.withClaude, 80, 322); }
  setAlign(startAlign);

  const bs = spec.bs, Y0 = 880, Y1 = 1722;

  // ---------- persona ----------
  if (!poster) {
    const pw = 940, ph = 320, py = 380;
    x.fillStyle = th.panel; roundRect(x, rx(70, pw), py, pw, ph, 44); x.fill();
    const symCx = 70 + pw - 50 - 125, textW = pw - 50 - 50 - 250 - 20;
    x.strokeStyle = th.pfg; x.globalAlpha = .22; x.lineWidth = 3; x.beginPath(); x.arc(px(symCx), py + ph / 2, 138, 0, Math.PI * 2); x.stroke(); x.globalAlpha = 1;
    drawSymbol(px(symCx), py + ph / 2, 232, th.pfg);
    x.fillStyle = th.pfg; x.font = M(700, 24); ft(STR_CARD.persona, 120, py + 62);
    const nmT = p.name || 'The Builder', fl = fitLines(nmT, textW, 108, 40, 2, 800, 158);
    x.font = F(800, fl.s); fl.lines.forEach((l, i) => ft(l, 120, py + 62 + 18 + fl.s * (i + .86) + i * 4));
    const lg = (p.legend || []).map(l => `${l.letter} ${l.word}`).join('  ·  ');
    if (lg) { let fs = 30; x.font = M(700, fs); while (fs > 16 && x.measureText(lg).width > textW) { fs -= 1; x.font = M(700, fs); } ft(lg, 120, py + ph - 38); }
    if (spec.caption) { x.fillStyle = th.fg; let cs = 40, cl; for (; cs >= 30; cs -= 2) { x.font = F(700, cs); cl = wrapText(spec.caption, 920, 9); if (cl.length <= (cs >= 38 ? 2 : 3)) break; } cl.slice(0, 3).forEach((l, i) => ft(l, 80, 764 + i * (cs + 10))); }
  }

  // ---------- block drawing helpers ----------
  const labelUp = b => String(b.label).toUpperCase();
  function tile(b, X, Y, w, h, big) {
    x.fillStyle = th.fg; x.globalAlpha = .12; roundRect(x, rx(X, w), Y, w, h, 30); x.fill(); x.globalAlpha = 1;
    const v = valTxt(b); x.fillStyle = th.fg;
    const fs = fit(v, w - 60, Math.min(big ? 170 : 128, h * .5), 38); x.font = F(800, fs); ft(v, X + 30, Y + 30 + fs * .86);
    x.font = M(700, 24); const ls = wrapText(labelUp(b), w - 60, 2); ls.forEach((l, i) => ft(l, X + 30, Y + h - 26 - (ls.length - 1 - i) * 30));
  }
  const rowsFor = n => (n <= 1 ? [1] : n === 2 ? [1, 1] : n === 3 ? [1, 2] : n === 4 ? [2, 2] : [1, 2, 2]);

  function layoutGrid() {
    const gap = 28, rows = rowsFor(bs.length), rh = Math.min(290, (Y1 - Y0 - gap * (rows.length - 1)) / rows.length);
    const total = rh * rows.length + gap * (rows.length - 1); let y = Y0 + (Y1 - Y0 - total) / 2, k = 0;
    for (const cols of rows) { const w = (920 - gap * (cols - 1)) / cols; for (let j = 0; j < cols; j++) tile(bs[k++], 80 + j * (w + gap), y, w, rh, cols === 1); y += rh + gap; }
  }

  function layoutHero() {
    const [h0, ...rest] = bs, v = valTxt(h0);
    const cols = rest.length <= 3 ? rest.length : 2, rowsN = rest.length ? Math.ceil(rest.length / cols) : 0, cellH = 150;
    const big = fit(v, 920, 330, 110), headH = big * .9 + 92, stripH = rowsN * cellH + (rowsN ? 40 : 0);
    let y = Y0 + Math.max(0, (Y1 - Y0 - headH - stripH) / 2);
    x.fillStyle = th.fg; x.font = F(800, big); ft(v, 80, y + big * .86);
    x.font = M(700, 32); wrapText(labelUp(h0), 920, 2).forEach((l, i) => ft(l, 80, y + big * .86 + 56 + i * 38));
    y += headH + 18; x.globalAlpha = .25; x.fillRect(80, y, 920, 3); x.globalAlpha = 1; y += 34;
    if (rest.length) { const w = (920 - 24 * (cols - 1)) / cols;
      rest.forEach((b, i) => { const cx0 = 80 + (i % cols) * (w + 24), cy0 = y + Math.floor(i / cols) * cellH, t = valTxt(b);
        x.fillStyle = th.fg; const fs = fit(t, w - 10, 80, 30); x.font = F(800, fs); ft(t, cx0, cy0 + fs * .86);
        x.font = M(700, 21); wrapText(labelUp(b), w - 10, 2).forEach((l, j) => ft(l, cx0, cy0 + fs + 28 + j * 26)); }); }
  }

  function layoutReceipt() {
    const pw = 860, headH = 150, footH = 232, rowH = Math.min(104, (Y1 - Y0 - 30 - headH - footH) / Math.max(1, bs.length)), ph = headH + bs.length * rowH + footH;
    const top = Y0 + Math.max(0, (Y1 - Y0 - ph) / 2) + 6, left = (CARD_W - pw) / 2, paper = '#FFF8EE', ink = '#161412';
    x.save(); x.translate(CARD_W / 2, top + ph / 2); x.rotate((RTL ? 1 : -1) * .018); x.translate(-CARD_W / 2, -(top + ph / 2));
    x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(left + 8, top + 12, pw, ph);
    x.fillStyle = paper; x.beginPath(); x.moveTo(left, top);
    for (let t = 0; t <= pw; t += 20) x.lineTo(left + t, top + (t / 20 % 2 ? 0 : 12)); x.lineTo(left + pw, top + ph);
    for (let t = pw; t >= 0; t -= 20) x.lineTo(left + t, top + ph - (t / 20 % 2 ? 0 : 12)); x.closePath(); x.fill();
    x.fillStyle = ink; setAlign('center'); x.direction = RTL ? 'rtl' : 'ltr';
    x.font = M(700, 26); x.fillText(STR_CARD2.receiptTitle, CARD_W / 2, top + 66); x.fillText(`${YEAR}`, CARD_W / 2, top + 100);
    x.setLineDash([10, 8]); x.strokeStyle = ink; x.lineWidth = 3; x.beginPath(); x.moveTo(left + 40, top + 128); x.lineTo(left + pw - 40, top + 128); x.stroke();
    const LX = RTL ? left + pw - 44 : left + 44, VX = RTL ? left + 44 : left + pw - 44;
    bs.forEach((b, i) => { const y = top + headH + i * rowH + 66, v = valTxt(b);
      setAlign(endAlign); x.font = F(800, 52); const vs = fit(v, 330, 52, 26); x.font = F(800, vs); const vw = x.measureText(v).width; x.fillText(v, VX, y);
      setAlign(startAlign); x.font = M(700, 22); const lt = ell(labelUp(b), pw - 88 - vw - 40); x.fillText(lt, LX, y - 6); const lw = x.measureText(lt).width;
      x.setLineDash([2, 8]); x.lineWidth = 4; x.beginPath(); const a = RTL ? LX - lw - 12 : LX + lw + 12, e = RTL ? VX + vw + 12 : VX - vw - 12; if (Math.abs(e - a) > 24) { x.moveTo(a, y - 8); x.lineTo(e, y - 8); x.stroke(); } });
    const fy = top + headH + bs.length * rowH + 20; x.setLineDash([10, 8]); x.lineWidth = 3; x.beginPath(); x.moveTo(left + 40, fy); x.lineTo(left + pw - 40, fy); x.stroke(); x.setLineDash([]);
    setAlign('center'); x.font = M(700, 22); x.fillText(STR_CARD2.receiptThanks, CARD_W / 2, fy + 52);
    const rnd = rng(spec.seed); let bx = left + 120; while (bx < left + pw - 130) { const bw = 3 + Math.floor(rnd() * 3) * 3; x.fillRect(bx, fy + 84, bw, 90); bx += bw + 3 + Math.floor(rnd() * 4); }
    x.restore(); x.direction = RTL ? 'rtl' : 'ltr'; setAlign(startAlign);
  }

  function layoutStack() {
    const n = bs.length, gap = 20, rh = Math.min(270, (Y1 - Y0 - gap * (n - 1)) / n), total = rh * n + gap * (n - 1); let y = Y0 + (Y1 - Y0 - total) / 2;
    bs.forEach((b, i) => { const dark = i % 2 === 1, v = valTxt(b);
      x.fillStyle = dark ? th.panel : th.fg; x.globalAlpha = dark ? 1 : .12; roundRect(x, rx(80, 920), y, 920, rh, 34); x.fill(); x.globalAlpha = 1;
      const col = dark ? th.pfg : th.fg; x.fillStyle = col;
      const fs = fit(v, 540, Math.min(176, rh * .78), 44); x.font = F(800, fs); ft(v, 116, y + rh / 2 + fs * .32);
      setAlign(endAlign); x.font = M(700, 25); const ls = wrapText(labelUp(b), 300, 3), lh = 32;
      ls.forEach((l, j) => x.fillText(l, RTL ? 116 : 964, y + rh / 2 - ((ls.length - 1) * lh) / 2 + j * lh + 8)); setAlign(startAlign);
      y += rh + gap; });
  }

  function layoutPoster() {
    const rnd = rng(spec.seed), cx = CARD_W / 2, cy = 700, R = 292;
    x.fillStyle = th.panel; x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.fill();
    x.strokeStyle = th.ac; x.lineWidth = 7; x.beginPath(); x.arc(cx, cy, R + 24, 0, Math.PI * 2); x.stroke();
    const dots = 7 + Math.floor(rnd() * 6); x.fillStyle = th.ac; for (let i = 0; i < dots; i++) { const a = rnd() * Math.PI * 2, rr = R + 24, s = 8 + rnd() * 12; x.beginPath(); x.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, s, 0, Math.PI * 2); x.fill(); }
    drawSymbol(cx, cy, 440, th.pfg);
    setAlign('center'); x.fillStyle = th.fg; x.font = M(700, 24); x.globalAlpha = .8; x.fillText(STR_CARD.persona, cx, 1064); x.globalAlpha = 1;
    const cols = Math.min(bs.length, bs.length === 4 ? 2 : 3), rowsN = Math.ceil(bs.length / cols), chipH = rowsN === 1 ? 160 : 118, gap = 18;
    const chipsTop = 1738 - rowsN * chipH - (rowsN - 1) * gap;
    // The caption is never cut: shrink the caption text first, then the name, until every word fits above the chips.
    let fl, nameBase, nameEnd, cs = 34, cl = [];
    for (let nmax = 128; ; nmax -= 8) {
      fl = fitLines(p.name || 'The Builder', 940, nmax, 60, 2); nameBase = 1064 + 22 + fl.s * .86;
      nameEnd = nameBase + (fl.lines.length - 1) * fl.s * 1.02 + 40;
      const room = chipsTop - 22 - (nameEnd - 8); let ok = !spec.caption;
      for (cs = 34; spec.caption && cs >= 26; cs -= 2) { x.font = F(700, cs); cl = wrapText(spec.caption, 900, 9); if (cl.length * cs * 1.28 <= room) { ok = true; break; } }
      if (ok || nmax <= 64) { if (!ok) { cs = 26; x.font = F(700, cs); cl = wrapText(spec.caption, 900, 4); } break; }
    }
    x.fillStyle = th.fg; x.font = F(800, fl.s); fl.lines.forEach((l, i) => x.fillText(l, cx, nameBase + i * fl.s * 1.02));
    if (spec.caption) { x.font = F(700, cs); cl.forEach((l, i) => x.fillText(l, cx, nameEnd + 18 + cs * .9 + i * cs * 1.28)); }
    setAlign(startAlign);
    const w = (920 - gap * (cols - 1)) / cols;
    bs.forEach((b, i) => { const X = 80 + (i % cols) * (w + gap), Y = chipsTop + Math.floor(i / cols) * (chipH + gap);
      x.fillStyle = th.fg; x.globalAlpha = .13; roundRect(x, rx(X, w), Y, w, chipH, 28); x.fill(); x.globalAlpha = 1;
      const v = valTxt(b), fs = fit(v, w - 40, rowsN === 1 ? 68 : 56, 26); x.fillStyle = th.fg; x.font = F(800, fs); ft(v, X + 22, Y + 22 + fs * .86);
      x.font = M(700, 19); wrapText(labelUp(b), w - 40, 2).forEach((l, j, a) => ft(l, X + 22, Y + chipH - 18 - (a.length - 1 - j) * 24)); });
  }

  ({ grid: layoutGrid, hero: layoutHero, receipt: layoutReceipt, stack: layoutStack, poster: layoutPoster }[spec.layout] || layoutGrid)();

  // ---------- footer ----------
  x.fillStyle = th.fg; x.globalAlpha = .25; x.fillRect(80, 1770, 920, 3); x.globalAlpha = 1;
  x.font = M(700, 24); ft(`${YEAR} WRAPPED`, 80, 1846);
  setAlign(endAlign); x.font = M(700, 24); x.fillText(RTL ? LRM + '/claude-wrapped' : '/claude-wrapped', RTL ? 80 : 1000, 1846); setAlign(startAlign);
  return c;
}
