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
  const edit = (id, change) => { const a = find(id); saveEdit(id, { x:a.x, c:a.c, t:a.t, d:a.d, ...change }); };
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
    const change = { x:'Typed', c:'one', t:'task', d:'2030-01-10' };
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
    assert.equal(coinBalance(), 0); assert.ok(!owns('anim_pop')); assert.equal(SHOP.reduce((s, i) => s + i.price, 0), 1998);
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
    saveRow('', { name:'New', color:'#fff' }); state.custom.push({ id:'n', c:CLASSES[0].id, d:'2030-03-04', t:'task', x:'n', custom:true });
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
    await addNext(); dbs[0].progress.done.base = 1; dbs[0].version++; saveRow('', { name:'New', color:'#fff' }); await flush();
    assert.equal(dbs[1].setup.classes.length, 1); await refresh(); assert.equal(dbs[0].progress.done.base, 1); assert.equal(shownClash, null);`);
  await test('a clash over a class or a date lists it and overwrites nothing', `
    db.version = 2; db.progress.done.mine = 1; saveRow('one', { name:'Uno', color:'#000' }); shiftRow('one', 1); SETUP.breaks['2030-01-14'] = 'Off';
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
    state.done.base = 1; const coins = coinBalance(); saveRow('one', { name:'Uno', color:'#000' }); shiftRow('one', 1);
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
    saveRow('', { name:'New', color:'#fff' }); const c = CLASSES[2].id;
    for (let i = 0; i < 10; i++) { state.custom.push({ id:'n' + i, c, d:'2030-01-10', t:'read', x:'n', custom:true }); state.done['n' + i] = 1; }
    const a = claimable().find(x => x.id === 'c_' + c + '_10'); assert.equal(rewardOf(a), 4); saveRow(c, { name:'Newer', color:'#fff' });
    assert.match(ACHIEVEMENTS.find(x => x.id === a.id).name + ACHIEVEMENTS.find(x => x.id === a.id).desc, /Newer.*Newer/);`);
  await test('importing copies names and colors, and nothing else', `
    state.done.base = 1; state.syllabi.one = 'a.example'; state.template = { one:{ mon:[{ x:'A', t:'task' }] } }; await addNext({ ticks:['one'] });
    assert.deepEqual([...CLASSES.map(c => c.id + c.name + c.color)], ['oneOne#fff']); assert.equal(allItems().length, 0); assert.deepEqual({ ...state.syllabi }, {}); assert.equal(coinBalance(), 0);
    importInto(SETUP, state, rows[0], ['one','two']); applySetup(SETUP); assert.equal(CLASSES.length, 2); assert.ok(ACHIEVEMENTS.some(a => a.id === 'c_two_50'));`);
  await test('deleting one task asks only when coins change', `
    const del = id => attempt(() => { state.removed[id] = 1; delete state.done[id]; }, (e, coins) => !coins || confirm(e));
    del('mine'); assert.equal(asked, ''); state.done.base = 1; del('base'); assert.match(asked, /Coins: 4 → 0/);`);

  // ---- assignment types
  await test('a semester without types keeps the first 10 as they were, and opening or re-saving one writes nothing', `
    const before = JSON.stringify(dbs); assert.equal(Object.keys(TYPES).join(), 'read,src,online,sheet,watch,study,quiz,paper,task,exam'); assert.deepEqual(copy(TYPES), copy(FIRST_TYPES));
    assert.equal(ACHIEVEMENTS.map(a => a.id).join(), GENERAL_ACH.map(a => a.id).join()); typesModal(); typeModal('read');
    assert.ok(saveType('read', { label:'Reading', color:TYPES.read.fg })); assert.ok(!unsaved()); await flush(); assert.equal(JSON.stringify(dbs), before); assert.equal(SETUP.types, undefined);`);
  await test('renaming and recoloring Exam keeps its 3 coins, and only the new color changes', `
    state.custom.push(item('e','2030-01-10',{ t:'exam', custom:true })); state.done.e = 1; saveType('exam', { label:'<b>Test', color:TYPES.exam.fg });
    assert.equal(coinValue(find('e')), 3); assert.equal(TYPES.exam.bg, FIRST_TYPES.exam.bg); assert.match(itemHTML(find('e')), /class="item exam /); assert.match(statsPage(), /&lt;b&gt;Test/);
    typesModal(); assert.ok(!$('#overlay').innerHTML.includes('<b>Test')); saveType('exam', { label:'Test', color:COLORS.Blue }); assert.equal(TYPES.exam.bg, COLORS.Blue + '21');
    assert.deepEqual(copy(TYPES.read), copy(FIRST_TYPES.read)); await flush(); assert.deepEqual(copy(db.setup.types[9]), { id:'exam', label:'Test', color:COLORS.Blue }); assert.equal(db.setup.types.length, 10);`);
  await test('every color gives text that reads well on the page', `
    const rgb = h => [1,3,5].map(i => parseInt(h.slice(i, i+2), 16) / 255), light = l => l.map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126,.7152,.0722][i], 0);
    Object.values(COLORS).forEach(c => { const t = tint(c); assert.match(t.fg, /^#[0-9a-f]{6}$/); assert.ok((light(rgb(t.fg)) + .05) / (light(rgb(c).map((v, i) => v*.13 + rgb('#31353F')[i]*.87)) + .05) >= 4.5, c); });`);
  await test('removing a type changes its tasks everywhere and keeps checkmarks, links and days', `
    SETUP.assignments[0].t = 'read'; state.custom[0].t = 'read'; state.recat.final = { t:'read' }; state.moved.base = '2030-01-10'; state.links.mine = 'a.example';
    state.template = { one:{ mon:[{ x:'A', t:'read' }, { x:'Old', t:'read', until:'2030-01-07' }], tue:[{ x:'B', t:'quiz' }] } };
    state.done.base = state.done.final = state.done['tpl|one|mon|0|2030-01-14'] = 1; state.claimed = { t_read_10:1, t_read_20:1, t_quiz_5:1 }; useSetup(SETUP);
    const keep = () => JSON.stringify([state.done, state.links, state.moved, state.removed, allItems().map(a => a.id + a.d)]), was = keep(), n = typeCount('read'), coins = coinBalance();
    replaceTypeModal('read'); assert.match($('#overlay').innerHTML, new RegExp('its ' + n + ' tasks')); assert.ok(TYPES.read);
    answer = false; deleteType('read', 'sheet'); assert.equal(downloads, 0); assert.ok(TYPES.read && SETUP.types === undefined); assert.equal(state.custom[0].t, 'read');
    let kept = null; const real = downloadBackup; downloadBackup = () => { downloads++; kept = copy(backupData()); }; answer = true;
    try { deleteType('read', 'sheet'); } finally { downloadBackup = real; } assert.equal(downloads, 1); assert.equal(kept.semesters[0].setup.assignments[0].t, 'read');
    assert.match(asked, new RegExp('Its ' + n + ' tasks will become “Worksheet”')); assert.match(asked, new RegExp('Coins: ' + coins + ' → ' + (coins - 4))); assert.equal(coinBalance(), coins - 4);
    assert.equal(SETUP.assignments[0].t + state.custom[0].t + state.recat.final.t + state.template.one.mon.map(e => e.t).join(''), 'sheet'.repeat(5)); assert.equal(state.template.one.tue[0].t, 'quiz');
    assert.equal(keep(), was); assert.deepEqual({ ...state.claimed }, { t_read_20:1, t_quiz_5:1 });
    assert.equal(ACHIEVEMENTS.filter(a => a.id.startsWith('t_read')).map(a => a.name).join(), 'Well Read'); await flush(); assert.ok(!db.setup.types.some(t => t.id === 'read'));`);
  await test('a claimed Well Read stays after switching away and back, and an unclaimed Sheet Stack hides', `
    state.claimed.t_read_20 = 1; deleteType('read', 'quiz'); deleteType('sheet', 'quiz'); const shown = () => ACHIEVEMENTS.map(a => a.id).filter(i => /^t_(read|sheet)/.test(i)).join();
    assert.equal(shown(), 't_read_20'); await addNext(); assert.equal(shown(), ''); await switchTo('r'); assert.equal(shown(), 't_read_20'); await switchTo('r2'); streak(); assert.equal(shown(), '');`);
  await test('when the default type is removed the first one takes over, and the last cannot be removed', `
    replaceTypeModal('src'); assert.match(asked, /Remove the type “Source”/); assert.ok(!TYPES.src);
    deleteType('task', 'quiz'); assert.equal(otherType(), 'read'); addModal('other','2030-01-08'); assert.match($('#overlay').innerHTML, /data-pick="read" class="on"/);
    state.custom.push(item('odd','2030-01-08',{ t:'gone', custom:true })); assert.ok(itemHTML(find('odd')).includes(TYPES.read.fg)); state.custom.pop();
    type({ mt:'task' }); assert.equal(chosenType('#mt'), 'read');
    Object.keys(TYPES).slice(1).forEach(id => deleteType(id, 'read')); assert.equal(Object.keys(TYPES).join(), 'read'); const before = snapshot(), n = downloads;
    replaceTypeModal('read'); assert.match($('#ferr').textContent, /at least one/); deleteType('read', 'read'); assert.equal(snapshot(), before); assert.equal(downloads, n);`);
  await test('a type added in the page pays 4 coins first, and its achievements follow its name', `
    saveType('', { label:'Lab', color:COLORS.Teal }); const t = SETUP.types[10].id; assert.match(t, /^type-[\\w-]+$/);
    for (let i = 0; i < 10; i++) { state.custom.push(item('n' + i,'2030-01-10',{ t, custom:true })); state.done['n' + i] = 1; }
    const a = claimable().filter(x => x.id.startsWith('t_' + t)); assert.equal(a.length, 1); assert.equal(rewardOf(a[0]), 4); saveType(t, { label:'Practical', color:COLORS.Teal });
    const l = ACHIEVEMENTS.filter(x => x.id.startsWith('t_' + t)); assert.equal(l.map(x => x.id.split('_').pop() + '/' + rewardOf(x)).join(), '10/4,25/8,50/14'); assert.match(l[0].name + l[0].desc, /Practical.*Practical/);
    state.claimed[l[0].id] = 1; deleteType(t, 'quiz'); assert.ok(!Object.keys(state.claimed).length); assert.equal(typeCount('quiz'), 10);`);
  await test('a new semester copies the types of the one before it, and then keeps its own', `
    saveType('', { label:'Lab', color:COLORS.Teal }); deleteType('read', 'quiz'); const own = copy(SETUP.types); await addNext(); assert.deepEqual(copy(SETUP.types), own); assert.ok(!TYPES.read);
    saveType('quiz', { label:'Pop quiz', color:TYPES.quiz.fg }); await flush(); await switchTo('r'); assert.equal(TYPES.quiz.label, 'Quiz');
    await addNext({ sn:'Earlier', sf:'2029-09-03', sl:'2029-09-30' }); assert.equal(SETUP.types, undefined); assert.ok(TYPES.read);`);
  await test('a clash lists added, changed and removed types', `
    db.version = 2; db.progress.done.mine = 1; saveType('', { label:'Lab', color:COLORS.Teal }); saveType('quiz', { label:'Pop quiz', color:TYPES.quiz.fg }); deleteType('read', 'quiz'); await flush();
    assert.deepEqual([...shownClash].filter(t => t.includes('the type')), ['Renamed or recolored the type Pop quiz','Added the type Lab','Removed the type Reading']); assert.ok(TYPES.read);`);
  await test('a backup brings back a type of its own, and an unsafe one is refused', `
    saveType('', { label:'Lab', color:COLORS.Teal }); const t = SETUP.types[10].id; state.custom[0].t = t; await flush(); const good = copy(backupData());
    state.custom[0].t = 'quiz'; deleteType(t, 'quiz'); await flush(); await restoreBackup(file(good)); assert.equal(said, 'Backup restored'); assert.equal(TYPES[t].label, 'Lab'); assert.equal(find('mine').t, t);
    const before = JSON.stringify(dbs), n = downloads, bad = change => { const b = copy(good); change(b.semesters[0].setup, b.semesters[0].progress); return file(b); };
    for (const change of [s => { s.types = []; }, s => { s.types = {}; }, s => { s.types[10].color = 'red;}'; }, s => { s.types[10].color = ['#ffffff']; }, s => { delete s.types[10].color; }, (s, p) => { s.types[10].id = p.custom[0].t = 'x" onclick="'; },
      (s, p) => { s.types[10].id = p.custom[0].t = 'done'; }, s => { s.types[1].id = 'read'; }, s => { s.types[0].label = 5; }]) {
      said = ''; await restoreBackup(bad(change)); assert.match(said, /isn't a tracker backup/, String(change)); }
    assert.equal(JSON.stringify(dbs), before); assert.equal(downloads, n);`);
  await test('no restored task keeps a type its semester lacks', `
    deleteType('read', 'quiz'); await flush(); const old = { ...blankState(), custom:[item('a','2030-01-09',{ t:'read', custom:true })], recat:{ base:{ t:'read' }, final:{ c:'two' } }, template:{ one:{ mon:[{ x:'A', t:'"><img>', until:'2030-01-07' }] } } };
    await restoreBackup(file(old)); assert.match(asked, /3 task\\(s\\) have a type/); assert.equal(said, 'Backup restored');
    assert.equal(db.progress.custom[0].t + db.progress.recat.base.t + db.progress.template.one.mon[0].t, 'tasktasktask'); assert.deepEqual(copy(db.progress.recat.final), { c:'two' });
    const before = JSON.stringify(dbs); answer = false; await restoreBackup(file(old)); assert.equal(JSON.stringify(dbs), before);`);
  await test('a backup is never lost to a type its semester no longer has', `
    const b = copy(backupData()), s = b.semesters[0]; s.setup.assignments[0].t = 'gone'; s.progress.custom[0].t = 'constructor'; await restoreBackup(file(b));
    assert.match(asked, /2 task\\(s\\) have a type/); assert.equal(said, 'Backup restored'); assert.equal(find('base').t + find('mine').t, 'tasktask');`);

  // ---- backups of several semesters
  await test('a backup holds every semester, even a blank one, and puts each back', `
    state.done.base = 1; await addNext(); const b = copy(backupData()); assert.equal(b.semesters.length, 2);
    saveRow('', { name:'New', color:'#fff' }); await flush(); dbs[0].progress.done = {}; dbs[0].version++; await refresh();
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

  // ---- times and calendar files
  vm.runInContext(`
    const click = ${code.match(/document\.addEventListener\('click', (e => \{[\s\S]*?\n\})\);/)[1]};
    const press = (name, value = '') => click({ target:{ matches:() => false, closest:s => s.includes('[data-' + name + ']')
      ? { dataset:{ [name.replace(/-./g, m => m[1].toUpperCase())]:value } } : null } });
    let sent = []; download = (name, type, text) => { sent.push({ name, type, text }); };
    const T1 = { start:'14:30', minutes:75 }, T2 = { start:'09:00' };
    const timed = () => allItems().filter(a => timeOf(a)).map(a => a.d.slice(5) + ' ' + timeOf(a).start).join(', ');
    const form = o => { sent = []; $('#ferr').textContent = $('#calErr').textContent = ''; type({ mx:'', mst:'', mlen:'', ...o }); };
    const weekly = () => { state.times.mine = T1; toggleRepeat(find('mine')); };      // Wednesdays 9, 16 and 30, with a break on the 23rd
    const wed = d => 'tpl|one|wed|0|2030-01-' + d;
    const ics = o => calendarText({ uid:'r|a', name:'Quiz', about:'One', day:'2030-01-09', time:null, ...o }, new Date(Date.UTC(2030, 0, 2, 3, 4, 5)));
    const lines = text => text.replace(/\\r\\n /g, '').split('\\r\\n');
  `, page);
  await test('a time survives moving, a new class or type, and renaming', `
    for (const id of ['base','mine']) { state.times[id] = T1; moveItem(id, '2030-01-10'); edit(id, { c:'two', t:'quiz', time:T1 }); assert.equal(timeOf(find(id)), T1);
      edit(id, { x:'New ' + id, time:T1 }); assert.equal(timeOf(allItems().find(a => a.x === 'New ' + id)), T1); }
    assert.equal(state.times.base, undefined); makeOwn(find('final')); assert.equal(Object.keys(state.times).length, 2);`);
  await test('a repeat gives every week its time, and one week can change or clear it', `
    weekly(); assert.equal(timed(), '01-09 14:30, 01-16 14:30, 01-30 14:30'); assert.deepEqual({ ...state.times }, {});
    edit(wed(16), { time:T2 }); assert.equal(timed(), '01-09 14:30, 01-16 09:00, 01-30 14:30');
    edit(wed(16), { time:null }); assert.equal(timed(), '01-09 14:30, 01-30 14:30'); assert.ok(!itemHTML(find(wed(16))).includes('class="tm"'));
    await flush(); adoptAll(copy(dbs)); assert.equal(timed(), '01-09 14:30, 01-30 14:30');
    edit(wed(16), { time:{ minutes:75, start:'14:30' } }); assert.deepEqual({ ...state.times }, {});`);
  await test('stopping a repeat, a break and a moved class keep the times of finished weeks', `
    weekly(); state.done[wed(16)] = state.done[wed(30)] = 1; state.times[wed(30)] = T2; toggleRepeat(find(wed('09')));
    assert.equal(timed(), '01-09 14:30, 01-16 14:30, 01-30 09:00'); assert.ok(allItems().filter(a => a.d > '2030-01-09' && a.x === 'mine').every(a => a.custom));
    state.recat[wed('09')] = { c:'two' }; removeRow('one'); assert.equal(timed(), '01-09 14:30');`);
  await test('a new repeat ignores times left under its id', `
    state.times[wed(16)] = T2; toggleRepeat(find('mine')); assert.equal(timed(), ''); assert.deepEqual({ ...state.times }, {});`);
  await test('repeating a past task keeps its own time', `
    TODAY = '2030-01-28'; weekly(); assert.equal(timed(), '01-30 14:30, 01-09 14:30');`);
  await test('deleting a task or its class removes its time', `
    state.times = { base:T1, mine:T1 }; press('remove', 'mine'); assert.deepEqual(Object.keys(state.times).join(), 'base');
    state.times[wed(23)] = T2; removeRow('one'); assert.deepEqual({ ...state.times }, {});`);
  await test('times go through a backup, older backups still restore, and bad times are refused', `
    weekly(); state.times[wed(16)] = null; state.times.base = T2; const b = copy(backupData()), want = timed(); state.times = {}; state.template = {};
    await restoreBackup(file(b)); assert.equal(said, 'Backup restored'); assert.equal(timed(), want); assert.equal(want, '01-08 09:00, 01-09 14:30, 01-30 14:30');
    const bad = [{ start:'24:00' }, { start:'9:00' }, { start:'10:60' }, { start:'"><b>' }, { start:['10:00'] }, {}, '10:00', { start:'10:00', minutes:0 }, { start:'10:00', minutes:1441 }, { start:'10:00', minutes:1.5 }, { start:'10:00', minutes:'60' }];
    const before = JSON.stringify(dbs);
    for (const t of bad) for (const p of [{ times:{ base:t } }, { template:{ one:{ wed:[{ x:'A', t:'task', time:t }] } } }, { custom:[item('b','2030-01-09',{ time:t })] }]) {
      said = ''; await restoreBackup(file({ ...blankState(), ...p })); assert.match(said, /isn't a tracker backup/, JSON.stringify(p)); }
    said = ''; await restoreBackup(file({ format:2, setup:{ ...SAMPLE, assignments:[item('b','2030-01-09',{ time:bad[0] })] }, progress:blankState() })); assert.match(said, /isn't a tracker backup/);
    assert.equal(JSON.stringify(dbs), before);
    const old = blankState(); delete old.times; old.done.base = 1; await restoreBackup(file(old)); assert.equal(said, 'Backup restored'); assert.equal(timed(), '');
    await restoreBackup(file({ ...blankState(), custom:[item('lost','2030-01-09',{ c:'gone' })], times:{ lost:T1 } })); assert.deepEqual({ ...db.progress.times }, {});`);
  await test('a clash lists a changed time', `
    db.version = 2; state.times.base = T2; await flush(); assert.match(shownClash.join(), /Changed the time of .base. to /); assert.equal(db.progress.times.base, undefined);`);
  await test('opening a semester saved before times existed saves nothing', `
    delete db.progress.times; adoptAll(copy(dbs)); const before = JSON.stringify(dbs); assert.ok(!unsaved()); await flush(); assert.equal(JSON.stringify(dbs), before);`);
  await test('a time shows on its task and in its label, and other tasks look the same', `
    const plain = itemHTML(find('base')); assert.ok(!plain.includes('tm') && plain.includes('aria-label="base, press')); state.times.base = T1; const h = itemHTML(find('base')), clock = timeText(T1);
    assert.match(clock, /30.*75 min/); assert.ok(h.includes('<span class="tm">' + clock)); assert.ok(h.includes('aria-label="base, ' + clock + ', press'));`);
  await test('the Add form saves a time, refuses a bad length, and sends only when ticked', `
    const add = (o, tick) => { form({ mx:'Talk', mc:'one', md:'2030-01-10', mt:'task', ...o }); press(tick ? 'cal-add' : 'save-add'); };
    add({ mlen:'30' }, true); assert.match($('#calErr').textContent, /start time/); add({ mst:'10:00', mlen:'1441' }, true); assert.match($('#calErr').textContent, /1440/);
    add({ mst:'10:00', mlen:'1.5' }, true); assert.equal(state.custom.length, 1); assert.equal(sent.length, 0); assert.deepEqual({ ...state.times }, {});
    add({ mx:'Quiet', mst:'10:00' }); assert.equal(timed(), ''); assert.equal(sent.length, 0); assert.equal(state.custom.length, 2);
    add({ mst:'10:00' }, true); assert.equal(timed(), '01-10 10:00'); assert.equal(sent.length, 1); assert.match(itemHTML(allItems().find(timeOf)), />Talk<span class="tm">/);
    add({ mx:'../Ünit 1: a/b' }, true); assert.equal(sent.length, 1); assert.equal(sent[0].name, 'nit1ab-2030-01-10.ics'); assert.match(sent[0].text, /DTSTART;VALUE=DATE:20300110/);`);
  await test('sending from Edit saves first, sends the renamed task, and does nothing if refused', `
    const send = (id, o) => { form({ mx:'base', mrc:'one', mrt:'exam', mmove:'2030-01-10', ...o }); press('cal-add', id); };
    state.links.base = 'a.example/x'; send('base', { mlen:'5' }); assert.equal(sent.length, 0); assert.equal(find('base').d, '2030-01-08'); send('gone', {}); assert.equal(sent.length, 0); assert.equal(said, GONE);
    send('base', { mx:'Midterm', mst:'10:00' }); const a = allItems().find(i => i.x === 'Midterm'), l = lines(sent[0].text);
    for (const want of ['UID:r|' + a.id + '@semester-tracker','DTSTART:20300110T100000','DTEND:20300110T110000','SUMMARY:Midterm','DESCRIPTION:Class: One\\\\nType: Exam','URL:https://a.example/x']) assert.ok(l.includes(want), want);
    const uid = l.find(x => x.startsWith('UID')); delete state.sent[a.id]; send(a.id, { mx:'Midterm' }); assert.equal(lines(sent[0].text).find(x => x.startsWith('UID')), uid);
    weekly(); send(wed(16), { mx:'mine', mmove:'2030-01-16' }); assert.equal(sent[0].text.match(/BEGIN:VEVENT/g).length, 1); assert.match(sent[0].text, /VALUE=DATE:20300116/); assert.equal(timed(), '01-09 14:30, 01-30 14:30');`);
  await test('an event has the right start and end', `
    const span = o => lines(ics(o)).filter(l => /^DT(START|END)/.test(l)).join(' ');
    assert.equal(span({ time:T1 }), 'DTSTART:20300109T143000 DTEND:20300109T154500'); assert.equal(span({ time:T2 }), 'DTSTART:20300109T090000 DTEND:20300109T100000');
    assert.equal(span({ day:'2030-12-31', time:{ start:'23:30', minutes:90 } }), 'DTSTART:20301231T233000 DTEND:20310101T010000');
    assert.equal(span({ day:'2028-02-29' }), 'DTSTART;VALUE=DATE:20280229 DTEND;VALUE=DATE:20280301');
    assert.equal(ics({}), ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Semester tracker//EN','BEGIN:VEVENT','UID:r|a@semester-tracker','DTSTAMP:20300102T030405Z','SEQUENCE:1893553445',
      'DTSTART;VALUE=DATE:20300109','DTEND;VALUE=DATE:20300110','SUMMARY:Quiz','DESCRIPTION:One','END:VEVENT','END:VCALENDAR',''].join('\\r\\n'));`);
  await test('long names, accents, punctuation and links are written safely', `
    const name = 'Read; é, \\\\ 日本語 🎓 '.repeat(12), text = ics({ name, link:'a.example/x y\\r\\nATTENDEE:z' });
    for (const l of text.split('\\r\\n')) { assert.ok(new Blob([l]).size <= 75, l); assert.ok(!/[\\r\\n\\uFFFD]/.test(l)); }
    assert.ok(text.split('\\r\\n').some(l => new Blob([l]).size > 70)); assert.ok(text.split('\\r\\n').every(l => l.isWellFormed()), 'no character is split');
    const got = lines(text).find(l => l.startsWith('SUMMARY:')).slice(8); assert.ok(got.startsWith('Read\\\\; é\\\\, \\\\\\\\ 日')); assert.equal(got.replace(/\\\\(.)/g, '$1'), name);
    assert.ok(lines(text).includes('URL:https://a.example/x%20y%0D%0AATTENDEE:z')); assert.ok(lines(ics({ name:'a\\r\\nb\\nc' })).includes('SUMMARY:a\\\\nb\\\\nc'));`);

  // ---- types and times together
  await test('turning on a repeat keeps what was just typed, including a new type, and its time', `
    saveType('', { label:'Lab', color:COLORS.Teal }); const lab = SETUP.types[10].id; const all = o => form({ mrc:'one', mrt:lab, mmove:'2030-01-08', ...o });
    state.times.base = T1; all({ mx:'Renamed' }); press('repeat-toggle', 'base'); assert.equal(timed(), '01-08 14:30, 01-15 14:30, 01-22 14:30, 01-29 14:30');
    assert.ok(allItems().filter(timeOf).every(a => a.x === 'Renamed' && a.t === lab)); assert.ok(!find('base'));
    all({ mx:'Mine', mmove:'2030-01-23' }); press('repeat-toggle', 'mine'); assert.match(said, /break/); assert.equal(find('mine').x, 'Mine'); assert.ok(!find('mine').tpl);
    assert.equal(allItems().filter(a => a.x === 'Mine').length, 1);`);
  await test('saving Edit keeps a link and a time it no longer shows, even after a rename', `
    state.links.base = state.links.mine = 'a.example'; state.times.base = state.times.mine = T1;
    for (const id of ['base','mine']) { form({ mx:'New ' + id, mrc:'two', mrt:'quiz', mmove:'2030-01-10' }); press('save-edit', id); const a = allItems().find(a => a.x === 'New ' + id); assert.equal(state.links[a.id], 'a.example'); assert.deepEqual(copy(timeOf(a)), T1); assert.equal(sent.length, 0); }`);
  await test('the calendar window opens over the form, goes back to it, and closes both when done', `
    const box = () => $('#calBox').innerHTML, under = () => $('#overlay').innerHTML; addModal('one','2030-01-08'); form({}); press('cal', ''); assert.match($('#ferr').textContent, /name first/); assert.equal(box(), '');
    form({ mx:'Talk', mc:'one', md:'2030-01-08', mt:'task' }); press('cal', ''); assert.match(box(), /Start time[^]*Length[^]*data-cal-close[^]*Cancel[^]*data-cal-add=""/); assert.ok(under() && $('#overlay').inert);
    press('cal-close'); assert.equal(box(), ''); assert.ok(under() && !$('#overlay').inert); assert.equal(state.custom.length, 1);
    press('cal', ''); type({ mst:'10:00' }); press('cal-add', ''); assert.equal(box() + under(), ''); assert.ok(!$('#app').inert); assert.equal(sent.length, 1); assert.equal(timed(), '01-08 10:00');
    const id = allItems().find(timeOf).id; editModal(id); assert.ok(!/id="mu"|id="mst"|id="mlen"/.test(under())); press('cal', id); assert.match(box(), /value="10:00"/); fail({ status:401 }); assert.ok($('#calBox').hidden); $('#calBox').hidden = false;
    form({ mx:'Talk 2', mrc:'two', mrt:'task', mmove:'2030-01-09' }); press('cal-add', id); assert.equal(find(id).x + find(id).c, 'Talk 2two'); assert.equal(timeOf(find(id)), null); assert.equal(box() + under(), ''); press('cal', 'gone'); assert.equal(said, GONE); assert.equal(box(), '');`);
  await test('a calendar file names an edited type, and removing the type keeps the time', `
    saveType('', { label:'Lab, wet', color:COLORS.Teal }); const lab = SETUP.types[10].id; state.custom[0].t = lab; state.times.mine = T1; form({}); sendToCalendar('mine');
    assert.ok(sent[0].text.includes('Type: Lab\\\\, wet')); deleteType(lab, 'quiz'); assert.deepEqual(copy(timeOf(find('mine'))), T1); sendToCalendar('mine'); assert.ok(sent[1].text.includes('Type: Quiz'));`);

  // ---- syllabus files
  vm.runInContext(`
    let stored = {}, deleted = [], fileFault = null, slowFile = 0, tabs = [], popups = true;
    crypto = { n:0, randomUUID:() => 'file-' + (++crypto.n) };
    sb.storage = { from:() => ({
      upload:async (path, body) => { if (slowFile) await later(slowFile); if (fileFault === 'twice') { stored[path] = body.size; fileFault = null; return { error:{ status:400, message:'The resource already exists' } }; } if (fileFault === 'lost') { stored[path] = body.size; return { error:{ message:'gone' } }; }
        if (fileFault) return { error:fileFault }; stored[path] = body.size; return { error:null }; },
      remove:async paths => { if (fileFault) return { error:{ message:'down' } }; paths.forEach(p => { delete stored[p]; deleted.push(p); }); return { error:null }; },
      createSignedUrl:async path => stored[path] ? { data:{ signedUrl:'signed:' + path } } : { error:fileFault || { status:400, message:'Object not found' } } }) };
    window.open = () => { if (!popups) return null; const w = { location:{ replace:u => { w.url = u; } }, close:() => { w.closed = true; } }; tabs.push(w); return w; };
    const pdf = (name = 'My syllabus.pdf', text = '%PDF-1.7 hello') => Object.assign(new Blob([text]), { name });
    const files0 = () => { stored = {}; deleted = []; fileFault = null; slowFile = 0; tabs = []; popups = true; spare = []; uploading = false; crypto.n = 0; $('#ferr').textContent = ''; };
    const held = () => Object.keys(stored).join();`, page);
  await test('a PDF uploads into its class, opens, is replaced and removed, and only the current file stays', `
    files0(); await uploadPdf('one', pdf()); assert.equal(held(), 'u/file-1.pdf'); assert.deepEqual(copy(db.setup.classes[0].pdf), { path:'u/file-1.pdf', name:'My syllabus.pdf' });
    await viewPdf('one'); assert.equal(tabs[0].url, 'signed:u/file-1.pdf'); assert.equal(tabs[0].opener, null); assert.match(weekBlock(0,''), /data-pdf-view="one"/);
    await uploadPdf('one', pdf('New <b>.pdf')); assert.equal(held(), 'u/file-2.pdf'); rowModal('one'); assert.ok($('#overlay').innerHTML.includes('New &lt;b&gt;.pdf'));
    answer = false; removePdf('one'); assert.ok(CLASSES[0].pdf); answer = true; removePdf('one'); assert.equal(held(), 'u/file-2.pdf', 'kept until the change is saved');
    await flush(); await later(5); assert.equal(held(), ''); assert.equal(db.setup.classes[0].pdf, undefined);`);
  await test('a file that is not a PDF or is too big is refused before it is sent', `
    files0(); await uploadPdf('one', pdf('a.pdf', 'PK not one')); assert.match($('#ferr').textContent, /not a PDF/); await uploadPdf('one', { size:MAX_PDF + 1, name:'big.pdf' }); assert.match($('#ferr').textContent, /50 MB/);
    assert.equal(crypto.n, 0); assert.ok(!uploading && !unsaved());`);
  await test('a failed upload or save keeps the old PDF, and leaves no stray file', `
    files0(); fileFault = 'twice'; await uploadPdf('one', pdf()); assert.equal($('#ferr').textContent, ''); fileFault = { status:400, message:'Bucket not found' }; await uploadPdf('one', pdf('b.pdf')); assert.match($('#ferr').textContent, /setup.sql/);
    fileFault = 'lost'; await uploadPdf('one', pdf('c.pdf')); assert.match($('#ferr').textContent, /reach Supabase/); assert.equal(CLASSES[0].pdf.path, 'u/file-1.pdf'); assert.equal(held(), 'u/file-1.pdf,u/file-3.pdf');
    fileFault = null; state.done.base = 1; await flush(); await later(5); assert.equal(held(), 'u/file-1.pdf');
    failWrites = true; await uploadPdf('one', pdf('d.pdf')); assert.equal(db.setup.classes[0].pdf.path, 'u/file-1.pdf'); assert.equal(held(), 'u/file-1.pdf,u/file-4.pdf');
    failWrites = false; await flush(); await later(5); assert.equal(db.setup.classes[0].pdf.path, 'u/file-4.pdf'); assert.equal(held(), 'u/file-4.pdf');`);
  await test('when another device saves first, its PDF stays and ours is cleaned up', `
    files0(); stored['u/theirs.pdf'] = 1; db.setup.classes[0].pdf = { path:'u/theirs.pdf', name:'t.pdf' }; db.version++; await uploadPdf('one', pdf());
    await later(5); assert.equal(held(), 'u/theirs.pdf'); assert.equal(CLASSES[0].pdf.path, 'u/theirs.pdf'); assert.match(shownClash.join(), /syllabus PDF for One/); assert.ok(!shownClash.join().includes('Edited'));`);
  await test('the form stays locked while a slow upload runs', `
    files0(); slowFile = 40; rowModal('one'); const up = uploadPdf('one', pdf()); await later(10); assert.ok(uploading); press('close'); assert.ok($('#overlay').innerHTML); uploadPdf('one', pdf());
    await up; assert.ok(!uploading); assert.equal(held(), 'u/file-1.pdf'); press('close'); assert.equal($('#overlay').innerHTML, '');`);
  await test('a missing PDF or a blocked tab says so', `
    files0(); $('#app').hidden = false; CLASSES[0].pdf = { path:'u/old.pdf', name:'o.pdf' }; await viewPdf('one'); assert.match($('#ferr').textContent, /Upload it again/); assert.ok(tabs[0].closed);
    stored['u/old.pdf'] = 1; popups = false; await viewPdf('one'); assert.match($('#ferr').textContent, /pop-ups/);`);
  await test('deleting a class deletes its PDF after saving, and importing a class never shares one', `
    files0(); await uploadPdf('one', pdf()); await addNext({ ticks:['one'] }); assert.ok(CLASSES[0].id === 'one' && !CLASSES[0].pdf); deleteRow('one'); await flush(); await later(5); assert.equal(held(), 'u/file-1.pdf');
    await switchTo('r'); deleteRow('one', 'two'); assert.match(asked, /PDF is deleted too/); assert.equal(held(), 'u/file-1.pdf'); await flush(); await later(5); assert.equal(held(), '');`);
  await test('a backup keeps where the PDF is, and refuses an unsafe place', `
    files0(); await uploadPdf('one', pdf()); const b = copy(backupData()); await restoreBackup(file(b)); assert.equal(said, 'Backup restored'); assert.equal(CLASSES[0].pdf.name, 'My syllabus.pdf');
    for (const p of [{ path:'../x.pdf', name:'a' }, { path:'u/a.pdf' }, 'x']) { b.semesters[0].setup.classes[0].pdf = p; said = ''; await restoreBackup(file(b)); assert.match(said, /isn't a tracker backup/); }`);

  await test('viewing a PDF replaced on another device opens the new one, and an ended sign-in asks to sign in', `
    files0(); $('#app').hidden = false; await uploadPdf('one', pdf()); stored = { 'u/new.pdf':1 }; db.setup.classes[0].pdf = { path:'u/new.pdf', name:'new.pdf' }; db.version++;
    await viewPdf('one'); assert.equal(tabs[0].url, 'signed:u/new.pdf'); assert.equal($('#ferr').textContent, '');
    stored = {}; const real = sb.from; sb.from = () => ({ select:async () => ({ error:{ message:'no' }, status:401 }) });
    try { await viewPdf('one'); } finally { sb.from = real; } assert.ok(tabs[1].closed); assert.equal($('#ferr').textContent, ''); assert.match($('#gate').innerHTML, /sign in again/); $('#app').hidden = false;`);
  await test('restoring an older backup keeps the PDF each class has now', `
    files0(); const old = copy(backupData()); await uploadPdf('one', pdf()); const mid = copy(backupData()); await uploadPdf('one', pdf('b.pdf'));
    for (const b of [old, mid]) { await restoreBackup(file(b)); assert.equal(said, 'Backup restored'); assert.equal(db.setup.classes[0].pdf.path, 'u/file-2.pdf'); assert.equal(held(), 'u/file-2.pdf'); assert.ok(!db.setup.classes[1].pdf); }`);
  await test('a backup with a day that is not real is refused, so none can carry code into the page', `
    const good = copy(backupData()), before = JSON.stringify(dbs);
    for (const change of [s => { s.breaks['x"><img src=x>'] = 'Off'; }, s => { s.breaks['2030-02-30'] = 'Off'; }, s => { s.breaks['2030-01-14'] = 5; }, s => { s.start = '2030-01-99'; }, s => { s.assignments[0].d = '2030-13-01'; }]) {
      const b = copy(good); change(b.semesters[0].setup); said = ''; await restoreBackup(file(b)); assert.match(said, /isn't a tracker backup/, String(change)); }
    assert.equal(JSON.stringify(dbs), before); await restoreBackup(file(good)); assert.equal(said, 'Backup restored');`);

  // ---- moving a deleted class's tasks, importing repeats, colors
  await test('deleting a class can move its tasks, and nothing about them changes but the class', `
    state.template = { one:{ mon:[{ x:'A', t:'task', time:T1 }, { x:'Old', t:'quiz', until:'2030-01-07' }] }, two:{ mon:[{ x:'B', t:'task' }] } }; const mon = d => 'tpl|one|mon|0|2030-01-' + d;
    ['base','mine','final',mon(14)].forEach(i => state.done[i] = 1); state.links[mon(21)] = 'a.example'; state.moved[mon(21)] = '2030-01-22'; state.times[mon(28)] = T2; state.recat['tpl|two|mon|0|2030-01-21'] = { c:'one' };
    const look = () => JSON.stringify(sorted(allItems().map(a => [a.id, a.d, a.t, a.x, isDone(a.id), state.links[a.id], timeOf(a)]))), was = look(), coins = coinBalance();
    replaceRowModal('one'); assert.match($('#overlay').innerHTML, /Move to Two/); deleteRow('one', 'two'); assert.equal(downloads, 1); assert.match(asked, /move its 9 tasks \\(4 finished\\) to “Two”/);
    assert.equal(look(), was); assert.equal(coinBalance(), coins); assert.ok(allItems().every(a => a.c === 'two')); assert.equal(CLASSES.length, 1);
    await flush(); adoptAll(copy(dbs)); assert.equal(look(), was); const b = copy(backupData()); await restoreBackup(file(b)); assert.equal(look(), was);
    state.custom.push(item('again','2030-01-14',{ c:'two', x:'A', custom:true })); assert.match(repeatProblem(find('again')), /already repeats/);
    toggleRepeat(find(mon(14))); assert.deepEqual([...allItems().filter(a => a.x === 'A' && a.id !== 'again').map(a => a.d)], ['2030-01-07','2030-01-14']);`);
  await test('a repeat that moved away survives its old class coming back and being deleted again', `
    state.template = { one:{ mon:[{ x:'A', t:'task' }] } }; deleteRow('one', 'two'); const back = () => { SETUP.classes.push({ id:'one', name:'One', full:'One', color:'#fff' }); applySetup(SETUP); };
    back(); state.custom.push(item('new','2030-01-07',{ x:'N', custom:true })); toggleRepeat(find('new')); assert.equal(repeats().length, 8); state.done['tpl|one|mon|0|2030-01-14'] = state.removed['tpl|one|mon|0|2030-01-21'] = 1;
    deleteRow('one'); assert.ok(!find('tpl|one|mon|0|2030-01-21'), 'a week deleted from it stays deleted'); assert.equal(templateItems().map(a => a.x + a.c).join(), 'Atwo,Atwo,Atwo,Atwo'); assert.ok(isDone('tpl|one|mon|0|2030-01-14')); back(); deleteRow('two'); assert.equal(allItems().length, 0);`);
  await test('a backup without the class a repeat moved to drops only that repeat', `
    const p = { ...blankState(), template:{ one:{ mon:[{ x:'A', t:'task', c:'gone' }, { x:'B', t:'task' }] }, gone:{ tue:[{ x:'C', t:'task' }, { x:'D', t:'task', c:'two' }] } }, done:{ 'tpl|one|mon|1|2030-01-07':1 } };
    await restoreBackup(file(p)); assert.equal([...new Set(templateItems().map(a => a.x + a.c))].sort().join(), 'Bone,Dtwo'); assert.ok(isDone('tpl|one|mon|1|2030-01-07'));`);
  await test('weekly repeats are imported only where ticked, from the first week, with their time', `
    state.template = { one:{ mon:[{ x:'A', t:'quiz', time:T1, from:'2030-01-14' }, { x:'Old', t:'task', until:'2030-01-07' }] }, two:{ tue:[{ x:'B', t:'task' }, { x:'M', t:'task', c:'one' }] } }; await flush();
    assert.match(importPicks(row, []), /one\\|repeats/); await addNext({ ticks:['one','one|repeats','two'] }); assert.equal(CLASSES.length, 2);
    assert.equal(allItems().map(a => a.x + a.d.slice(5)).join(), 'A03-04,A03-11,A03-18,A03-25,M03-05,M03-12,M03-19,M03-26'); assert.ok(allItems().every(a => a.c === 'one' && !isDone(a.id))); assert.equal(timeOf(allItems()[0]).start, '14:30');
    await flush(); assert.equal(dbs[1].progress.template.one.mon.length, 1);
    const was = [SETUP.start, SETUP.weeks]; type({ sn:'Next term', sf:'2030-02-25', sl:'2030-03-31' }); saveSemester(); assert.ok(allItems().some(a => a.x === 'A' && a.d === '2030-02-25'), 'an earlier first week gets them too'); Object.assign(SETUP, { start:was[0], weeks:was[1] }); applySetup(SETUP);
    deleteRow('one'); TODAY = '2030-03-12'; deleteType('quiz', 'read'); importInto(SETUP, state, rows[0], ['one','one|repeats']); applySetup(SETUP); assert.equal(allItems().map(a => a.x + a.d.slice(5) + a.t).join(), 'A03-18task,A03-25task,M03-12task,M03-19task,M03-26task');`);
  await test('any color a person picks gives type text that reads well', `
    const rgb = h => [1,3,5].map(i => parseInt(h.slice(i, i+2), 16) / 255), light = l => l.map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126,.7152,.0722][i], 0);
    ['#000000','#ffffff','#0000ff','#ff0000','#3a0050','#ffff00'].forEach(c => { const t = tint(c); assert.match(t.fg, /^#[0-9a-f]{6}$/); assert.ok((light(rgb(t.fg)) + .05) / (light(rgb(c).map((v, i) => v*.13 + rgb('#31353F')[i]*.87)) + .05) >= 4.4, c + t.fg); });
    assert.match(colorPicks('#123456', []), /id="rmine" value="#123456".*checked/); assert.match(colorPicks(COLORS.Blue, []), /id="rmine".*hidden/);`);

  // ---- new shop items
  await test('the new shop items are in the newer list only, and the hat needs the duckling', `
    const extra = ['theme_sky','theme_gold','petals','stars','duck_hat','cat']; assert.ok(!SHOP.some(i => extra.includes(i.id))); await addNext(); assert.equal(SHOP.filter(i => extra.includes(i.id)).reduce((s, i) => s + i.price, 0), 810);
    for (let i = 0; i < 700; i++) { state.custom.push(item('e' + i,'2030-03-04',{ t:'exam', custom:true })); state.done['e' + i] = 1; }
    press('buy', 'duck_hat'); assert.ok(!owns('duck_hat')); assert.match(shopPage(), /Needs the duckling/); press('buy', 'duck'); press('buy', 'duck_hat'); assert.ok(owns('duck_hat'));
      assert.equal(petsNow().length, 1); press('buy', 'cat'); assert.equal(petsNow().length, 2); press('buy', 'theme_gold'); assert.equal(state.shop.accent, 'gold');
      press('buy', 'particles'); press('buy', 'petals'); assert.ok(active('petals') && !active('particles')); press('set-active', 'particles'); assert.ok(active('particles') && !active('petals'));
      press('set-active', 'particles'); assert.ok(!active('particles') && !active('petals'));`);
  await test('the page uses the color the shop shows, and goes back to blue when it is not owned', `
    const set = {}, was = document.body.style; $('#tabs').children = []; document.body.style = { setProperty:(k, v) => { set[k] = v; }, removeProperty:k => { delete set[k]; } };
    try { await addNext(); saveRow('', { name:'New', color:'#fff' }); for (const i of SHOP.filter(i => i.cat === 'accent')) { state.shop = { owned:[i.id], accent:i.id.slice(6), active:{} }; draw(); assert.equal(set['--accent'], i.hue); }
      state.shop.owned = []; draw(); assert.equal(set['--accent'], undefined); } finally { document.body.style = was; }`);

  // ---- small changes
  await test('a break can cover several days, shows as one line, and is removed as one', `
    const add = (bd, be, bn = 'Spring break') => { $('#ferr').textContent = ''; type({ bd, be, bn }); addBreak(); return $('#ferr').textContent; };
    state.template = { one:{ fri:[{ x:'A', t:'task' }], mon:[{ x:'M', t:'task' }] } }; state.done['tpl|one|fri|0|2030-01-11'] = 1; state.moved['tpl|one|mon|0|2030-01-14'] = '2030-01-16';
    assert.equal(add('2030-01-10', '2030-01-14'), ''); assert.equal(Object.keys(SETUP.breaks).sort().join(), '2030-01-10,2030-01-11,2030-01-13,2030-01-14,2030-01-23');
    assert.deepEqual([...allItems().filter(a => 'AM'.includes(a.x) && a.d > '2030-01-08' && a.d < '2030-01-17').map(a => a.x + a.d.slice(-2) + isDone(a.id))].sort(), ['A11true','M16false']);
    assert.deepEqual(copy(breakRuns()), [{ from:'2030-01-10', to:'2030-01-14', name:'Spring break' }, { from:'2030-01-23', to:'2030-01-23', name:'Break' }]); assert.match($('#overlay').innerHTML, /Jan 10 – Jan 14 · Spring break/);
    assert.equal(add('2030-01-15', '2030-01-15', 'Other'), ''); assert.equal(breakRuns().length, 3); press('break-remove', '2030-01-10|2030-01-14'); assert.equal(Object.keys(SETUP.breaks).sort().join(), '2030-01-15,2030-01-23');
    const before = snapshot(); assert.match(add('2030-01-20', '2030-01-18'), /before the first/); assert.match(add('2030-01-30', '2030-02-09'), /not all in this/); assert.match(add('2030-01-19', '2030-01-19'), /Saturdays/); assert.match(add('2030-01-21', '', ''), /name/); assert.equal(snapshot(), before);`);
  await test('dropping a task changes its class, its day, or both, and keeps its checkmark', `
    state.template = { one:{ mon:[{ x:'A', t:'task' }] } }; const wk = 'tpl|one|mon|0|2030-01-14'; state.done.base = state.done.mine = state.done[wk] = 1; const at = id => find(id).c + find(id).d.slice(-2) + isDone(id);
    assert.equal(dropItem('mine', '2030-01-09', 'two'), 'Two'); assert.equal(at('mine'), 'two09true'); assert.equal(dropItem('base', '2030-01-08', 'two'), 'Two'); assert.equal(at('base'), 'two08true');
    assert.equal(dropItem('base', '2030-01-10', 'one'), 'One, Thu 1/10'); assert.equal(at('base'), 'one10true'); assert.equal(state.recat.base, undefined);
    assert.equal(dropItem(wk, '2030-01-15', 'two'), 'Two, Tue 1/15'); assert.equal(at(wk), 'two15true'); assert.equal(find('tpl|one|mon|0|2030-01-21').c, 'one');
    assert.equal(dropItem('mine', '2030-01-10'), 'Thu 1/10'); assert.equal(at('mine'), 'two10true'); assert.equal(dropItem('mine', '2030-01-10', 'two'), ''); assert.equal(dropItem('gone', '2030-01-10', 'two'), '');
    state.recat.final = { t:'quiz' }; dropItem('final', '2030-01-30', 'two'); assert.deepEqual(copy(state.recat.final), { t:'quiz', c:'two' }); assert.match(weekBlock(0,''), /data-cellday="2030-01-08" data-cls="two"/); assert.match(weekBlock(0,''), /class="dayrow" data-cls="two"/);`);
  await test('all-time assignments adds every semester, from any of them', `
    state.done.base = state.done.mine = 1; assert.deepEqual([...allTime()], [2, 3]); await addNext(); assert.deepEqual([...allTime()], [2, 3]); saveRow('', { name:'New', color:'#fff' });
    state.custom.push(item('n','2030-03-04',{ c:CLASSES[0].id, custom:true })); state.done.n = 1; assert.deepEqual([...allTime()], [3, 4]); assert.match(statsPage(), /All-time assignments.*>3<[^]*of 4 · 2 semesters/); assert.ok(!statsPage().includes('Next exam')); await switchTo('r'); assert.deepEqual([...allTime()], [3, 4]); assert.equal(totalDone(), 2);`);
  await test('the class form goes back to where it was opened from', `
    const save1 = () => { type({ rn:'Uno' }); $('[name=rcolor]:checked').value = '#ffffff'; press('row-save', 'one'); return $('#overlay').innerHTML; };
    fromList = false; rowModal('one'); assert.equal(save1(), ''); fromList = true; rowModal('one'); assert.match(save1(), /<h3>Classes/); fromList = false; deleteRow('one'); assert.equal($('#overlay').innerHTML, '');`);
  await test('a PDF chosen while adding a class uploads once the class exists, and a bad one leaves the class', `
    files0(); fromList = false; const add = async (rn, f) => { rowModal(''); newPdf = f; type({ rn }); $('[name=rcolor]:checked').value = '#ffffff'; press('row-save', ''); await later(20); return CLASSES[CLASSES.length-1]; };
    let c = await add('Bio', pdf('bio.pdf')); assert.equal(c.name, 'Bio'); assert.equal(c.pdf.name, 'bio.pdf'); assert.equal(held(), c.pdf.path); assert.equal($('#overlay').innerHTML, ''); assert.equal(db.setup.classes[2].pdf.name, 'bio.pdf');
    await later(5); c = await add('Chem', pdf('x.pdf', 'nope')); assert.equal(c.name, 'Chem'); assert.ok(!c.pdf); assert.match($('#ferr').textContent, /not a PDF/); assert.match($('#overlay').innerHTML, /Edit class/);
    await later(5); c = await add('Art', null); assert.ok(!c.pdf); assert.equal($('#overlay').innerHTML, '');`);
  await test('the semester menu lists every semester and opens the one picked', `
    await addNext({ sn:'<b>Next' }); assert.match($('#semesterPick').innerHTML, /data-sem="r"[^]*Jan 7 – Feb 3[^]*data-sem="r2" class="on"[^]*&lt;b&gt;Next[^]*data-sem="new"/); press('sem', 'r'); await later(20); assert.equal(row.id, 'r'); press('sem', 'new'); assert.match($('#overlay').innerHTML, /Add a semester/);`);
  await test('a task can repeat from the moment it is added, with a time and a calendar file for its first day', `
    const add = (how, o) => { $('#calBox').innerHTML = how === 'cal-add' ? 'open' : ''; form({ mc:'one', mt:'task', ...o }); $('#mrep').dataset.on = '1'; press(how, ''); };
    add('save-add', { mx:'Club', md:'2030-01-08' }); assert.equal(templateItems().map(a => a.x + a.d.slice(5)).join(), 'Club01-08,Club01-15,Club01-22,Club01-29'); assert.equal(state.custom.length, 1); assert.match(said, /every Tuesday/);
    add('cal-add', { mx:'Lab', md:'2030-01-10', mst:'14:30', mlen:'75' }); assert.equal(timed(), '01-10 14:30, 01-17 14:30, 01-24 14:30, 01-31 14:30'); assert.equal(sent.length, 1); assert.match(sent[0].text, /DTSTART:20300110T143000/); assert.equal(sent[0].text.match(/BEGIN:VEVENT/g).length, 1);
    const before = snapshot(); add('save-add', { mx:'Club', md:'2030-01-15' }); assert.match($('#ferr').textContent, /already repeats/); add('cal-add', { mx:'Off', md:'2030-01-23' }); assert.match($('#calErr').textContent, /break/); assert.equal(sent.length, 0); assert.equal(snapshot(), before);
    TODAY = '2030-01-20'; add('save-add', { mx:'Late', md:'2030-01-11' }); assert.equal(allItems().filter(a => a.x === 'Late').map(a => a.d.slice(5)).sort().join(), '01-11,01-25,02-01');
    delete $('#mrep').dataset.on; form({ mx:'Once', mc:'one', mt:'task', md:'2030-01-25' }); press('save-add'); assert.equal(allItems().filter(a => a.x === 'Once').length, 1);
    const b = { dataset:{}, classList:{ toggle(){} }, setAttribute(k, v) { this[k] = v; } }, tap = () => click({ target:{ matches:() => false, closest:s => s === '[data-repeat-new]' ? b : null } }); tap(); assert.ok(b.dataset.on && b['aria-checked']); tap(); assert.ok(!b.dataset.on && !b['aria-checked']);`);
  await test('the calendar button becomes Change time once a task was sent, and stays that way after a rename or a repeat', `
    const button = id => { editModal(id); return $('#overlay').innerHTML.includes('>Add to calendar<'); }, send = (id, o) => { form({ mx:'base', mrc:'one', mrt:'task', mmove:'2030-01-08', ...o }); press('cal-add', id); };
    assert.ok(button('base')); send('base', { mlen:'5' }); assert.ok(button('base')); send('base'); assert.ok(!button('base')); assert.ok(button('mine')); await flush(); assert.equal(db.progress.sent.base, 'base');
    form({ mx:'New', mrc:'two', mrt:'quiz', mmove:'2030-01-10' }); press('save-edit', 'base'); let id = allItems().find(a => a.x === 'New').id; assert.ok(!button(id)); assert.ok(!state.sent.base);
    id = toggleRepeat(find(id)); assert.ok(!button(id)); assert.ok(button(allItems().filter(a => a.x === 'New')[1].id));
    const old = blankState(); delete old.sent; const b = parseBackup(JSON.stringify({ format:2, setup:SAMPLE, progress:old })); assert.deepEqual(copy(b[0].progress.sent), {}); assert.throws(() => parseBackup(JSON.stringify({ format:2, setup:SAMPLE, progress:{ ...blankState(), sent:3 } })));
    saveRow('', { name:'Three', color:'#ffffff' }); state.sent['tpl|two|mon|7|2030-01-07'] = 1; deleteRow('two'); assert.deepEqual(copy(state.sent), {});`);
  await test('the garbage can deletes at once, only that day, and undo brings everything back', `
    state.links.mine = 'a'; state.sent.mine = 1; state.times.mine = T1; state.done.mine = 1; save(); assert.match(itemHTML(find('mine')), /class="bin" data-bin="mine" aria-label="Delete mine"/);
    const before = snapshot(); asked = ''; press('bin', 'mine'); assert.equal(asked, ''); assert.match(said, /Deleted “mine”/); assert.ok(!find('mine') && !state.links.mine && !state.sent.mine && !state.times.mine && !state.done.mine); undo(); assert.equal(snapshot(), before);
    weekly(); save(); const n = allItems().length; press('bin', wed(16)); assert.equal(allItems().length, n - 1); assert.ok(!find(wed(16)) && find(wed('09'))); press('undo'); assert.equal(allItems().length, n); press('bin', 'gone'); assert.equal(said, GONE);
    editModal('base'); press('remove', 'base'); assert.equal(asked, ''); assert.ok(!find('base')); assert.equal($('#overlay').innerHTML, '');`);
  await test('dropdowns hold the current choice, fall back to the first, and the day sits above the weekly switch', `
    const order = () => [...$('#overlay').innerHTML.matchAll(/id="(m\\w+)"/g)].map(m => m[1]).join(); addModal('two', '2030-01-09'); assert.equal(order(), 'mx,mc,mt,md,mrep'); assert.match($('#overlay').innerHTML, /id="mc" data-label="Row" value="two"[^]*id="md" data-label="Day" value="2030-01-09"/); assert.ok(!$('#overlay').innerHTML.includes('<select'));
    editModal('base'); assert.equal(order(), 'mx,mrc,mrt,mmove'); assert.match(dropdown('x', 'L', [['a','A'],['b','B']], 'zz'), /<summary aria-label="L: A">A<[^]*value="a"/); assert.match(dropdown('x', 'L', [], 'a'), /value=""/);`);
  await test('Change time saves the new time and sends a newer file for the same event', `
    const go = (id, o) => { form({ mx:'base', mrc:'one', mrt:'task', mmove:'2030-01-08', ...o }); press('cal-add', id); }, uid = () => lines(sent[0].text).find(x => x.startsWith('UID')); go('base', { mst:'10:00' }); assert.equal(sent.length, 1); const first = uid();
    editModal('base'); assert.match($('#overlay').innerHTML, />Change time</); press('cal', 'base'); assert.match($('#calBox').innerHTML, /<h3>Change time<[^]*value="10:00"[^]*>Save</);
    go('base', { mst:'14:30', mlen:'75' }); assert.equal(sent.length, 1); assert.equal(uid(), first); assert.match(sent[0].text, /DTSTART:20300108T143000/); assert.equal(timed(), '01-08 14:30'); assert.equal($('#calBox').innerHTML + $('#overlay').innerHTML, '');
    const seq = s => +ics({}).match(/SEQUENCE:(\\d+)/)[1]; assert.equal(seq(), Date.UTC(2030, 0, 2, 3, 4, 5) / 1000);`);
  await test('undo steps back through every kind of change, saves, and stops at the start', `
    const steps = [snapshot()], step = () => { save(); assert.notEqual(snapshot(), steps[steps.length-1]); steps.push(snapshot()); };
    state.done.base = 1; step(); dropItem('mine', '2030-01-10', 'two'); step(); saveRow('', { name:'New', color:'#ffffff' }); step(); toggleRepeat(find('base')); step(); state.shop.owned.push('x'); step(); type({ bn:'Trip', bd:'2030-01-15', be:'2030-01-16' }); addBreak(); steps.push(snapshot()); closeModal(); deleteRow('two'); steps.push(snapshot()); closeModal();
    save(); save(); assert.equal(past.length, steps.length - 1); await flush(); const v = db.version;
    while (steps.length > 1) { steps.pop(); undo(); assert.equal(snapshot(), steps[steps.length-1]); } assert.equal(said, 'Undone'); undo(); assert.equal(said, 'Nothing to undo'); await flush(); assert.equal(pack(db.setup, db.progress), steps[0]); assert.ok(db.version > v);`);
  await test('undo waits for an open window, forgets other semesters and devices, and keeps 50 steps', `
    state.done.base = 1; save(); editModal('mine'); undo(); assert.match(said, /Close this window/); assert.ok(isDone('base')); closeModal();
    await flush(); await addNext(); undo(); assert.equal(said, 'Nothing to undo'); await switchTo('r'); undo(); assert.equal(said, 'Nothing to undo'); assert.ok(isDone('base'));
    state.done.mine = 1; save(); await flush(); Object.assign(dbs[0], { version:dbs[0].version + 1, progress:{ ...copy(dbs[0].progress), done:{} } }); await refresh(); undo(); assert.equal(said, 'Nothing to undo'); assert.ok(!isDone('mine'));
    for (let i = 0; i < 60; i++) { state.done['t' + i] = 1; save(); } assert.equal(past.length, 50);`);
  await test('undo never brings back a PDF that was deleted or drops the current one', `
    files0(); state.done.base = 1; save(); await uploadPdf('one', pdf('a.pdf')); closeModal(); const a = CLASSES[0].pdf.path; save(); assert.equal(past.length, 1); undo(); assert.ok(!isDone('base')); assert.equal(CLASSES[0].pdf.path, a); await settled(); assert.equal(held(), a); undo(); assert.equal(said, 'Nothing to undo');
    state.done.base = 1; save(); removePdf('one'); closeModal(); undo(); assert.ok(!isDone('base')); assert.ok(!CLASSES[0].pdf); await settled(); await later(5);
    await uploadPdf('one', pdf('b.pdf')); closeModal(); deleteRow('one'); closeModal(); undo(); assert.equal(CLASSES[0].name, 'One'); assert.ok(!CLASSES[0].pdf); assert.ok(find('base')); await settled(); await later(5); assert.equal(held(), '');`);
  await test('a class deleted on another device cannot be chosen, in either form or the calendar window', `
    await flush(); dbs[0] = { ...copy(dbs[0]), version:dbs[0].version + 1 }; dbs[0].setup.classes = dbs[0].setup.classes.filter(c => c.id !== 'two'); await refresh(); const before = snapshot();
    form({ mx:'Lost', mc:'two', md:'2030-01-08', mt:'task' }); press('save-add'); assert.match($('#ferr').textContent, /class was deleted/); form({ mx:'base', mrc:'two', mrt:'task', mmove:'2030-01-08' }); press('save-edit', 'base'); assert.match($('#ferr').textContent, /class was deleted/);
    calendarModal('base'); press('cal-add', 'base'); assert.match($('#calErr').textContent, /class was deleted/); assert.equal(sent.length, 0); assert.equal(snapshot(), before);`);
  await test('undoing a new class deletes its PDF too', `
    files0(); fromList = false; rowModal(''); newPdf = pdf('bio.pdf'); type({ rn:'Bio' }); $('[name=rcolor]:checked').value = '#ffffff'; press('row-save', ''); await later(20); assert.ok(held());
    undo(); assert.equal(CLASSES.length, 2); await settled(); await later(5); assert.equal(held(), '');`);
  await test('a calendar event keeps its id after a rename and after turning on a repeat', `
    const go = (id, o) => { form({ mx:'base', mrc:'one', mrt:'task', mmove:'2030-01-08', ...o }); press('cal-add', id); return lines(sent[0].text).find(x => x.startsWith('UID')); }, first = go('base');
    assert.equal(go('base', { mx:'New' }), first); const id = toggleRepeat(allItems().find(a => a.x === 'New')); assert.equal(go(id, { mx:'New', mst:'10:00' }), first); const other = allItems().filter(a => a.x === 'New')[1]; assert.notEqual(go(other.id, { mx:'New', mmove:other.d }), first);`);
})();
