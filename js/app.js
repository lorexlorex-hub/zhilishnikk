/* Клиентская логика: роутер, роли, формы, бизнес-процесс «Обработка заявки жителя» */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ST = { new: 'Новая', accepted: 'Принята', work: 'В работе', done: 'Выполнена', closed: 'Закрыта', rejected: 'Отклонена', cancelled: 'Отменена' };
const PR = { high: 'Аварийный', normal: 'Обычный', low: 'Низкая' };
const code = id => 'ЖЗ-' + String(id).padStart(4, '0');
const ROLE = { resident: 'Житель', dispatcher: 'Диспетчер', worker: 'Мастер', admin: 'Администратор' };
/* Матрица переходов состояний: из какого статуса, кто, в какой */
const FLOW = {
  new: [{ to: 'accepted', role: ['dispatcher', 'admin'], label: 'Принять и назначить', need: 'worker' }, { to: 'rejected', role: ['dispatcher', 'admin'], label: 'Отклонить', need: 'reason' }, { to: 'cancelled', role: ['resident'], label: 'Отменить заявку', need: 'reason', own: true }],
  accepted: [{ to: 'work', role: ['worker'], label: 'Приступить к работе', assigned: true }, { to: 'accepted', role: ['dispatcher', 'admin'], label: 'Переназначить исполнителя', need: 'worker' }],
  work: [{ to: 'done', role: ['worker'], label: 'Работы выполнены', need: 'reason', assigned: true }],
  done: [{ to: 'closed', role: ['resident'], label: 'Подтвердить выполнение', need: 'rating', own: true }, { to: 'work', role: ['resident'], label: 'Вернуть на доработку', need: 'reason', own: true }],
};
const NAV = [['#/', 'Обзор', ['resident', 'dispatcher', 'worker', 'admin']], ['#/requests', 'Заявки', ['resident', 'dispatcher', 'worker', 'admin']], ['#/new', 'Новая заявка', ['resident']], ['#/reports', 'Отчёты', ['dispatcher', 'admin']], ['#/houses', 'Дома', ['dispatcher', 'admin']], ['#/categories', 'Категории', ['admin']], ['#/users', 'Пользователи', ['admin']], ['#/help', 'Справка', ['resident', 'dispatcher', 'worker', 'admin']]];


/* ---------- Анимированные дома со светящимися окнами ---------- */
const rnd = (a, b) => a + Math.random() * (b - a);
function buildings(specs, order0) {
  const total = specs.reduce((s, b) => s + b.c * b.r, 0); let k = 0, h = '';
  specs.forEach((b, bi) => {
    const fx = Math.random() > .7 ? ' roof' : '';
    let w = '';
    for (let n = 0; n < b.c * b.r; n++, k++) {
      // случайное окно: свой период и фаза, поэтому свет зажигается и гаснет хаотично
      w += `<i class="w${Math.random() > .25 ? '' : ' off'}" style="--dl:-${rnd(0, 30).toFixed(1)}s;--ld:${rnd(5, 12).toFixed(1)}s"></i>`;
    }
    h += `<div class="bld${fx}" style="grid-template-columns:repeat(${b.c},auto);animation-delay:${(bi * .12).toFixed(2)}s">${w}</div>`;
  });
  return h;
}
const specs = (n, minC, maxC, minR, maxR) => Array.from({ length: n }, () => ({ c: Math.round(rnd(minC, maxC)), r: Math.round(rnd(minR, maxR)) }));
function buildCity() {
  let s = '';
  for (let i = 0; i < 80; i++) s += `<i class="star" style="left:${rnd(0, 100).toFixed(1)}%;top:${rnd(0, 52).toFixed(1)}%;--d:${rnd(4, 9).toFixed(1)}s;--dl:-${rnd(0, 9).toFixed(1)}s"></i>`;
  s += '<div class="moon"></div>';
  s += `<div class="row far">${buildings(specs(15, 2, 4, 5, 13), 0)}</div><div class="row">${buildings(specs(11, 3, 5, 4, 9), .35)}</div>`;
  $('#city').innerHTML = s;
}

let me = null, sortKey = 'created', sortDir = -1;
try { me = DB.get('users', sessionStorage.getItem('zhil_uid')); } catch (e) { me = null; }

function toast(msg, bad) { const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg; $('#toasts').append(t); setTimeout(() => t.remove(), 5100); }
const fmt = iso => new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const addr = h => h ? `${h.street}, д. ${h.num}` : '—';
const can = (...r) => me && r.includes(me.role);
const stat = s => `<span class="st ${s}">${ST[s]}</span>`;

