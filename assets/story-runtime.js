// Story runtime (injected after the summary slide is added, before the Player is built).
// Applies D.story (already validated by scripts/story.mjs): slide order/selection, tailored one-liners,
// headline overrides on elements marked data-story-headline. Cover stays first, summary last.
// If anything is off it leaves the slide list untouched.
(() => {
  const st = D && D.story;
  if (!st || !Array.isArray(st.slides) || !st.slides.length) return;
  try {
    const byId = new Map(S.map(s => [s.id, s]));
    const picked = [], seen = new Set();
    for (const it of st.slides) {
      const s = byId.get(it.id);
      if (!s || seen.has(it.id)) continue;
      seen.add(it.id); picked.push({ s, it });
    }
    const cover = byId.get('cover'), summary = byId.get('summary');
    const ordered = [];
    if (cover) ordered.push({ s: cover, it: { id: 'cover' } });
    for (const x of picked) if (x.s !== cover && x.s !== summary) ordered.push(x);
    if (summary) ordered.push({ s: summary, it: { id: 'summary' } });
    // The personality lottery always plays right before the reveal, wherever the story put it (or if it left it out).
    const pi = ordered.findIndex(x => x.s.id === 'persona'), tease = byId.get('persona-tease');
    if (pi >= 0 && tease) {
      const ti = ordered.findIndex(x => x.s === tease);
      const entry = ti >= 0 ? ordered.splice(ti, 1)[0] : { s: tease, it: { id: 'persona-tease' } };
      ordered.splice(ordered.findIndex(x => x.s.id === 'persona'), 0, entry);
    }
    if (ordered.length < 3) return;

    if (!document.getElementById('story-style')) {
      const css = document.createElement('style'); css.id = 'story-style';
      css.textContent = '.story-sub{margin-top:3cqw;padding:0;padding-inline-start:3cqw;border-inline-start:.9cqw solid currentColor;font-weight:700;font-size:3.9cqw;line-height:1.22;letter-spacing:-.01em;opacity:.95}';
      document.head.appendChild(css);
    }
    for (const { s, it } of ordered) {
      if (!it.headline && !it.sub) continue;
      const orig = s.html;
      s.html = () => {
        const t = document.createElement('template');
        t.innerHTML = orig();
        if (it.headline) { const el = t.content.querySelector('[data-story-headline]'); if (el) el.textContent = it.headline; }
        if (it.sub) {
          const box = t.content.querySelector('.content');
          if (box) {
            const el = document.createElement('div');
            el.className = 'story-sub a'; el.style.setProperty('--d', '.55s'); el.textContent = it.sub;
            const kicker = box.querySelector('.kicker');
            if (kicker) kicker.insertAdjacentElement('afterend', el); else box.insertBefore(el, box.firstChild);
          }
        }
        return t.innerHTML;
      };
    }
    S.length = 0;
    for (const { s } of ordered) S.push(s);
    D.story.applied = ordered.map(x => x.s.id);
  } catch (e) { console.warn('story runtime skipped:', e); }
})();
