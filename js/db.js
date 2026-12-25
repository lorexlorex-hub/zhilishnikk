/* Имитация базы данных на стороне клиента (localStorage).
   Коллекции: users, houses, categories, requests, history, notes.
   Функции: генерация id, CRUD, связи, начальные данные, сброс. */
const DB = (() => {
  const KEY = 'zhil_degunino_db_v1';
  const SEQ = 'zhil_degunino_seq_v1';
  let data = null, seq = {};

  const day = n => new Date(Date.now() - n * 864e5 - Math.random() * 3e7).toISOString();

  function seed() {
    const d = {
      users: [
        { id: 1, login: 'admin', pass: 'admin', name: 'Орлов Сергей Петрович', role: 'admin', phone: '+7 (495) 400-11-22', house: null, spec: '' },
        { id: 2, login: 'dispatcher', pass: 'disp', name: 'Кузнецова Марина Олеговна', role: 'dispatcher', phone: '+7 (495) 400-11-23', house: null, spec: '' },
        { id: 3, login: 'master', pass: 'master', name: 'Громов Андрей Викторович', role: 'worker', phone: '+7 (916) 200-33-44', house: null, spec: 'Сантехника' },
        { id: 4, login: 'electric', pass: 'electric', name: 'Белов Игорь Николаевич', role: 'worker', phone: '+7 (916) 200-55-66', house: null, spec: 'Электрика' },
        { id: 5, login: 'dvornik', pass: 'dvornik', name: 'Саидова Нигора Рустамовна', role: 'worker', phone: '+7 (916) 200-77-88', house: null, spec: 'Благоустройство' },
        { id: 6, login: 'resident', pass: 'resident', name: 'Смирнова Анна Ивановна', role: 'resident', phone: '+7 (903) 111-22-33', house: 1, spec: '' },
        { id: 7, login: 'petrov', pass: 'petrov', name: 'Петров Дмитрий Алексеевич', role: 'resident', phone: '+7 (903) 444-55-66', house: 3, spec: '' }
      ],
      houses: [
        { id: 1, street: 'Дегунинская улица', num: '13', porches: 4, floors: 9, year: 1974 },
        { id: 2, street: 'Дегунинская улица', num: '15 к.2', porches: 3, floors: 12, year: 1981 },
        { id: 3, street: 'Ангарская улица', num: '27', porches: 5, floors: 9, year: 1979 },
        { id: 4, street: 'Ангарская улица', num: '39 к.1', porches: 2, floors: 5, year: 1966 },
        { id: 5, street: 'Базовская улица', num: '8', porches: 6, floors: 14, year: 1988 },
        { id: 6, street: 'Зелёная улица', num: '21', porches: 3, floors: 9, year: 1972 }
      ],
      categories: [
        { id: 1, name: 'Сантехника', icon: '🚿', sla: 24, spec: 'Сантехника' },
        { id: 2, name: 'Электрика и освещение', icon: '💡', sla: 24, spec: 'Электрика' },
        { id: 3, name: 'Лифты', icon: '🛗', sla: 48, spec: 'Электрика' },
        { id: 4, name: 'Кровля и фасад', icon: '🏠', sla: 120, spec: 'Сантехника' },
        { id: 5, name: 'Уборка и дворовая территория', icon: '🍂', sla: 24, spec: 'Благоустройство' },
        { id: 6, name: 'Подъезд и места общего пользования', icon: '🚪', sla: 72, spec: 'Благоустройство' }
      ],
      requests: [], history: [], notes: []
    };
    const R = [
      [1,6,1,1,'Течёт стояк в подвале','Из-под вентиля на стояке ХВС в подвале 1 подъезда сочится вода, на полу лужа.','high','done',9,3],
      [2,7,3,2,'Не горит лампа на 4 этаже','В 3 подъезде на 4 этаже вторую неделю не горит светильник на площадке.','normal','work',4,4],
      [3,6,1,5,'Не вывезен снег у подъезда','После снегопада придомовая территория у 2 подъезда не расчищена.','normal','accepted',2,5],
      [4,7,3,3,'Лифт застревает между этажами','Лифт во 2 подъезде останавливается на 6 этаже и не открывает двери.','high','work',3,4],
      [5,6,1,6,'Разбито окно на лестничной клетке','Стекло в окне между 3 и 4 этажами разбито, дует.','normal','new',1,null],
      [6,7,4,4,'Протечка кровли над последним этажом','После дождя на потолке 5 этажа пятна, капает вода.','high','new',1,null],
      [7,6,2,1,'Нет горячей воды в стояке','В стояке ГВС температура ниже нормы третий день.','normal','rejected',6,null],
      [8,7,3,5,'Не убран мусор у контейнерной площадки','Вокруг контейнеров накопился строительный мусор.','low','done',12,5],
      [9,6,1,2,'Мигает свет в подъезде','Лампы на первом этаже мигают и гаснут.','low','closed',15,4]
    ];
    R.forEach(r => {
      const [id, uid, hid, cid, title, desc, pr, st, ago, wid] = r;
      d.requests.push({ id, userId: uid, houseId: hid, categoryId: cid, title, desc, priority: pr, status: st, workerId: wid, flat: String(10 + id * 7), created: day(ago), updated: day(Math.max(ago - 1, 0)), rating: st === 'closed' ? 5 : null });
      d.history.push({ id: d.history.length + 1, requestId: id, userId: uid, status: 'new', comment: 'Заявка создана жителем', at: day(ago) });
      if (st !== 'new') d.history.push({ id: d.history.length + 1, requestId: id, userId: 2, status: st === 'rejected' ? 'rejected' : 'accepted', comment: st === 'rejected' ? 'Параметры воды в норме по данным ресурсоснабжающей организации' : 'Заявка принята диспетчером' + (wid ? ', назначен исполнитель' : ''), at: day(Math.max(ago - 0.5, 0)) });
      if (['work', 'done', 'closed'].includes(st)) d.history.push({ id: d.history.length + 1, requestId: id, userId: wid, status: 'work', comment: 'Исполнитель приступил к работам', at: day(Math.max(ago - 0.8, 0)) });
      if (['done', 'closed'].includes(st)) d.history.push({ id: d.history.length + 1, requestId: id, userId: wid, status: 'done', comment: 'Работы выполнены', at: day(Math.max(ago - 1, 0)) });
      if (st === 'closed') d.history.push({ id: d.history.length + 1, requestId: id, userId: uid, status: 'closed', comment: 'Житель подтвердил выполнение', at: day(Math.max(ago - 1.5, 0)) });
    });
    d.notes = [
      { id: 1, title: 'Плановое отключение горячей воды', text: 'С 15 по 25 июля в районе возможно отключение ГВС на время профилактики сетей.', at: day(2) },
      { id: 2, title: 'Приём жителей', text: 'Руководство Жилищника принимает жителей по вторникам с 16:00 до 19:00.', at: day(5) }
    ];
    return d;
  }

  function load() {
    try { data = JSON.parse(localStorage.getItem(KEY)); seq = JSON.parse(localStorage.getItem(SEQ)) || {}; } catch (e) { data = null; }
    if (!data || !data.requests) { reset(true); }
    Object.keys(data).forEach(t => { if (!seq[t]) seq[t] = Math.max(0, ...data[t].map(x => x.id)); });
    return data;
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(data)); localStorage.setItem(SEQ, JSON.stringify(seq)); }
  function reset(silent) { data = seed(); seq = {}; Object.keys(data).forEach(t => seq[t] = Math.max(0, ...data[t].map(x => x.id))); save(); }

  const all = t => data[t].slice();
  const get = (t, id) => data[t].find(x => x.id === +id) || null;
  const find = (t, fn) => data[t].filter(fn);
  function insert(t, rec) { rec.id = ++seq[t]; data[t].push(rec); save(); return rec; }
  function update(t, id, patch) { const r = get(t, id); if (!r) throw new Error('Запись не найдена: ' + t + '#' + id); Object.assign(r, patch); save(); return r; }
  function remove(t, id) {
    // контроль целостности связей
    const rules = { users: [['requests', 'userId'], ['requests', 'workerId']], houses: [['requests', 'houseId'], ['users', 'house']], categories: [['requests', 'categoryId']] };
    (rules[t] || []).forEach(([ct, f]) => { if (data[ct].some(x => x[f] === +id)) throw new Error('Нельзя удалить: есть связанные записи (' + ct + ')'); });
    if (t === 'requests') data.history = data.history.filter(h => h.requestId !== +id);
    const i = data[t].findIndex(x => x.id === +id); if (i < 0) throw new Error('Запись не найдена');
    data[t].splice(i, 1); save();
  }
  load();
  return { all, get, find, insert, update, remove, reset, load, save, raw: () => data };
})();
