/* SPEAR Voice — talk to SPEAR instead of clicking and typing. The assistant's name is Lisa ("Hey Lisa, ...").
   Built for an analyst with hand arthritis: tap the microphone once and say what to do. Every decision
   (confirm, report to platform, dismiss, send a correction, teach a term) is read back and needs a
   spoken "yes" before it happens, so the human stays in the loop. Uses the browser's own speech
   recognition (Chrome, Edge, Safari). Nothing is decided without the analyst's voice confirmation. */
(function () {
  if (window.__spearVoice) return; window.__spearVoice = true;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var PAGE = /report\.html/.test(location.pathname) ? 'report' : /brief\.html/.test(location.pathname) ? 'brief'
    : /brand\.html/.test(location.pathname) ? 'brand' : /ops\.html/.test(location.pathname) ? 'ops'
    : /history\.html/.test(location.pathname) ? 'history' : /licenses\.html/.test(location.pathname) ? 'licenses'
    : /slurs\.html/.test(location.pathname) ? 'slurs' : /agents\.html/.test(location.pathname) ? 'agents' : 'home';
  var css = '#svBtn{position:fixed;right:18px;bottom:18px;z-index:9999;width:78px;height:78px;border-radius:50%;border:4px solid #fff;' +
    'background:#1f4fb3;color:#fff;font:700 13px/1.1 system-ui,sans-serif;box-shadow:0 6px 22px rgba(15,42,92,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}' +
    '#svBtn .i{font-size:30px;line-height:1}#svBtn.on{background:#d23c3c;animation:svp 1.1s ease-in-out infinite}@keyframes svp{50%{box-shadow:0 0 0 14px rgba(210,60,60,.18)}}' +
    '#svPanel{position:fixed;right:18px;bottom:106px;z-index:9999;width:min(420px,calc(100vw - 36px));background:#fff;border:3px solid #1f4fb3;border-radius:14px;' +
    'box-shadow:0 10px 30px rgba(15,42,92,.25);padding:14px 16px;font:16px/1.45 system-ui,sans-serif;color:#1b2533;display:none}' +
    '#svPanel.show{display:block}#svPanel .h{font-weight:800;font-size:17px;color:#0f2a5c;margin-bottom:6px}#svPanel .heard{font-size:18px;margin:6px 0;min-height:24px}' +
    '#svPanel .ask{background:#fff4e0;border-left:6px solid #c27a00;border-radius:0 8px 8px 0;padding:10px 12px;margin-top:8px;font-weight:700}' +
    '#svPanel .ok{background:#e8f7ee;border-left:6px solid #1f9d55;border-radius:0 8px 8px 0;padding:10px 12px;margin-top:8px}' +
    '#svPanel .bad{background:#fdecec;border-left:6px solid #d23c3c;border-radius:0 8px 8px 0;padding:10px 12px;margin-top:8px}' +
    '#svPanel .yn{display:flex;gap:8px;margin-top:10px}#svPanel .yn button{flex:1;font:800 17px system-ui;border:0;border-radius:10px;padding:12px;cursor:pointer}' +
    '#svPanel .yes{background:#1f9d55;color:#fff}#svPanel .no{background:#eef1f6;color:#1b2533}#svPanel .x{float:right;border:0;background:none;font-size:20px;cursor:pointer;color:#5b6678}' +
    '#svPanel ul{margin:6px 0 0;padding-left:20px}#svPanel li{margin:3px 0}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var btn = document.createElement('button'); btn.id = 'svBtn'; btn.type = 'button'; btn.title = 'Talk to Lisa, your SPEAR assistant'; btn.innerHTML = '<span class="i">🎤</span>Talk';
  var pan = document.createElement('div'); pan.id = 'svPanel'; pan.setAttribute('aria-live', 'polite');
  function mount() { if (!document.body) return setTimeout(mount, 50); document.body.appendChild(pan); document.body.appendChild(btn); }
  mount();

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function show(html) { pan.innerHTML = '<button class="x" type="button" aria-label="Close">×</button>' + html; pan.classList.add('show'); pan.querySelector('.x').onclick = function () { pan.classList.remove('show'); pending = null; }; }
  var talking = false, talkEnd = 0;
  /* Fallback only: the browser's own female voice, used when the server voice cannot be reached
     (Edge: Microsoft Aria / Jenny natural voices; Chrome: Google US English; Windows: Zira). */
  var VOICE = null;
  function pickVoice() { try { var vs = (window.speechSynthesis && speechSynthesis.getVoices()) || []; if (!vs.length) return null;
    var en = vs.filter(function (v) { return /^en[-_]/i.test(v.lang || ''); });
    var pref = [/aria.*natural|natural.*aria/i, /jenny.*natural|natural.*jenny/i, /(ava|emma|michelle|sonia|libby|natasha).*natural/i,
      /google us english/i, /google uk english female/i, /samantha/i, /zira/i, /\bfemale\b/i];
    for (var i = 0; i < pref.length; i++) { for (var j = 0; j < en.length; j++) if (pref[i].test(en[j].name)) return en[j]; } return null; } catch (e) { return null; } }
  try { VOICE = pickVoice(); if (window.speechSynthesis) speechSynthesis.addEventListener('voiceschanged', function () { VOICE = pickVoice(); }); } catch (e) {}
  /* Lisa speaks with a natural voice made on the SPEAR server (/api/speak). Each reply is cut into short
     pieces, all requested at once and played in order. If the server voice is not available, or the
     browser will not play it, the browser's own voice finishes the reply, so Lisa never goes silent. */
  var spk = 0, curAudio = null, clips = {}, clipN = 0, serverVoice = true, serverFails = 0, lastSaid = '';
  var LVOICES = ['hannah', 'autumn', 'diana'];
  function lisaVoice() { var v = ''; try { v = localStorage.getItem('spear_lisa_voice') || ''; } catch (e) {} return LVOICES.indexOf(v) >= 0 ? v : LVOICES[0]; }
  function letters(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim(); }
  function hush() { spk++; try { if (curAudio) { curAudio.pause(); curAudio = null; } } catch (e) {} try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {} if (talking) { talking = false; talkEnd = Date.now(); } }
  function chunksOf(t) {
    var parts = String(t).slice(0, 1200).match(/[^.!?]+[.!?]*\s*/g) || [String(t)], out = [], cur = '';
    function push(x) { x = x.trim(); while (x.length > 180) { var cut = x.lastIndexOf(' ', 180); if (cut < 60) cut = 180; out.push(x.slice(0, cut)); x = x.slice(cut).trim(); } if (x) out.push(x); }
    parts.forEach(function (p) { if ((cur + p).length > 180 && cur) { push(cur); cur = ''; } cur += p; }); push(cur);
    return out;
  }
  function clip(text) {
    var key = lisaVoice() + '|' + text; if (clips[key]) return clips[key];
    var k = ''; try { k = localStorage.getItem('spear_key') || ''; } catch (e) {}
    if (!serverVoice || !k || !window.fetch || !window.Audio) return Promise.reject(new Error('server voice off'));
    var ctl = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
    var p = fetch(api() + '/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Spear-Key': k },
      body: JSON.stringify({ text: text, voice: lisaVoice() }), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(to); if (!r.ok) throw new Error('voice ' + r.status); return r.blob(); })
      .then(function (b) { serverFails = 0; return URL.createObjectURL(b); });
    p.catch(function () { delete clips[key]; if (++serverFails >= 3) { serverVoice = false; setTimeout(function () { serverVoice = true; serverFails = 0; }, 300000); } });
    if (++clipN > 80) { Object.keys(clips).forEach(function (q) { clips[q].then(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} }, function () {}); }); clips = {}; clipN = 1; }
    clips[key] = p; return p;
  }
  function browserVoice(list, my, finish) {
    try { if (!window.speechSynthesis || !list.length) return finish(); if (!VOICE) VOICE = pickVoice();
      list.forEach(function (c, i) { var u = new SpeechSynthesisUtterance(c); if (VOICE) { u.voice = VOICE; u.lang = VOICE.lang; } u.rate = 0.92; u.pitch = 1.05;
        if (i === list.length - 1) u.onend = u.onerror = function () { finish(); };
        speechSynthesis.speak(u); });
    } catch (e) { finish(); }
  }
  function speak(t, done) {
    hush(); var my = spk, list = chunksOf(t), ended = false, guard = null;
    function finish() { if (ended || my !== spk) return; ended = true; clearTimeout(guard); talking = false; talkEnd = Date.now(); if (hands) attnUntil = Math.max(attnUntil, Date.now() + 9000); if (done) done(); }
    if (!list.length) return finish();
    talking = true; lastSaid = letters(t); guard = setTimeout(finish, 6000 + String(t).length * 110);
    var ready = list.map(function (c) { var p = clip(c); p.catch(function () {}); return p; });
    (function next(i) {
      if (my !== spk) return; if (i >= list.length) return finish();
      var fell = false; function fall() { if (fell || my !== spk) return; fell = true; curAudio = null; browserVoice(list.slice(i), my, finish); }
      ready[i].then(function (url) {
        if (my !== spk) return;
        var a = new Audio(url); curAudio = a;
        a.onended = function () { if (!fell) next(i + 1); }; a.onerror = fall;
        var pl = a.play(); if (pl && pl.catch) pl.catch(fall);
      }, fall);
    })(0);
  }
  /* with the microphone always on, Lisa must never answer her own voice coming out of the speakers */
  function isEcho(heard) { var h = letters(heard); if (talking) return true; if (Date.now() - talkEnd > 6000 || h.split(' ').length < 5) return false; return lastSaid.indexOf(h) >= 0; }
  function say(kind, text, talk) { show('<div class="h">Lisa</div><div class="' + kind + '">' + esc(text) + '</div>'); if (talk !== false) speak(text); }
  function log(entry) { try { var l = JSON.parse(localStorage.getItem('spear_voice_log') || '[]'); l.push(Object.assign({ at: new Date().toISOString(), page: PAGE }, entry)); localStorage.setItem('spear_voice_log', JSON.stringify(l.slice(-300))); } catch (e) {} }

  /* ---- every decision waits for a spoken (or tapped) yes ---- */
  var pending = null, pendT = null;
  function ask(question, run, label) {
    pending = { run: run, label: label || question }; clearTimeout(pendT);
    pendT = setTimeout(function () { if (pending) { pending = null; say('bad', 'Cancelled — I did not hear a yes.'); } }, 20000);
    show('<div class="h">Please confirm</div><div class="ask">' + esc(question) + '</div><div class="yn"><button class="yes" type="button">Yes</button><button class="no" type="button">No</button></div>' +
      '<div style="font-size:13px;color:#5b6678;margin-top:6px">Say “yes” or “no”.</div>');
    pan.querySelector('.yes').onclick = function () { yes(); }; pan.querySelector('.no').onclick = function () { no(); };
    /* listen for the answer only after SPEAR has finished speaking, so its own voice is never taken as the answer */
    speak(question, function () { setTimeout(function () { if (pending && !on) listen(true); }, 300); });
  }
  function yes() { var p = pending; pending = null; clearTimeout(pendT); if (!p) return; try { p.run(); log({ action: p.label, confirmed: true }); } catch (e) { say('bad', 'That did not work: ' + e.message); } }
  function no() { pending = null; clearTimeout(pendT); say('ok', 'Cancelled. Nothing was changed.'); }

  /* ---- helpers that use the page's own functions ---- */
  function has(fn) { return typeof window[fn] === 'function'; }
  function itemsList() { try { return (typeof items !== 'undefined' && Array.isArray(items)) ? items : []; } catch (e) { return []; } }
  function current() { try { var id = (typeof selId !== 'undefined') ? selId : null; return itemsList().find(function (i) { return String(i.id) === String(id); }) || null; } catch (e) { return null; } }
  function caseText(it) { if (!it) return 'No case is open.'; var t = 'Case ' + it.id + '. ' + String(it.category || '').replace(/_/g, ' ') + ', score ' + (it.score || 0) + ' of 10. ';
    t += (it.visionDesc || it.reasoning || '').replace(/\s+/g, ' ').slice(0, 500); return t; }
  function pendingCases() { return itemsList().filter(function (i) { return !i.archived && (!i.status || i.status === 'Pending'); }).sort(function (a, b) { return (b.score || 0) - (a.score || 0); }); }
  function openCase(it) { if (!it) return say('bad', 'There are no cases waiting for review.'); try { window.select(it.id); } catch (e) {}
    var t = document.querySelector('.decide,#decide,#detail,[id*="detail"]'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    say('ok', caseText(it) + ' Say confirm, report to platform, dismiss, add a note, or open the dossier.'); }
  function decide(status, words) { var it = current(); if (!it) return say('bad', 'Open a case first. Say “next case”.');
    ask(words + ' case ' + it.id + ' (' + String(it.category || '').replace(/_/g, ' ') + ', ' + (it.score || 0) + '/10)?', function () {
      var res; window.__spearVia = 'voice'; try { res = window.act(status); } finally { window.__spearVia = ''; }
      var now = current() || it;
      if (now.status !== status) return say(res && (res.code === 'first' || res.code === 'needs_approver') ? 'ok' : 'bad', (res && res.message) || 'Not applied. This is a critical case, so two different analysts must confirm it before it is reported.');
      try { now.decidedVia = 'voice'; if (has('itemsSave')) window.itemsSave(); } catch (e) {}
      say('ok', 'Done. Case ' + it.id + ' marked ' + (status === 'Escalated' ? 'report to platform' : status.toLowerCase()) + '. Say “next case” to keep going.'); }, status + ' case ' + it.id); }
  function api() { var b = ''; try { b = (typeof API_BASE !== 'undefined' && API_BASE) || (typeof BACKEND_DEFAULT !== 'undefined' && BACKEND_DEFAULT) || ''; } catch (e) {}
    return (b || localStorage.getItem('spear_api') || 'https://project-spear-backend.onrender.com').replace(/\/$/, ''); }
  function teach(term, why) {
    ask('Teach SPEAR that “' + term + '” means: ' + why + '?', function () {
      fetch(api() + '/api/teach', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Spear-Key': localStorage.getItem('spear_key') || '' },
        body: JSON.stringify({ kind: 'coded_term', term: term, variants: '', why: why, by: 'analyst (voice)', case_ids: [], report_id: '' }) })
        .then(function (r) { say(r.ok ? 'ok' : 'bad', r.ok ? 'Saved. SPEAR will use “' + term + '” from the next scan.' : 'Not saved (server ' + r.status + ').'); })
        .catch(function () { say('bad', 'Not saved — the server could not be reached.'); });
    }, 'teach ' + term);
  }
  var lastField = null; document.addEventListener('focusin', function (e) { var el = e.target; if (el && (/^(TEXTAREA|INPUT)$/.test(el.tagName) && !/^(button|checkbox|radio|file|submit)$/i.test(el.type || '') || el.isContentEditable)) lastField = el; });
  function insertText(t) { var el = (lastField && document.contains(lastField)) ? lastField : null; if (!el) return false; try { el.focus(); } catch (e) {}
    if (el.isContentEditable) { document.execCommand('insertText', false, t); } else { var s = el.selectionStart || el.value.length; el.value = el.value.slice(0, s) + (s && !/\s$/.test(el.value.slice(0, s)) ? ' ' : '') + t + el.value.slice(el.selectionEnd || s); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    say('ok', 'Typed: ' + t, false); return true; }

  var HELP = {
    home: ['“Next case” — opens the next case waiting for review and reads it to you', '“Confirm”, “Report to platform” or “Dismiss” — your decision (SPEAR asks you to say yes)',
      '“Note …” — adds your words to the case notes', '“Open the dossier”', '“Read it” — reads the open case aloud'],
    report: ['“Correction …” or “You missed …” — rewrites the dossier with your correction', '“Report for law enforcement”, “…for Meta”, “…for another platform”',
      '“Read the verdict”', '“Copy for Meta”', '“Download the PDF”'],
    brand: ['“Brands spotted”', '“Upload examples” (then tap the box to pick the video)'],
    all: ['Start with “Hey Lisa, can you …” — e.g. “Hey Lisa, can you open the next case”', '“Hey Lisa, how many cases do I have in the queue?”', '“Hey Lisa, how many Meta case files do I have?” / “…open my Meta files” / “…Meta Excel file”', '“Hey Lisa, can you snip the image from my screen” — takes the page you connected (Facebook, e-mail…) and sends it to SPEAR',
      '“Hey Lisa, turn on the autoscrape” / “…turn off the autoscrape” — open-source scraping', '“Hey Lisa, open upload history” — any page in the left menu, by name', '“Hey Lisa, press …” — any button on the page, by its name', '“Hey Lisa, what can I do here?”', '“Hey Lisa, scroll down” / “go back” / “search for …”',
      '“Hey Lisa, change your voice” — three voices to choose from', '“Hey Lisa, hands free” — I keep listening, no tapping; “Hey Lisa, stop listening” turns it off',
      '“Teach … means …” — e.g. “teach blues means fentanyl pills”', '“Type …” — types into the box you tapped', '“Go to brand safety” / “Go to the review queue”', '“Stop” — stops reading', '“Help”']
  };
  function help() { var l = (HELP[PAGE] || []).concat(HELP.all);
    show('<div class="h">Things you can say</div><ul>' + l.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>');
    speak('Start with Hey Lisa. You can say: open, and any page name. Press, and any button name. Scroll down. Search for a word. Or ask, what can I do here.'); }

  /* ---- what was said -> what to do ---- */
  /* small words people say while they think ("uh", "um"): never a command, and never a reason to cut him off */
  function tidy(x) { return String(x || '').replace(/\b(uh+|um+|uhm+|erm|hmm+|mm+)\b[,.]?/gi, ' ').replace(/\s+/g, ' ').trim(); }
  function waitFor(text) {                       /* how long to stay quiet before deciding he has finished */
    var x = String(text || '').trim().toLowerCase();
    if (pending) return 1300;
    if (!x) return 6000;
    if (/\b(uh+|um+|uhm+|er|erm|ah|hmm+|and|but|so|or|the|a|an|to|of|for|with|about|that|which|what|my|is|are|was|in|on|at|from|can you|could you|i want|i need|i was|hey|lisa)[,.]?$/.test(x)) return 5000;   /* he is mid-thought */
    return 2600;
  }
  var NAMES = '(?:a?lisa|e?lisa|liza|leesa|lesa|leeza|alyssa|lissa)';
  var WAKE = new RegExp('^(?:(?:so|okay|ok|well|and|yes|yeah|now)[, ]+){0,2}(?:(?:hey there|hey|hay|hi|a|ok|okay|hello|he|say)[,]?\\s*)?' + NAMES + '\\b[,:.!?]?\\s*', 'i');
  var WAKE_MID = new RegExp('\\b(?:hey|hay|hi|ok|okay|hello)[,]?\\s+' + NAMES + '\\b', 'i');
  var WAKE_END = new RegExp('[, ]+(?:hey\\s+)?' + NAMES + '[.!?]?$', 'i');
  var attnUntil = 0;                             /* after her name, or after she answers, he can keep talking without saying it again */
  function chime() { try { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; var c = chime.c || (chime.c = new AC()), o = c.createOscillator(), g = c.createGain();
    o.frequency.value = 880; g.gain.value = 0.06; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.12); } catch (e) {} }

  function handle(raw, free, noAI, softIn) {
    var t = tidy(raw);
    if (free) { var mid = t.search(WAKE_MID); if (mid > 0) t = t.slice(mid); }       /* "…room talk… hey Lisa, open history" */
    var s = t.toLowerCase().replace(/[.,!?]+$/g, '').replace(/\s+/g, ' ');
    /* The assistant's name is Lisa. With hands-free on she only acts on what is said to her: a sentence with her name
       ("Hey Lisa, ..."), a yes / no or an answer right after she asks, or what he says in the few seconds after she
       speaks. Room talk and the TV are ignored. Polite words are dropped: "can you open the next case please". */
    if (free && isEcho(s)) return;
    var hit = WAKE.test(s), hitEnd = !hit && WAKE_END.test(s), inAttn = Date.now() < attnUntil, addressed = hit || hitEnd || inAttn;
    var soft = !!softIn || (!!free && !hit && !hitEnd && inAttn);      /* he did not say her name: answer only if she understands */
    if (hit) { s = s.replace(WAKE, ''); t = t.replace(WAKE, ''); }
    if (hitEnd) { s = s.replace(WAKE_END, ''); t = t.replace(WAKE_END, ''); }
    var polite = /^(can you|could you|would you|will you|can u|please|go ahead and|i want you to|i need you to)[,]?\s+/i;
    for (var k = 0; k < 3; k++) { s = s.replace(polite, ''); t = t.replace(polite, ''); }
    s = s.replace(/,?\s*(please|for me|thank you|thanks)$/i, '');
    if (!s) { if (hit || hitEnd) { attnUntil = Date.now() + 12000; chime(); if (!pending) show('<div class="h">Lisa</div><div class="ok">Yes? I am listening\u2026 take your time.</div>'); } return; }
    var following = Date.now() < followUntil;                 /* SPEAR just asked him something */
    if (free && !addressed && !pending && !following) return;
    log({ heard: t, handsFree: !!free });
    if (following && followFn && !pending) { var fn = followFn; followFn = null; followUntil = 0; if (fn(s, t) !== false) return; }
    followUntil = 0;
    if (pending) { if (/^(yes|yeah|yep|yes please|confirm|confirmed|do it|go ahead|correct|ok|okay)$/.test(s)) return yes(); if (/^(no|nope|cancel|stop|wait|don't|do not|no thanks)\b/.test(s)) return no();
      return say('bad', 'Please say just \u201cyes\u201d or \u201cno\u201d, or tap a button.', !free); }
    if (!noAI && !quick(s)) return think(t, free, soft);
    if (/\b(snip|snap it|screenshot|screen shot|capture (it|this|that|the (page|screen|image|picture|post)))\b/.test(s)) return snipCmd();
    if (/\b(auto ?scrap(e|ing|er)?|auto ?pull|open[ -]?source scrap(e|ing)?|scraping|scraper)\b/.test(s)) {
      var want = /\b(off|stop|disable|turn it off)\b/.test(s) ? false : /\b(on|start|enable|turn it on)\b/.test(s) ? true : null;
      if (want === null) return clarify('Do you want the open-source scraping on, or off?', function (a) {
        if (/\b(on|yes|start|turn it on)\b/.test(a)) { autoScrape(true); return; } if (/\b(off|no|stop|turn it off)\b/.test(a)) { autoScrape(false); return; } return false; });
      return autoScrape(want); }
    if (/^(hands free|hands-free|keep listening|always listen|listen all the time)\b/.test(s)) return setHands(true);
    if (/^(stop listening|hands free off|hands-free off|turn off (the )?(microphone|mic)|go to sleep)\b/.test(s)) return setHands(false);
    if (/\b(change|switch|different|another|new|next|other)\b.*\bvoice\b/.test(s)) return nextVoice();
    if (/^(who are you|what'?s your name|what is your name)\b/.test(s)) return say('ok', 'I am Lisa, your SPEAR assistant. Say Hey Lisa, help, to hear what I can do.');
    if (/^(help|what can i say|commands)\b/.test(s)) return help();
    if (/\b(excel|spreadsheet|spread sheet)\b/.test(s)) {
      if (PAGE === 'history' && /\b(download|press|click|get|make|build)\b/.test(s) && pressByName('download excel file', 1)) return;
      var xp = /\btelegram\b/.test(s) ? ['telegram', 'Telegram'] : /\byou ?tube\b/.test(s) ? ['youtube', 'YouTube'] : /\btik ?tok\b/.test(s) ? ['tiktok', 'TikTok'] : /\bblue ?sky\b/.test(s) ? ['bluesky', 'Bluesky']
        : /\b(twitter|x)\b/.test(s) ? ['x', 'X'] : /\b(all|every|everything)\b/.test(s) ? ['all', 'all platforms'] : ['meta', 'Meta'];
      return goSoon('history.html?xls=' + xp[0], 'Opening the ' + xp[1] + ' Excel file. Pick the month. Then say: Hey Lisa, press download Excel file.');
    }
    /* Meta case files: "Hey Lisa, how many Meta case files do I have?", "...open my Meta files", "...Meta Excel" */
    if (/\b(meta|facebook|face book|instagram|threads|whatsapp|messenger)\b/.test(s) && !/\breported\b/.test(s)) {
      if (/\b(excel|spreadsheet|sheet|download|export|print)\b/.test(s)) return goSoon('history.html?xls=meta', 'Opening your Meta files for Excel. Pick the month, then click Download Excel file.');
      if (/\b(open|show|go to|pull up|bring up|see|look at|take me|list)\b/.test(s) && !/\bhow many\b/.test(s)) return goTo('ops.html#meta', 'your Meta case files');
      return metaReport();
    }
    /* "Hey Lisa, how many cases do I have in the queue?" — she counts them and tells him */
    if ((/\b(how many|how much|number of|count|what'?s left|anything left|what do i have)\b/.test(s) && /\b(cases?|queue|left|waiting|pending|to do|review|work)\b/.test(s)) ||
        /^(what'?s|what is) (in|on) (my|the) queue/.test(s)) return queueReport();
    if (/^(stop|be quiet|quiet|stop reading|stop talking)\b/.test(s)) { hush(); return say('ok', 'Stopped.', false); }
    var m;
    if ((m = t.match(/^\s*teach(?: spear)?(?: that)?(?: the)?(?: code| term| emoji)?\s+(.+?)\s+(?:means|is|stands for)\s+(.+)$/i))) return teach(m[1].replace(/^["“]|["”]$/g, ''), m[2]);
    if ((m = t.match(/^\s*type\s+(.+)$/i))) { if (!insertText(m[1])) say('bad', 'Tap the box you want me to type into first, then say “type” and your words.'); return; }
    /* go anywhere: "Hey Lisa, open upload history", "...take me to takedowns", "...go to the review queue" */
    if ((m = s.match(/^(?:go to|go back to|open|show me|show|take me to|bring up|pull up|switch to|navigate to|i want to see|i want|let me see|back to)\s+(?:the |my |a )?(.+)$/))) {
      for (var ni = 0; ni < NAV.length; ni++) if (NAV[ni][0].test(m[1])) return goTo(NAV[ni][1], NAV[ni][2]);
    }
    if (/^(go back|back|previous page|go to the last page)$/.test(s)) { say('ok', 'Going back.', false); return history.back(); }
    if (/^(refresh|reload)( the| this)?( page)?$/.test(s)) { say('ok', 'Refreshing the page.', false); return location.reload(); }
    if (/^(where am i|what page (is this|am i on)|which page (is this|am i on))$/.test(s)) return say('ok', 'You are on ' + pageName() + '.');
    if ((m = s.match(/^(?:scroll|page|move|go)\s+(up|down)( a lot| more)?$/))) { window.scrollBy({ top: (m[1] === 'down' ? 1 : -1) * window.innerHeight * (m[2] ? 1.6 : 0.8), behavior: 'smooth' }); return say('ok', 'Scrolling ' + m[1] + '.', false); }
    if ((m = s.match(/^(?:scroll |go |jump |back )?(?:to )?(?:the )?(top|bottom)(?: of the page)?$/))) { window.scrollTo({ top: m[1] === 'top' ? 0 : document.documentElement.scrollHeight, behavior: 'smooth' }); return say('ok', 'Going to the ' + m[1] + '.', false); }
    if ((m = t.match(/^\s*(?:search for|search|find|look up|look for)\s+(.+)$/i))) return searchFor(m[1].replace(/[.?!]+$/, ''));
    if (/^(what can i (do|say|press|click)( here| on this page)?|what'?s on (this|the) page|what are my (options|choices)|read (me )?the buttons|what buttons (are there|do i have))$/.test(s)) return listControls();
    if (/^(close|close it|close that|close this|never mind|nevermind)$/.test(s)) { closeThing(); return say('ok', 'Closed.', false); }

    if (PAGE === 'home') {
      if (/^(next|open the next|open next|show me the next)( case)?\b/.test(s)) return openCase(pendingCases()[0]);
      if ((m = s.match(/^(open |show )?case (number )?(\d+)$/))) return openCase(itemsList().find(function (i) { return String(i.id) === m[3]; }));
      if (/^(confirm|approve|approved|it's bad|this is bad)\b/.test(s)) return decide('Confirmed', 'Confirm');
      if (/^(report( it)? to (the )?platform|report it|escalate|report to meta)\b/.test(s)) return decide('Escalated', 'Report to the platform');
      if (/^(dismiss|reject|false positive|not harmful|it's fine)\b/.test(s)) return decide('Dismissed', 'Dismiss as not harmful');
      if ((m = t.match(/^\s*(?:add a )?note[:,]?\s+(.+)$/i))) { var it = current(); if (!it) return say('bad', 'Open a case first.');
        return ask('Add this note to case ' + it.id + ': “' + m[1] + '”?', function () { window.setField('notes', ((it.notes ? it.notes + ' ' : '') + m[1]).trim()); say('ok', 'Note added.'); }, 'note case ' + it.id); }
      if (/^(open|show)( the)? (dossier|report|brief)/.test(s)) { var c = current(); if (!c) return say('bad', 'Open a case first.'); try { window.openBrief(c.id); } catch (e) {} return say('ok', 'Opening the dossier.', false); }
      if (/^(read|read it|read the case|what is it|tell me)/.test(s)) return say('ok', caseText(current()));
    }
    if (PAGE === 'report') {
      if ((m = t.match(/^\s*(?:correction|correct this|change|fix|you missed|update)[:,]?\s+(.+)$/i)) || (m = t.match(/^\s*(you (?:missed|got) .+)$/i))) {
        var q = document.getElementById('askQ'); if (!q || typeof window.askSpear !== 'function') return say('bad', 'The correction box is not ready yet.');
        var fix = m[1]; return ask('Rewrite the dossier with this correction: “' + fix + '”?', function () { q.value = fix; window.askSpear(); say('ok', 'Rewriting the dossier with your correction. This takes about a minute.'); }, 'correction');
      }
      if ((m = s.match(/^(report|write it|make it) for (law enforcement|police|the police|meta|facebook|instagram|another platform|other platform)/))) {
        var v = /law|police/.test(m[2]) ? 'le' : /another|other/.test(m[2]) ? 'other' : 'meta', sel = document.getElementById('bFor');
        if (!sel) return say('bad', 'That choice is not on this page.');
        return ask('Rewrite this dossier for ' + (v === 'le' ? 'law enforcement' : v === 'other' ? 'another platform' : 'Meta') + '?', function () { sel.value = v; sel.dispatchEvent(new Event('change')); say('ok', 'Rewriting. This takes about a minute.'); }, 'audience ' + v);
      }
      if (/^(read|read it|read the verdict|what's the verdict|read the summary)/.test(s)) { var RR = null; try { RR = (typeof R !== 'undefined') ? R : null; } catch (e) {}
        var vd = RR && RR.verdict || {}; return say('ok', (vd.answer || '') + ' ' + (vd.summary || '') || 'The dossier is still loading.'); }
      if (/^copy( it)? for meta|^copy the (answers|four answers)/.test(s)) { var b1 = document.getElementById('bCopy'); if (b1) b1.click(); return say('ok', 'Copied the answers for Meta.'); }
      if (/^(download|save)( the)? pdf/.test(s)) { var b2 = document.getElementById('bPdf'); if (b2) b2.click(); return say('ok', 'Making the PDF.'); }
    }
    if (PAGE === 'brand') {
      if (/brands? spotted/.test(s)) { var e1 = document.querySelector('[data-id="__spotted"]'); if (e1) e1.click(); return say('ok', 'Showing brands spotted.', false); }
      if (/upload|teach spear|examples/.test(s)) { var e2 = document.querySelector('[data-id="__teach"]'); if (e2) e2.click(); return say('ok', 'Tap the blue box to choose the video or picture.'); }
    }
    if ((m = s.match(/^(?:click on|click|press|tap|push|hit|select|choose|pick|check|tick|use|open|show me|show|go to|start|run)\s+(?:the |that |my )?(.+?)(?: button| link| tab| box| option)?$/))) { if (pressByName(m[1], 0.75)) return; }
    if (PAGE !== 'home' && PAGE !== 'report' && /^(read|read it|read this|read the page|read it to me|read this page)$/.test(s)) return readPage();
    if (pressByName(s, 1)) return;                       /* he just said the name of a button */
    if (free && !addressed) return;
    if (!noAI) return think(t, free, soft);
    if (soft) return;
    attnUntil = Date.now() + 15000;
    say('bad', 'Sorry, I did not get that. Please say it another way.');
  }

  /* ---- plain, exact commands run at once; everything else goes to her understanding first ---- */
  function quick(s) {
    if (/^(stop|be quiet|quiet|stop reading|stop talking|help|what can i say|commands|snip|snip it|snip the image|snip the image from my screen|screenshot|next|next case|open the next case|confirm|approve|dismiss|reject|report to platform|report it|escalate|read it|read the case|open the dossier|hands free|hands-free|keep listening|stop listening|go back|back|refresh|reload|where am i|change your voice|who are you|what is your name|what can i do here|close|close it|never mind)$/.test(s)) return true;
    if (/^(scroll|page) (up|down)/.test(s) || /^(go to the |to the |scroll to the )?(top|bottom)$/.test(s)) return true;
    if (/^(type|teach|note|add a note|correction|correct this|you missed|click on|click|press|tap|push|hit) /.test(s)) return true;
    if (/^turn (on|off) the auto ?scrape$/.test(s) || /^turn the auto ?scrape (on|off)$/.test(s)) return true;
    var m = s.match(/^(?:go to|open|show me|take me to)\s+(?:the |my )?(.{2,30})$/);
    if (m && m[1].split(' ').length <= 3) for (var i = 0; i < NAV.length; i++) if (NAV[i][0].test(m[1])) return true;
    return false;
  }
  /* ---- her understanding (on the SPEAR server): works out what he meant, searches the cases for his key words ---- */
  var thinkN = 0;
  function think(t, free, soft) {
    var k = ''; try { k = localStorage.getItem('spear_key') || ''; } catch (e) {}
    if (!k || !window.fetch) return handle(t, free, true, soft);
    var my = ++thinkN, names = [];
    if (!pending) show('<div class="h">Lisa</div><div class="heard">\u201c' + esc(t) + '\u201d</div><div class="ok">Let me check\u2026</div>');
    try { controls().forEach(function (c) { if (!c.opt && c.name.length < 40 && names.indexOf(c.name) < 0 && !(c.el.closest && c.el.closest('#spside'))) names.push(c.name); }); } catch (e) {}
    var ctl = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ctl) ctl.abort(); }, 16000);
    fetch(api() + '/api/lisa', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Spear-Key': k },
      body: JSON.stringify({ text: t, page: pageName(), buttons: names.slice(0, 30) }), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(to); if (!r.ok) throw new Error('lisa ' + r.status); return r.json(); })
      .then(function (j) { if (my !== thinkN) return; log({ meant: j.heard, kind: j.kind, command: j.command || '' });
        if (j.kind === 'command' && j.command) return handle(j.command, false, true);
        if (j.kind === 'find' && j.find) return found(j);
        if (j.kind === 'answer' && j.say) return say('ok', j.say);
        if (j.kind === 'ask' && j.say) { if (soft) { pan.classList.remove('show'); return; } return clarify(j.say); }
        handle(t, free, true, soft); })
      .catch(function () { clearTimeout(to); if (my !== thinkN) return; handle(t, free, true, soft); });
  }
  /* he was looking for cases or pictures: say what the search found and put the cases on the screen */
  function found(j) {
    var f = j.find || {}, q = f.screen_query || '';
    if (!f.total || !q) return say(f.total ? 'ok' : 'bad', j.say);
    if (PAGE === 'history') { var b = document.querySelector('input[type="search"]'); if (b) { b.value = q; b.dispatchEvent(new Event('input', { bubbles: true })); try { b.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) {} }
      return say('ok', j.say + ' They are on your screen.'); }
    goSoon('history.html?find=' + encodeURIComponent(q), j.say + ' I am opening them in Upload history.');
  }

  function nextVoice() { var i = (LVOICES.indexOf(lisaVoice()) + 1) % LVOICES.length; try { localStorage.setItem('spear_lisa_voice', LVOICES[i]); } catch (e) {}
    say('ok', 'Okay. This is my new voice. If you like it, keep it. Or say, Hey Lisa, change your voice, to hear the next one.'); }

  /* ---- talking back: SPEAR asks a question out loud, then listens for the answer for 20 seconds ---- */
  var followUntil = 0, followFn = null;
  function clarify(question, fn) {
    followFn = fn || null; followUntil = Date.now() + 45000;
    show('<div class="h">Lisa asks</div><div class="ask">' + esc(question) + '</div><div style="font-size:13px;color:#5b6678;margin-top:6px">Just answer out loud.</div>');
    speak(question, function () { followUntil = Date.now() + 20000; setTimeout(function () { if (!on && !(hands && hrec)) listen(true); }, 300); });
  }

  /* ---- "Hey Lisa, turn on the autoscrape": the open-source scraping switch on the review queue ---- */
  function autoScrape(want) {
    var cur; try { cur = (typeof AUTO_PULL !== 'undefined') ? AUTO_PULL : null; } catch (e) { cur = null; }
    if (cur === null || typeof window.toggleAutoPull !== 'function') return say('bad', 'Open-source scraping is on the review queue page. Say “Hey Lisa, go to the review queue” first.');
    if (want === null) return say('ok', 'Open-source scraping is ' + (cur ? 'on' : 'off') + '. Say “Hey Lisa, turn ' + (cur ? 'off' : 'on') + ' the autoscrape” to change it.');
    if (cur !== want) window.toggleAutoPull();
    say('ok', want ? 'Open-source scraping is on. Every picture you send will also be searched on public sites.' : 'Open-source scraping is off.');
  }

  /* ---- queue count, read out loud (same numbers as the boxes at the top of the review queue) ---- */
  function queueReport() {
    function tell(list) {
      var open = list.filter(function (i) { return i && !i.archived; });
      var waiting = open.filter(function (i) { return (i.status || 'Pending') === 'Pending'; });
      var crit = waiting.filter(function (i) { return i.tier === 'CRITICAL'; }).length, high = waiting.filter(function (i) { return i.tier === 'HIGH'; }).length;
      var done = open.length - waiting.length, today = new Date().toISOString().slice(0, 10);
      var added = open.filter(function (i) { return String(i.captured || '').slice(0, 10) === today; }).length;
      var t = waiting.length ? 'You have ' + waiting.length + ' case' + (waiting.length === 1 ? '' : 's') + ' waiting for review' +
        ((crit || high) ? ': ' + [crit ? crit + ' critical' : '', high ? high + ' high risk' : ''].filter(Boolean).join(' and ') + '.' : '.') : 'Your queue is clear. Nothing is waiting for review.';
      if (done) t += ' You have already reviewed ' + done + '.';
      if (added) t += ' ' + added + ' came in today.';
      if (waiting.length) t += ' Say: Hey Lisa, next case, to start.';
      say('ok', t);
    }
    var L = itemsList(); if (PAGE === 'home' && L.length) return tell(L);
    fetch(api() + '/api/cases?tenant=gipec', { headers: { 'X-Spear-Key': localStorage.getItem('spear_key') || '' } })
      .then(function (r) { return r.json(); })
      .then(function (j) { tell((j.cases || []).filter(function (c) { return !c.deleted; }).map(function (c) { return c.data || {}; })); })
      .catch(function () { say('bad', 'I could not reach the server to count your cases. Try again in a minute.'); });
  }

  /* ---- Meta case files, counted the same way as the Meta files page ---- */
  var META_RX = /facebook|instagram|threads|whatsapp|messenger|fb\.com|fb\.me|\bmeta\b/i;
  function isMeta(i) { return i.meta === true || [i.source_app, i.platform, String(i.url || '').split(' ')[0]].some(function (v) { return v && META_RX.test(String(v)); }); }
  function allCases(cb) {
    var L = itemsList(); if (PAGE === 'home' && L.length) return cb(L);
    fetch(api() + '/api/cases?tenant=gipec', { headers: { 'X-Spear-Key': localStorage.getItem('spear_key') || '' } })
      .then(function (r) { return r.json(); })
      .then(function (j) { cb((j.cases || []).filter(function (c) { return !c.deleted; }).map(function (c) { return c.data || {}; })); })
      .catch(function () { say('bad', 'I could not reach the server to count your cases. Try again in a minute.'); });
  }
  function metaReport() {
    allCases(function (list) {
      var m = list.filter(function (i) { return i && isMeta(i); });
      var now = new Date(), month = now.toISOString().slice(0, 7), today = now.toISOString().slice(0, 10);
      var mon = m.filter(function (i) { return String(i.captured || '').slice(0, 7) === month; }).length;
      var day = m.filter(function (i) { return String(i.captured || '').slice(0, 10) === today; }).length;
      var wait = m.filter(function (i) { return !i.archived && (i.status || 'Pending') === 'Pending'; }).length;
      var t = m.length ? 'You have ' + m.length + ' Meta case file' + (m.length === 1 ? '' : 's') + ' in all. ' + mon + ' this month' + (day ? ', and ' + day + ' today' : '') + '. ' +
        (wait ? wait + ' of them ' + (wait === 1 ? 'is' : 'are') + ' still waiting for your review.' : 'None are waiting for review.') +
        ' Say: Hey Lisa, open my Meta files. Or: Hey Lisa, Meta Excel file.' : 'I do not see any Meta case files yet. Files you load from Facebook, Instagram or the other Meta apps will be counted here.';
      say('ok', t);
    });
  }
  /* she says where she is going, then goes (as soon as she has finished speaking) */
  function goSoon(url, text) { var went = false; function leave() { if (went) return; went = true; location.href = url; }
    show('<div class="h">Lisa</div><div class="ok">' + esc(text) + '</div>'); speak(text, function () { setTimeout(leave, 250); }); setTimeout(leave, 7000 + String(text).length * 110); }

  try { var realOpen = window.open; window.open = function (u) { var w = null; try { w = realOpen.apply(window, arguments); } catch (e) {}
    if (!w && typeof u === 'string' && u && !/^(about:|javascript:)/i.test(u)) { try { location.href = u; } catch (e) {} } return w; }; } catch (e) {}

  /* ---- every page in the left-hand menu, by name ---- */
  var NAV = [
    [/\b(capture|upload box|analy[sz]e)\b/, 'index.html#capture', 'Capture and analyze'],
    [/\b(ai|a i) chat\b/, 'index.html#tab=ai', 'the AI chat'],
    [/\b(codebook|code book)\b/, 'index.html#tab=cb', 'the codebook'],
    [/\blibrary\b/, 'index.html#tab=lib', 'the library'],
    [/\b(active )?hunt\b/, 'index.html#tab=hunt', 'Active Hunt'],
    [/\blog\b/, 'index.html#tab=log', 'the log'],
    [/\b(upload )?(new )?slurs?\b/, 'slurs.html', 'Upload new slurs'],
    [/\b(upload )?history\b/, 'history.html', 'Upload history'],
    [/\b(review queue|queue|home|main page|agent analysis|front page|first page)\b/, 'index.html', 'the review queue'],
    [/\bexecutive\b/, 'ops.html#exec', 'the Executive view'],
    [/\b(all )?open cases\b/, 'ops.html#all', 'All open cases'],
    [/\bapproved\b/, 'ops.html#approved', 'Human approved'],
    [/\bspecialist\b/, 'ops.html#specialist', 'the Specialist queue'],
    [/\breported\b/, 'ops.html#reported', 'Reported to Meta'],
    [/\btake ?downs?\b/, 'ops.html#takedown', 'Takedowns'],
    [/\barchived?\b/, 'ops.html#archive', 'the Archive'],
    [/\bcosts?\b/, 'ops.html#cost', 'Cost analysis'],
    [/\bconsole\b/, 'ops.html#console', 'the Agent console'],
    [/\bmemory\b/, 'ops.html#memory', 'Agent memory'],
    [/\b(agent )?crew\b/, 'agents.html', 'the Agent crew'],
    [/\b(customers?|licen[sc]es?|licensing)\b/, 'licenses.html', 'Customers and licenses'],
    [/\btrends?( watch)?\b/, 'trends.html', 'Trends Watch'],
    [/\bbrand( safety)?\b/, 'brand.html', 'Brand safety'],
    [/\b(operational|operations?|dashboard)\b/, 'ops.html#ops', 'the Operational view']
  ];
  function pageName() { return String(document.title || 'this page').replace(/project spear|gipec ai.?/ig, '').replace(/[\u2014|\-:]+/g, ' ').replace(/\s+/g, ' ').trim() || 'the review queue'; }
  function goTo(url, label) {
    var file = url.split('#')[0], hash = url.split('#')[1] || '', here = location.pathname.split('/').pop() || 'index.html';
    if (file === here) {
      if (PAGE === 'ops' && hash && typeof window.go === 'function') { try { window.go(hash); } catch (e) {} }
      else if (hash) { location.hash = '#' + hash; } else { window.scrollTo({ top: 0, behavior: 'smooth' }); }
      return say('ok', 'Here you go: ' + label + '.');
    }
    goSoon(url, url === 'trends.html' ? 'Opening Trends Watch. That is the public page, so I cannot hear you there. Use the back button to come back.' : 'Opening ' + label + '.');
  }

  /* ---- do it for him: find a button, link, tab or choice on this page by its name and press it ---- */
  var STOPW = { the: 1, a: 1, an: 1, to: 1, on: 1, 'for': 1, me: 1, my: 1, please: 1, button: 1, link: 1, tab: 1, of: 1, and: 1, 'in': 1, it: 1, that: 1, 'this': 1 };
  var RISKY = /\b(delete|remove|clear|erase|reset|report|escalate|confirm|dismiss|approve|reject|send|submit|revoke|suspend|cancel|done|archive|pay|sign out|log out|restore|put back)\b/;
  function wordsOf(x) { return letters(x).split(' ').filter(function (w) { return w && !STOPW[w]; }); }
  function seen(el) { try { if (el.disabled) return false; var r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; var cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none'; } catch (e) { return false; } }
  function nameOf(el) { return String(el.getAttribute('aria-label') || el.innerText || el.value || el.title || el.textContent || '').replace(/[^\w\s&'\u2019.,:()\/+%-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); }
  function controls() {
    var out = [], els = document.querySelectorAll('button, a[href], [role="button"], input[type="button"], input[type="submit"], summary, label, .chip, [onclick]');
    for (var i = 0; i < els.length && out.length < 600; i++) { var el = els[i];
      if (el.closest('#svPanel, #svBtn, #svHands') || !seen(el)) continue;
      if (el.tagName === 'LABEL' && !el.querySelector('input[type="checkbox"], input[type="radio"]')) continue;
      var nm = nameOf(el); if (nm) out.push({ el: el, name: nm, w: wordsOf(nm) }); }
    var sels = document.querySelectorAll('select');
    for (var j = 0; j < sels.length; j++) { if (!seen(sels[j])) continue;
      for (var o = 0; o < sels[j].options.length; o++) { var op = sels[j].options[o], on2 = String(op.text || '').trim(); if (on2) out.push({ el: sels[j], opt: op, name: on2, w: wordsOf(on2) }); } }
    return out;
  }
  function same(a, b) { return a === b || (a.length >= 4 && b.length >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)); }
  function matchControls(phrase) {
    var pw = wordsOf(phrase); if (!pw.length) return [];
    return controls().map(function (c) {
      var hit = pw.filter(function (p) { return c.w.some(function (l) { return same(l, p); }); }).length;
      c.score = hit / pw.length; c.extra = Math.max(0, c.w.length - hit); return c;
    }).filter(function (c) { return c.score > 0; }).sort(function (x, y) { return (y.score - x.score) || (x.extra - y.extra); });
  }
  function doPress(c) {
    try { c.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
    try { var old = c.el.style.outline; c.el.style.outline = '4px solid #ffd400'; setTimeout(function () { c.el.style.outline = old; }, 1500); } catch (e) {}
    if (c.opt) { c.el.value = c.opt.value; c.el.dispatchEvent(new Event('input', { bubbles: true })); c.el.dispatchEvent(new Event('change', { bubbles: true })); return say('ok', 'I chose ' + c.name + '.'); }
    if (c.el.matches && c.el.matches('input[type="file"], label[for]') && /file|upload|choose/i.test(c.name)) return say('bad', 'The browser only lets you choose a file yourself. Please click ' + c.name + '.');
    var active = false; try { active = !!(navigator.userActivation && navigator.userActivation.isActive); } catch (e) {}
    var oc = String((c.el.getAttribute && c.el.getAttribute('onclick')) || '');
    if (!active && c.el.tagName !== 'A' && (c.el.matches('input[type="file"]') || (c.el.tagName === 'LABEL' && c.el.querySelector('input[type="file"]')) || /File\b.*\.click\(\)|\.click\(\)/.test(oc) || /\b(upload|browse|attach|choose (a )?file)\b/i.test(c.name)))
      return say('bad', 'The browser only lets you do that one with a click. I have highlighted it for you: ' + c.name + '.');
    if (c.el.tagName === 'A' && c.el.target === '_blank' && c.el.href && !c.el.hasAttribute('download')) return goSoon(c.el.href, 'Opening ' + c.name + '.');
    setTimeout(function () { try { c.el.click(); } catch (e) {} }, 250);
    say('ok', 'Okay. ' + c.name + '.');
  }
  function pressByName(phrase, need) {
    var list = matchControls(phrase); if (!list.length || list[0].score < need) return false;
    if (need >= 1 && (wordsOf(phrase).length < 2 || list[0].extra > 2)) return false;      /* a bare word is not enough to press something */
    var top = list.filter(function (c) { return c.score === list[0].score && c.extra === list[0].extra; }), names = [];
    top.forEach(function (c) { if (names.indexOf(c.name) < 0) names.push(c.name); });
    if (names.length > 1) { clarify('I found ' + names.length + ' that sound like that: ' + names.slice(0, 4).join('. Or, ') + '. Which one?', function (a) { return pressByName(a, 0.75); }); return true; }
    var c = top[0];
    if (RISKY.test(letters(c.name))) { ask('Do you want me to press \u201c' + c.name + '\u201d?', function () { doPress(c); }, 'press ' + c.name); return true; }
    doPress(c); return true;
  }
  function listControls() {
    var names = []; controls().forEach(function (c) { if (c.opt || (c.el.closest && c.el.closest('#spside'))) return; var n = c.name.replace(/[^\w\s&'-]/g, ' ').replace(/\s+/g, ' ').trim(); if (n && n.length < 40 && names.indexOf(n) < 0) names.push(n); });
    if (!names.length) return say('ok', 'I do not see any buttons on ' + pageName() + '. Say, Hey Lisa, open, and a page name.');
    say('ok', 'You are on ' + pageName() + '. You can press: ' + names.slice(0, 10).join(', ') + '. Say, Hey Lisa, press, and the name. Or say, open, and a page name.');
  }
  function searchFor(q) {
    var boxes = document.querySelectorAll('input[type="search"], input[placeholder*="earch"]'), box = null;
    for (var i = 0; i < boxes.length; i++) if (seen(boxes[i])) { box = boxes[i]; break; }
    if (!box) return goSoon('history.html?find=' + encodeURIComponent(q), 'Opening Upload history to search for ' + q + '.');
    try { box.focus(); } catch (e) {} box.value = q; box.dispatchEvent(new Event('input', { bubbles: true })); box.dispatchEvent(new Event('change', { bubbles: true }));
    try { box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); box.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true })); } catch (e) {}
    say('ok', 'Searching for ' + q + '.');
  }
  function readPage() {
    var sel = ''; try { sel = String(window.getSelection() || ''); } catch (e) {}
    var main = document.querySelector('main, .main, #main, .wrap, .content') || document.body, txt = sel || (main.innerText || '');
    say('ok', (txt.replace(/\s+/g, ' ').trim().slice(0, 700)) || 'There is nothing to read on this page.');
  }
  function closeThing() {
    try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } catch (e) {}
    try { pan.classList.remove('show'); pending = null; } catch (e) {}
  }
  /* a menu link such as Takedowns or Cost analysis opened from another page: show that view (the page falls back to the first view otherwise) */
  try { if (PAGE === 'ops' && window.__spearHash) { var wantV = String(window.__spearHash).slice(1); if (wantV && typeof window.go === 'function') setTimeout(function () { try { if ((location.hash || '').slice(1) !== wantV) window.go(wantV); } catch (e) {} }, 400); } } catch (e) {}
  /* a search that started on another page: "Hey Lisa, search for ..." */
  try { var fq = new URLSearchParams(location.search).get('find'); if (fq && PAGE === 'history') setTimeout(function () { var b = document.querySelector('input[type="search"]'); if (b) { b.value = fq; b.dispatchEvent(new Event('input', { bubbles: true })); } }, 1200); } catch (e) {}

  /* ---- "snip": takes the page Eric connected with the yellow Snip button ---- */
  function snipCmd() {
    var S = window.spearSnip;
    if (S && S.quick && S.quick()) return say('ok', 'Snipped. SPEAR is checking it.');
    if (S) return say('bad', 'First tap the yellow Snip button once and pick your Facebook or e-mail page. After that, just say: Hey Lisa, snip the image.');
    return say('bad', 'Snip works on the review queue page. Say “Hey Lisa, go to the review queue” first.');
  }

  /* ---- the microphone ---- */
  var rec = null, on = false;
  function listen(auto) {
    if (!SR) { show('<div class="h">Voice is not available in this browser</div><div class="bad">Use Chrome, Edge or Safari for voice control.</div>'); return; }
    if (on) { try { rec.stop(); } catch (e) {} return; }
    if (hands && hrec) return;
    rec = new SR(); rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
    var finalText = '', sil = null, cap = null;
    function arm(x) { clearTimeout(sil); sil = setTimeout(function () { try { rec.stop(); } catch (e) {} }, waitFor(x)); }   /* a pause or an "um" does not end it */
    rec.onstart = function () { on = true; btn.classList.add('on'); btn.innerHTML = '<span class="i">🎤</span>Listening'; if (!pending) show('<div class="h">Listening…</div><div class="heard">Take your time. I am listening.</div>');
      arm(''); cap = setTimeout(function () { try { rec.stop(); } catch (e) {} }, 60000); };
    rec.onresult = function (e) { var live = ''; for (var i = e.resultIndex; i < e.results.length; i++) { if (e.results[i].isFinal) finalText += ' ' + e.results[i][0].transcript; else live += e.results[i][0].transcript; }
      var all = (finalText + ' ' + live).trim(); arm(all);
      var h = pan.querySelector('.heard'); if (h) h.textContent = '“' + all + '”'; else if (!pending) show('<div class="h">I heard</div><div class="heard">“' + esc(all) + '”</div>'); };
    rec.onerror = function (e) { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') say('bad', 'The microphone is blocked. Allow the microphone for this site in your browser, then tap Talk again.', false); };
    rec.onend = function () { clearTimeout(sil); clearTimeout(cap); on = false; btn.classList.remove('on'); btn.innerHTML = hands ? '<span class="i">👂</span>Listening' : '<span class="i">🎤</span>Talk'; if (finalText.trim()) handle(finalText.trim()); };
    try { hush(); rec.start(); } catch (e) { on = false; }
  }
  /* ---- hands-free: keeps listening so Eric never has to tap; turned on once, remembered on every page ---- */
  var hands = false, hrec = null, paused = false, hbuf = '', hsil = null;
  function hflush() { clearTimeout(hsil); var x = hbuf.trim(); hbuf = ''; if (x) handle(x, true); }
  try { hands = localStorage.getItem('spear_hands_free') === '1'; } catch (e) {}
  var hb = document.createElement('button'); hb.id = 'svHands'; hb.type = 'button';
  hb.style.cssText = 'position:fixed;right:194px;bottom:30px;z-index:9999;border:3px solid #fff;border-radius:999px;padding:12px 16px;font:800 15px system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.25)';
  hb.onclick = function () { setHands(!hands); };
  function mountHb() { if (!document.body) return setTimeout(mountHb, 50); document.body.appendChild(hb); paintHands(); }
  mountHb();
  function paintHands() {
    hb.textContent = hands ? '👂 Hands-free ON — say “Hey Lisa, …”' : '👂 Hands-free OFF'; hb.style.background = hands ? '#1f9d55' : '#64748b'; hb.style.color = '#fff';
    hb.title = hands ? 'SPEAR is listening. Click to turn off.' : 'Click so SPEAR keeps listening and you do not have to tap';
    if (!on) btn.innerHTML = hands ? '<span class="i">👂</span>Listening' : '<span class="i">🎤</span>Talk';
    btn.style.background = hands ? '#1f9d55' : '';
  }
  function setHands(v, quiet) {
    hands = !!v; try { localStorage.setItem('spear_hands_free', hands ? '1' : '0'); } catch (e) {}
    paintHands();
    if (hands) { if (on && rec) { try { rec.stop(); } catch (e) {} } handsLoop();
      if (!quiet) say('ok', 'Hands-free is on. I am Lisa. Start with Hey Lisa. For example: Hey Lisa, can you open the next case. Or: Hey Lisa, can you snip the image from my screen. Say Hey Lisa, stop listening, to turn it off.'); }
    else { try { if (hrec) hrec.stop(); } catch (e) {} hrec = null; if (!quiet) say('ok', 'Hands-free is off. Tap Talk when you want me.'); }
  }
  function handsLoop() {
    if (!hands || paused || !SR || hrec || on) return;
    var r = new SR(); r.lang = 'en-US'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1; hrec = r;
    r.onresult = function (e) { var live = '';
      for (var i = e.resultIndex; i < e.results.length; i++) { var tr = e.results[i][0].transcript;
        if (!e.results[i].isFinal) { live += tr; continue; }
        if (talking || Date.now() - talkEnd < 1500) continue;          /* never act on Lisa's own voice */
        hbuf += ' ' + tr; }
      if (talking) return;
      var all = (hbuf + ' ' + live).trim(); if (!all) return;
      if (!pending && (WAKE_MID.test(all) || WAKE.test(tidy(all)) || Date.now() < attnUntil || Date.now() < followUntil))
        show('<div class="h">Listening\u2026</div><div class="heard">\u201c' + esc(all) + '\u201d</div><div style="font-size:13px;color:#5b6678">Take your time.</div>');
      clearTimeout(hsil); hsil = setTimeout(hflush, waitFor(all)); };
    r.onerror = function (e) { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { hands = false; paintHands();
      say('bad', 'The microphone is blocked. Allow the microphone for this site, then turn hands-free on again.', false); } };
    r.onend = function () { hrec = null; if (hands && !paused) setTimeout(handsLoop, 400); };
    try { r.start(); } catch (e) { hrec = null; }
  }
  /* the floating Snip box takes the microphone while it is open, then gives it back */
  function pause(v) { paused = !!v; if (paused) { try { if (hrec) hrec.stop(); } catch (e) {} hrec = null; } else handsLoop(); }
  btn.onclick = function () { if (hands) return say('ok', 'I am already listening. Just say what you want, or say help.'); listen(false); };
  if (hands) setTimeout(handsLoop, 800);
  window.spearVoice = { handle: handle, listen: listen, help: help, setHands: setHands, pause: pause, handsFree: function () { return hands; },
    busy: function () { return talking || Date.now() - talkEnd < 1500; } };
})();
