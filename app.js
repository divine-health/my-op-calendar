const $ = (id) => document.getElementById(id);
const form = $('event-form');
const controls = form.elements;
const dateLabel = new Intl.DateTimeFormat('he-IL', {day:'numeric', month:'long', year:'numeric'});
const monthLabel = new Intl.DateTimeFormat('he-IL', {month:'long', year:'numeric'});
const dayLabel = new Intl.DateTimeFormat('he-IL', {weekday:'short'});
const parse = (s) => new Date(s + 'T00:00:00');
const key = (d) => [d.getFullYear(), d.getMonth()+1, d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
function offset(d, days) {
  const result = new Date(d);
  result.setDate(result.getDate()+days);
  return result;
}
function readStorage(name, fallback) {
  try { return JSON.parse(localStorage.getItem(name)) ?? fallback; }
  catch { return fallback; }
}
let selected = key(new Date());
let view = 'week';
let active;
let token;
let tokenExpiresAt = 0;
let connectedMode = false;
const sessionKey = 'garden-calendar-session';
try {
  const session = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
  if (session?.connected || session?.token) {
    connectedMode = true;
    if (session.token && session.expiresAt > Date.now() + 30000) {
      token = session.token;
      tokenExpiresAt = session.expiresAt;
    } else {
      sessionStorage.setItem(sessionKey, JSON.stringify({connected: true}));
    }
  }
} catch { /* Storage may be unavailable in private browsing. */ }
let calendarEvents = [];
let loadVersion = 0;
const demoKey = 'garden-calendar-demo';
const appearanceKey = 'garden-calendar-appearance';
let appearance = readStorage(appearanceKey, {});
const colors = {rose:'4', sage:'2', peach:'6', lilac:'1'};
const demo = [
  {id:'yoga', title:'יוגה', start:'08:00',end:'09:00',color:'rose',glitter:true},
  {id:'work', title:'פגישת צוות',start:'10:00',end:'11:30',color:'sage',glitter:false},
  {id:'lunch', title:'ארוחת צהריים עם דנה',start:'14:00',end:'15:00',color:'peach',glitter:true},
  {id:'read', title:'זמן לעצמי · קריאה',start:'18:00',end:'19:00',color:'lilac',glitter:true},
].map(e=>({...e,date:selected,endDate:selected}));
let demoEvents = readStorage(demoKey, demo);
const entries = () => connectedMode ? calendarEvents : demoEvents;
const onDate = (event, date) => event.date <= date && event.endDate >= date;
function bounds() {
  const date = parse(selected);
  if (view === 'day') return [date,offset(date,1)];
  if (view === 'week') {
    const first = offset(date,-date.getDay());
    return [first,offset(first,7)];
  }
  const first = new Date(date.getFullYear(),date.getMonth(),1);
  return [offset(first,-first.getDay()),offset(offset(first,-first.getDay()),42)];
}
function render() {
  for (const button of document.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed',button.dataset.view === view);
  }
  const [first,last] = bounds();
  $('range').textContent = view === 'day' ? dateLabel.format(first) :
    view === 'month' ? monthLabel.format(parse(selected)) : dateLabel.formatRange(first,offset(last,-1));
  $('dates').replaceChildren();
  for (let date = first; view !== 'day' && date < last; date=offset(date,1)) {
    const day = key(date);
    const button = document.createElement('button');
    button.textContent = date.getDate();
    button.setAttribute('aria-label',dateLabel.format(date));
    button.setAttribute('aria-pressed',day === selected);
    if (view === 'week') {
      const weekday = document.createElement('small');
      weekday.textContent = dayLabel.format(date);
      button.prepend(weekday);
    }
    button.classList.toggle('marked',entries().some(e=>onDate(e,day)));
    button.onclick = () => select(day);
    $('dates').append(button);
  }
  $('selected').textContent = new Intl.DateTimeFormat('he-IL',{weekday:'long',day:'numeric',month:'long'}).format(parse(selected));
  $('events').replaceChildren();
  const events = entries().filter(e=>onDate(e,selected)).sort((a,b)=>a.start.localeCompare(b.start));
  if (!events.length) $('events').textContent = 'אין אירועים ביום הזה';
  for (const event of events) {
    const button = document.createElement('button');
    button.className = style(event);
    const title = document.createElement('strong');
    title.textContent = event.title;
    const time = document.createElement('small');
    time.textContent = event.allDay ? 'כל היום' : event.start+'–'+event.end;
    if (!event.allDay) time.dir = 'ltr';
    button.append(title,time);
    button.onclick = () => openEditor(event);
    $('events').append(button);
  }
}
function style(event) {
  return 'event '+(Object.hasOwn(colors,event.color) ? event.color : 'rose')+(event.glitter ? ' glitter':'');
}
function select(date) {
  const before = bounds().map(key).join();
  selected = date;
  render();
  if (before !== bounds().map(key).join()) refresh();
}
for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => {
  view = button.dataset.view;
  render();
  refresh();
};
$('today').onclick = () => select(key(new Date()));
function advance(step) {
  const date = parse(selected);
  select(key(view === 'month' ? new Date(date.getFullYear(),date.getMonth()+step,1) : offset(date,step*(view==='week'?7:1))));
}
$('next').onclick = () => advance(1);
$('prev').onclick = () => advance(-1);
function updatePreview() {
  const allDay = controls.allDay.checked;
  $('times').hidden = allDay;
  controls.start.disabled = controls.end.disabled = allDay;
  for (const input of document.querySelectorAll('.time-entry input')) input.disabled = allDay;
  $('swatch').className = style({color:controls.color.value,glitter:controls.glitter.value==='yes'});
}
function showTimeParts(field) {
  const value = controls[field].value || '';
  const [hour = '', minute = ''] = value.split(':');
  $(field + '-hour').value = hour;
  $(field + '-minute').value = minute;
}
for (const field of ['start', 'end']) {
  const hour = $(field + '-hour');
  const minute = $(field + '-minute');
  function syncTime() {
    hour.value = hour.value.replace(/[^0-9]/g, '').slice(0, 2);
    minute.value = minute.value.replace(/[^0-9]/g, '').slice(0, 2);
    const validHour = /^\d{2}$/.test(hour.value) && Number(hour.value) <= 23;
    const validMinute = /^\d{2}$/.test(minute.value) && Number(minute.value) <= 59;
    hour.setCustomValidity(hour.value && !validHour ? 'יש להזין שעה בין 00 ל־23' : '');
    minute.setCustomValidity(minute.value && !validMinute ? 'יש להזין דקות בין 00 ל־59' : '');
    controls[field].value = validHour && validMinute ? hour.value + ':' + minute.value : '';
  }
  hour.addEventListener('input', () => {
    syncTime();
    if (hour.value.length === 2 && Number(hour.value) <= 23) {
      minute.focus();
      minute.select();
    }
  });
  minute.addEventListener('input', syncTime);
  for (const input of [hour, minute]) input.addEventListener('focus', () => input.select());
}
function setDateTime(field, date) {
  controls[field].value = date.toTimeString().slice(0, 5);
  showTimeParts(field);
  for (const part of ['hour', 'minute']) $(field + '-' + part).setCustomValidity('');
  controls[field === 'start' ? 'date' : 'endDate'].value = key(date);
}
for (const button of document.querySelectorAll('[data-adjust]')) {
  button.addEventListener('click', () => {
    const field = button.dataset.adjust;
    const dateField = field === 'start' ? 'date' : 'endDate';
    if (!controls[dateField].value || !controls[field].value) return;
    const date = new Date(controls[dateField].value + 'T' + controls[field].value);
    date.setMinutes(date.getMinutes() + Number(button.dataset.minutes));
    setDateTime(field, date);
  });
}
for (const button of document.querySelectorAll('[data-duration]')) {
  button.addEventListener('click', () => {
    if (!controls.date.value || !controls.start.value) return;
    const end = new Date(controls.date.value + 'T' + controls.start.value);
    end.setMinutes(end.getMinutes() + Number(button.dataset.duration));
    setDateTime('end', end);
  });
}
form.addEventListener('input',updatePreview);
controls.date.addEventListener('change',()=>{
  if (controls.endDate.value < controls.date.value) controls.endDate.value = controls.date.value;
});
function openEditor(event) {
  active = event;
  form.reset();
  const defaults = {title:'',date:selected,endDate:selected,start:'09:00',end:'10:00',location:'',description:'',color:'rose'};
  for (const [name,value] of Object.entries(defaults)) controls[name].value = event?.[name] ?? value;
  for (const field of ['start', 'end']) {
    showTimeParts(field);
    for (const part of ['hour', 'minute']) $(field + '-' + part).setCustomValidity('');
  }
  controls.allDay.checked = Boolean(event?.allDay);
  if (controls.allDay.checked && !controls.start.value) {
    controls.start.value = '09:00';
    controls.end.value = '10:00';
    showTimeParts('start');
    showTimeParts('end');
  }
  controls.glitter.value = event?.glitter ? 'yes':'no';
  $('editor-title').textContent = event ? 'עריכת אירוע' : 'אירוע חדש';
  $('form-status').textContent = '';
  $('reconnect-editor').hidden = true;
  $('delete').hidden = !event || event.readOnly;
  form.querySelector('[type=submit]').hidden = Boolean(event?.readOnly);
  const link = $('google-link');
  link.hidden = !event?.htmlLink;
  if (event?.htmlLink) link.href = event.htmlLink;
  updatePreview();
  $('editor').showModal();
}
$('add').onclick = () => {
  if (connectedMode && (!token || Date.now() >= tokenExpiresAt)) {
    $('status').textContent = 'החיבור פג. לחצי על חידוש החיבור כדי להמשיך.';
    return;
  }
  openEditor();
};
$('close').onclick = () => $('editor').close();
let saving = false;
async function edit(operation) {
  if (saving) return;
  saving = true;
  $('form-status').textContent = '';
  try { await operation(); $('editor').close(); render(); }
  catch (error) { $('form-status').textContent = error.message; }
  finally { saving = false; }
}
$('editor').addEventListener('cancel',e=>{if(saving)e.preventDefault();});
$('close').addEventListener('click',e=>{if(saving)e.stopImmediatePropagation();},true);
form.onsubmit = (e) => {
  e.preventDefault();
  if (active?.readOnly) return;
  const fields = Object.fromEntries(new FormData(form));
  const event = {...fields, title:fields.title.trim(),allDay:controls.allDay.checked,glitter:fields.glitter==='yes',start:fields.start??'',end:fields.end??''};
  if (!event.title || event.endDate < event.date ||
    (!event.allDay && new Date(event.endDate+'T'+event.end) <= new Date(event.date+'T'+event.start))) {
    $('form-status').textContent = 'יש להזין שם וטווח תאריכים ושעות תקין';
    return;
  }
  edit(async ()=>{
    if (connectedMode) await saveGoogle(event);
    else {
      const saved = {...event,id:active?.id ?? crypto.randomUUID()};
      demoEvents = [...demoEvents.filter(e=>e.id!==saved.id),saved];
      localStorage.setItem(demoKey,JSON.stringify(demoEvents));
    }
    select(event.date);
    if (token) await refresh();
  });
};
$('delete').onclick = () => {
  if (saving || !active || active.readOnly || !confirm('למחוק את האירוע?')) return;
  edit(async ()=>{
    if (connectedMode) {
      await api(eventPath(active.id,active.calendarId),{method:'DELETE'});
      await refresh();
    } else {
      demoEvents = demoEvents.filter(e=>e.id!==active.id);
      localStorage.setItem(demoKey,JSON.stringify(demoEvents));
    }
  });
};

function eventPath(id, calendarId='primary') {
  return '/calendars/'+encodeURIComponent(calendarId)+'/events'+(id ? '/'+encodeURIComponent(id):'');
}
function expireSession() {
  token = null;
  tokenExpiresAt = 0;
  try { sessionStorage.setItem(sessionKey, JSON.stringify({connected: true})); } catch { /* Storage is optional. */ }
  $('connect').textContent = 'חידוש החיבור ל־Google';
  $('status').textContent = 'החיבור פג. לחצי על חידוש החיבור כדי להמשיך.';
  if ($('editor').open) $('reconnect-editor').hidden = false;
}
async function api(path, options={}) {
  if (!token || Date.now() >= tokenExpiresAt) {
    expireSession();
    throw new Error('החיבור פג. לחצי על חידוש החיבור ונסי שוב.');
  }
  const response = await fetch('https://www.googleapis.com/calendar/v3'+path,{
    ...options,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...options.headers}
  });
  if (response.status === 401) {
    expireSession();
    throw new Error('החיבור פג. לחצי על חידוש החיבור ונסי שוב.');
  }
  if (!response.ok) throw new Error('פעולת היומן נכשלה ('+response.status+').');
  return response.status===204 ? null : response.json();
}
async function pages(path, query) {
  const items = [];
  let pageToken;
  do {
    const params = new URLSearchParams(query);
    if (pageToken) params.set('pageToken',pageToken);
    const page = await api(path+'?'+params);
    items.push(...(page.items??[]));
    pageToken = page.nextPageToken;
  } while(pageToken);
  return items;
}
function convert(event, calendar) {
  const allDay = Boolean(event.start.date);
  const start = allDay ? null : new Date(event.start.dateTime);
  const end = allDay ? null : new Date(event.end.dateTime);
  const time = (d)=>d.toTimeString().slice(0,5);
  const decoration = appearance[calendar.id+'/'+event.id];
  return {
    id:event.id,calendarId:calendar.id,title:event.summary || 'אירוע ללא שם',htmlLink:event.htmlLink,
    date:allDay ? event.start.date : key(start),
    endDate:allDay ? key(offset(parse(event.end.date),-1)) : key(end),
    start:allDay ? '' : time(start),end:allDay ? '' : time(end),allDay,
    location:event.location,description:event.description,raw:event,
    color:decoration?.color ?? Object.keys(colors).find(c=>colors[c]===event.colorId) ?? 'rose',
    glitter:decoration?.glitter ?? false,
    readOnly:!['owner','writer'].includes(calendar.accessRole) || event.locked || (event.eventType && event.eventType!=='default')
  };
}
async function refresh() {
  if (!token) return;
  const version = ++loadVersion;
  const [first,last] = bounds();
  $('status').textContent = 'טוענת אירועים מ־Google Calendar…';
  try {
    const calendars = await pages('/users/me/calendarList',{});
    const results = await Promise.all(calendars.filter(c=>c.accessRole!=='freeBusyReader').map(async calendar=>{
      const events = await pages(eventPath(null,calendar.id),{
        timeMin:first.toISOString(),timeMax:last.toISOString(),singleEvents:'true'
      });
      return events.filter(e=>e.start && e.end && e.status!=='cancelled').map(e=>convert(e,calendar));
    }));
    if (version !== loadVersion) return;
    calendarEvents = results.flat();
    $('status').textContent = 'מחובר ל־Google Calendar';
    render();
  } catch(error) {
    if (version === loadVersion) $('status').textContent = error.message;
  }
}
async function saveGoogle(event) {
  const calendarId = active?.calendarId ?? 'primary';
  const makeTime = (date,time)=>({dateTime:new Date(date+'T'+time).toISOString()});
  const body = {summary:event.title,location:event.location,description:event.description};
  if (!active || active.color !== event.color) body.colorId = colors[event.color];
  if (!active || ['allDay','date','endDate','start','end'].some(field=>active[field]!==event[field])) {
    body.start = event.allDay ? {date:event.date} : makeTime(event.date,event.start);
    body.end = event.allDay ? {date:key(offset(parse(event.endDate),1))} : makeTime(event.endDate,event.end);
  }
  const saved = await api(eventPath(active?.id,calendarId),{
    method:active ? 'PATCH':'POST',
    headers:active?.raw?.etag ? {'If-Match':active.raw.etag}:{},
    body:JSON.stringify(body)
  });
  const storageCalendar = active?.calendarId ?? (await api('/users/me/calendarList/primary')).id;
  appearance[storageCalendar+'/'+saved.id] = {color:event.color,glitter:event.glitter};
  localStorage.setItem(appearanceKey,JSON.stringify(appearance));
}
let googleClient;
let googleReady;
function prepareGoogle() {
  if (googleReady) return googleReady;
  googleReady = (async () => {
    const {googleClientId} = await fetch('config.json').then(r => {
      if (!r.ok) throw new Error('לא ניתן לטעון את הגדרות החיבור.');
      return r.json();
    });
    if (!googleClientId) throw new Error('כדי להתחבר יש להגדיר מזהה OAuth של Google.');
    if (!window.google?.accounts?.oauth2) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.onload = resolve;
        script.onerror = () => reject(new Error('לא ניתן לטעון את ההתחברות ל־Google.'));
        document.head.append(script);
      });
    }
    googleClient = window.google.accounts.oauth2.initTokenClient({
      client_id: googleClientId,
      scope: 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly',
      callback: result => {
        if (!result.access_token) {
          $('status').textContent = 'ההתחברות לא הושלמה. אפשר לנסות שוב.';
          return;
        }
        token = result.access_token;
        tokenExpiresAt = Date.now() + Number(result.expires_in || 3600) * 1000;
        connectedMode = true;
        try { sessionStorage.setItem(sessionKey, JSON.stringify({connected: true, token, expiresAt: tokenExpiresAt})); } catch { /* Continue in memory. */ }
        $('connect').textContent = 'חידוש החיבור ל־Google';
        $('reconnect-editor').hidden = true;
        if ($('editor').open) $('form-status').textContent = 'החיבור חודש. אפשר להמשיך לשמור.';
        render();
        refresh();
      },
      error_callback: () => { $('status').textContent = 'חלון ההתחברות נסגר או נחסם. אפשר לנסות שוב.'; }
    });
  })().catch(error => { googleReady = null; throw error; });
  return googleReady;
}
prepareGoogle().catch(() => {});
$('connect').onclick = () => {
  if (googleClient) {
    googleClient.requestAccessToken({prompt: connectedMode ? '' : 'select_account'});
    return;
  }
  $('status').textContent = 'מכינה את החיבור ל־Google…';
  prepareGoogle().then(() => {
    $('status').textContent = 'החיבור מוכן. לחצי שוב על הכפתור כדי להתחבר.';
  }).catch(error => { $('status').textContent = error.message; });
};
$('reconnect-editor').onclick = () => $('connect').click();
if (connectedMode) {
  $('connect').textContent = 'חידוש החיבור ל־Google';
  if (token) refresh();
  else $('status').textContent = 'החיבור פג. לחצי על חידוש החיבור כדי להמשיך.';
}

