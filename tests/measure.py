"""Estimate how many relayed messages a live show uses (the free server counts one per device reached).

Runs a show with robot players on the "local" transport and counts what the host would send
and what the players would send, then works out the total for a class of that size.

  python3 tests/serve.py 8765 &
  python3 tests/measure.py [players] [minutes] [speed]
"""
import sys, time, json
from playwright.sync_api import sync_playwright

N = int(sys.argv[1]) if len(sys.argv) > 1 else 30
MINS = int(sys.argv[2]) if len(sys.argv) > 2 else 20
SPEED = int(sys.argv[3]) if len(sys.argv) > 3 else 6
BASE = 'http://127.0.0.1:8765'

with sync_playwright() as p:
    browser = p.chromium.launch()
    host = browser.new_context(viewport={'width': 1366, 'height': 768}).new_page()
    host.goto(f'{BASE}/gameshow/index.html?t=local'); host.wait_for_selector('.setup')
    host.click(f'text={MINS} minutes')
    with host.expect_navigation():
        host.click('text=Open the lobby')
    host.goto(f'{BASE}/gameshow/host.html?t=local&speed={SPEED}')
    host.wait_for_function('window.__game')
    host.evaluate("""(n) => {
      const g = window.__game; const real = g.handle.bind(g);
      window.__count = { intents: 0, byType: {} };
      g.handle = (m) => { if (m && m.t !== 'hb') { window.__count.intents++; window.__count.byType[m.t] = (window.__count.byType[m.t] || 0) + 1; } return real(m); };
      window.__addBots(n);
    }""", N)
    host.wait_for_timeout(1500)
    lobby = host.evaluate('window.__ctl.tr.stats.sent')
    host.click('text=Start the show')
    t0 = time.time()
    while time.time() - t0 < (MINS * 60 + 180) / SPEED + 60:
        st = host.evaluate('({ phase: window.__game.s.phase, step: window.__game.s.podium ? window.__game.s.podium.step : -1 })')
        if st['phase'] == 'podium' and st['step'] >= 5: break
        host.wait_for_timeout(500)
    out = host.evaluate("""() => ({ phase: window.__game.s.phase, hist: window.__game.s.history.map((h) => h.type), sent: window.__ctl.tr.stats.sent, count: window.__count,
      bytes: JSON.stringify({ t: 's', s: window.__game.snapshot() }).length })""")
    browser.close()

secs = MINS * 60
host_sends = out['sent'] - lobby
hb = N * secs / 9                      # an upper limit: devices skip a check-in when they have just sent something else
host_cost = host_sends * (N + 1)       # one sent, one delivered to each pupil
pupil_cost = (out['count']['intents'] + hb) * 2   # one sent, one delivered to the host
total = host_cost + pupil_cost
print(json.dumps(out))
print(f'players {N}, {MINS} minutes: host sent {host_sends} updates ({host_sends / secs:.2f} a second), players sent {out["count"]["intents"]} actions + about {hb:.0f} check-ins')
print(f'messages counted by the server: host {host_cost:,.0f} + players {pupil_cost:,.0f} = {total:,.0f}  ->  about {2_000_000 / total:.0f} shows like this a month on the free plan')
print(f'peak delivery rate if the host sends at its fastest steady pace: {(N + 1) / max(0.9, N * 0.03):.0f} a second (free limit 100)')
sys.exit(0 if out['phase'] == 'podium' else 1)
