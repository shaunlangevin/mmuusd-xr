// The exhibit inside an emulated Quest 3 (IWER), driven like a student and a teacher would.
import { ok, eq, near, page, ready, room, aim, trigger, sleep, pageErrors } from './lib/helpers.mjs';

const CP = [0.2, 1.3, -0.2];   // where the student holds the controller
const btn = (p, obj, id) => p.evaluate(([o, id]) => window.__dbg[o].buttonWorld(id)?.toArray(), [obj, id]);
const press = async (p, obj, id) => { const at = await btn(p, obj, id); ok(at, `${obj} has no "${id}" button`); await aim(p, CP, at); await trigger(p); };
const st = (p) => p.evaluate(() => { const D = window.__dbg, s = D.state(), t = D.tourState(); return { open: s.openIndex, panel: s.panel, tb: s.toolbarItems, btns: D.panel.buttons.map((b) => b.id), touring: t.touring, step: t.tourStep, frozen: t.frozen, room: t.room, notice: D.noticeState().phase, playing: s.playing, rotY: s.rotY }; });
// recentre simulation + "anchor lost" switch, installed before the page loads
const ANCHOR_TOOLS = `
  const orig = XRFrame.prototype.getPose;
  XRFrame.prototype.getPose = function (space, base) {
    const pose = orig.call(this, space, base), a = window.__dbg && window.__dbg.anchorObj && window.__dbg.anchorObj();
    if (!pose || !window.__W || !a || space !== a.anchorSpace) return pose;
    const { THREE } = window.__dbg, M = new THREE.Matrix4().fromArray(pose.transform.matrix).premultiply(window.__W);
    const pp = new THREE.Vector3(), qq = new THREE.Quaternion(), ss = new THREE.Vector3(); M.decompose(pp, qq, ss);
    return { transform: new XRRigidTransform({ x: pp.x, y: pp.y, z: pp.z }, { x: qq.x, y: qq.y, z: qq.z, w: qq.w }) };
  };
  const desc = Object.getOwnPropertyDescriptor(XRFrame.prototype, 'trackedAnchors');
  Object.defineProperty(XRFrame.prototype, 'trackedAnchors', { get() { const s = desc.get.call(this), dead = window.__deadAnchor; return dead ? new Set([...s].filter((a) => a !== dead)) : s; } });`;

