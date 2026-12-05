// Toolbox + ghost tools. Data: D.extras.inventory (names live under .private, counts are public).
const INV = D.extras?.inventory;
const iso = v => (RTL ? String.fromCharCode(0x2068) + v + String.fromCharCode(0x2069) : v);
const STR = L({ en: {
  toolKicker: 'Beyond the basics',
  toolTitle: 'You plugged Claude into {n} extra tools.',
  toolFav: 'Your favorite: {name}',
  toolFavLine: '{count} calls, first used {date}',
  toolBuiltin: 'Plus {count} calls to the Claude app\'s own built-ins, like the browser and terminal.',
  toolNewest: 'Newest addition: {name}, first used {date}.',
  kindMcp: 'connector', kindPlugin: 'plugin', kindExtension: 'extension', kindCustom: 'custom server', kindSkill: 'skill', kindSlash: 'command', kindConnector: 'connector',
  ghostKicker: 'Ghost tools',
  ghostTitle: 'You installed {n} things Claude never touched.',
  ghostBig: 'ghosts',
  ghostPlugin: 'plugin · installed {days} days ago',
  ghostPluginNew: 'plugin · installed recently',
  ghostSkill: 'skill · never invoked',
  ghostMcp: 'MCP server · never called',
  ghostMore: '+ {n} more',
  ghostUsed: 'You used {used} of the {installed} things you set up.',
  ghostQuiet: '{n} more run quietly in the background, so they get a pass.',
  ghostFoot: 'Based on your Claude Code logs from {date}. Tools you only trigger by hand elsewhere would not show up here.',
}, he: {
  toolKicker: 'מעבר לבסיס',
  toolTitle: 'Claude חובר ל-{n} כלים נוספים.',
  toolFav: 'הכלי האהוב: {name}',
  toolFavLine: '{count} קריאות, שימוש ראשון ב-{date}',
  toolBuiltin: 'ועוד {count} קריאות לכלים המובנים של אפליקציית Claude, כמו הדפדפן והטרמינל.',
  toolNewest: 'התוספת האחרונה: {name}, שימוש ראשון ב-{date}.',
  kindMcp: 'קונקטור', kindPlugin: 'פלאגין', kindExtension: 'תוסף', kindCustom: 'שרת מותאם', kindSkill: 'סקיל', kindSlash: 'פקודה', kindConnector: 'קונקטור',
  ghostKicker: 'כלי רפאים',
  ghostTitle: '{n} דברים הותקנו, ו-Claude לא נגע בהם.',
  ghostBig: 'רוחות רפאים',
  ghostPlugin: 'פלאגין · הותקן לפני {days} ימים',
  ghostPluginNew: 'פלאגין · הותקן לאחרונה',
  ghostSkill: 'סקיל · אף פעם לא הופעל',
  ghostMcp: 'שרת MCP · אף פעם לא נקרא',
  ghostMore: '+ עוד {n}',
  ghostUsed: 'נעשה שימוש ב-{used} מתוך {installed} הדברים שהוגדרו.',
  ghostQuiet: 'ברקע פועלים בשקט עוד {n}, אז הם מקבלים פטור.',
  ghostFoot: 'מבוסס על לוגי Claude Code מאז {date}. כלים שמפעילים ידנית במקום אחר לא יופיעו כאן.',
} });
const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => iso(o[k] ?? ''));
const kindWord = it => it.ns === 'skill' ? STR.kindSkill : it.ns === 'slash' ? STR.kindSlash : it.kind === 'plugin' ? STR.kindPlugin : it.kind === 'extension' ? STR.kindExtension : it.kind === 'custom' ? STR.kindCustom : STR.kindConnector;
const covStart = D.coverage?.windowStart || D.coverage?.codeFirstDay || D.coverage?.firstDay;

