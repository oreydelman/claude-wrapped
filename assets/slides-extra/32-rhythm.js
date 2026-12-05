// Rhythm: longest focus stretch, night-owl share, weekday shape, busiest week, longest break, consistency.
const RH = D.extras?.rhythm;
const iso = v => (RTL ? String.fromCharCode(0x2068) + v + String.fromCharCode(0x2069) : v);
const STR = L({ en: {
  focusKicker: 'Deep focus',
  focusTitle: 'Your longest unbroken stretch with Claude:',
  focusWhen: '{date}, {from} to {to}',
  focusNote: 'No gap longer than 10 minutes.',
  owlLine: '{pct} of your Claude time falls between 10 PM and 5 AM.',
  owlLineLow: 'Only {pct} of your Claude time is after 10 PM. You keep sane hours.',
  latest: 'Your latest night: {time} on {date}.',
  weekendLine: 'Weekends take {pct} of your time.',
  wd: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
  wdFull: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  wdTop: '{day} is your day.',
  rhythmKicker: 'Your rhythm',
  weekTitle: 'Your biggest week was the week of {date}.',
  weekLine: '{hours} hours, {prompts} prompts, {days} of 7 days.',
  breakLine: 'Your longest break: {n} days ({from} to {to}).',
  comebackLine: 'First day back: {n} prompts.',
  consistTitle: 'You showed up on {active} of the last {span} days.',
  consistLine: '{pct} of days, and {weeks} of {total} weeks.',
  consistFoot: 'Counted from {date}, where your history is continuous.',
}, he: {
  focusKicker: 'פוקוס עמוק',
  focusTitle: 'הרצף הארוך ביותר ללא הפסקה עם Claude:',
  focusWhen: '{date}, {from} עד {to}',
  focusNote: 'בלי פער של יותר מ-10 דקות.',
  owlLine: '{pct} מהזמן עם Claude הוא בין 22:00 ל-05:00.',
  owlLineLow: 'רק {pct} מהזמן עם Claude אחרי 22:00. שעות שפויות.',
  latest: 'הלילה המאוחר ביותר: {time} ב-{date}.',
  weekendLine: 'סופי שבוע לוקחים {pct} מהזמן.',
  wd: ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'],
  wdFull: ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת'],
  wdTop: 'היום החזק: {day}.',
  rhythmKicker: 'הקצב',
  weekTitle: 'השבוע הכי עמוס היה השבוע של {date}.',
  weekLine: '{hours} שעות, {prompts} פרומפטים, {days} מתוך 7 ימים.',
  breakLine: 'ההפסקה הארוכה ביותר: {n} ימים ({from} עד {to}).',
  comebackLine: 'ביום החזרה: {n} פרומפטים.',
  consistTitle: 'נוכחות ב-{active} מתוך {span} הימים האחרונים.',
  consistLine: '{pct} מהימים, ו-{weeks} מתוך {total} שבועות.',
  consistFoot: 'נספר מ-{date}, שם ההיסטוריה רציפה.',
} });
const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => iso(o[k] ?? ''));
const dur0 = m => m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? (m % 60) + 'm' : ''}`.trim() : `${m}m`;
const tm0 = hhmm => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const dur = RTL ? (m => (m >= 60 ? `${Math.floor(m / 60)} ש׳${m % 60 ? ' ' + (m % 60) + ' ד׳' : ''}` : `${m} ד׳`)) : dur0;
const tm = RTL ? (hhmm => { const [h, m] = hhmm.split(':').map(Number); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }) : tm0;

if (RH?.longestStretch?.minutes >= 45) {
  const ls = RH.longestStretch, c = RH.clock, w = RH.weekday, mx = Math.max(...w.minutes, 1);
  add({ id: 'rhythm-focus', theme: 'violet', dur: 9500, energy: 3, html: () => `
    ${shapes([{k:'circle',x:74,y:5,w:38,c:'#C8F43A',t:12,o:.9}])}
    <div class="content">
      <div class="kicker a" style="--d:.1s">${esc(STR.focusKicker)}</div>
      <div class="h3 a mt1" style="--d:.2s">${esc(STR.focusTitle)}</div>
      <div class="big a" style="--d:.4s;font-size:${bigSize(dur(ls.minutes), 26)}cqw;color:#C8F43A">${esc(dur(ls.minutes))}</div>
      <div class="body a mt1" style="--d:.6s">${esc(fill(STR.focusWhen, { date: dateLong(ls.day), from: tm(ls.startTime), to: tm(ls.endTime) }))}</div>
      <div class="small a" style="--d:.7s">${esc(STR.focusNote)}</div>
      <div class="spacer"></div>
      <div class="a" style="--d:1s;display:flex;align-items:flex-end;gap:2.4cqw;height:26cqw">${w.minutes.map((m, i) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:1.2cqw;height:100%;justify-content:flex-end"><div style="width:100%;height:${Math.max(3, m / mx * 100)}%;border-radius:1.6cqw;background:${i === w.topIndex ? '#C8F43A' : 'rgba(255,255,255,.35)'}"></div><span style="font:700 2.6cqw/1 var(--mono);opacity:${i === w.topIndex ? 1 : .7}">${STR.wd[i]}</span></div>`).join('')}</div>
      <div class="h3 a mt2" style="--d:1.4s">${esc(fill(STR.wdTop, { day: STR.wdFull[w.topIndex] }))}</div>
      <div class="body a mt1" style="--d:1.7s">${esc(c.nightShare >= .2 ? fill(STR.owlLine, { pct: pct(c.nightShare) }) : fill(STR.owlLineLow, { pct: pct(c.nightShare) }))}${RH.latestNight && c.nightShare >= .1 ? ' ' + esc(fill(STR.latest, { time: tm(RH.latestNight.time), date: dateLong(RH.latestNight.day) })) : ''}</div>
    </div>` });
}

if (RH && (RH.busiestWeek?.hours >= 3 || RH.longestBreak || RH.consistency?.span >= 14)) {
  const bw = RH.busiestWeek, br = RH.longestBreak, cs = RH.consistency;
  add({ id: 'rhythm-weeks', theme: 'ink', dur: 9500, energy: 2, html: () => `
    ${shapes([{k:'half',x:66,y:-12,w:46,c:'#FF7AB8',t:14,o:.5}])}
    <div class="content">
      <div class="kicker a" style="--d:.1s">${esc(STR.rhythmKicker)}</div>
      ${bw && bw.hours >= 3 ? `<div class="h2 a mt1" style="--d:.2s">${esc(fill(STR.weekTitle, { date: dateLong(bw.weekStart) }))}</div>
      <div class="h3 a mt1" style="--d:.45s;color:#C8F43A">${esc(fill(STR.weekLine, { hours: bw.hours, prompts: fmt(bw.prompts), days: bw.days }))}</div>` : ''}
      <div class="spacer"></div>
      ${br ? `<div class="body a" style="--d:1s">${esc(fill(STR.breakLine, { n: br.days, from: dateLong(br.from), to: dateLong(br.back) }))}${br.comeback && br.comeback.prompts >= 5 ? ' ' + esc(fill(STR.comebackLine, { n: br.comeback.prompts })) : ''}</div>` : ''}
      ${cs && cs.span >= 14 ? `<div class="h3 a mt2" style="--d:1.3s">${esc(fill(STR.consistTitle, { active: cs.activeDays, span: cs.span }))}</div>
      <div class="body a mt1" style="--d:1.5s">${esc(fill(STR.consistLine, { pct: pct(cs.dayShare), weeks: Math.round(cs.weekShare * cs.weeks), total: cs.weeks }))}</div>
      <div class="foot a" style="--d:1.8s">${esc(fill(STR.consistFoot, { date: dateLong(cs.trustedFrom) }))}</div>` : ''}
    </div>` });
}
