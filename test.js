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
  render = showTracker = () => {};
  let said = '', asked = '', answer = true, downloads = 0;
  toast = text => { said = text; }; confirm = text => { asked = text; return answer; }; downloadBackup = () => { downloads++; };
  let shownClash = null; conflictModal = list => { shownClash = list; };
  const later = ms => new Promise(r => setTimeout(r, ms));
  const item = (id, d, more) => ({ id, c:'one', d, t:'task', x:id, ...more });
  const SAMPLE = { title:'Test term', start:'2030-01-07', weeks:4, breaks:{ '2030-01-23':'Break' },
    classes:[{ id:'one', name:'One', full:'One', color:'#fff' }, { id:'two', name:'Two', full:'Two', color:'#fff' }],
    assignments:[item('base','2030-01-08'), item('final','2030-01-30',{ t:'exam', final:true })],
    achievements:{ ladder:{}, extra:[] } };
  // A one-row database that obeys the same "only if the version matches" rule.
  let db, replyDelay = 0;
  const copy = v => JSON.parse(JSON.stringify(v));
  window.supabase = {};
  sb = { from:() => {
    let patch = null; const match = {};
    const q = { select:() => q, order:() => q, limit:() => q, eq:(k, v) => (match[k] = v, q), update:p => (patch = p, q),
      maybeSingle:async () => {
        const hit = Object.keys(match).every(k => db[k] === match[k]);
        if (hit && patch) Object.assign(db, copy(patch));
        const data = hit ? copy(db) : null;
        if (!patch && replyDelay) await later(replyDelay);
        return { data, status:200 };
      } };
    return q;
  }, auth:{ signInWithPassword:async () => ({ data:{ user:{ id:'u' } } }) } };
  const fresh = () => {
    clearTimeout(saveTimer); shownClash = null; replyDelay = 0; row = null; closeModal(); TODAY = '2030-01-07'; said = asked = ''; answer = true; downloads = 0;
    db = { id:'r', user_id:'u', version:1, setup:SAMPLE, progress:{ ...blankState(), custom:[item('mine','2030-01-09',{ custom:true })] } };
    db = copy(db); adopt(copy(db));
  };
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
})();