render();

// Reuse the same fleck positions in every frame so individual grains twinkle.
function initializeGlitter() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 140;
  const context = canvas.getContext('2d');
  if (!context) return;
  const flecks = Array.from({length: 1500}, () => ({
    x: Math.random() * 140, y: Math.random() * 140,
    size: Math.random() < 0.8 ? 1 : 2,
    brightness: 0.25 + Math.random() * 0.75,
    phase: Math.random() * Math.PI,
    tint: Math.random() < 0.3 ? '255,229,196' : '255,255,250'
  }));
  const frames = Array.from({length: 10}, (_, frame) => {
    context.clearRect(0, 0, 140, 140);
    for (const fleck of flecks) {
      const alpha = fleck.brightness * Math.pow(Math.abs(Math.sin(fleck.phase + frame * Math.PI / 10)), 3);
      context.fillStyle = `rgba(${fleck.tint},${alpha})`;
      context.fillRect(fleck.x, fleck.y, fleck.size, fleck.size);
    }
    return canvas.toDataURL();
  });
  const root = document.documentElement;
  frames.forEach((frame, index) => root.style.setProperty('--glitter-' + index, `url("${frame}")`));
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let timer;
  function updateAnimation() {
    clearInterval(timer);
    if (reducedMotion.matches || document.hidden) return;
    timer = setInterval(() => {
      frame = (frame + 1) % frames.length;
      root.dataset.glitterFrame = String(frame);
    }, 70);
  }
  reducedMotion.addEventListener('change', updateAnimation);
  document.addEventListener('visibilitychange', updateAnimation);
  updateAnimation();
}
initializeGlitter();