function modal(html, onReady) { $('#modalBox').innerHTML = html; $('#modal').classList.remove('out'); $('#modal').hidden = false; onReady && onReady(); }
function closeModal() { const m = $('#modal'); m.classList.add('out'); setTimeout(() => { m.hidden = true; m.classList.remove('out'); }, 350); }
$('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') closeModal(); });

/* ---------- Валидация ---------- */
function check(form, rules) {
  let ok = true;
  Object.entries(rules).forEach(([n, fn]) => {
    const el = form.elements[n]; const msg = fn(el.value.trim());
    const e = el.parentElement.querySelector('.err') || el.closest('div').querySelector('.err');
    if (e) e.textContent = msg || ''; el.classList.toggle('invalid', !!msg); if (msg) ok = false;
  });
  return ok;
}
const need = (min, max, name) => v => !v ? `Заполните поле «${name}»` : v.length < min ? `Минимум ${min} симв.` : v.length > max ? `Максимум ${max} симв.` : '';
const fld = (n, label, type = 'text', val = '', extra = '') => `<div><label>${label}</label><input name="${n}" type="${type}" value="${esc(val)}" ${extra}><div class="err"></div></div>`;
const sel = (n, label, opts, val) => `<div><label>${label}</label><select name="${n}">${opts.map(([v, t]) => `<option value="${v}" ${String(v) === String(val) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><div class="err"></div></div>`;

/* ---------- Бизнес-логика ---------- */
function log(requestId, status, comment) { DB.insert('history', { requestId, userId: me.id, status, comment, at: new Date().toISOString() }); }
function transition(req, step, payload) {
  if (!(FLOW[req.status] || []).includes(step)) throw new Error('Недопустимый переход состояния');
  if (!step.role.includes(me.role)) throw new Error('Недостаточно прав для действия');
  const p = { status: step.to, updated: new Date().toISOString() };
  let text = { accepted: 'Заявка принята диспетчером', work: 'Исполнитель приступил к работам', done: 'Работы выполнены', closed: 'Житель подтвердил выполнение', rejected: 'Заявка отклонена', cancelled: 'Заявка отменена жителем' }[step.to];
  if (step.need === 'worker') { if (!payload.worker) throw new Error('Выберите исполнителя'); p.workerId = +payload.worker; text += ' · исполнитель: ' + DB.get('users', payload.worker).name; }
  if (step.need === 'reason') { if (!payload.reason || payload.reason.length < 5) throw new Error('Укажите комментарий (не менее 5 символов)'); text += ': ' + payload.reason; }
  if (step.need === 'rating') { if (!(payload.rating >= 1)) throw new Error('Поставьте оценку от 1 до 5'); p.rating = +payload.rating; text += ` · оценка ${payload.rating}/5`; }
  if (step.to === 'work' && req.status === 'done') text = 'Возвращено на доработку: ' + payload.reason;
  DB.update('requests', req.id, p); log(req.id, step.to, text);
}
const overdue = r => { if (['done', 'closed', 'rejected', 'cancelled'].includes(r.status)) return false; const c = DB.get('categories', r.categoryId); return (Date.now() - new Date(r.created)) / 36e5 > (c ? c.sla : 48); };
function visibleRequests() {
  const all = DB.all('requests');
  if (!me) return [];
  if (me.role === 'resident') return all.filter(r => r.userId === me.id);
  if (me.role === 'worker') return all.filter(r => r.workerId === me.id);
  return all;
}

/* ---------- Страницы ---------- */
const pages = {
  home() {
    if (!me) return redirect('#/login');
    const reqs = visibleRequests(), n = (...s) => reqs.filter(r => s.includes(r.status)).length;
    const ev = DB.all('history').filter(h => reqs.some(r => r.id === h.requestId)).sort((x, y) => x.at < y.at ? 1 : -1).slice(0, 6);
    setTimeout(() => { const s = $('#fh'); if (!s) return; s.onchange = () => { const f = $('#fac'); f.classList.add('sw'); setTimeout(() => { drawFacade(+s.value); f.classList.remove('sw'); }, 300); }; drawFacade(+s.value);
      $('#fac').onclick = e => { const t = e.target.closest('[data-r]'); if (t) location.hash = '#/request/' + t.dataset.r; }; });
    return `<div class="sec"><h2>${me.role === 'resident' ? 'Мои обращения' : me.role === 'worker' ? 'Мои задания' : 'Обзор района'}</h2>${can('resident') ? '<a class="btn sun" href="#/new">＋ Новая заявка</a>' : ''}</div>
    <div class="grid g4"><div class="stat"><b>${reqs.length}</b><span>всего заявок</span></div><div class="stat o"><b>${n('new', 'accepted', 'work')}</b><span>в обработке</span></div><div class="stat g"><b>${n('done', 'closed')}</b><span>выполнено</span></div><div class="stat r"><b>${reqs.filter(overdue).length}</b><span>просрочено по регламенту</span></div></div>
    <div class="grid g2" style="margin-top:22px"><div class="card"><div class="facwrap"><h3>Фасад дома — заявки по квартирам</h3><select id="fh">${DB.all('houses').map(h => `<option value="${h.id}" ${h.id === me.house ? 'selected' : ''}>${esc(addr(h))}</option>`).join('')}</select></div><div class="fac" id="fac"></div>
      <div class="legend"><span><i style="background:#ffb02e"></i>новая</span><span><i style="background:#5bc8f5"></i>принята</span><span><i style="background:#a78bfa"></i>в работе</span><span><i style="background:#34c38f"></i>выполнена</span><span><i style="background:#ef6461"></i>отклонена</span><span><i style="background:#4f86ee"></i>нет заявок</span></div></div>
    <div class="card"><h3>Последние события</h3><div class="evs">${ev.length ? ev.map((h, i) => `<a class="ev" href="#/request/${h.requestId}" style="--i:${i}">${stat(h.status)}<b>${code(h.requestId)}</b><small>${esc(h.comment)} · ${fmt(h.at)}</small></a>`).join('') : '<div class="empty">Событий пока нет</div>'}</div>
    <h3 class="sub">Объявления</h3>${DB.all('notes').map(x => `<div class="note"><b>${esc(x.title)}</b><span>${esc(x.text)}</span></div>`).join('')}</div></div>`;
  },
  login() {
    setTimeout(() => {
      const f = $('#lf'); f.onsubmit = e => {
        e.preventDefault(); const u = DB.find('users', x => x.login === f.login.value.trim() && x.pass === f.pass.value)[0];
        if (!u) { $('#lerr').textContent = 'Неверный логин или пароль'; toast('Ошибка входа', true); return; }
        me = u; sessionStorage.setItem('zhil_uid', u.id); toast('Здравствуйте, ' + (u.name.split(' ')[1] || u.name) + '!'); chrome(); location.hash = '#/';
      };
      document.querySelectorAll('.demo a').forEach(c => c.onclick = e => { e.preventDefault(); f.login.value = c.dataset.l; f.pass.value = c.dataset.p; f.requestSubmit(); });
    });
    return `<div class="card login"><div class="lbrand"><span class="logo"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.5 10.5V19h11v-8.5" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M10.5 19v-4.5h3V19" fill="#fff"/></svg></span><b>Жилищник</b></div><p class="lead">ГБУ «Жилищник района Западное Дегунино» — единое окно обращений жителей и сотрудников</p><form id="lf" novalidate><input name="login" placeholder="Логин" autocomplete="username"><input name="pass" type="password" placeholder="Пароль" autocomplete="current-password"><div class="err" id="lerr"></div><button class="btn sun">Войти</button></form><div class="demo">Демо: <a href="#" data-l="resident" data-p="resident">житель</a><a href="#" data-l="master" data-p="master">мастер</a><a href="#" data-l="dispatcher" data-p="disp">диспетчер</a><a href="#" data-l="admin" data-p="admin">админ</a></div></div>`;
  },
  requests() {
    if (!me) return redirect('#/login');
    setTimeout(() => {
      const draw = () => {
        const s = $('#q').value.toLowerCase(), fs = $('#fs').value, fc = $('#fc').value, fh = $('#fh').value;
        let list = visibleRequests().filter(r => (!fs || r.status === fs) && (!fc || r.categoryId === +fc) && (!fh || r.houseId === +fh) && (!s || (code(r.id) + r.title + r.desc + addr(DB.get('houses', r.houseId))).toLowerCase().includes(s)));
        const val = r => ({ id: r.id, category: DB.get('categories', r.categoryId).name, status: r.status, created: r.created, priority: { high: 3, normal: 2, low: 1 }[r.priority], house: addr(DB.get('houses', r.houseId)) }[sortKey]);
        list.sort((x, y) => (val(x) > val(y) ? 1 : -1) * sortDir);
        $('#tb').innerHTML = list.length ? list.map((r, ix) => { const c = DB.get('categories', r.categoryId); return `<tr class="row" style="--i:${Math.min(ix, 14)}"><td><a class="code" href="#/request/${r.id}">${code(r.id)}</a></td><td>${fmt(r.created)}</td><td>${esc(addr(DB.get('houses', r.houseId)))}, кв. ${esc(r.flat)}</td><td><b>${c.icon} ${esc(c.name)}</b><br><small style="color:var(--mute)">${esc(r.title)}</small></td><td><span class="pr ${r.priority}"><i></i>${PR[r.priority]}</span></td><td>${stat(r.status)}${overdue(r) ? ' <span class="st ov">просрочено</span>' : ''}</td></tr>`; }).join('') : `<tr><td colspan="6"><div class="empty">Заявок по заданным условиям не найдено</div></td></tr>`;
        $('#cnt').textContent = 'Найдено: ' + list.length;
      };
      ['q', 'fs', 'fc', 'fh'].forEach(i => $('#' + i).oninput = draw);
      document.querySelectorAll('th.s').forEach(th => th.onclick = () => { sortDir = sortKey === th.dataset.k ? -sortDir : 1; sortKey = th.dataset.k; draw(); });
      $('#rs').onclick = () => { ['q', 'fs', 'fc', 'fh'].forEach(i => $('#' + i).value = ''); draw(); };
      draw();
    });
    return `<div class="sec"><h2>${me.role === 'resident' ? 'Мои заявки' : me.role === 'worker' ? 'Назначенные мне заявки' : 'Заявки'}</h2>${can('resident') ? '<a class="btn sun" href="#/new">＋ Новая заявка</a>' : ''}</div>
    <div class="bar"><input id="q" type="search" placeholder="Поиск: номер, текст, адрес"><select id="fs"><option value="">Все статусы</option>${Object.entries(ST).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><select id="fc"><option value="">Все категории</option>${DB.all('categories').map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select><select id="fh"><option value="">Все дома</option>${DB.all('houses').map(h => `<option value="${h.id}">${esc(addr(h))}</option>`).join('')}</select><button class="btn ghost sm" id="rs">Сбросить</button><span id="cnt" style="color:var(--mute);font-size:.85rem"></span></div>
    <div class="tw"><table><thead><tr><th class="s" data-k="id">№ ↕</th><th class="s" data-k="created">Создана</th><th class="s" data-k="house">Адрес</th><th class="s" data-k="category">Категория</th><th class="s" data-k="priority">Срочность</th><th class="s" data-k="status">Статус</th></tr></thead><tbody id="tb"></tbody></table></div>`;
  },
  new() {
    if (!can('resident')) return redirect(me ? '#/requests' : '#/login');
    const pre = new URLSearchParams(location.hash.split('?')[1] || '').get('cat') || '';
    setTimeout(() => {
      const f = $('#nf'); f.onsubmit = e => {
        e.preventDefault();
        if (!check(f, { title: need(5, 80, 'Тема'), desc: need(15, 500, 'Описание'), flat: v => /^\d{1,4}[а-яa-z]?$/i.test(v) ? '' : 'Номер квартиры: цифры, например 45 или 45а', phone: v => /^\+?[\d\s()-]{10,18}$/.test(v) ? '' : 'Введите телефон, например +7 903 123-45-67' })) return toast('Исправьте ошибки в форме', true);
        const r = DB.insert('requests', { userId: me.id, houseId: +f.house.value, categoryId: +f.cat.value, title: f.title.value.trim(), desc: f.desc.value.trim(), priority: f.priority.value, status: 'new', workerId: null, flat: f.flat.value.trim(), created: new Date().toISOString(), updated: new Date().toISOString(), rating: null });
        DB.update('users', me.id, { phone: f.phone.value.trim(), house: r.houseId }); me = DB.get('users', me.id);
        log(r.id, 'new', 'Заявка создана жителем'); toast('Заявка ' + code(r.id) + ' отправлена'); location.hash = '#/request/' + r.id;
      };
    });
    return `<div class="card" style="max-width:760px;margin:auto"><h2>Новая заявка</h2><form id="nf" novalidate><div class="grid g2">${sel('house', 'Дом', DB.all('houses').map(h => [h.id, addr(h)]), me.house)}${sel('cat', 'Категория', DB.all('categories').map(c => [c.id, c.icon + ' ' + c.name]), pre)}${fld('flat', 'Квартира / место')}${fld('phone', 'Телефон для связи', 'tel', me.phone)}</div>${fld('title', 'Тема обращения', 'text', '', 'maxlength="90"')}<div><label>Описание проблемы</label><textarea name="desc" rows="5" maxlength="520"></textarea><div class="err"></div></div>${sel('priority', 'Срочность', [['normal', 'Обычная'], ['high', 'Высокая (аварийная)'], ['low', 'Низкая']], 'normal')}<p><button class="btn sun">Отправить заявку</button> <a class="btn ghost" href="#/requests">Отмена</a></p></form></div>`;
  },
  request(id) {
    if (!me) return redirect('#/login');
    const r = DB.get('requests', id); if (!r) return `<div class="card empty">Заявка не найдена. <a href="#/requests">К списку</a></div>`;
    if ((me.role === 'resident' && r.userId !== me.id) || (me.role === 'worker' && r.workerId !== me.id)) return `<div class="card empty">🔒 У вас нет доступа к этой заявке. <a href="#/requests">К списку</a></div>`;
    const h = DB.get('houses', r.houseId), c = DB.get('categories', r.categoryId), u = DB.get('users', r.userId), w = DB.get('users', r.workerId);
    const steps = (FLOW[r.status] || []).filter(s => s.role.includes(me.role) && (!s.own || r.userId === me.id) && (!s.assigned || r.workerId === me.id));
    setTimeout(() => document.querySelectorAll('[data-step]').forEach(b => b.onclick = () => stepDialog(r, steps[+b.dataset.step])));
    const hist = DB.find('history', x => x.requestId === r.id).sort((a, b) => a.at > b.at ? 1 : -1);
    return `<p><a href="#/requests">← К списку заявок</a></p><div class="grid" style="grid-template-columns:1.3fr 1fr;gap:20px"><div class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2>${code(r.id)} · ${esc(r.title)}</h2>${stat(r.status)}</div><p style="font-size:1.05rem">${esc(r.desc)}</p><dl class="kv"><dt>Категория</dt><dd>${c.icon} ${esc(c.name)}</dd><dt>Адрес</dt><dd>${esc(addr(h))}, кв./место: ${esc(r.flat)}</dd><dt>Приоритет</dt><dd><span class="pr ${r.priority}"><i></i>${PR[r.priority]}</span></dd><dt>Заявитель</dt><dd>${esc(u?.name)} · ${esc(u?.phone)}</dd><dt>Исполнитель</dt><dd>${w ? esc(w.name) + ' (' + esc(w.spec) + ')' : 'не назначен'}</dd><dt>Создана</dt><dd>${fmt(r.created)}${overdue(r) ? ' <span class="st ov">срок реагирования превышен</span>' : ''}</dd>${r.rating ? `<dt>Оценка</dt><dd>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</dd>` : ''}</dl><p style="margin-top:22px;display:flex;gap:10px;flex-wrap:wrap">${steps.map((s, i) => `<button class="btn ${s.to === 'rejected' || s.to === 'cancelled' ? 'red' : ''}" data-step="${i}">${s.label}</button>`).join('') || '<span style="color:var(--mute)">Для вашей роли в текущем статусе нет доступных действий</span>'}${can('admin') ? '<button class="btn ghost" id="del">Удалить</button>' : ''}</p></div><div class="card"><h3>История заявки</h3><ul class="tl">${hist.map(x => `<li>${stat(x.status)} <small>${fmt(x.at)}</small><br>${esc(x.comment)}<br><small>${esc(DB.get('users', x.userId)?.name || '')}</small></li>`).join('')}</ul></div></div>${(setTimeout(() => { const d = $('#del'); if (d) d.onclick = () => { if (confirm('Удалить заявку вместе с историей?')) { DB.remove('requests', r.id); toast('Заявка удалена'); location.hash = '#/requests'; } }; }), '')}`;
  },
  reports() {
    if (!can('dispatcher', 'admin')) return redirect(me ? '#/requests' : '#/login');
    const rq = DB.all('requests'), cnt = (arr, fn) => arr.reduce((m, x) => (m[fn(x)] = (m[fn(x)] || 0) + 1, m), {});
    const byS = cnt(rq, r => r.status), byC = cnt(rq, r => DB.get('categories', r.categoryId).name), byH = cnt(rq, r => addr(DB.get('houses', r.houseId)));
    const rated = rq.filter(r => r.rating), avg = rated.length ? (rated.reduce((s, r) => s + r.rating, 0) / rated.length).toFixed(1) : '—';
    const fin = rq.filter(r => ['done', 'closed'].includes(r.status)), hrs = fin.length ? (fin.reduce((s, r) => s + (new Date(r.updated) - new Date(r.created)) / 36e5, 0) / fin.length).toFixed(1) : '0';
    const pct = rq.length ? Math.round(fin.length / rq.length * 100) : 0;
    const bars = (o, mx) => `<div class="bars">${Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<div class="b"><span>${esc(ST[k] || k)}</span><div class="t"><i style="width:${v / mx * 100}%"></i></div><b>${v}</b></div>`).join('')}</div>`;
    const wl = DB.find('users', u => u.role === 'worker').map(u => { const mine = rq.filter(r => r.workerId === u.id); return `<tr><td>${esc(u.name)}</td><td>${esc(u.spec)}</td><td>${mine.length}</td><td>${mine.filter(r => ['accepted', 'work'].includes(r.status)).length}</td><td>${mine.filter(r => ['done', 'closed'].includes(r.status)).length}</td></tr>`; }).join('');
    setTimeout(() => { $('#csv').onclick = exportCsv; $('#prn').onclick = () => print(); });
    return `<div class="sec"><h2>Отчёт и сводные формы</h2><span style="display:flex;gap:10px"><button class="btn ghost sm" id="csv">Скачать CSV</button><button class="btn sm" id="prn">Печать</button></span></div>
    <div class="grid g4"><div class="stat"><b>${rq.length}</b><span>заявок всего</span></div><div class="stat g"><b>${pct}%</b><span>доля выполненных</span></div><div class="stat o"><b>${hrs} ч</b><span>среднее время выполнения</span></div><div class="stat r"><b>${rq.filter(overdue).length}</b><span>просрочено по регламенту</span></div></div>
    <div class="grid g2w" style="margin-top:22px"><div class="card"><h3>По статусам</h3>${bars(byS, Math.max(1, ...Object.values(byS)))}</div><div class="card"><h3>По домам</h3>${bars(byH, Math.max(1, ...Object.values(byH)))}</div><div class="card"><h3>Нагрузка мастеров</h3><div class="tw"><table><thead><tr><th>Мастер</th><th>Профиль</th><th>Всего</th><th>В работе</th><th>Готово</th></tr></thead><tbody>${wl}</tbody></table></div><small style="color:var(--mute)">Средняя оценка жителей: <b>${avg}</b></small></div><div class="card"><h3>По категориям</h3>${bars(byC, Math.max(1, ...Object.values(byC)))}</div></div>`;
  },
  help() {
    return `<div class="card" style="max-width:860px;margin:auto"><h2>Как устроен процесс</h2><ol><li><b>Житель</b> подаёт заявку: дом, категория, описание.</li><li><b>Диспетчер</b> принимает заявку и назначает исполнителя либо отклоняет с причиной.</li><li><b>Исполнитель</b> берёт заявку в работу и отмечает выполнение.</li><li><b>Житель</b> подтверждает результат и ставит оценку или возвращает на доработку.</li></ol><p>Все данные хранятся в localStorage вашего браузера, сервер не используется. Кнопка «Сбросить данные» внизу страницы возвращает тестовые данные.</p><h3>Демо-доступ</h3><p>resident / resident · dispatcher / disp · master / master · admin / admin</p></div>`;
  }
};
/* ---------- Справочники (CRUD) ---------- */
const CRUD = {
  houses: { title: 'Дома района', roles: ['dispatcher', 'admin'], cols: [['street', 'Улица'], ['num', 'Дом'], ['porches', 'Подъездов'], ['floors', 'Этажей'], ['year', 'Год'], ['_req', 'Заявок']], form: h => fld('street', 'Улица', 'text', h.street) + fld('num', 'Номер дома', 'text', h.num) + fld('porches', 'Подъездов', 'number', h.porches ?? 1, 'min=1 max=20') + fld('floors', 'Этажей', 'number', h.floors ?? 5, 'min=1 max=40') + fld('year', 'Год постройки', 'number', h.year ?? 1980, 'min=1900 max=2026'), rules: { street: need(3, 60, 'Улица'), num: need(1, 12, 'Дом'), porches: v => v >= 1 && v <= 20 ? '' : '1–20', floors: v => v >= 1 && v <= 40 ? '' : '1–40', year: v => v >= 1900 && v <= 2026 ? '' : '1900–2026' }, num: ['porches', 'floors', 'year'] },
  categories: { title: 'Категории заявок', roles: ['admin'], cols: [['icon', ''], ['name', 'Название'], ['sla', 'Срок, ч'], ['spec', 'Профиль исполнителя']], form: c => fld('icon', 'Значок (эмодзи)', 'text', c.icon || '🔧') + fld('name', 'Название', 'text', c.name) + fld('sla', 'Срок реагирования, ч', 'number', c.sla ?? 24, 'min=1 max=720') + fld('spec', 'Профиль исполнителя', 'text', c.spec), rules: { icon: need(1, 4, 'Значок'), name: need(3, 60, 'Название'), sla: v => v >= 1 && v <= 720 ? '' : '1–720', spec: need(3, 40, 'Профиль') }, num: ['sla'] },
  users: { title: 'Пользователи', roles: ['admin'], cols: [['name', 'ФИО'], ['login', 'Логин'], ['role', 'Роль'], ['phone', 'Телефон']], form: u => fld('name', 'ФИО', 'text', u.name) + fld('login', 'Логин', 'text', u.login) + fld('pass', 'Пароль', 'text', u.pass) + sel('role', 'Роль', Object.entries(ROLE), u.role || 'resident') + fld('phone', 'Телефон', 'tel', u.phone) + fld('spec', 'Профиль (для исполнителя)', 'text', u.spec), rules: { name: need(5, 80, 'ФИО'), login: v => /^[a-z0-9_]{3,20}$/i.test(v) ? '' : 'Латиница/цифры, 3–20 симв.', pass: need(4, 30, 'Пароль'), phone: v => /^\+?[\d\s()-]{10,18}$/.test(v) ? '' : 'Некорректный телефон' }, num: [] }
};
function crudPage(t) {
  const c = CRUD[t]; if (!can(...c.roles)) return redirect(me ? '#/requests' : '#/login');
  setTimeout(() => { $('#add').onclick = () => crudForm(t, {}); document.querySelectorAll('[data-e]').forEach(b => b.onclick = () => crudForm(t, DB.get(t, b.dataset.e))); document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { if (!confirm('Удалить запись?')) return; try { DB.remove(t, b.dataset.d); toast('Запись удалена'); route(); } catch (e) { toast(e.message, true); } }); });
  return `<div class="sec"><h2>${c.title}</h2><button class="btn sun" id="add">＋ Добавить</button></div><div class="tw"><table><thead><tr>${c.cols.map(x => `<th>${x[1]}</th>`).join('')}<th></th></tr></thead><tbody>${DB.all(t).map(r => `<tr class="row">${c.cols.map(([k]) => `<td>${esc(k === '_req' ? DB.find('requests', q => q.houseId === r.id).length : k === 'role' ? ROLE[r[k]] : r[k])}</td>`).join('')}<td style="text-align:right;white-space:nowrap"><button class="btn sm" data-e="${r.id}">Изменить</button> <button class="btn red sm" data-d="${r.id}">Удалить</button></td></tr>`).join('')}</tbody></table></div>`;
}
function crudForm(t, rec) {
  const c = CRUD[t];
  modal(`<h3>${rec.id ? 'Редактирование' : 'Новая запись'}</h3><form id="cf" novalidate>${c.form(rec)}<p><button class="btn sun">Сохранить</button> <button type="button" class="btn ghost" onclick="closeModal()">Отмена</button></p></form>`, () => {
    const f = $('#cf'); f.onsubmit = e => {
      e.preventDefault(); if (!check(f, c.rules)) return toast('Исправьте ошибки', true);
      const o = {}; [...f.elements].forEach(el => { if (el.name) o[el.name] = c.num.includes(el.name) ? +el.value : el.value.trim(); });
      if (t === 'users' && DB.find('users', u => u.login === o.login && u.id !== rec.id).length) { f.login.classList.add('invalid'); return toast('Логин уже занят', true); }
      if (rec.id) DB.update(t, rec.id, o); else { if (t === 'users') o.house = null; DB.insert(t, o); }
      toast('Сохранено'); closeModal(); route();
    };
  });
}
function stepDialog(r, s) {
  const workers = DB.find('users', u => u.role === 'worker'), cat = DB.get('categories', r.categoryId);
  workers.sort((a, b) => (b.spec === cat.spec) - (a.spec === cat.spec));
  modal(`<h3>${s.label}</h3><form id="sf" novalidate>${s.need === 'worker' ? sel('worker', 'Исполнитель', workers.map(w => [w.id, w.name + ' — ' + w.spec]), r.workerId) : ''}${s.need === 'reason' ? `<div><label>Комментарий</label><textarea name="reason" rows="3"></textarea><div class="err"></div></div>` : ''}${s.need === 'rating' ? `<label>Оценка работы</label><div class="stars" id="stars">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-v="${i}">★</button>`).join('')}</div><div class="err"></div>` : ''}<p><button class="btn sun">Подтвердить</button> <button type="button" class="btn ghost" onclick="closeModal()">Отмена</button></p></form>`, () => {
    let rating = 0; document.querySelectorAll('#stars button').forEach(b => b.onclick = () => { rating = +b.dataset.v; document.querySelectorAll('#stars button').forEach(x => x.classList.toggle('on', +x.dataset.v <= rating)); });
    $('#sf').onsubmit = e => { e.preventDefault(); const f = e.target; try { transition(DB.get('requests', r.id), s, { worker: f.worker?.value, reason: f.reason?.value.trim(), rating }); toast('Статус изменён: ' + ST[s.to]); closeModal(); route(); } catch (er) { toast(er.message, true); const x = f.querySelector('.err'); if (x) x.textContent = er.message; } };
  });
}
function exportCsv() {
  const rows = [['№', 'Тема', 'Категория', 'Адрес', 'Статус', 'Приоритет', 'Создана', 'Исполнитель']].concat(DB.all('requests').map(r => [r.id, r.title, DB.get('categories', r.categoryId).name, addr(DB.get('houses', r.houseId)), ST[r.status], PR[r.priority], fmt(r.created), DB.get('users', r.workerId)?.name || '']));
  const csv = '\ufeff' + rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'zayavki.csv'; a.click(); toast('Файл zayavki.csv сформирован');
}
function drawFacade(hid) {
  const h = DB.get('houses', hid), box = $('#fac'); if (!h || !box) return;
  const cols = h.porches * 4, flats = {};
  visibleRequests().filter(r => r.houseId === hid).forEach(r => { flats[parseInt(r.flat, 10)] = r; });
  let out = '';
  for (let f = h.floors; f >= 1; f--) for (let c = 0; c < cols; c++) {
    const num = (f - 1) * cols + c + 1, r = flats[num];
    out += `<i class="fw${r ? ' hv s-' + r.status : ''}" ${r ? `data-r="${r.id}"` : ''} title="кв. ${num}${r ? ' — ' + code(r.id) + ': ' + ST[r.status] : ''}" style="--dl:-${(Math.random() * 5).toFixed(1)}s;--k:${out.length ? (out.match(/<i /g) || []).length : 0}"></i>`;
  }
  box.style.gridTemplateColumns = `repeat(${cols},1fr)`; box.innerHTML = out;
}
/* ---------- Роутер и оформление ---------- */
function redirect(h) { setTimeout(() => location.hash = h); return ''; }
function chrome() {
  $('#nav').innerHTML = me ? NAV.filter(n => n[2].includes(me.role)).map(n => `<a href="${n[0]}" data-h="${n[0]}">${n[1]}</a>`).join('') : '';
  $('#who').innerHTML = me ? `<b>${esc(me.name)}</b><span>${ROLE[me.role]}</span><button class="btn sun sm" id="out">Выйти</button>` : '';
  document.body.classList.toggle('auth', !me);
  if (me) $('#out').onclick = () => { me = null; sessionStorage.removeItem('zhil_uid'); toast('Вы вышли из системы'); chrome(); if (location.hash === '#/login') route(); else location.hash = '#/login'; };
}
function route() {
  let [p, ...rest] = (location.hash.slice(2).split('?')[0] || '').split('/');
  if (!me && p !== 'login') { history.replaceState(null, '', '#/login'); p = 'login'; rest = []; }
  if (me && p === 'login') { history.replaceState(null, '', '#/'); p = ''; }
  let html;
  try {
    if (['houses', 'categories', 'users'].includes(p)) html = crudPage(p);
    else html = (pages[p || 'home'] || pages.home).call(pages, rest[0]);
  } catch (e) { html = `<div class="card empty">⚠ Произошла ошибка: ${esc(e.message)}</div>`; console.error(e); }
  $('#view').innerHTML = html; window.scrollTo(0, 0);
  document.body.classList.toggle('auth', !me); countUp();
  const vv = $('#view'); vv.style.animation = 'none'; void vv.offsetWidth; vv.style.animation = ''; setTimeout(reveal, 60);
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.h === '#/' + (p || '')));
  $('#nav').classList.remove('open');
}
let leaveT = null, firstRoute = true;
window.addEventListener('hashchange', () => {
  const v = $('#view'); clearTimeout(leaveT);
  if (firstRoute || !v.innerHTML) { firstRoute = false; route(); return; }
  v.classList.add('leave'); leaveT = setTimeout(() => { route(); v.classList.remove('leave'); }, 330);
});
let io = null;
function reveal() {
  if (io) io.disconnect();
  io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); setTimeout(() => e.target.classList.remove('rv', 'in'), 1100); } }), { threshold: .08 });
  document.querySelectorAll('#view .card, #view .stat, #view .tw, #view .bars').forEach(el => { if (el.getBoundingClientRect().top > innerHeight * .92) { el.classList.add('rv'); io.observe(el); } });
}
$('#burger').onclick = () => $('#nav').classList.toggle('open');
$('#reset').onclick = e => { e.preventDefault(); if (confirm('Вернуть начальные тестовые данные? Все изменения будут потеряны.')) { DB.reset(); me = null; sessionStorage.clear(); chrome(); location.hash = '#/login'; route(); toast('Данные восстановлены'); } };
function countUp() {
  document.querySelectorAll('.stat b').forEach(b => {
    const m = b.textContent.match(/^(\d+(?:\.\d+)?)( ч|%)?$/); if (!m) return; const to = parseFloat(m[1]), dec = (m[1].split('.')[1] || '').length, suf = m[2] || '', t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / 1500); b.textContent = (to * (1 - Math.pow(1 - k, 3))).toFixed(dec) + suf; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
buildCity(); chrome(); route();

