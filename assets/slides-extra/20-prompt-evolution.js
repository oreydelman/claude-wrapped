// "How your prompts changed". Data: D.extras.prompts (scripts/extras/prompts.mjs). Skipped when the history is thin.
const iso = v => (RTL ? String.fromCharCode(0x2068) + v + String.fromCharCode(0x2069) : v);
const STR = L({ en: {
  kicker: 'How you talk to Claude',
  longer: (a, b) => `Your prompts grew from <span style="color:var(--ac)">${a}</span> words to <span style="color:var(--ac)">${b}</span>.`,
  shorter: (a, b) => `Your prompts shrank from <span style="color:var(--ac)">${a}</span> words to <span style="color:var(--ac)">${b}</span>.`,
  steady: b => `Your prompts stayed around <span style="color:var(--ac)">${b}</span> words.`,
  median: 'Typical prompt length, words, by month',
  driftTitle: (a, b) => `From ${a} to ${b}.`,
  voiceTitle: v => `You write like a ${v}.`,
  voices: {
    'terse-director': ['terse director', 'Short, sharp orders. You say what you want and move on.'],
    'spec-writer': ['spec writer', 'Detailed briefs with files, constraints and lists.'],
    'questioner': ['questioner', 'You ask more than you order.'],
    'file-pointer': ['file pointer', 'You point Claude at exact files.'],
    'storyteller': ['storyteller', 'You give the full backstory before the ask.'],
    'collaborator': ['collaborator', 'A steady back-and-forth, nothing extreme.'],
  },
  shorterNote: 'Shorter is not worse: by now Claude knows the drill.',
  longerNote: 'More context up front means fewer do-overs.',
  from: 'Then', to: 'Now',
  langHe: p => `${p}% of your prompts are in Hebrew.`,
  langOther: p => `${p}% of your prompts are in another language than English.`,
  partial: d => `Based on the history we found, which starts ${d}.`,
}, he: {
  kicker: 'איך מדברים עם Claude',
  longer: (a, b) => `הפרומפטים התארכו: מ-<span style="color:var(--ac)">${a}</span> מילים ל-<span style="color:var(--ac)">${b}</span>.`,
  shorter: (a, b) => `הפרומפטים התקצרו: מ-<span style="color:var(--ac)">${a}</span> מילים ל-<span style="color:var(--ac)">${b}</span>.`,
  steady: b => `הפרומפטים נשארו סביב <span style="color:var(--ac)">${b}</span> מילים.`,
  median: 'אורך פרומפט טיפוסי, במילים, לפי חודש',
  driftTitle: (a, b) => `מ${a} ל${b}.`,
  voiceTitle: v => `סגנון הכתיבה: ${v}.`,
  voices: {
    'terse-director': ['פקודות קצרות', 'הוראות קצרות וחדות. אומרים מה רוצים וממשיכים הלאה.'],
    'spec-writer': ['אפיון מפורט', 'בריפים עם קבצים, אילוצים ורשימות.'],
    'questioner': ['שאלות', 'שואלים יותר משמפקדים.'],
    'file-pointer': ['הצבעה על קבצים', 'מכוונים את Claude בדיוק לקבצים הנכונים.'],
    'storyteller': ['סיפור רקע', 'כל הסיפור קודם, ורק אחר כך הבקשה.'],
    'collaborator': ['שיחה זורמת', 'פינג-פונג יציב, בלי קיצוניות.'],
  },
  shorterNote: 'קצר זה לא גרוע: Claude כבר מכיר את השיטה.',
  longerNote: 'יותר הקשר מההתחלה, פחות סיבובים חוזרים.',
  from: 'אז', to: 'עכשיו',
  langHe: p => `${p}% מהפרומפטים בעברית.`,
  langOther: p => `${p}% מהפרומפטים בשפה שאינה אנגלית.`,
  partial: d => `מבוסס על ההיסטוריה שנמצאה, שמתחילה ב-${d}.`,
  monShort: ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'],
} });
{
  const X = D.extras && D.extras.prompts;
  if (X && !X.thin && X.early && X.late && (X.months || []).filter(m => m.active).length >= 2) {
    const act = X.months.filter(m => m.active).slice(-12);
    const mx = Math.max(1, ...act.map(m => m.medianWords));
    const voiceName = k => (STR.voices[k] || STR.voices.collaborator)[0];
    const voiceLine = k => (STR.voices[k] || STR.voices.collaborator)[1];
    const head = X.trend === 'longer' ? STR.longer(X.early.medianWords, X.late.medianWords)
      : X.trend === 'shorter' ? STR.shorter(X.early.medianWords, X.late.medianWords)
      : STR.steady(X.late.medianWords);
    const note = X.trend === 'shorter' ? STR.shorterNote : X.trend === 'longer' ? STR.longerNote : '';
    const title = X.drift ? STR.driftTitle(voiceName(X.drift.from), voiceName(X.drift.to)) : STR.voiceTitle(voiceName(X.voice.overall));
    const line = voiceLine(X.drift ? X.drift.to : X.voice.overall);
    const ex = X.private && X.private.examples;
    const mon = k => (STR.monShort ? STR.monShort[Number(k.slice(5, 7)) - 1] : MONTHS[Number(k.slice(5, 7)) - 1].slice(0, 3));
    const lp = (v => Math.round(v * 100));
    const langLine = X.langShare && X.langShare.he >= 0.05 ? STR.langHe(lp(X.langShare.he)) : X.langShare && X.langShare.other >= 0.1 ? STR.langOther(lp(X.langShare.other)) : '';
    add({ id: 'prompt-evolution', theme: 'sun', dur: 10000, energy: 3, html: () => `
      ${shapes([{k:'star',x:78,y:6,w:18,c:'#6C4BFF',r:20},{k:'circle',x:-8,y:70,w:40,c:'#FFD97A',t:14}])}
      <div class="content" style="--ac:${P.sun.ac}">
        <div class="kicker a" style="--d:.1s">${STR.kicker}</div>
        <div class="h2 a mt1" style="--d:.25s">${head}</div>
        <div class="a mt2" style="--d:.7s;display:flex;align-items:flex-end;gap:1.8cqw;min-height:30cqw">
          ${act.map((m, i) => `<div class="pop" style="--d:${.8 + i * .08}s;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:1cqw;min-width:0">
            <div class="small" style="opacity:1;font-weight:700">${m.medianWords}</div>
            <div style="width:100%;height:${Math.max(1.5, m.medianWords / mx * 20).toFixed(1)}cqw;background:#161412;border-radius:1.4cqw ${'1.4cqw'} 0 0"></div>
            <div class="small">${mon(m.month)}</div></div>`).join('')}
        </div>
        <div class="small a" style="--d:1.4s;margin-top:1.4cqw">${STR.median}</div>
        <div class="h3 a mt2" style="--d:1.9s">${esc(title)}</div>
        <div class="body a mt1" style="--d:2.1s">${esc(line)}${note ? ' ' + esc(note) : ''}</div>
        ${ex ? `<div class="a mt2" style="--d:2.6s;display:grid;gap:1.6cqw">
          <div style="background:${P.sun.soft};border-radius:2.4cqw;padding:2.4cqw 3cqw"><div class="small" style="opacity:.7">${STR.from} · ${esc(dateLong(ex.earliest.date))}</div><div class="body" style="font-size:3.6cqw;overflow-wrap:anywhere">&ldquo;${esc(ex.earliest.text)}&rdquo;</div></div>
          <div style="background:${P.sun.soft};border-radius:2.4cqw;padding:2.4cqw 3cqw"><div class="small" style="opacity:.7">${STR.to} · ${esc(dateLong(ex.latest.date))}</div><div class="body" style="font-size:3.6cqw;overflow-wrap:anywhere">&ldquo;${esc(ex.latest.text)}&rdquo;</div></div></div>` : ''}
        <div class="spacer"></div>
        ${langLine ? `<div class="small a" style="--d:3s">${esc(langLine)}</div>` : ''}
        ${D.coverage && D.coverage.partial ? `<div class="foot a" style="--d:3.1s">${esc(STR.partial(dateLong(D.coverage.windowStart || D.coverage.codeFirstDay || D.coverage.firstDay)))}</div>` : ''}
      </div>` });
  }
}
