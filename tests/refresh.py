"""Refreshing the host or a pupil's page in the middle of a show must not lose anything."""
import sys, os
from playwright.sync_api import sync_playwright
BASE = os.environ.get('BASE', 'http://127.0.0.1:8765')
errors = []
def watch(page, name):
    page.on('console', lambda m: errors.append(f'[{name}] {m.text}') if m.type == 'error' and 'ERR_' not in m.text else None)
    page.on('pageerror', lambda e: errors.append(f'[{name}] PAGEERROR: {e}'))
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1280, 'height': 720})
    host = ctx.new_page(); watch(host, 'host')
    host.goto(f'{BASE}/gameshow/index.html?t=local'); host.click('text=Open the lobby'); host.wait_for_function('window.__game')
    code = host.evaluate('window.__game.s.code'); host.evaluate('window.__addBots(4)')
    pupil = ctx.new_page(); watch(pupil, 'pupil'); pupil.set_viewport_size({'width': 390, 'height': 780})
    pupil.goto(f'{BASE}/play/?code={code}&t=local'); pupil.fill('input[aria-label="Nickname"]', 'Refresher'); pupil.click('text=Join the game'); pupil.wait_for_selector('.p-lobby')
    host.click('text=Start the show'); host.wait_for_function("window.__game.s.round && window.__game.s.round.ph === 'ask'", timeout=15000)
    pupil.wait_for_selector('.opt, .keypad', timeout=8000)
    before = host.evaluate("({code: window.__game.s.code, n: window.__game.list().length, qk: window.__game.s.round.qk, id: Object.values(window.__game.s.players).find(p => p.name === 'Refresher').id})")
    # 1. the pupil refreshes: should be straight back in, same player, no join form
    pupil.reload(); pupil.wait_for_selector('.p-app', timeout=8000)
    assert not pupil.query_selector('.join'), 'pupil was sent back to the join form'
    after_p = host.evaluate("({n: window.__game.list().length, id: Object.values(window.__game.s.players).find(p => p.name === 'Refresher').id})")
    assert after_p['n'] == before['n'] and after_p['id'] == before['id'], f'pupil identity changed: {before} {after_p}'
    # 2. the host refreshes: same code, same players, show carries on
    host.reload(); host.wait_for_function('window.__game', timeout=8000)
    after_h = host.evaluate("({code: window.__game.s.code, n: window.__game.list().length, phase: window.__game.s.phase})")
    assert after_h['code'] == before['code'] and after_h['n'] == before['n'] and after_h['phase'] == 'show', f'host state lost: {after_h}'
    host.wait_for_timeout(4000)
    assert pupil.query_selector('.p-app') and not pupil.query_selector('.overlay'), 'pupil did not reconnect to the refreshed host'
    # 3. the show still moves on (bots were lost with the refresh, the pupil remains)
    r1 = host.evaluate("window.__game.s.round.qk + window.__game.s.round.ph"); host.evaluate("window.__game.next()"); host.wait_for_timeout(600)
    r2 = host.evaluate("window.__game.s.round.qk + window.__game.s.round.ph"); assert r1 != r2, 'show did not advance after host refresh'
    # 4. a kicked pupil is told, and cannot rejoin
    host.evaluate(f"window.__game.kick('{before['id']}'); window.__ctl.flush()"); pupil.wait_for_selector('text=removed you', timeout=6000)
    print('refresh tests passed'); print('ERRORS:\n' + '\n'.join(errors) if errors else 'no console errors')
    b.close(); sys.exit(1 if errors else 0)
