// Run with: node test.js   (made-up data; never touches the real database)
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const html = fs.readFileSync(process.argv[2] || __dirname + '/index.html', 'utf8');
const code = html.match(/<script>\n([\s\S]*?)<\/script>/)[1];

// Just enough of a browser to load the page's code.
const el = () => ({ innerHTML:'', value:'', dataset:{}, style:{}, classList:{ add(){}, remove(){}, toggle(){} }, querySelector:() => null, querySelectorAll:() => [], remove(){}, appendChild(){}, focus(){} });
const found = {};       // the same element every time a selector is asked for
const listen = { addEventListener(){} };
const page = vm.createContext({ console, URL, Blob, AbortSignal, setTimeout, clearTimeout, setInterval(){}, navigator:{ onLine:true },
  document:{ ...listen, querySelector:s => found[s] = found[s] || el(), querySelectorAll:() => [], createElement:el, body:el() } });
page.window = Object.assign(page, listen);
vm.runInContext(code, page);

vm.runInContext(`
  render = showTracker = newDay = () => {};     // newDay would swap in the real date
  let said = '', asked = '', answer = true, downloads = 0;
  toast = text => { said = text; }; confirm = text => { asked = text; return answer; }; downloadBackup = () => { downloads++; };
  let shownClash = null; conflictModal = list => { shownClash = list; };
  const later = ms => new Promise(r => setTimeout(r, ms));
  const item = (id, d, more) => ({ id, c:'one', d, t:'task', x:id, ...more });
  const SAMPLE = { title:'Test term', start:'2030-01-07', weeks:4, breaks:{ '2030-01-23':'Break' },
    classes:[{ id:'one', name:'One', full:'One', color:'#fff' }, { id:'two', name:'Two', full:'Two', color:'#fff' }],
    assignments:[item('base','2030-01-08'), item('final','2030-01-30',{ t:'exam', final:true })],
    achievements:{ ladder:{}, extra:[] } };
  // A small database that obeys the same rules: versions must match, and names must be different.
  let dbs = [], db, replyDelay = 0, writeDelay = 0, failWrites = false, warned = '';
  alert = text => { warned = text; };
  const copy = v => JSON.parse(JSON.stringify(v));
  window.supabase = {};
  sb = { from:() => {
    let patch = null, add = null; const match = {};
    const run = async one => {
      const taken = (name, id) => dbs.some(r => r.name === name && r.id !== id);
      let hits = dbs.filter(r => Object.keys(match).every(k => r[k] === match[k]));
      if (patch || add) { if (writeDelay) await later(writeDelay); }
      if ((patch || add) && failWrites) return { error:{ message:'down' }, status:503 };
      if (add) {
        if (taken(add.name)) return { error:{ message:'taken', code:'23505' }, status:409 };
        dbs.push({ id:'r' + (dbs.length + 1), user_id:'u', version:1, ...copy(add) }); hits = dbs.slice(-1);
      }
      if (patch && hits.length) {
        if (patch.name && taken(patch.name, hits[0].id)) return { error:{ message:'taken', code:'23505' }, status:409 };
        Object.assign(hits[0], copy(patch));
      }
      const data = copy(hits);
      if (!patch && !add && replyDelay) await later(replyDelay);
      return { data:one ? data[0] || null : data, status:200 };
    };
    const q = { select:() => q, eq:(k, v) => (match[k] = v, q), update:p => (patch = p, q), insert:p => (add = p, q),
      maybeSingle:() => run(true), single:() => run(true), then:(ok, no) => run(false).then(ok, no) };
    return q;
  }, auth:{ signInWithPassword:async () => ({ data:{ user:{ id:'u' } } }) } };
  const fresh = () => {
    clearTimeout(saveTimer); shownClash = null; clash = []; replyDelay = writeDelay = 0; failWrites = false; row = null; closeModal(); TODAY = '2030-01-07'; said = asked = warned = ''; answer = true; downloads = 0;
    db = copy({ id:'r', user_id:'u', version:1, name:SAMPLE.title, setup:SAMPLE, progress:{ ...blankState(), custom:[item('mine','2030-01-09',{ custom:true })] } });
    dbs = [db]; adoptAll(copy(dbs));
  };
  // Fills in a form the way a person would, then uses it.
  const type = o => Object.entries(o).forEach(([k, v]) => { $('#' + k).value = v; });
  const NEXT = { sn:'Next term', sf:'2030-03-05', sl:'2030-03-29' };        // a Tuesday to a Friday, four weeks
  let ticks = []; picked = () => ticks;
  const addNext = async (o = {}) => { ticks = o.ticks || []; type({ ...NEXT, ...o }); $('#ferr').textContent = ''; await addSemester(); return $('#ferr').textContent; };
  const repeats = days => templateItems().map(a => a.d).filter(d => !days || days.includes(d));
  const file = data => ({ text:async () => typeof data === 'string' ? data : JSON.stringify(data) });
  const find = id => allItems().find(a => a.id === id);
  const edit = (id, change) => { const a = find(id); saveEdit(id, { x:a.x, u:'', c:a.c, t:a.t, d:a.d, ...change }); };
`, page);

