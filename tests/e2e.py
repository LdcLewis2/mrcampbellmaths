"""End-to-end test in a real browser, using the "local" transport so no network is needed.
Runs a whole show with robot players plus one real pupil page, and saves screenshots.

  python3 tests/serve.py 8765 &
  python3 tests/e2e.py [devices|paper|self] [minutes] [outdir]
"""
import sys, os, time, json
from playwright.sync_api import sync_playwright

MODE = sys.argv[1] if len(sys.argv) > 1 else 'devices'
MINS = int(sys.argv[2]) if len(sys.argv) > 2 else 5
OUT = sys.argv[3] if len(sys.argv) > 3 else '/tmp/shots'
TEAMS = os.environ.get('TEAMS') == '1'
BASE = os.environ.get('BASE', 'http://127.0.0.1:8765')
os.makedirs(OUT, exist_ok=True)
errors = []

def watch(page, name):
    page.on('console', lambda m: errors.append(f'[{name}] {m.type}: {m.text}') if m.type == 'error' and 'ERR_TUNNEL' not in m.text and 'ERR_NAME' not in m.text else None)
    page.on('pageerror', lambda e: errors.append(f'[{name}] PAGEERROR: {e}'))

PUPIL_PLAY = """() => {
  // A simple pupil: press whatever can be pressed.
  const q = (s) => [...document.querySelectorAll(s)].filter((e) => !e.disabled && e.offsetParent !== null);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  let b;
  if ((b = q('.opt')).length) return pick(b).click();
  if ((b = q('.wager')).length && !document.querySelector('.wager.sel')) return pick(b).click();
  if ((b = q('.boxbtn')).length) return pick(b).click();
  if ((b = q('.boost')).length) return pick(b).click();
  if ((b = q('.stop-btn.live')).length) { if (Math.random() < 0.35) b[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return; }
  if ((b = q('.charge')).length) { for (let i = 0; i < 4; i++) b[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return; }
  if ((b = q('.btn-huge.pulse')).length) return b[0].click();
  if (q('.keypad').length) { const ans = String(window.__peek ? window.__peek() : '7'); const go = q('.keypad-go'); const screen = document.querySelector('.keypad-screen');
    if (go.length) return go[0].click(); for (const ch of '12') { const k = q('.key').find((e) => e.textContent === ch); if (k) k.click(); } return; }
}"""

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 1366, 'height': 768})
    host = ctx.new_page(); watch(host, 'host')
    host.goto(f'{BASE}/gameshow/index.html?t=local'); host.wait_for_selector('.setup')
    if MODE != 'devices':
        host.click('text=On paper')
        if MODE == 'self': host.click('text=Pupils keep their own')
    elif TEAMS:
        host.click('.seg >> text=Teams')
    host.click(f'text={MINS} minutes')
    host.screenshot(path=f'{OUT}/00-setup.png', full_page=True)
    SPEED = os.environ.get('SPEED', '')
    if SPEED:  # run the clock faster: go to the host page ourselves so the speed setting is in the address
        host.evaluate("""() => { const real = Storage.prototype.setItem; }""")
        with host.expect_navigation():
            host.click('text=Open the ' + ('lobby' if MODE == 'devices' else 'show'))
        launch = None
        # the first load consumed the launch settings and saved the show; reload it with the faster clock
        host.goto(f'{BASE}/gameshow/host.html?t=local&speed={SPEED}')
    else:
        host.click('text=Open the ' + ('lobby' if MODE == 'devices' else 'show'))
    host.wait_for_function('window.__game')
    code = host.evaluate('window.__game.s.code')
    pupil = None
    if MODE == 'devices':
        host.evaluate('window.__addBots(9)')
        pctx = browser.new_context(viewport={'width': 390, 'height': 780}, device_scale_factor=2) if False else ctx
        pupil = ctx.new_page(); watch(pupil, 'pupil'); pupil.set_viewport_size({'width': 390, 'height': 780})
        pupil.goto(f'{BASE}/play/?code={code}&t=local'); pupil.wait_for_selector('.join')
        pupil.screenshot(path=f'{OUT}/p00-join.png')
        pupil.fill('input[aria-label="Nickname"]', 'Sam'); pupil.click('text=Join the game')
        pupil.wait_for_selector('.p-lobby', timeout=8000)
        host.wait_for_timeout(600)
        pupil.screenshot(path=f'{OUT}/p01-lobby.png')
    host.wait_for_timeout(500)
    host.screenshot(path=f'{OUT}/01-lobby.png')
    host.click('text=Start the show')
    seen = {}; t0 = time.time(); last_key = None; key_since = time.time()
    while time.time() - t0 < (MINS * 60 + 120) / float(SPEED or 1) + 60:
        st = host.evaluate("""() => { const g = window.__game, s = g.s, r = s.round;
          return { phase: s.phase, step: s.podium ? s.podium.step : -1, type: r ? r.type : '', ph: r ? r.ph : '', bonus: r ? (r.bonus || '') : '', wst: r && r.wheel ? r.wheel.st : '', kind: r ? r.kind : '', q: r && r.queue ? r.queue.length : 0, left: g.secondsLeft() }; }""")
        key = f"{st['phase']}-{st['type']}-{st['ph']}-{st['bonus']}-{st['wst']}-{st['step']}"
        if key != last_key: last_key = key; key_since = time.time()
        age = time.time() - key_since
        want_shot = key not in seen and age > (2.2 if st['ph'] == 'run' else (0.9 if not SPEED else 0.25) if st['wst'] != 'spin' else (3.0 if not SPEED else 0.6))
        if want_shot:
            seen[key] = len(seen)
            n = f"{len(seen) + 1:02d}"
            host.screenshot(path=f'{OUT}/{n}-{key}.png')
            if pupil: pupil.screenshot(path=f'{OUT}/p{n}-{key}.png')
        if st['phase'] == 'podium' and st['step'] >= 5: break
        if pupil and st['phase'] == 'show': pupil.evaluate(PUPIL_PLAY)
        # Paper shows are driven by the teacher: do what a teacher would.
        if MODE != 'devices' and st['phase'] in ('show', 'podium') and key in seen and age > 0.6:
            if st['ph'] == 'mark':
                btns = host.query_selector_all('.mark-btn')
                for i, b in enumerate(btns):
                    if (i + len(seen)) % 3 != 0: b.click()
                host.screenshot(path=f"{OUT}/{len(seen) + 1:02d}b-marked.png")
                host.click('text=Award points')
            elif st['ph'] == 'wager' and MODE == 'paper':
                for row in host.query_selector_all('.wager-row'): row.query_selector_all('.btn-seg')[2].click()
                host.screenshot(path=f"{OUT}/{len(seen) + 1:02d}b-wagers.png"); host.evaluate('window.__game.next()')
            elif st['bonus'] == 'classbox' and host.query_selector('.dip .boxbtn:not([disabled])'): host.evaluate("document.querySelector('.dip .boxbtn').click()"); host.wait_for_timeout(700); host.screenshot(path=f"{OUT}/{len(seen) + 1:02d}c-classbox.png")
            elif st['bonus'] == 'dip' and host.query_selector('.dip .boxbtn'): host.evaluate("document.querySelector('.dip .boxbtn').click()")
            elif st['bonus'] == 'chests' and st['q'] > 0:
                if host.query_selector('.dip .boxbtn:not([disabled])'): host.evaluate("document.querySelector('.dip .boxbtn:not([disabled])').click()"); host.wait_for_timeout(900); host.screenshot(path=f"{OUT}/{len(seen) + 1:02d}c-chest-open.png"); host.wait_for_timeout(1900)
            elif st['bonus'] == 'wheel' and st['wst'] == 'wait': host.evaluate('window.__game.hostSpin()')
            elif st['bonus'] == 'wheel' and st['wst'] == 'spin': pass
            elif st['phase'] == 'podium' and MODE == 'self': break
            else: host.evaluate('window.__game.next()')
        # Devices: do not wait out the long timed sections in a test.
        if MODE == 'devices' and os.environ.get('FAST') == '1' and st['ph'] == 'run' and age > float(os.environ.get('RUN', '14')): host.evaluate('window.__game.next()')
        if MODE == 'devices' and os.environ.get('FAST') == '2' and st['phase'] == 'show' and key in seen and age > (9 if st['ph'] == 'run' else 2.5) and st['wst'] != 'spin': host.evaluate('window.__game.next()')
        host.wait_for_timeout(350 if not SPEED else 120)
    final = host.evaluate("() => ({ phase: window.__game.s.phase, scores: window.__game.list().map((p) => [p.name, p.score]), hist: window.__game.s.history.map((h) => h.type), awards: window.__game.s.awards.map((a) => a.name) })")
    print(json.dumps(final))
    print('screens:', len(seen), 'elapsed', round(time.time() - t0))
    print('ERRORS:\n' + '\n'.join(errors) if errors else 'no console errors')
    browser.close()
    sys.exit(1 if errors or final['phase'] != 'podium' else 0)
