// "Most repeated mistake". Data: D.extras.mistakes (scripts/extras/mistakes.mjs). Skipped when nothing clears its threshold.
// Prompt text appears only here (a story slide). It is never drawn on the share card.
const iso = v => (RTL ? String.fromCharCode(0x2068) + v + String.fromCharCode(0x2069) : v);
const STR = L({ en: {
  kicker: { 'repeated-instruction': 'Your repeat offender', 'tool-error': 'The thing that kept breaking', correction: 'Your emergency brake' },
  instruction: (phrase, sessions) => `You told Claude &ldquo;${phrase}&rdquo; in <span style="color:var(--ac)">${sessions}</span> different sessions.`,
  instructionBody: n => `${n} times in total. That's a line your CLAUDE.md is missing:`,
  instructionRough: 'A rough count: wording varies, so some repeats may be missed.',
  errorHead: (label, n) => `${label}, <span style="color:var(--ac)">${n}</span> times.`,
  errorBody: (sessions, tool) => `It showed up in ${sessions} different sessions${tool ? `, in ${tool}` : ''}.`,
  errorRate: (e, c, p) => `Overall, ${e} of ${c} tool calls failed (${p}%). Most are normal: a missing file, a failing test.`,
  errors: {
    'edit-before-read': 'Claude tried to edit a file it had not read yet',
    'edit-no-match': 'An edit did not match the file',
    'edit-stale-file': 'A file changed under Claude&rsquo;s feet',
    'file-missing': 'Claude reached for a file that was not there',
    'path-too-long': 'A file path was too long',
    'permission': 'A permission wall',
    'command-not-found': 'A command was not installed',
    'syntax': 'A syntax error',
    'network-timeout': 'A request timed out',
    'too-big': 'A file was too big to read',
    'other': 'The same error',
  },
  correctionHead: (n, tool) => `You hit the brakes <span style="color:var(--ac)">${n}</span> times right after Claude used ${tool}.`,
  correctionBody: (i, c, r) => [i ? `${i} time${i === 1 ? '' : 's'} you stopped it mid-action` : '', c ? `${c} time${c === 1 ? '' : 's'} you pushed back` : '', r ? `${r} time${r === 1 ? '' : 's'} you asked again` : ''].filter(Boolean).join(', ') + '.',
  also: 'Also on the list',
  alsoKinds: { 'repeated-instruction': n => `a rule you re-typed ${n} times`, 'tool-error': n => `an error that hit ${n} times`, correction: n => `${n} brake presses` },
  partial: d => `Based on the history we found, which starts ${d}.`,
}, he: {
  kicker: { 'repeated-instruction': 'העבריין החוזר', 'tool-error': 'מה שהמשיך להישבר', correction: 'בלם החירום' },
  instruction: (phrase, sessions) => `ל-Claude נאמר &ldquo;${iso(phrase)}&rdquo; ב-<span style="color:var(--ac)">${sessions}</span> סשנים שונים.`,
  instructionBody: n => `${n} פעמים בסך הכול. זו שורה שחסרה ב-CLAUDE.md:`,
  instructionRough: 'ספירה גסה: הניסוחים משתנים, אז חלק מהחזרות אולי לא נספרו.',
  errorHead: (label, n) => `${label}, <span style="color:var(--ac)">${n}</span> פעמים.`,
  errorBody: (sessions, tool) => `זה קרה ב-${sessions} סשנים שונים${tool ? `, ב-${iso(tool)}` : ''}.`,
  errorRate: (e, c, p) => `בסך הכול ${e} מתוך ${c} קריאות לכלים נכשלו (${p}%). רובן רגילות: קובץ חסר, בדיקה שנכשלת.`,
  errors: {
    'edit-before-read': 'Claude ניסה לערוך קובץ שעוד לא קרא',
    'edit-no-match': 'עריכה שלא התאימה לקובץ',
    'edit-stale-file': 'קובץ השתנה מתחת לאף של Claude',
    'file-missing': 'Claude חיפש קובץ שלא היה שם',
    'path-too-long': 'נתיב קובץ ארוך מדי',
    'permission': 'חומת הרשאות',
    'command-not-found': 'פקודה שלא הייתה מותקנת',
    'syntax': 'שגיאת תחביר',
    'network-timeout': 'בקשה שנגמר לה הזמן',
    'too-big': 'קובץ גדול מדי לקריאה',
    'other': 'אותה שגיאה',
  },
  correctionHead: (n, tool) => `לחיצה על הבלמים, <span style="color:var(--ac)">${n}</span> פעמים, מיד אחרי ש-Claude הפעיל ${iso(tool)}.`,
  correctionBody: (i, c, r) => { const t = n => (n === 1 ? 'פעם אחת' : `${n} פעמים`); return [i ? `${t(i)} נקטעה פעולה באמצע` : '', c ? `${t(c)} הושמעה התנגדות` : '', r ? `${t(r)} הבקשה נשלחה שוב` : ''].filter(Boolean).join(', ') + '.'; },
  also: 'עוד ברשימה',
  alsoKinds: { 'repeated-instruction': n => `כלל שהוקלד שוב ${n} פעמים`, 'tool-error': n => `שגיאה שחזרה ${n} פעמים`, correction: n => `${n} לחיצות בלם` },
  partial: d => `מבוסס על ההיסטוריה שנמצאה, שמתחילה ב-${d}.`,
} });
{
  const X = D.extras && D.extras.mistakes;
  const top = X && X.top;
  if (top) {
    const tn = t => esc(String(t || '').replace(/^mcp__/, '').replace(/__/g, ' · '));
    const fullKind = top.kind;
    const head = fullKind === 'repeated-instruction' ? STR.instruction(esc(top.private && top.private.phrase || ''), top.sessions)
      : fullKind === 'tool-error' ? STR.errorHead(STR.errors[top.errorKind] || STR.errors.other, top.count)
      : STR.correctionHead(top.count, tn(top.tool));
    const body = fullKind === 'repeated-instruction' ? STR.instructionBody(top.count)
      : fullKind === 'tool-error' ? STR.errorBody(top.sessions, top.errorKind === 'other' || /^mcp__/.test(top.tool) ? tn(top.tool) : '')
      : STR.correctionBody(top.interrupts, top.cues, top.retries);
    const te = X.toolErrors || {};
    const rule = fullKind === 'repeated-instruction' && top.private ? top.private.ruleSuggestion : '';
    const also = (X.runnersUp || []).map(r => (STR.alsoKinds[r.kind] || (() => ''))(r.count)).filter(Boolean);
    add({ id: 'repeated-mistake', theme: 'orange', dur: 10000, energy: 3, html: () => `
      ${shapes([{k:'flower',x:70,y:-5,w:42,c:'#161412',t:20},{k:'circle',x:-10,y:74,w:36,c:'#FF9A6E',t:16}])}
      <div class="content" style="--ac:#161412">
        <div class="kicker a" style="--d:.1s">${STR.kicker[fullKind] || ''}</div>
        <div class="h2 a mt1" style="--d:.25s;overflow-wrap:anywhere">${head}</div>
        <div class="body a mt2" style="--d:.9s">${body}</div>
        ${rule ? `<div class="a mt2" style="--d:1.4s;background:#161412;color:#F3EEE3;border-radius:2.6cqw;padding:3.2cqw 3.6cqw;font:700 3.6cqw/1.3 var(--mono);overflow-wrap:anywhere">${esc(rule)}</div>` : ''}
        ${fullKind === 'repeated-instruction' && top.confidence === 'low' ? `<div class="small a mt1" style="--d:1.6s">${STR.instructionRough}</div>` : ''}
        ${fullKind === 'tool-error' && te.calls ? `<div class="small a mt3" style="--d:1.6s">${esc(STR.errorRate(fmt(te.errors), fmt(te.calls), (te.rate * 100).toFixed(te.rate >= 0.1 ? 0 : 1)))}</div>` : ''}
        <div class="spacer"></div>
        ${also.length ? `<div class="small a" style="--d:2.2s">${STR.also}: ${also.join(' &middot; ')}</div>` : ''}
        ${D.coverage && D.coverage.partial ? `<div class="foot a" style="--d:2.3s">${esc(STR.partial(dateLong(D.coverage.windowStart || D.coverage.codeFirstDay || D.coverage.firstDay)))}</div>` : ''}
      </div>` });
  }
}
