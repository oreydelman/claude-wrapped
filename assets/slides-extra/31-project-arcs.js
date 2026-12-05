// Project arcs + shipping/delegation. Data: D.extras.arcs (project names are under .private).
const ARC = D.extras?.arcs;
const iso = v => (RTL ? String.fromCharCode(0x2068) + v + String.fromCharCode(0x2069) : v);
const STR = L({ en: {
  arcKicker: 'Project arcs',
  arcTitle: 'You gave {n} projects real time.',
  arcSummary: '{ongoing} still going, {shipped} shipped, {quiet} went quiet.',
  arcRow: '{from} to {to} · {days} days · {hours} h with Claude',
  arcPeak: 'Your peak week on {name}: the week of {date}, {prompts} prompts.',
  arcFoot: 'Shipped = a push, a PR or 3+ commits that Claude ran for you. Quiet = none of those, and nothing for 2 weeks. Commits you made yourself are invisible here.',
  statusOngoing: 'ongoing', statusShipped: 'shipped', statusQuiet: 'went quiet',
  shipKicker: 'Shipping',
  shipTitle: 'You shipped. A lot.',
  shipTitleSmall: 'Your shipping habits.',
  shipTiles: { commits: 'commits', pushes: 'pushes', tests: 'test runs', subagents: 'subagents hired' },
  shipTileNote: { commits: '{n} per active day', pushes: '{prs} pull requests opened', tests: 'jest, pytest, npm test and friends', subagents: 'in {n} of your sessions' },
  planLine: 'You used plan mode {n} times.',
  escLine: 'You hit Esc on {pct} of your prompts.',
  shipFoot: 'Counts only commands Claude ran for you.',
}, he: {
  arcKicker: 'מסלולי פרויקטים',
  arcTitle: '{n} פרויקטים קיבלו זמן אמיתי.',
  arcSummary: '{ongoing} עדיין בעבודה, {shipped} יצאו לדרך, {quiet} השתתקו.',
  arcRow: '{from} עד {to} · {days} ימים · {hours} ש׳ עם Claude',
  arcPeak: 'שבוע השיא ב-{name}: השבוע של {date}, {prompts} פרומפטים.',
  arcFoot: 'יצא לדרך: פוש, PR או שלושה קומיטים ומעלה ש-Claude הריץ. שקט: אף אחד מאלה, ושבועיים בלי פעילות. קומיטים שנעשו ידנית אינם נראים כאן.',
  statusOngoing: 'בעבודה', statusShipped: 'יצא לדרך', statusQuiet: 'שקט',
  shipKicker: 'שחרורים',
  shipTitle: 'המון יצא לדרך.',
  shipTitleSmall: 'הרגלי השחרור.',
  shipTiles: { commits: 'קומיטים', pushes: 'פושים', tests: 'הרצות בדיקות', subagents: 'סאב-אייג׳נטים גויסו' },
  shipTileNote: { commits: '{n} ליום פעיל', pushes: '{prs} Pull Requests נפתחו', tests: 'jest, pytest, npm test וחברים', subagents: 'ב-{n} מהסשנים' },
  planLine: 'מצב תכנון (plan mode) הופעל {n} פעמים.',
  escLine: 'Esc נלחץ ב-{pct} מהפרומפטים.',
  shipFoot: 'נספרות רק פקודות ש-Claude הריץ.',
} });
const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => iso(o[k] ?? ''));