export default (test) => {
  test('VR gallery: open a dot, hide it, bring it back, close it', async () => {
    const p = await page({ xr: true });
    await ready(p, '?room=off&practice=off&notice=off');
    await p.click('#btn-vr'); await sleep(2000);
    eq((await st(p)).tb, ['left', 'right', 'move', 'options', 'exit'], 'toolbar');
    const m0 = await p.evaluate(() => window.__dbg.markers[0].position.toArray());
    await aim(p, CP, m0); await trigger(p);
    let s = await st(p); eq(s.open, 0, 'pointing at dot 1 opens it'); ok(s.panel, 'panel visible');
    await press(p, 'handle', 'hide');
    ok(await p.evaluate(() => window.__dbg.tab.mesh.visible && !window.__dbg.panel.mesh.visible), 'Hide leaves a small tab');
    await press(p, 'tab', 'show');
    ok(await p.evaluate(() => window.__dbg.panel.mesh.visible), 'the tab brings it back');
    await press(p, 'panel', 'next'); eq((await st(p)).open, 1, 'Next opens dot 2');
    await press(p, 'panel', 'close'); eq((await st(p)).open, -1, 'Close');
    eq(pageErrors(p), [], 'page errors');
    await p.close();
  });

  test('grab bar: drag a panel and later panels open there', async () => {
    const p = await page({ xr: true });
    await ready(p, '?room=off&practice=off&notice=off');
    await p.click('#btn-vr'); await sleep(2000);
    await aim(p, CP, await p.evaluate(() => window.__dbg.markers[0].position.toArray())); await trigger(p);
    const before = await p.evaluate(() => window.__dbg.rig.position.toArray());
    await aim(p, CP, await btn(p, 'handle', 'grab'));
    await p.evaluate(() => window.__xr.controllers.right.updateButtonValue('trigger', 1)); await sleep(300);
    for (let k = 1; k <= 6; k++) await aim(p, CP, [0.9 - k * 0.3, 1.45, -0.9]);
    await sleep(400); await p.evaluate(() => window.__xr.controllers.right.updateButtonValue('trigger', 0)); await sleep(400);
    const g = await p.evaluate(() => window.__dbg.grabState());
    ok(g.placePref, 'the spot is remembered');
    const after = await p.evaluate(() => window.__dbg.rig.position.toArray());
    ok(Math.hypot(after[0] - before[0], after[2] - before[2]) > 0.3, 'the panel moved');
    await press(p, 'panel', 'next'); await sleep(300);
    const next = await p.evaluate(() => window.__dbg.rig.position.toArray());
    ok(Math.hypot(next[0] - after[0], next[2] - after[2]) < 0.2, 'the next panel opens where the student put the last one');
    await p.close();
  });

  test('guided tour: notice, reveal, narration, next, end', async () => {
    const p = await page({ xr: true });
    await ready(p, '?headset=2&exhibit=hammurabi');
    const send = room(p, 'south');
    await send({ practice: false });
    await p.click('#btn-vr'); await sleep(2000);
    const now = Date.now();
    await send({ tour: true, tourDot: 1, tourAt: now }, 1500);
    let s = await st(p); eq([s.touring, s.open, s.notice], [true, 0, true], 'step 1 opens with the look-closely prompt'); eq(s.tb, [], 'no turning during a tour');
    const rot = s.rotY;
    await p.evaluate(() => window.__xr.controllers.right.updateAxes('thumbstick', 0.9, 0)); await sleep(500); await p.evaluate(() => window.__xr.controllers.right.updateAxes('thumbstick', 0, 0));
    eq((await st(p)).rotY, rot, 'the thumbstick cannot turn the stone during a tour');
    await send({ reveal: 1, revealAt: Date.now() }); s = await st(p); eq(s.notice, false, 'teacher reveals the reading'); ok(s.btns.includes('listen'), 'Listen is there');
    await send({ tourDot: 2, tourAt: Date.now() + 5 }, 1500); s = await st(p); eq([s.open, s.notice], [1, true], 'next step starts with the prompt again');
    await send({ narrate: 2, narrateAt: Date.now() + 10 }); s = await st(p); eq(s.notice, false, 'narration reveals the reading');
    await send({ tour: false, tourAt: Date.now() + 20 }); s = await st(p); eq(s.touring, false, 'tour ended'); eq(s.tb, ['left', 'right', 'move', 'options', 'exit'], 'toolbar back');
    await p.close();
  });

  test('auto-play and the console\'s three play buttons (prompt, reading, Tell me more)', async () => {
    const p = await page({ xr: true });
    await ready(p, '?headset=2&exhibit=hammurabi');
    const send = room(p, 'south');
    await send({ practice: false, mode: 'seated' });   // seated: the stone turns each step to face the student, so every step opens
    await p.click('#btn-vr'); await sleep(2000);
    await p.waitForFunction(() => window.__dbg.state().noticeAudio.en.filter(Boolean).length === 9, null, { timeout: 20000 });
    // playback starts a moment late in the emulator, so wait (up to 8 s) for the expected clip before checking
    const playingSoon = (kind) => p.waitForFunction((k) => { const s = window.__dbg.state(); return s.playing && s.playingKind === k; }, kind, { timeout: 8000 }).catch(() => {});
    const openSoon = (i) => p.waitForFunction((i) => window.__dbg.state().openIndex === i, i, { timeout: 8000 }).catch(() => {});
    const au = () => p.evaluate(() => { const s = window.__dbg.state(); return { open: s.openIndex, playing: s.playing, kind: s.playingKind, expanded: s.expanded, btns: window.__dbg.panel.buttons.map((b) => b.id) }; });
    // without auto-play: a tour step opens silently, with a Listen button on the prompt
    await send({ tour: true, tourDot: 2, tourAt: Date.now() }, 1500);
    await openSoon(1); await sleep(300);
    let a = await au(); eq([a.open, a.playing], [1, false], 'no auto-play: silent'); ok(a.btns.includes('listen'), 'Listen on the prompt');
    await send({ narrate: 2, narrateKind: 'notice', narrateAt: Date.now() }, 900);
    await playingSoon('notice');
    a = await au(); eq([a.playing, a.kind], [true, 'notice'], 'teacher plays the prompt; the reading stays hidden');
    ok(await p.evaluate(() => window.__dbg.noticeState().phase), 'still on the prompt');
    await send({ narrate: 2, narrateKind: 'more', narrateAt: Date.now() + 5 }, 900);
    await playingSoon('more');
    a = await au(); eq([a.playing, a.kind, a.expanded], [true, 'more', true], 'teacher plays Tell me more: it opens and plays');
    // with auto-play for the room
    await send({ autoPlay: true, tourDot: 3, tourAt: Date.now() + 10 }, 1800);
    await openSoon(2); await sleep(300);
    await playingSoon('notice');
    a = await au(); eq([a.open, a.playing, a.kind], [2, true, 'notice'], 'auto-play: the prompt starts by itself');
    await send({ reveal: 3, revealAt: Date.now() + 20 }, 900);
    await playingSoon('main');
    a = await au(); eq([a.playing, a.kind], [true, 'main'], 'revealing the reading starts its recording');
    await send({ autoPlay: null, access: { h2: 'a' }, tourDot: 4, tourAt: Date.now() + 30 }, 1800);
    await openSoon(3); await sleep(300);
    await playingSoon('notice');
    a = await au(); eq([a.open, a.playing, a.kind], [3, true, 'notice'], 'auto-play for just this headset works too');
    await send({ access: null, tourDot: 5, tourAt: Date.now() + 40 }, 1800);
    await openSoon(4); await sleep(300);
    a = await au(); eq([a.open, a.playing], [4, false], 'turned off: silent again');
    await p.close();
  });

  test('self-guided tour: chosen stops, look to open, Next stop, finish, restart, teacher takes over', async () => {
    const p = await page({ xr: true });
    await ready(p, '?headset=2&exhibit=hammurabi');
    const send = room(p, 'south');
    await send({ practice: false, mode: 'seated' });   // seated: the stone turns each stop to face the student
    await p.click('#btn-vr'); await sleep(2000);
    await p.waitForFunction(() => window.__dbg.state().noticeAudio.en.filter(Boolean).length === 9, null, { timeout: 20000 });
    const playingSoon = (kind) => p.waitForFunction((k) => { const s = window.__dbg.state(); return s.playing && s.playingKind === k; }, kind, { timeout: 8000 }).catch(() => {});
    const openSoon = (i) => p.waitForFunction((i) => window.__dbg.state().openIndex === i && !window.__dbg.tourState().tourPending, i, { timeout: 8000 }).catch(() => {});
    const ts = () => p.evaluate(() => { const D = window.__dbg, t = D.tourState(), s = D.state();
      return { touring: t.touring, self: t.selfGuided, stops: t.selfStops, pos: t.selfPos, done: t.selfDone, open: s.openIndex, notice: D.noticeState().phase,
        playing: s.playing, kind: s.playingKind, btns: D.panel.buttons.map((b) => b.id), next: D.panel.state && D.panel.state.go,
        shown: D.markers.filter((m) => m.visible).map((m) => m.userData.index), tracker: D.markerLook().tracker, title: D.panel.state && D.panel.state.dot.title }; });
    await send({ selfTourAt: Date.now(), stops: [1, 2, 5].join(',') }, 1800);
    await openSoon(0); await sleep(300);
    let s = await ts();
    eq([s.touring, s.self, s.stops, s.open, s.notice], [true, true, [0, 1, 4], 0, true], 'starts at stop 1 with the look-closely prompt');
    eq(s.shown, [0, 1, 4], 'only the stops show'); eq(s.tracker, [0, 1, 4], 'the progress bar shows only the stops');
    eq(s.btns[0], 'go', 'one big Next button comes first (no waiting for the teacher)'); ok(!s.btns.includes('reveal') && !s.btns.includes('more') && !s.btns.includes('close'), 'and the other buttons step back');
    await sleep(1500);
    s = await ts(); eq([s.playing, s.next], [false, 'play'], 'silent until the student presses Play');
    await press(p, 'panel', 'go');
    await playingSoon('notice');
    s = await ts(); eq([s.playing, s.kind, s.notice, s.next], [true, 'notice', true, 'reveal'], 'Play starts the question; from now on recordings play by themselves');
    await press(p, 'panel', 'go'); await sleep(400);
    s = await ts(); eq(s.notice, false, 'Next reveals the reading'); ok(s.btns[0] === 'go' && s.next === 'next', 'the same big Next moves on after the reading');
    await playingSoon('main');
    s = await ts(); eq([s.playing, s.kind], [true, 'main'], 'the reading plays by itself');
    await press(p, 'panel', 'go'); await openSoon(1); await sleep(300);
    s = await ts(); eq([s.pos, s.open, s.notice], [1, 1, true], 'Next: dot 2, prompt first');
    await press(p, 'panel', 'go'); await sleep(300);
    await press(p, 'panel', 'go'); await openSoon(4); await sleep(300);
    s = await ts(); eq([s.pos, s.open], [2, 4], 'skips to dot 5 (the last stop)');
    await press(p, 'panel', 'go'); await sleep(400);
    s = await ts(); eq(s.next, 'done', 'the last stop says Done');
    await press(p, 'panel', 'go'); await sleep(600);
    s = await ts(); eq([s.touring, s.self, s.done], [false, false, true], 'tour finished');
    eq([s.open, s.title, s.shown, s.tracker], ['tour-done', 'Finished!', [], [0, 1, 4]], 'Finished! Please take your headset off: no other dots appear');
    eq(s.btns, ['startOver'], 'only a small Start over button (no Close, no going ahead)');
    await send({}, 900); s = await ts(); eq([s.touring, s.open], [false, 'tour-done'], 'an unchanged record does not restart it');
    await press(p, 'panel', 'startOver'); await openSoon(0);
    s = await ts(); eq([s.touring, s.self, s.done, s.pos, s.shown, s.next], [true, true, false, 0, [0, 1, 4], 'play'], 'Start over (next student): back to stop 1 on this headset, silent until Play');
    eq(await p.evaluate(() => [...window.__dbg.found]), [0], 'and the checks are cleared for the next student (only stop 1, now open)');
    await send({ selfTourAt: Date.now() + 5 }, 1800); await openSoon(0);
    s = await ts(); eq([s.touring, s.self, s.pos, s.shown, s.next], [true, true, 0, [0, 1, 4], 'play'], 'Restart for everyone: back to stop 1, silent again');
    await send({ stops: '1,3' }, 1200); s = await ts(); eq([s.stops, s.shown], [[0, 2], [0, 2]], 'the teacher changes the stops mid-tour');
    await send({ selfTourAt: null, tour: true, tourDot: 4, tourAt: Date.now() + 10 }, 1800);
    s = await ts(); eq([s.touring, s.self], [true, false], 'a teacher-led tour takes over'); eq(s.shown.length, 9, 'all dots show again (dimmed)');
    eq(s.tracker, [0, 2], 'teacher-led: the progress bar shows only the stops too');
    await send({ tour: false, tourAt: Date.now() + 20 }, 900);
    s = await ts(); eq([s.touring, s.tracker.length], [false, 9], 'tour over: all 9 back on the progress bar');
    eq(pageErrors(p), [], 'page errors');
    await p.close();
  });

  test('self-guided tour while walking: an arrow leads on, and a stop opens when the student looks at it', async () => {
    const p = await page({ xr: true });
    await ready(p, '?headset=2&exhibit=hammurabi');
    const send = room(p, 'south');
    await send({ practice: false });
    await p.click('#btn-vr'); await sleep(2000);
    await send({ selfTourAt: Date.now(), stops: '1,6' }, 1800);
    const ts = () => p.evaluate(() => { const D = window.__dbg, t = D.tourState(), s = D.state(); return { step: t.tourStep, pending: t.tourPending, guide: t.guide, guideText: t.guideText, open: s.openIndex }; });
    await p.waitForFunction(() => window.__dbg.state().openIndex === 0, null, { timeout: 8000 }).catch(() => {});
    let s = await ts(); eq([s.step, s.open], [0, 0], 'stop 1 (the front) opens: the student is already facing it');
    await press(p, 'panel', 'go'); await sleep(300);   // Play
    await press(p, 'panel', 'go'); await sleep(300);
    await press(p, 'panel', 'go'); await sleep(900);
    s = await ts(); eq([s.step, s.pending, s.open], [5, true, -1], 'stop 2 is dot 6 on the back: it waits');
    ok(s.guide && s.guideText === 'Walk around', 'an arrow says to walk around');
    // walk round to the back and look at dot 6
    await p.evaluate(() => { const D = window.__dbg, P = D.markers[5].position, R = D.root.position, d = window.__xr;
      const out = { x: P.x - R.x, z: P.z - R.z }, len = Math.hypot(out.x, out.z);
      const H = { x: P.x + out.x / len * 1.1, y: 1.45, z: P.z + out.z / len * 1.1 };
      const yaw = Math.atan2(-(P.x - H.x), -(P.z - H.z));
      d.position.set(H.x, H.y, H.z); d.quaternion.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)); });
    await p.waitForFunction(() => window.__dbg.state().openIndex === 5, null, { timeout: 8000 }).catch(() => {});
    s = await ts(); eq([s.open, s.pending, s.guide], [5, false, false], 'looking at it opens it, and the arrow goes away');
    await p.close();
  });

  test('Rosetta magnifier: a close-up with the question, then the decode picture with the reading', async () => {
    const p = await page({ xr: true });
    await ready(p, '?headset=2&exhibit=rosetta-stone&kit=g5-egypt&room=off&practice=off');
    await p.click('#btn-vr'); await sleep(2000);
    const ex = () => p.evaluate(() => { const D = window.__dbg, e = D.extra; const c = e.canvas.getContext('2d');
      // sample the panel: the magnifier has a dark round lens at the left; the decode picture is light parchment there
      const px = c.getImageData(Math.round(e.canvas.width * 0.3), Math.round(e.canvas.height * 0.5), 1, 1).data;
      return { visible: e.mesh.visible, dark: px[0] + px[1] + px[2] < 300, notice: D.noticeState().phase }; });
    await p.evaluate(() => window.__dbg.openInfo(3));
    await p.waitForFunction(() => { const e = window.__dbg.extra; return e.mesh.visible; }, null, { timeout: 8000 });
    await sleep(1500);   // the close-up photo loads
    let s = await ex(); eq([s.notice, s.visible, s.dark], [true, true, true], 'the magnifier (dark lens) shows with the Look closely question');
    await p.evaluate(() => window.__dbg.showReading(3)); await sleep(500);
    s = await ex(); eq([s.notice, s.visible, s.dark], [false, true, false], 'after the reveal: the decode picture instead');
    await p.evaluate(() => window.__dbg.openInfo(2)); await sleep(800);
    await p.evaluate(() => window.__dbg.showReading(2)); await sleep(500);
    eq((await ex()).visible, false, 'hieroglyphs: the magnifier goes away once the reading shows (nothing else to picture)');
    eq(pageErrors(p), [], 'page errors');
    await p.close();
  });

  test('dots fade while a student reads, and the cartouche gets a gentle outline', async () => {
    const p = await page({ xr: true });
    await ready(p, '?headset=2&exhibit=rosetta-stone&room=off&practice=off&notice=off');
    await p.click('#btn-vr'); await sleep(2000);
    const look = () => p.evaluate(() => window.__dbg.markerLook());
    let m = await look(); ok(m.opacity.every((o) => o > 0.9), 'nothing open: dots at full strength'); ok(m.outline.every((o) => !o.visible), 'no outline yet');
    await p.evaluate(() => window.__dbg.openInfo(3));
    await p.waitForFunction(() => window.__dbg.markerLook().openFor > 3500, null, { timeout: 20000 }); await sleep(1500);
    m = await look(); ok(m.opacity.every((o) => o < 0.05), `reading: the solid dots melt away (${m.opacity})`);
    ok(m.ring[3] > 0.6 && m.ring.every((o, i) => i === 3 || (o > 0.3 && o < 0.6)), `into thin rings: the open dot's bright, the others faint (${m.ring})`);
    eq(m.outline, [{ i: 3, visible: true }], 'the cartouche outline shows while dot 4 is open');
    await p.evaluate(() => window.__dbg.closeInfo()); await sleep(2500);
    m = await look(); ok(m.opacity.every((o) => o > 0.8) && m.ring.every((o) => o < 0.1), `panel closed: solid dots come back (${m.opacity} / ${m.ring})`); ok(!m.outline[0].visible, 'outline gone');
    eq(pageErrors(p), [], 'page errors');
    await p.close();
  });

  test('freeze everyone, and pause one headset by its number', async () => {
    const p = await page({ xr: true });
    await ready(p, '?headset=2');
    const send = room(p, 'south');
    await send({ practice: false });
    await p.click('#btn-vr'); await sleep(1500);
    await send({ freeze: 'eyes', freezeAt: Date.now() }); eq((await st(p)).frozen, 'eyes', 'Eyes up');
    await send({ freeze: 'none', freezeAt: Date.now() }); eq((await st(p)).frozen, null, 'Resume');
    await send({ paused: { h3: Date.now() } }); eq((await st(p)).frozen, null, 'a pause for headset 3 leaves headset 2 alone');
    await send({ paused: { h2: Date.now() } }); eq((await st(p)).frozen, 'paused', 'headset 2 paused');
    await send({ paused: null }); eq((await st(p)).frozen, null, 'resumed');
    await p.close();
  });

  test('headset number picks the room (South End 0–5, North End 6–11)', async () => {
    const p = await page({ xr: true });
    await ready(p, '?headset=8');
    eq((await st(p)).room, 'north', 'headset 8 follows North End');
    await p.evaluate(() => window.__dbg.setHeadset(3)); await sleep(500);
    eq((await st(p)).room, 'south', 'switching to 3 moves it to South End');
    eq(await p.evaluate(() => localStorage.getItem('xr-headset')), '3', 'the number is kept on the headset');
    await p.close();
  });

  test('practice card: pinch, hide, show, close', async () => {
    const p = await page({ xr: true });
    await ready(p, '?room=off&practice=on');
    await p.click('#btn-vr'); await sleep(2500);
    ok((await p.evaluate(() => window.__dbg.practiceState())).card, 'the Practice card waits');
    await press(p, 'practiceCard', 'go'); eq((await p.evaluate(() => window.__dbg.practiceState())).stage, 'hide', 'pinching starts it');
    await press(p, 'handle', 'hide'); eq((await p.evaluate(() => window.__dbg.practiceState())).stage, 'show', 'then Show');
    await press(p, 'tab', 'show'); eq((await p.evaluate(() => window.__dbg.practiceState())).stage, 'close', 'then Close');
    await press(p, 'panel', 'close'); eq((await p.evaluate(() => window.__dbg.practiceState())).done, true, 'done');
    await p.close();
  });

  test('supports from the console: room-wide and for one headset', async () => {
    const p = await page({ xr: true, speech: true });
    await p.route(/rosetta-stone\/audio\//, (r) => r.fulfill({ status: 404, body: '' }));   // as if not yet recorded: Read to me only shows where there is no recording
    await ready(p, '?headset=2&exhibit=rosetta-stone&kit=g5-egypt');
    const send = room(p, 'south');
    await send({ kit: 'g5-egypt', exhibit: 'rosetta-stone', practice: false });
    await p.click('#btn-vr'); await sleep(2000);
    await send({ dot: 6, dotAt: Date.now() }, 1500);
    const acc = () => p.evaluate(() => window.__dbg.accState());
    eq((await acc()).zoom, 1, 'normal size');
    await send({ bigText: true }); near((await acc()).zoom, 1.3, 0.01, 'room-wide Bigger text');
    await send({ access: { h3: 'r' } }); eq((await acc()).read, false, 'a support for headset 3 does not reach headset 2');
    await send({ access: { h2: 'rc' } }); const a = await acc(); eq([a.read, a.calm], [true, true], 'headset 2 gets Read to me + Calm');
    ok((await st(p)).btns.includes('read'), 'Read to me button on the panel');
    await p.evaluate(() => window.__dbg.toggleRead()); await p.waitForFunction(() => !window.__dbg.accState().speaking, null, { timeout: 10000 });
    ok((await p.evaluate(() => window.__spoken.join(' '))).startsWith('Look closely.'), 'reads the prompt');
    await p.waitForFunction(() => [0.12, 1].includes(window.__dbg.markerLook().fade), null, { timeout: 15000 });   // let the reading fade settle first
    const halo = await p.evaluate(async () => { const m = window.__dbg.markers[0].userData.halo.material, a = m.opacity; await new Promise((r) => setTimeout(r, 300)); return a === m.opacity; });
    ok(halo, 'Calm mode: dots stop pulsing');
    await send({ access: null, bigText: null }); const c = await acc(); eq([c.big, c.read, c.calm, c.zoom], [false, false, false, 1], 'cleared');
    await p.close();
  });

  test('passthrough: place the stone; it stays put when the headset recentres', async () => {
    const p = await page({ xr: true, xrInit: ANCHOR_TOOLS });
    await ready(p, '?room=off&practice=off&notice=off');
    await p.click('#btn-ar'); await sleep(2000);
    await aim(p, [0.2, 1.2, -0.2], [0, 0, -1.8]); await trigger(p); await sleep(1500);
    ok((await p.evaluate(() => window.__dbg.anchorState())).anchor, 'the stone is pinned with an anchor');
    await p.evaluate(() => { const d = window.__xr; d.position.set(0.8, 1.6, -0.4); const a = 0.9; d.quaternion.set(0, Math.sin(a / 2), 0, Math.cos(a / 2)); }); await sleep(600);
    const rel = () => p.evaluate(() => { const D = window.__dbg; return D.root.position.clone().sub(D.camera.position).applyQuaternion(D.camera.quaternion.clone().invert()).toArray(); });
    const before = await rel();
    await p.evaluate(() => { const { THREE } = window.__dbg, d = window.__xr;
      const W = new THREE.Matrix4().makeRotationY(-0.9).setPosition(-0.5, 0, 0.9);
      const H = new THREE.Matrix4().compose(new THREE.Vector3(d.position.x, d.position.y, d.position.z), new THREE.Quaternion(d.quaternion.x, d.quaternion.y, d.quaternion.z, d.quaternion.w), new THREE.Vector3(1, 1, 1)).premultiply(W);
      const pp = new THREE.Vector3(), qq = new THREE.Quaternion(), ss = new THREE.Vector3(); H.decompose(pp, qq, ss);
      d.position.set(pp.x, pp.y, pp.z); d.quaternion.set(qq.x, qq.y, qq.z, qq.w); window.__W = W; });
    await sleep(1000);
    const after = await rel();
    ok(before.every((v, i) => Math.abs(v - after[i]) < 0.03), `the stone kept its place in the room (before ${before.map((v) => v.toFixed(2))}, after ${after.map((v) => v.toFixed(2))})`);
    await p.close();
  });

  test('passthrough: a lost anchor (headset slept) is recovered from the saved spot', async () => {
    const p = await page({ xr: true, xrInit: ANCHOR_TOOLS });
    await ready(p, '?room=off&practice=off&notice=off');
    await p.click('#btn-ar'); await sleep(2000);
    await aim(p, [0.2, 1.2, -0.2], [0, 0, -1.8]); await trigger(p); await sleep(1500);
    await p.evaluate(() => { window.__dbg.root.rotation.y += 0.4; });   // the student turned it a little
    const pos = await p.evaluate(() => ({ p: window.__dbg.root.position.toArray(), r: window.__dbg.root.rotation.y }));
    ok((await p.evaluate(() => window.__dbg.anchorState())).saved, 'walking mode saved the spot');
    await p.evaluate(() => { window.__deadAnchor = window.__dbg.anchorObj(); });
    await sleep(6000);
    const s = await p.evaluate(() => ({ p: window.__dbg.root.position.toArray(), r: window.__dbg.root.rotation.y, placing: window.__dbg.state().placing, a: window.__dbg.anchorState(), lines: window.__dbg.debugLines().join(' | ') }));
    ok(!s.placing, 'no need to place it again'); ok(s.a.anchor, 'a new anchor holds it');
    ok(s.p.every((v, i) => Math.abs(v - pos.p[i]) < 0.05), 'same spot'); near(s.r, pos.r, 0.05, 'same turn');
    await p.close();
  });
};