const test = async (name, body) => {
  try { await vm.runInContext(`(async () => { fresh(); ${body} })()`, Object.assign(page, { assert, el })); console.log('ok    ' + name); }
  catch (e) { console.log('FAIL  ' + name + '\n      ' + e.message.split('\n')[0]); process.exitCode = 1; }
};

(async () => {
  await test('saving a moved task without changes leaves it where it is', `
    for (const id of ['base','mine']) { state.moved[id] = '2030-01-10'; edit(id, {}); assert.equal(find(id).d, '2030-01-10'); }`);
  await test('a moved task can be renamed, moved again and moved back', `
    state.moved.mine = '2030-01-10'; edit('mine', { x:'New name' }); assert.equal(find('mine').x, 'New name');
    moveItem('mine', '2030-01-11'); assert.equal(find('mine').d, '2030-01-11');
    moveItem('base', '2030-01-11'); moveItem('base', '2030-01-08'); assert.equal(state.moved.base, undefined);`);
  await test('renaming a final keeps its checkmark, day and coins', `
    state.done.final = 1; edit('final', { x:'Renamed', d:'2030-01-31' });
    const a = allItems().find(i => i.x === 'Renamed'); assert.ok(isDone(a.id)); assert.equal(a.d, '2030-01-31'); assert.equal(coinValue(a), 5);`);
  await test('a new repeat starts on its own day, with no old checkmarks', `
    state.done['tpl|one|wed|0|2030-01-16'] = 1; state.done.mine = 1; toggleRepeat(find('mine'));
    assert.deepEqual([...templateItems().map(a => a.d + isDone(a.id))], ['2030-01-09true','2030-01-16false','2030-01-30false']);`);
  await test('stopping one repeat keeps finished work and leaves the other alone', `
    state.template = { one:{ mon:[{ x:'A', t:'task' }, { x:'B', t:'task' }] } };
    ['0|2030-01-07','0|2030-01-28','1|2030-01-07'].forEach(k => state.done['tpl|one|mon|' + k] = 1);
    const before = totalDone(); toggleRepeat(find('tpl|one|mon|0|2030-01-14'));
    assert.equal(totalDone(), before);
    assert.deepEqual([...allItems().filter(a => a.x === 'A').map(a => a.d)], ['2030-01-07','2030-01-14','2030-01-28']);
    assert.equal(templateItems().filter(a => a.x === 'B').length, 4);`);
  await test('finished weeks after a stopped repeat become ordinary tasks', `
    state.template = { one:{ mon:[{ x:'A', t:'task' }] } }; state.done['tpl|one|mon|0|2030-01-28'] = 1; state.links['tpl|one|mon|0|2030-01-28'] = 'https://a.example';
    toggleRepeat(find('tpl|one|mon|0|2030-01-14'));
    const a = allItems().find(i => i.d === '2030-01-28'); assert.ok(a.custom && isDone(a.id) && state.links[a.id]);
    delete state.done[a.id]; assert.ok(find(a.id), 'still there after unchecking');`);
  await test('repeating a past task starts now and leaves the past alone', `
    TODAY = '2030-01-28'; state.done.mine = 1; const before = JSON.stringify(allItems().filter(a => a.d < TODAY));
    assert.equal(repeatProblem(find('mine')), ''); toggleRepeat(find('mine'));
    assert.equal(JSON.stringify(allItems().filter(a => a.d < TODAY)), before);
    assert.deepEqual([...templateItems().map(a => a.d)], ['2030-01-30']);
    assert.match(repeatProblem(find('mine')), /already repeats/);`);
  await test('restarting a stopped repeat does not fill in the weeks between', `
    state.template = { one:{ mon:[{ x:'A', t:'task' }] } }; const id = 'tpl|one|mon|0|2030-01-07';
    toggleRepeat(find(id)); TODAY = '2030-01-28'; toggleRepeat(find(id));
    assert.deepEqual([...templateItems().map(a => a.d)], ['2030-01-07','2030-01-28']);`);
  await test('a repeat is refused on a break or after the last week', `
    state.custom.push(item('off','2030-01-23',{ custom:true })); assert.match(repeatProblem(find('off')), /break/);
    TODAY = '2030-03-01'; assert.match(repeatProblem(find('mine')), /no weeks left/);`);
  await test('editing a task that is gone reports it', `
    const change = { x:'Typed', u:'', c:'one', t:'task', d:'2030-01-10' };
    state.custom = []; assert.equal(saveEdit('mine', change), false);
    state.removed.base = 1; assert.equal(saveEdit('base', change), false);`);
  await test('an open form survives signing back in, and blocks the page behind it', `
    addModal('one','2030-01-08'); assert.ok($('#app').inert); fail({ status:401 }); await signIn({ querySelector:el });
    assert.ok($('#overlay').innerHTML.includes('Add assignment')); closeModal(); assert.ok(!$('#app').inert);`);
  await test('restoring downloads the current version, then replaces it', `
    const p = { ...blankState(), done:{ base:1 } }; await restoreBackup(file({ format:2, setup:SAMPLE, progress:p }));
    assert.equal(downloads, 1); assert.match(asked, /downloaded first/); assert.equal(said, 'Backup restored'); assert.deepEqual({ ...db.progress.done }, { base:1 });`);
  await test('an older backup keeps the classes, and tasks from unknown classes are left out', `
    const p = { ...blankState(), custom:[item('ok','2030-01-09',{ custom:true }), item('lost','2030-01-09',{ c:'gone', custom:true })] };
    await restoreBackup(file(p)); assert.match(asked, /1 added task/); assert.deepEqual([...db.progress.custom.map(a => a.id)], ['ok']); assert.equal(db.setup.classes.length, 2);`);
  await test('a bad file, a No, or a newer save elsewhere restores nothing', `
    const good = file({ format:2, setup:SAMPLE, progress:blankState() }), before = JSON.stringify(db);
    for (const bad of ['oops', '{"done":1}', { format:2, setup:{}, progress:blankState() }]) await restoreBackup(file(bad));
    answer = false; await restoreBackup(good); assert.equal(JSON.stringify(db), before); assert.equal(downloads, 0);
    answer = true; db.version = 9; await restoreBackup(good); assert.match(said, /nothing was restored/); assert.equal(db.progress.custom.length, 1);`);
  await test('links get https:// only when they need it', `
    assert.equal(href('site.example/x'), 'https://site.example/x'); assert.equal(href('http://a.example'), 'http://a.example');
    assert.ok(href('javascript:alert(1)').startsWith('https://')); assert.ok(href('javascript://%0aalert(1)').startsWith('https://'));`);
  await test('a change is saved', `
    state.done.base = 1; await flush(); assert.equal(db.progress.done.base, 1); assert.equal(db.version, 2); assert.ok(!unsaved());`);
  await test('another device is never overwritten, and lost changes are listed', `
    db.version = 2; db.progress.done.mine = 1; state.done.base = 1; await flush();
    assert.deepEqual({ ...db.progress.done }, { mine:1 }); assert.ok(isDone('mine')); assert.match(shownClash.join(), /Checked off .base/);`);
  await test('a slow refresh does not undo a newer save', `
    replyDelay = 60; const slow = refresh(); await later(5); state.done.base = 1; await flush(); await slow;
    assert.ok(isDone('base')); assert.equal(row.version, 2);`);
  await test('a new device change is picked up', `
    db.version = 2; db.progress.done.mine = 1; await refresh(); assert.ok(isDone('mine'));`);

  // ---- several semesters
  await test('a new semester starts blank, on whole weeks, with doubled prices, and the old one keeps its own', `
    state.done.base = 1; state.shop.owned = ['anim_pop']; assert.equal(await addNext(), '');
    assert.equal(dbs.length, 2); assert.equal(SETUP.start, '2030-03-04'); assert.equal(SETUP.weeks, 4); assert.equal(CLASSES.length, 0);
    assert.equal(coinBalance(), 0); assert.ok(!owns('anim_pop')); assert.equal(SHOP.reduce((s, i) => s + i.price, 0), 1188);
    await switchTo('r'); assert.equal(SHOP.reduce((s, i) => s + i.price, 0), 594); assert.ok(isDone('base') && owns('anim_pop')); assert.equal(db.progress.done.base, 1);`);
  await test('opening a semester without touching it saves nothing', `
    const before = JSON.stringify(dbs); assert.ok(!unsaved()); await flush(); await switchTo('r'); assert.equal(JSON.stringify(dbs), before);`);
  await test('names, days, order and length are checked when adding and editing', `
    assert.match(await addNext({ sn:' test TERM ' }), /called/); assert.match(await addNext({ sf:'2030-02-01' }), /same days/);
    assert.match(await addNext({ sl:'2030-03-01' }), /before the first/); assert.match(await addNext({ sl:'2031-06-01' }), /60 weeks/);
    assert.equal(dbs.length, 1); await addNext(); assert.equal(dbs.length, 2);
    type({ sn:'Test term', sf:'2030-03-04', sl:'2030-03-31' }); saveSemester(); assert.match($('#ferr').textContent, /called/);
    type({ sn:'Next term', sf:'2030-02-01' }); saveSemester(); assert.match($('#ferr').textContent, /same days/);
    type({ sn:'Renamed', sf:'2030-03-04' }); saveSemester(); await flush(); assert.equal(dbs[1].name, 'Renamed'); assert.equal(dbs[1].setup.title, 'Renamed');`);
  await test('a name taken on another device keeps the old name and saves everything else', `
    dbs.push({ ...copy(db), id:'z', name:'Taken', setup:{ ...copy(SAMPLE), title:'Taken', start:'2031-01-06' } });
    type({ sn:'Taken', sf:'2030-01-07', sl:'2030-02-03' }); saveSemester(); state.done.base = 1; await flush(); await settled();
    assert.equal(db.name, 'Test term'); assert.equal(SETUP.title, 'Test term'); assert.equal(db.progress.done.base, 1); assert.match(said, /already has that name/);`);
  await test('a save the database keeps refusing is not sent forever', `
    let sends = 0; const real = writeRow; writeRow = async () => { if (++sends > 5) throw new Error('looping'); throw Object.assign(new Error('taken'), { code:'23505', status:409 }); };
    try { SETUP.breaks['2030-01-14'] = 'Off'; await flush(); assert.equal(sends, 1); assert.ok(unsaved()); } finally { writeRow = real; }`);
  await test('the date decides which semester opens, including a Saturday', `
    await addNext(); await switchTo('r'); state.done.base = 1; await flush();
    for (const [day, id, inside] of [['2029-12-01','r',false], ['2030-01-12','r',true], ['2030-02-10','r2',false], ['2030-03-09','r2',true], ['2030-06-01','r2',false]]) {
      TODAY = day; row = null; adoptAll(copy(dbs)); assert.equal(row.id, id, day); assert.equal(IN_TERM, inside, day); }`);
  await test('streaks carry over, but achievements count only the new semester', `
    ['base','mine','final'].forEach(id => state.done[id] = 1); TODAY = '2030-03-04'; await addNext();
    assert.equal(streak(), 3); assert.equal(bestStreak(), 3); assert.equal(bestStreak(true), 0); assert.ok(!claimable().length);
    saveRow('', { name:'New', color:'#fff', url:'' }); state.custom.push({ id:'n', c:CLASSES[0].id, d:'2030-03-04', t:'task', x:'n', custom:true });
    assert.equal(streak(), 3, 'today is still in progress'); state.done.n = 1; assert.equal(streak(), 4);
    await switchTo('r'); assert.equal(streak(), 3); assert.equal(bestStreak(true), 3);`);
  await test('unchecking an old task on another device recounts the streak and stays put', `
    ['base','mine','final'].forEach(id => state.done[id] = 1); TODAY = '2030-03-04'; await addNext(); assert.equal(streak(), 3);
    delete db.progress.done.mine; db.version++; await refresh(); assert.equal(row.id, 'r2'); assert.equal(streak(), 1); assert.equal(bestStreak(), 1);`);
  await test('switching waits for a save, and each semester keeps its own version', `
    await addNext(); await switchTo('r'); writeDelay = 60; state.done.base = 1; const s = flush(); await switchTo('r2'); await s;
    assert.equal(row.id, 'r2'); assert.equal(row.version, 1); assert.equal(db.progress.done.base, 1); assert.equal(dbs[1].version, 1);
    writeDelay = 0; await switchTo('r'); state.done.mine = 1; await flush(); assert.equal(db.progress.done.mine, 1); assert.equal(shownClash, null);`);
  await test('a failed save stops the switch and keeps the change', `
    await addNext(); await switchTo('r'); failWrites = true; state.done.base = 1; await switchTo('r2');
    assert.equal(row.id, 'r'); assert.ok(isDone('base') && unsaved()); failWrites = false; await switchTo('r2'); assert.equal(row.id, 'r2'); assert.equal(db.progress.done.base, 1);`);
  await test('changing the old semester here recounts the streak in the new one', `
    ['base','mine','final'].forEach(id => state.done[id] = 1); TODAY = '2030-03-04'; await addNext(); assert.equal(streak(), 3);
    await switchTo('r'); delete state.done.mine; await switchTo('r2'); assert.equal(streak(), 1);`);
  await test('two devices can change different semesters', `
    await addNext(); dbs[0].progress.done.base = 1; dbs[0].version++; saveRow('', { name:'New', color:'#fff', url:'' }); await flush();
    assert.equal(dbs[1].setup.classes.length, 1); await refresh(); assert.equal(dbs[0].progress.done.base, 1); assert.equal(shownClash, null);`);
  await test('a clash over a class or a date lists it and overwrites nothing', `
    db.version = 2; db.progress.done.mine = 1; saveRow('one', { name:'Uno', color:'#000', url:'' }); shiftRow('one', 1); SETUP.breaks['2030-01-14'] = 'Off';
    await flush(); assert.match(shownClash.join(), /Edited the class Uno/); assert.match(shownClash.join(), /order of the classes/); assert.match(shownClash.join(), /Jan 14 as a break/);
    assert.equal(db.setup.classes[0].name, 'One'); assert.equal(CLASSES[0].name, 'One'); assert.ok(isDone('mine'));`);
  await test('fields this version does not know are kept', `
    db.progress.times = { base:'10:00' }; db.setup.types = ['x']; adoptAll(copy(dbs)); state.done.base = 1; SETUP.breaks['2030-01-14'] = 'Off'; await flush();
    assert.deepEqual({ ...db.progress.times }, { base:'10:00' }); assert.equal(db.setup.types.length, 1); assert.equal(db.setup.breaks['2030-01-14'], 'Off');`);
  await test('a failed add leaves nothing half made', `
    failWrites = true; await addNext(); assert.equal(dbs.length, 1); assert.equal(row.id, 'r'); failWrites = false; assert.equal(await addNext(), ''); assert.equal(dbs.length, 2);`);

  // ---- dates and breaks
  await test('a shorter semester is refused if it hides tasks, but not for untouched repeats', `
    state.template = { one:{ tue:[{ x:'R', t:'task' }] } }; const cut = sl => { $('#ferr').textContent = ''; type({ sn:'Test term', sf:'2030-01-07', sl }); saveSemester(); };
    cut('2030-01-27'); assert.match($('#ferr').textContent, /1 task is/); assert.equal(SETUP.weeks, 4);
    moveItem('final', '2030-01-24'); state.moved['tpl|one|tue|0|2030-01-29'] = '2030-01-25'; cut('2030-01-27'); assert.equal(SETUP.weeks, 3);
    assert.ok(allItems().some(a => a.x === 'R' && a.d === '2030-01-25'), 'the moved repeat is kept');`);
  await test('a break keeps finished and moved repeats, and asks when coins change', `
    state.template = { one:{ mon:[{ x:'A', t:'task' }, { x:'B', t:'task' }, { x:'C', t:'task' }] } }; const id = k => 'tpl|one|mon|' + k + '|2030-01-14';
    state.done[id(0)] = 1; state.moved[id(1)] = '2030-01-15'; const names = () => allItems().filter(a => ['2030-01-14','2030-01-15'].includes(a.d)).map(a => a.x).join('');
    type({ bd:'2030-01-14', bn:'Off' }); addBreak(); assert.equal(names(), 'AB'); assert.equal(totalDone(), 1); assert.equal(asked, '');
    TODAY = '2030-01-10'; state.done.base = 1; answer = false; type({ bd:'2030-01-08', bn:'Sick' }); addBreak(); assert.match(asked, /Coins: 3 → 2/); assert.ok(!BREAKS['2030-01-08']);
    type({ bd:'2030-01-12', bn:'Sat' }); addBreak(); assert.match($('#ferr').textContent, /Saturday/);`);
  await test('removing a past break or lengthening never fills in past days', `
    TODAY = '2030-02-20'; state.template = { one:{ wed:[{ x:'A', t:'task' }] } }; useSetup(SETUP); removeBreak('2030-01-23'); assert.ok(!BREAKS['2030-01-23']);
    assert.ok(!allItems().some(a => a.x === 'A' && a.d === '2030-01-23'));
    type({ sn:'Test term', sf:'2030-01-07', sl:'2030-02-24' }); saveSemester(); assert.equal(SETUP.weeks, 7);
    assert.deepEqual([...allItems().filter(a => a.x === 'A' && a.d > '2030-02-03').map(a => a.d)], ['2030-02-20']);`);

  // ---- classes
  await test('renaming, recoloring and reordering a class changes no checkmark', `
    state.done.base = 1; const coins = coinBalance(); saveRow('one', { name:'Uno', color:'#000', url:'' }); shiftRow('one', 1);
    assert.equal(CLASSES[1].name, 'Uno'); assert.ok(isDone('base')); assert.equal(coinBalance(), coins); await flush(); assert.equal(db.setup.classes[1].color, '#000');`);
  await test('deleting a class removes its tasks, but not ones now shown elsewhere', `
    state.template = { one:{ mon:[{ x:'A', t:'task' }] }, two:{ mon:[{ x:'B', t:'task' }] } };
    state.recat['tpl|one|mon|0|2030-01-14'] = { c:'two' }; state.recat['tpl|two|mon|0|2030-01-21'] = { c:'one' }; edit('base', { c:'two' });
    state.done.base = state.done.mine = state.done.final = 1; state.done['tpl|one|mon|0|2030-01-14'] = 1; const before = coinBalance();
    answer = false; deleteRow('one'); assert.equal(CLASSES.length, 2); assert.equal(downloads, 0);
    answer = true; deleteRow('one'); assert.equal(downloads, 1); assert.match(asked, /its 6 tasks \\(2 finished\\)/);
    const [, a, b] = asked.match(/Coins: (\\d+) → (\\d+)/); assert.equal(+a, before); assert.equal(+b, coinBalance());
    assert.deepEqual([...allItems().map(a => a.x + a.d.slice(-2)).sort()], ['A14','B07','B14','B28','base08']); assert.equal(totalDone(), 2);
    await flush(); assert.equal(db.setup.assignments.length + db.progress.custom.length, 2); assert.ok(!JSON.stringify(db.setup).includes('"one"'));`);
  await test('a class added in the page gets achievements that pay 4 coins', `
    saveRow('', { name:'New', color:'#fff', url:'' }); const c = CLASSES[2].id;
    for (let i = 0; i < 10; i++) { state.custom.push({ id:'n' + i, c, d:'2030-01-10', t:'read', x:'n', custom:true }); state.done['n' + i] = 1; }
    const a = claimable().find(x => x.id === 'c_' + c + '_10'); assert.equal(rewardOf(a), 4); saveRow(c, { name:'Newer', color:'#fff', url:'' });
    assert.match(ACHIEVEMENTS.find(x => x.id === a.id).name + ACHIEVEMENTS.find(x => x.id === a.id).desc, /Newer.*Newer/);`);
  await test('importing copies names and colors, and nothing else', `
    state.done.base = 1; state.syllabi.one = 'a.example'; state.template = { one:{ mon:[{ x:'A', t:'task' }] } }; await addNext({ ticks:['one'] });
    assert.deepEqual([...CLASSES.map(c => c.id + c.name + c.color)], ['oneOne#fff']); assert.equal(allItems().length, 0); assert.deepEqual({ ...state.syllabi }, {}); assert.equal(coinBalance(), 0);
    importInto(SETUP, rows[0].setup, ['one','two']); applySetup(SETUP); assert.equal(CLASSES.length, 2); assert.ok(ACHIEVEMENTS.some(a => a.id === 'c_two_50'));`);
  await test('deleting one task asks only when coins change', `
    const del = id => attempt(() => { state.removed[id] = 1; delete state.done[id]; }, (e, coins) => !coins || confirm(e));
    del('mine'); assert.equal(asked, ''); state.done.base = 1; del('base'); assert.match(asked, /Coins: 4 → 0/);`);

  // ---- backups of several semesters
  await test('a backup holds every semester, even a blank one, and puts each back', `
    state.done.base = 1; await addNext(); const b = copy(backupData()); assert.equal(b.semesters.length, 2);
    saveRow('', { name:'New', color:'#fff', url:'' }); await flush(); dbs[0].progress.done = {}; dbs[0].version++; await refresh();
    await restoreBackup(file(b)); assert.equal(said, 'Backup restored'); assert.equal(dbs[0].progress.done.base, 1); assert.equal(dbs[1].setup.classes.length, 0); assert.equal(row.id, 'r2');`);
  await test('older backups find their semester after a rename, and the oldest goes to the first', `
    const older = file({ format:2, setup:SAMPLE, progress:{ ...blankState(), done:{ base:1 } } });
    type({ sn:'Fall', sf:'2030-01-07', sl:'2030-02-03' }); saveSemester(); await addNext(); await restoreBackup(older);
    assert.equal(dbs.length, 2); assert.equal(db.progress.done.base, 1); assert.equal(db.name, 'Test term'); assert.match(asked, /Replaces: Fall \\(as Test term\\)/);
    await restoreBackup(file({ ...blankState(), done:{ mine:1 } })); assert.deepEqual({ ...db.progress.done }, { mine:1 }); assert.equal(row.id, 'r2'); assert.deepEqual({ ...dbs[1].progress.done }, {});`);
  await test('a restore that would overlap changes nothing', `
    const before = JSON.stringify(dbs); await restoreBackup(file({ format:2, setup:{ ...SAMPLE, title:'Other', start:'2030-01-14' }, progress:blankState() }));
    assert.match(warned, /same days.*nothing was restored/); assert.equal(JSON.stringify(dbs), before); assert.equal(downloads, 0);`);
  await test('a restore that stops partway says which semesters made it', `
    await addNext(); const b = copy(backupData()); dbs[1].version = 9; await restoreBackup(file(b));
    assert.match(warned, /restored: Test term. Not restored: Next term/);`);
})();