if (ARC?.private?.top?.length >= 2) {
  const rows = ARC.private.top.slice(0, 4), pr = ARC.projects;
  const chip = { ongoing: ['#C8F43A', '#161412', STR.statusOngoing], shipped: ['#6C4BFF', '#FFF8EE', STR.statusShipped], quiet: ['rgba(22,20,18,.14)', '#161412', STR.statusQuiet] };
  const peak = rows[0].peakWeek;
  add({ id: 'project-arcs', theme: 'cream', dur: 9500, energy: 3, html: () => `
    ${shapes([{k:'half',x:68,y:-8,w:44,c:'#E2653A',t:14,o:.9}])}
    <div class="content">
      <div class="kicker a" style="--d:.1s">${esc(STR.arcKicker)}</div>
      <div class="h2 a mt1" style="--d:.2s">${esc(fill(STR.arcTitle, { n: pr.total }))}</div>
      <div class="h3 a mt1" style="--d:.45s">${esc(fill(STR.arcSummary, { ongoing: pr.ongoing, shipped: pr.shipped, quiet: pr.quiet }))}</div>
      <div class="spacer"></div>
      <div class="rank" style="gap:3cqw">${rows.map((r, i) => { const c = chip[r.status] || chip.quiet; return `<div class="row a" style="--d:${.8 + i * .15}s;align-items:flex-start"><div class="t"><b>${esc(r.name)}</b><small>${esc(fill(STR.arcRow, { from: dateLong(r.first), to: dateLong(r.last), days: fmt(r.spanDays), hours: r.hours }))}</small></div><span style="flex:none;font:700 2.5cqw/1 var(--mono);text-transform:uppercase;letter-spacing:.06em;padding:1.4cqw 2.4cqw;border-radius:9cqw;background:${c[0]};color:${c[1]}">${esc(c[2])}</span></div>`; }).join('')}</div>
      <div class="spacer"></div>
      ${peak ? `<div class="body a" style="--d:1.7s">${esc(fill(STR.arcPeak, { name: rows[0].name, date: dateLong(peak.weekStart), prompts: fmt(peak.prompts) }))}</div>` : ''}
      <div class="foot a" style="--d:2s">${esc(STR.arcFoot)}</div>
    </div>` });
}

if (ARC && (ARC.shipping?.commits >= 5 || ARC.delegation?.subagents >= 3)) {
  const s = ARC.shipping || {}, dl = ARC.delegation || {};
  const tiles = [
    ['commits', s.commits, fill(STR.shipTileNote.commits, { n: s.commitsPerActiveDay }), '#161412', '#C8F43A'],
    ['pushes', s.pushes, s.prs ? fill(STR.shipTileNote.pushes, { prs: s.prs }) : '', '#6C4BFF', '#FFF8EE'],
    ['tests', s.testRuns, STR.shipTileNote.tests, '#FFC53D', '#161412'],
    ['subagents', dl.subagents, fill(STR.shipTileNote.subagents, { n: dl.sessionsWithSubagents }), '#FF7AB8', '#161412'],
  ].filter(t => t[1] > 0);
  if (tiles.length >= 2) add({ id: 'shipping', theme: 'forest', dur: 9000, energy: 3, html: () => `
    <div class="content">
      <div class="kicker a" style="--d:.1s">${esc(STR.shipKicker)}</div>
      <div class="h2 a mt1" style="--d:.2s">${esc(s.commits >= 50 ? STR.shipTitle : STR.shipTitleSmall)}</div>
      <div class="spacer"></div>
      <div class="tiles">${tiles.map((t, i) => `<div class="tile pop" style="--d:${.5 + i * .15}s;background:${t[3]};color:${t[4]}"><b data-count="${t[1]}">0</b><span>${esc(STR.shipTiles[t[0]])}</span><em>${esc(t[2])}</em></div>`).join('')}</div>
      <div class="spacer"></div>
      ${dl.planModeUses >= 3 ? `<div class="body a" style="--d:1.6s">${esc(fill(STR.planLine, { n: dl.planModeUses }))}</div>` : ''}
      ${dl.interrupts >= 5 ? `<div class="body a mt1" style="--d:1.8s">${esc(fill(STR.escLine, { pct: pct(dl.interruptRate) }))}</div>` : ''}
      <div class="foot a" style="--d:2.1s">${esc(STR.shipFoot)}</div>
    </div>` });
}
