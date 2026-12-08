"""Browser test for the two no-question games (Stop the clock, How many?) at real speed, with screenshots.

  python3 tests/serve.py 8765 &
  python3 tests/near.py [outdir] [players]
"""
import sys, os, time, json
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/near'
N = int(sys.argv[2]) if len(sys.argv) > 2 else 14
BASE = os.environ.get('BASE', 'http://127.0.0.1:8765')
os.makedirs(OUT, exist_ok=True)
errors = []

def watch(page, name):
    page.on('console', lambda m: errors.append(f'[{name}] {m.type}: {m.text}') if m.type == 'error' and 'ERR_TUNNEL' not in m.text and 'ERR_NAME' not in m.text else None)
    page.on('pageerror', lambda e: errors.append(f'[{name}] PAGEERROR: {e}'))

STATE = """() => { const g = window.__game, s = g.s, r = s.round; const now = g.now();
  if (s.phase !== 'show' || !r) return { key: s.phase, phase: s.phase, type: '' };
  let sub = '';
  if (r.ph === 'go' && r.type === 'clock') sub = now < r.t.goAt ? 'ready' : now < r.t.goAt + 2000 ? 'running' : 'hidden';
  if (r.ph === 'go' && r.type === 'jar') sub = now < r.t.goAt ? 'ready' : now < r.t.hideAt ? 'showing' : 'guess';
  if (r.ph === 'res') sub = now < r.t.phaseEnd - 5200 ? 'drop' : 'shown';
  return { key: [r.type, r.ph, r.step || '', sub].join('-'), phase: s.phase, type: r.type, ph: r.ph, sub, step: r.step, target: r.near && r.near.target }; }"""

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 1366, 'height': 768})
    host = ctx.new_page(); watch(host, 'host')
    host.goto(f'{BASE}/gameshow/index.html?t=local'); host.wait_for_selector('.setup')
    host.evaluate("""async () => {
      const g = await import('./js/game.js'); const q = await import('./js/questions.js');
      localStorage.setItem('mgs.launch.v1', JSON.stringify({ cfg: { ...g.DEFAULT_CFG, durationSec: 600, rounds: ['clock', 'jar', 'wager'] }, questions: q.genTimesTables({ count: 60 }) }));
    }""")
    host.goto(f'{BASE}/gameshow/host.html?t=local'); host.wait_for_function('window.__game')
    code = host.evaluate('window.__game.s.code')
    host.evaluate(f'window.__addBots({N})')
    pupil = ctx.new_page(); watch(pupil, 'pupil'); pupil.set_viewport_size({'width': 390, 'height': 780})
    pupil.goto(f'{BASE}/play/?code={code}&t=local'); pupil.wait_for_selector('.join')
    pupil.fill('input[aria-label="Nickname"]', 'Sam'); pupil.click('text=Join the game'); pupil.wait_for_selector('.p-lobby', timeout=8000)
    host.click('text=Start the show')
    seen = {}; t0 = time.time(); results = []; stopped = set(); guessed = set(); played = []; finished = set()
    while time.time() - t0 < 400:
        st = host.evaluate(STATE)
        if st['phase'] != 'show': break
        if st['type'] == 'wager': break
        if st.get('ph') == 'outro': finished.add(st['type'])
        if len(finished) == 2 and st.get('ph') == 'intro': break   # both games played once
        k = st['key']
        if st.get('type') and st['type'] not in played: played.append(st['type'])
        if k not in seen:
            host.wait_for_timeout(350 if st.get('sub') != 'shown' else 900)
            seen[k] = len(seen) + 1
            host.screenshot(path=f"{OUT}/{seen[k]:02d}-{k}.png"); pupil.screenshot(path=f"{OUT}/{seen[k]:02d}-{k}-pupil.png")
        # the pupil plays: stop the clock about on time, guess a sensible number
        if st.get('type') == 'clock' and st.get('ph') == 'go' and st['step'] not in stopped and pupil.query_selector('.stop-btn.live'):
            el = host.evaluate('window.__game.now() - window.__game.s.round.t.goAt')
            if el >= st['target'] - 250:
                pupil.dispatch_event('.stop-btn.live', 'pointerdown'); stopped.add(st['step']); pupil.wait_for_timeout(250)
                pupil.screenshot(path=f"{OUT}/{len(seen):02d}-clock-stopped-{st['step']}-pupil.png")
        if st.get('type') == 'jar' and st.get('sub') == 'guess' and st['step'] not in guessed and pupil.query_selector('.keypad'):
            for ch in str(st['target'] + 1): pupil.click(f'.keypad-keys .key:text-is("{ch}")')
            pupil.screenshot(path=f"{OUT}/{len(seen):02d}-jar-typed-{st['step']}-pupil.png")
            pupil.click('.keypad-go'); guessed.add(st['step'])
        if st.get('ph') == 'res' and st.get('sub') == 'shown' and (st['type'], st['step']) not in [(a, b) for a, b, _ in results]:
            mine = host.evaluate("() => { const p = window.__game.list().find((x) => x.name === 'Sam'); return p && p.ng; }")
            results.append((st['type'], st['step'], mine))
        host.wait_for_timeout(120)
    final = host.evaluate("() => ({ phase: window.__game.s.phase, round: window.__game.s.round && window.__game.s.round.type, hist: window.__game.s.history.map((h) => h.type), secs: Math.round(600 - window.__game.secondsLeft()) })")
    print(json.dumps(final)); print('played', played, 'screens', len(seen))
    for r in results: print(' ', r)
    print('ERRORS:\n' + '\n'.join(errors) if errors else 'no console errors')
    browser.close()
    ok = not errors and 'clock' in played and 'jar' in played and len(stopped) == 3 and len(guessed) == 3 and all(m for _, _, m in results)
    sys.exit(0 if ok else 1)