if (INV?.private?.top?.length >= 2) {
  const top = INV.private.top.slice(0, 5), max = top[0].count || 1, fav = top[0];
  const newest = INV.private.top.slice().filter(t => t.first).sort((a, b) => b.first.localeCompare(a.first))[0];
  add({ id: 'toolbox-extras', theme: 'sun', dur: 9000, energy: 3, html: () => `
    ${shapes([{k:'circle',x:80,y:4,w:30,c:'#161412',t:12,o:.9}])}
    <div class="content">
      <div class="kicker a" style="--d:.1s">${esc(STR.toolKicker)}</div>
      <div class="h2 a mt1" style="--d:.2s">${esc(fill(STR.toolTitle, { n: INV.counts.distinctUsed }))}</div>
      <div class="h3 a mt2" style="--d:.5s">${esc(fill(STR.toolFav, { name: fav.label }))}</div>
      <div class="small a" style="--d:.6s">${esc(fill(STR.toolFavLine, { count: fmt(fav.count), date: fav.first ? dateLong(fav.first) : '' }))}</div>
      <div class="spacer"></div>
      <div class="rank">${top.map((t, i) => `<div class="barrow a" style="--d:${.9 + i * .12}s;grid-template-columns:44cqw 1fr 11cqw"><span class="lab">${esc(t.label)}<small style="display:block;font:500 2.3cqw/1.2 var(--mono);opacity:.65">${esc(kindWord(t))}</small></span><span class="track" style="background:rgba(22,20,18,.09)"><span class="fill" data-w="${Math.max(3, t.count / max * 100)}" style="background:#161412"></span></span><span class="val">${fmt(t.count)}</span></div>`).join('')}</div>
      <div class="spacer"></div>
      ${INV.counts.builtinCalls > 0 ? `<div class="small a" style="--d:2s">${esc(fill(STR.toolBuiltin, { count: short(INV.counts.builtinCalls) }))}</div>` : ''}
      ${newest && newest.label !== fav.label ? `<div class="small a mt1" style="--d:2.2s">${esc(fill(STR.toolNewest, { name: newest.label, date: dateLong(newest.first) }))}</div>` : ''}
    </div>` });
}

if ((INV?.private?.ghosts || []).length >= 2) {
  const g = INV.private.ghosts, shown = g.slice(0, 5), more = g.length - shown.length, c = INV.counts;
  const sub = x => x.kind === 'plugin' ? (x.daysInstalled != null && x.daysInstalled >= 7 ? fill(STR.ghostPlugin, { days: fmt(x.daysInstalled) }) : STR.ghostPluginNew) : x.kind === 'skill' ? STR.ghostSkill : STR.ghostMcp;
  add({ id: 'ghost-tools', theme: 'night', dur: 9500, energy: 2, html: () => `
    ${shapes([{k:'circle',x:70,y:4,w:40,c:'#FF7AB8',t:10,o:.35}])}
    <div class="content">
      <div class="kicker a" style="--d:.1s">${esc(STR.ghostKicker)}</div>
      <div class="h2 a mt1" style="--d:.2s">${esc(fill(STR.ghostTitle, { n: g.length }))}</div>
      <div class="spacer"></div>
      <div style="display:grid;gap:2cqw">${shown.map((x, i) => `<div class="a" style="--d:${.6 + i * .12}s;padding:2.2cqw 3.2cqw;border-radius:3cqw;background:${P.night.soft}"><b style="display:block;font-weight:800;font-size:4.6cqw;letter-spacing:-.02em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.label)}</b><span style="font:500 2.4cqw/1.3 var(--mono);opacity:.7">${esc(sub(x))}</span></div>`).join('')}${more > 0 ? `<div class="small a" style="--d:1.6s">${esc(fill(STR.ghostMore, { n: more }))}</div>` : ''}</div>
      <div class="spacer"></div>
      <div class="body a" style="--d:1.9s">${esc(fill(STR.ghostUsed, { used: c.usedTotal, installed: c.installedTotal }))}${c.quiet ? ` ${esc(fill(STR.ghostQuiet, { n: c.quiet }))}` : ''}</div>
      ${covStart ? `<div class="foot a" style="--d:2.2s">${esc(fill(STR.ghostFoot, { date: dateLong(covStart) }))}</div>` : ''}
    </div>` });
}
