"""Checks the classroom tools in a real browser: pieces drag, flip and cancel; codes bring the same
questions back; sheets print on the right number of pages; nothing scrolls on a board; nothing
overflows on a phone; no errors in the console.

    python3 tests/serve.py 8765 &
    python3 tests/tools.py            (needs Playwright and Chrome)
"""
import asyncio, math, sys, re, os
from playwright.async_api import async_playwright

BASE = os.environ.get('BASE', 'http://127.0.0.1:8765/')
PAGES = ['counters/', 'algebra-tiles/', 'fraction-wall/', 'do-now/', 'three-levels/', 'practice-sheet/', 'target-number/', 'digit-dice/']
EXTRA = ['ratio-table/', 'bar-model/', 'place-value-chart/', 'factor-chain/', 'four-in-a-row/', 'practice/', 'guess-my-rule/', 'higher-or-lower/', 'bank-it/', 'codebreaker/', 'example-pairs/', 'spot-the-mistake/', 'one-thing-changes/', 'bingo/', 'toolkit/', 'area-model/', 'balance/', 'loop-cards/', 'jigsaw/', 'place-value-counters/', 'hundred-square/', 'number-line/', 'clock/', 'chance-lab/', 'fdp-grid/', 'multiplication-square/', 'coordinate-grid/', 'angles/', 'money/', 'factor-tree/', 'chart-maker/', 'venn/', 'column-methods/', 'line-graphs/', 'averages/']
fails = []
def check(ok, msg):
    print(('  ok   ' if ok else '  FAIL ') + msg)
    if not ok: fails.append(msg)

async def centre(pg, sel, nth=0):
    b = await pg.locator(sel).nth(nth).bounding_box()
    return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2

async def drag(pg, x1, y1, x2, y2):
    await pg.mouse.move(x1, y1); await pg.mouse.down(); await pg.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=4); await pg.mouse.move(x2, y2, steps=4); await pg.mouse.up(); await pg.wait_for_timeout(120)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1366, 'height': 768})
        pg = await ctx.new_page(); errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'favicon' not in m.text else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        text = lambda sel: pg.inner_text(sel)
        count = lambda sel: pg.locator(sel).count()

        print('Counters')
        await pg.goto(BASE + 'counters/'); await pg.wait_for_timeout(300)
        w = await pg.locator('#work').bounding_box()
        for _ in range(3): await pg.click('.tray-pc[data-t=pos]')
        for _ in range(2): await pg.click('.tray-pc[data-t=neg]')
        check(await count('.pc') == 5, 'tapping the tray adds counters')
        x, y = await centre(pg, '.tray-pc[data-t=neg]'); await drag(pg, x, y, w['x'] + 600, w['y'] + 200)
        check(await count('.pc') == 6, 'dragging from the tray adds a counter where it is dropped')
        check('3 + (\u22123) = 0' in (await text('#readout')).replace('\n', ' '), 'read-out shows 3 + (−3) = 0')
        x, y = await centre(pg, '.pc[data-t=pos]'); await pg.mouse.dblclick(x, y); await pg.wait_for_timeout(150)
        check(await count('.pc[data-t=pos]') == 2 and await count('.pc[data-t=neg]') == 4, 'double-tap flips a counter')
        await pg.click('#bUndo'); check(await count('.pc[data-t=pos]') == 3, 'undo puts it back')
        x, y = await centre(pg, '.pc[data-t=pos]'); t = await pg.locator('#tray').bounding_box(); await drag(pg, x, y, t['x'] + 30, t['y'] + t['height'] / 2)
        check(await count('.pc') == 5, 'dragging a counter to the tray bins it')
        await pg.click('#bPairs'); await pg.wait_for_timeout(1000)
        check(await count('.pc') == 1 and await count('.pc[data-t=neg]') == 1, 'remove zero pairs leaves one negative')
        await pg.click('#bUndo'); await pg.wait_for_timeout(100); check(await count('.pc') == 5, 'undo restores the zero pairs')
        await drag(pg, w['x'] + 5, w['y'] + 5, w['x'] + w['width'] - 5, w['y'] + w['height'] - 5)
        check(await count('.pc.sel') == 5, 'dragging a box selects every counter inside it')
        await pg.click('#bFlip'); check(await count('.pc[data-t=pos]') == 3 and await count('.pc[data-t=neg]') == 2, 'flip turns the selected counters over')
        url = pg.url; await pg.goto('about:blank'); await pg.goto(url); await pg.wait_for_timeout(300)
        check(await count('.pc') == 5, 'the link brings the same counters back')
        await pg.click('#bQ'); await pg.wait_for_timeout(100); check(await pg.locator('#prompt .q').count() >= 1, 'question strip opens')

        print('Algebra tiles')
        await pg.goto(BASE + 'algebra-tiles/'); await pg.wait_for_timeout(300)
        await pg.click('#bBuild'); await pg.fill('#ba', '2'); await pg.fill('#bb', '-3'); await pg.fill('#bc', '5'); await pg.click('#bgo'); await pg.wait_for_timeout(200)
        check((await text('#readout')).replace('\n', '').replace(' ', '') == '2x2\u22123x+5', 'build 2x² − 3x + 5 shows that expression')
        await pg.click('.tray-pc[data-t=x]'); await pg.click('.tray-pc[data-t=none]'); await pg.wait_for_timeout(100)
        check('=' in await text('#readout'), 'adding x and −1 shows the unsimplified form too')
        await pg.click('#bPairs'); await pg.wait_for_timeout(1000)
        check((await text('#readout')).replace('\n', '').replace(' ', '') == '2x2\u22122x+4', 'zero pairs cancel to 2x² − 2x + 4')
        x, y = await centre(pg, '.pc[data-t=x2]'); await pg.mouse.click(x, y); await pg.wait_for_timeout(450); await pg.click('#bBin')
        check(await count('.pc[data-t=x2]') == 1, 'tap then Bin removes one tile')
        bb = await pg.locator('.pc[data-t=nx]').first.bounding_box(); x, y = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
        await pg.mouse.click(x, y); await pg.wait_for_timeout(450); await pg.click('#bRot'); await pg.wait_for_timeout(100)
        b2 = await pg.locator('.pc.sel').first.bounding_box()
        check(b2['height'] > b2['width'] and bb['width'] > bb['height'], 'Turn rotates an x tile')
        await pg.click('#bFrame'); check(await count('.frame-v') == 1 and 'f=1' in pg.url, 'area frame draws and is kept in the link')

        print('Fraction wall')
        await pg.goto(BASE + 'fraction-wall/'); await pg.wait_for_timeout(300)
        await pg.click('.wp[data-d="3"][data-i="0"]'); await pg.click('.wp[data-d="3"][data-i="1"]'); await pg.click('.wp[data-d="4"][data-i="0"]'); await pg.click('.wp[data-d="4"][data-i="1"]'); await pg.click('.wp[data-d="4"][data-i="2"]')
        r = (await text('#readout')).replace('\n', '')
        check('<' in r and '2' in r and '4' in r, 'shading 2/3 and 3/4 says 2/3 < 3/4')
        await pg.click('#bClear'); await pg.click('.wp[data-d="4"][data-i="0"]'); await pg.click('.wp[data-d="4"][data-i="1"]')
        r = (await text('#readout')).replace('\n', ''); check('0.5' in r and '50%' in r, 'shading 2/4 shows 1/2, 0.5 and 50%')
        await pg.click('#bGuide'); await pg.wait_for_timeout(100); r = (await text('#readout')).replace('\n', '')
        check(r.count('=') >= 4, 'comparison line at one half lists the equivalent fractions')
        bar = await pg.locator('.wbar').first.bounding_box(); g = await pg.locator('#guide').bounding_box()
        await drag(pg, g['x'] + g['width'] / 2, g['y'] + 60, bar['x'] + bar['width'] * 0.335, g['y'] + 60)
        r = (await text('#readout')).replace('\n', ''); check('1' in r and '3' in r and r.count('=') >= 2, 'sliding near one third snaps and lists 1/3 = 2/6 = 4/12')
        await pg.click('#labs [data-l=p]'); check('50%' in await text('.wp[data-d="2"]'), 'labels switch to percentages')

        print('Do Now board')
        await pg.goto(BASE + 'do-now/#c=BCDFG'); await pg.wait_for_timeout(300)
        q1 = await text('#cards'); await pg.goto('about:blank'); await pg.goto(BASE + 'do-now/#c=BCDFG'); await pg.wait_for_timeout(300)
        check(q1 == await text('#cards'), 'the same code gives the same questions')
        await pg.click('.dn[data-i="0"] [data-a=ans]'); check(await count('.dn[data-i="0"] .ans') == 1, 'Answer reveals one answer only') ; check(await count('.dn .ans') == 1, 'the other answers stay hidden')
        a = await text('.dn[data-i="1"] .dq'); await pg.click('.dn[data-i="1"] [data-a=swap]'); check(a != await text('.dn[data-i="1"] .dq'), 'the swap button changes one question')
        await pg.click('.dn[data-i="2"] [data-a=pick]'); await pg.click('.pk-years [data-y="6"]'); n6 = await count('.pk-item'); await pg.click('.pk-years [data-y="0"]'); n0 = await count('.pk-item')
        check(0 < n6 < n0, f'year 6 view lists fewer skills ({n6}) than every year ({n0})')
        await pg.fill('#pkq', 'equations'); await pg.wait_for_timeout(100); await pg.click('.pk-item >> nth=0'); await pg.wait_for_timeout(100)
        check('Solving equations' in await text('.dn[data-i="2"] .skill'), 'choosing a skill changes that box')
        await pg.click('#bGo'); await pg.wait_for_timeout(1200); check(re.match(r'4:5\d', (await text('.tm-n')).strip()) is not None, 'the timer counts down from five minutes')
        await pg.click('#bAll'); check(await count('.dn .ans') == 4, 'All answers shows all four')

        print('Bronze, Silver, Gold')
        await pg.goto(BASE + 'three-levels/#t=expand&c=BCDFG'); await pg.wait_for_timeout(300)
        q1 = await text('#cols'); await pg.goto('about:blank'); await pg.goto(BASE + 'three-levels/#t=expand&c=BCDFG'); await pg.wait_for_timeout(300)
        check(q1 == await text('#cols') and await count('.r') == 15, 'the same code gives the same fifteen questions')
        await pg.click('.r >> nth=0'); check(await count('.r .ans') == 1, 'tapping a question shows its answer')
        pdf = await pg.pdf(prefer_css_page_size=True); check(pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages') == 2, 'prints on two pages (questions, then answers)')

        print('Practice sheet maker')
        await pg.goto(BASE + 'practice-sheet/#k=mult.1,fadd.2&c=BCDFG&n=10'); await pg.wait_for_timeout(400)
        check(await count('.qb') == 10, 'ten questions on the sheet')
        a = await text('.qb[data-i="3"]'); await pg.click('.qb[data-i="3"]'); await pg.wait_for_timeout(100); check(a != await text('.qb[data-i="3"]'), 'tapping a question swaps it')
        url = pg.url; kept = await text('.qb[data-i="3"]'); await pg.goto('about:blank'); await pg.goto(url); await pg.wait_for_timeout(400); check(kept == await text('.qb[data-i="3"]'), 'the link keeps the swapped question')
        pdf = await pg.pdf(prefer_css_page_size=True); check(pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages') == 2, 'prints on exactly two pages (sheet, answers)')
        for n in (6, 20):
            await pg.click(f'#sN [data-v="{n}"]'); await pg.wait_for_timeout(150)
            over = await pg.evaluate("[...document.querySelectorAll('.a4:not(.ansp) .qb .top')].some(t => t.scrollHeight > t.parentElement.clientHeight + 1)")
            pdf = await pg.pdf(prefer_css_page_size=True); check(not over and pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages') == 2, f'{n} questions still fit one page')
        await pg.select_option('#space', 'tight'); await pg.wait_for_timeout(100); check(await count('.qb svg') == 0, 'no working space when a simple list is chosen')

        print('Target Number')
        await pg.goto(BASE + 'target-number/#n=75.10.8.6.4.3&t=532'); await pg.wait_for_timeout(300)
        steps = await pg.evaluate("window.__test.solve([75,10,8,6,4,3],532).steps")
        for a, o, bb2, r in steps:
            await pg.click(f'.tile-n:text-is("{a}") >> nth=0'); await pg.click(f'#ops [data-o="{o}"]')
            loc = pg.locator(f'.tile-n:text-is("{bb2}")'); await loc.nth(1 if a == bb2 else 0).click(); await pg.wait_for_timeout(60)
        check('Spot on' in await text('#msg'), 'playing the solver\'s steps hits the target')
        res = await pg.evaluate("(()=>{ let bad=0; for (const L of [1,2,3]) { window.__test.st.level=L; for(let i=0;i<80;i++){ const g=window.__test.deal(); if(window.__test.solve(g.nums,g.target).diff!==0) bad++; } } return bad })()")
        check(res == 0, 'every one of 240 dealt games can be solved exactly')

        print('Digit Dice')
        await pg.goto(BASE + 'digit-dice/'); await pg.wait_for_timeout(300)
        await pg.select_option('#goal', 'big'); await pg.click('#sB [data-v="4"]')
        if await pg.is_checked('#bin'): await pg.uncheck('#bin')
        for i in range(4):
            await pg.click('#bRoll'); await pg.wait_for_timeout(1000); await pg.click(f'.bx[data-i="{i}"]')
        check(await count('#hist span') == 4, 'four rolls for four boxes')
        await pg.click('#bRoll'); await pg.wait_for_timeout(150); digs = sorted((await text('#hist')).split(), reverse=True)
        check(''.join(digs) == (await text('#boxes')).replace('\n', '').replace(' ', ''), 'best possible is the digits in descending order')

        print('Ratio table and double number line')
        await pg.goto(BASE + 'ratio-table/'); await pg.wait_for_timeout(400)
        await pg.fill('.cell.cov', '400'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(150)
        check(await count('.cell.cov') == 1, 'a wrong guess leaves the number hidden')
        await pg.fill('.cell.cov', '500'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(250)
        check(await count('.cell.cov') == 0 and await pg.input_value('.cell[data-i="2"][data-r="b"]') == '500', 'the right guess (20 pancakes need 500 g) reveals it')
        await pg.click('#bCol'); await pg.fill('.cell[data-i="3"][data-r="a"]', '30'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(150)
        check(await pg.input_value('.cell[data-i="3"][data-r="b"]') == '750', 'typing 30 in a new column works out 750')
        await pg.fill('.cell[data-i="3"][data-r="b"]', '50'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(150)
        check(await pg.input_value('.cell[data-i="3"][data-r="a"]') == '2', 'typing 50 g in the bottom row works out 2 pancakes')
        check('\u00f73' in await pg.inner_html('svg.arcs') and '\u00d75' in await pg.inner_html('svg.arcs'), 'arrows show ÷3 then ×5')
        check(await count('#lw .tk') >= 6, 'the double number line shows the same pairs')
        url = pg.url; await pg.goto('about:blank'); await pg.goto(url); await pg.wait_for_timeout(300); check(await count('.cell') == 8, 'the link brings the same table back')
        bad = await pg.evaluate("(()=>{ const t=window.__test; const out=[]; for (const k of ['recipe','cost','convert','percent','travel']) for (const L of [1,2,3]) { t.pst.kind=k; t.pst.L=L; for(let i=0;i<30;i++){ t.makeProblem(); const c=t.st.cols, last=c[c.length-1]; if (!(Math.abs(last.b - t.prob.answer) < 1e-6) || !(t.prob.answer > 0)) out.push(t.prob.text); } } return out })()")
        check(not bad, '450 generated proportion problems all have consistent answers' + ('' if not bad else ': ' + bad[0]))

        print('Bar model builder')
        await pg.goto(BASE + 'bar-model/'); await pg.wait_for_timeout(300)
        await pg.click('.part[data-j="1"]'); check(await count('.part.on') == 2, 'tapping the second part shades two')
        await pg.click('.brow [data-a=more]'); check(await count('.part') == 6, 'plus adds a part')
        res = await pg.evaluate("(()=>{ const t=window.__test; const bad=[]; let n=0; for (const k of ['fof','ratio','pct','times']) for (const L of [1,2,3]) { t.pst.kind=k; t.pst.L=L; for(let i=0;i<40;i++){ t.makeProblem(); for (const s of t.prob.steps) { const m=s.calc.replace(/\u00a3/g,'').match(/^(\\d+) ([\u00d7\u00f7]) (\\d+) = (\\d+)$/); if(!m){ if(!/of/.test(s.calc)) bad.push(s.calc); continue; } n++; const v = m[2]==='\u00d7' ? m[1]*m[3] : m[1]/m[3]; if (v !== +m[4]) bad.push(t.prob.text+' :: '+s.calc); } } } return [n, bad] })()")
        check(res[0] > 900 and not res[1], f'{res[0]} lines of worked calculation are all correct')
        await pg.evaluate("(()=>{ const t=window.__test; t.pst.kind='ratio'; t.pst.L=1; t.makeProblem(); })()"); await pg.click('#ps'); await pg.click('#ps'); await pg.click('#ps'); await pg.wait_for_timeout(100)
        check(await count('#lines > div') == 3 and await pg.is_disabled('#ps'), 'Next step writes the working one line at a time, then stops')

        print('Place value chart')
        await pg.goto(BASE + 'place-value-chart/#t=3&d=-2'); await pg.wait_for_timeout(300)
        for e, d in [(3, 3), (2, 4), (1, 2), (0, 5), (-2, 7)]: await pg.click(f'.gcell[data-e="{e}"][data-d="{d}"]')
        check('3,425.07' in await text('#readout') and 'three thousand, four hundred and twenty-five point zero seven' in await text('#readout'), 'builds 3,425.07 in digits and words')
        await pg.click('#ops [data-s="2"]'); await pg.wait_for_timeout(100); check('342,507' in await text('#readout'), '×100 moves every part up two rows: 342,507')
        await pg.click('#ops [data-s="-3"]'); await pg.wait_for_timeout(100); check('342.507' in await text('#readout'), '÷1,000 gives 342.507')

        print('Factor Chain')
        await pg.goto(BASE + 'factor-chain/'); await pg.wait_for_timeout(300)
        await pg.click('#mode [data-m=two]'); await pg.click('#size [data-n="100"]')
        await pg.click('.n[data-n="51"]'); check(await count('.n.used') == 0, 'the first number must be even and 50 or less')
        for n in (48, 96, 32, 8, 56, 7): await pg.click(f'.n[data-n="{n}"]')
        check(await count('.n.used') == 6, 'a chain of factors and multiples is accepted')
        await pg.click('.n[data-n="55"]'); check(await count('.n.used') == 6, '55 is refused after 7')
        for n in (49,): await pg.click(f'.n[data-n="{n}"]')
        await pg.click('.n[data-n="98"]'); await pg.click('.n[data-n="14"]'); await pg.click('.n[data-n="28"]'); await pg.click('.n[data-n="84"]'); await pg.click('.n[data-n="42"]'); await pg.click('.n[data-n="21"]'); await pg.click('.n[data-n="63"]')
        check('63' in await text('#rule'), 'play continues from the last number')
        wins = await pg.evaluate("(()=>{ const t=window.__test; t.st.size=50; let wins=0; for(let g=0;g<30;g++){ t.chain=[]; let p=0; while(true){ const l=t.legal(); if(!l.length){ if(p===0) wins++; break; } const n = p===1 ? t.think() : l[Math.floor(Math.random()*l.length)]; t.chain.push({n,p}); p=1-p; } } t.chain=[]; t.draw(); return wins })()")
        check(wins >= 18, f'the computer beats random play most of the time ({wins} of 30)')

        print('Four in a Row')
        await pg.goto(BASE + 'four-in-a-row/'); await pg.wait_for_timeout(300)
        cov = await pg.evaluate("(()=>{ const t=window.__test; const out=[]; for (let L=0;L<4;L++){ t.st.L=L; t.newGame(); const vals=new Set(t.cells.map(c=>c.v)); for(let a=1;a<=6;a++)for(let b=1;b<=6;b++) if(!t.LEVELS[L].ex.some(([,f])=>vals.has(f(a,b)))) out.push(L+':'+a+','+b); if (L<3 && t.cells.some(c=>c.v<0)) out.push('negative on level '+L); } t.st.L=1; t.newGame(); return out })()")
        check(not cov, 'every roll has at least one answer on a fresh board, and only the last level has negatives')
        await pg.click('#bRoll'); await pg.wait_for_timeout(1000); await pg.click('.ex >> nth=0')
        v = await pg.evaluate("window.__test.values()[0]"); i = await pg.evaluate(f"window.__test.cells.findIndex(c => c.v === {v} && c.o === null)")
        wrong = await pg.evaluate(f"window.__test.cells.findIndex(c => c.v !== {v})"); await pg.click(f'.c >> nth={wrong}'); check(await count('.c.p0') == 0, 'tapping the wrong answer claims nothing')
        await pg.click(f'.c >> nth={i}'); check(await count('.c.p0') == 1 and 'Orange' in await text('#turn'), 'the right answer is claimed and the turn passes')
        line = await pg.evaluate("(()=>{ const t=window.__test; [7,14,21,28].forEach(i => t.cells[i].o = 1); return t.checkWin(1) })()"); check(line == [7, 14, 21, 28], 'four in a diagonal row is spotted')

        print('Practice (pupil devices)')
        await pg.goto(BASE + 'practice/#k=tables.2,fadd.1&n=5&c=BCDFG'); await pg.wait_for_timeout(300)
        res = await pg.evaluate("(()=>{ const same=window.__test.same; const bad=[]; let n=0; for (const k of QB.skills) { const r=QB.rng(77); for (let i=0;i<40;i++){ const q=QB.one(k.t,k.L,r); n++; if(!same(q.a, QB.strip(q.a), q.topic)) bad.push(k.id+': '+QB.strip(q.a)); } } const cases=[['3<i>x</i> + 5','5+3x','collect',true],['3<i>x</i> + 5','8x','collect',false],['(<i>x</i> + 2)(<i>x</i> + 3)','(x+3)(x+2)','factor',true],['6(2<i>x</i> + 3)','2(6x+9)','factor',false],['3.70','3.7','round',false],['0.5','0.50','fdp',true],['24 cm<sup>2</sup>','24','area',true],['<i>x</i> = \u22123','-3','solve',true],['1, 2, 3, 4, 6, 12','12,6,4,3,2,1','fmp',true],['\u00a318 and \u00a327','27 and 18','ratio',true],['2\u00a0:\u00a03','3:2','ratio',false],['12,500','12500','add',true],[QB.fmt.fracAns(7,4),'1 3/4','fadd',true],[QB.fmt.fracAns(7,4),'13/4','fadd',false],[QB.fmt.F(3,4),'6/8','fsimp',false]]; const wrong=cases.filter(([m,t,topic,want])=>same(m,t,topic)!==want).map(c=>c[1]); return [n, bad.slice(0,5), wrong] })()")
        check(res[0] > 4000 and not res[1], f'the marker accepts all {res[0]} of its own answers when typed in' + ('' if not res[1] else ': ' + str(res[1])))
        check(not res[2], 'the marker handles other orders, units and unsimplified answers correctly' + ('' if not res[2] else ': ' + str(res[2])))
        await pg.click('#bStart'); await pg.fill('#ans', '99999'); await pg.click('button[type=submit]'); await pg.wait_for_timeout(100)
        check(await count('.fb.n') == 1 and await count('#bSelf') == 0, 'a wrong number is marked wrong, with no "mine means the same" way out')
        for _ in range(5): await pg.click('#bNext'); await pg.wait_for_timeout(60); (await pg.fill('#ans', '1'), await pg.click('button[type=submit]')) if await count('#ans') else None
        check(await count('.score') == 1 and await count('.rev .it') == 5, 'the final screen lists all five questions with answers')

        print('Guess My Rule, Higher or Lower, Bank It, Codebreaker')
        await pg.goto(BASE + 'guess-my-rule/'); await pg.wait_for_timeout(300)
        bad = await pg.evaluate("(()=>{ const t=window.__test; const bad=[]; for (const L of [1,2,3]) { t.st.L=L; for(let i=0;i<200;i++){ const r=t.makeRule(); if (r.inv) for (const n of [0,1,2,7,-3]) if (Math.abs(r.inv(r.f(n))-n)>1e-9) bad.push(r.words); } } return bad })()")
        check(not bad, 'every rule that can be undone is undone correctly')
        if not await pg.is_checked('#pred'): await pg.check('#pred')
        await pg.fill('#num', '4'); await pg.click('#bFeed'); check((await text('#vout')).strip() == '?', 'the output is hidden for predictions'); await pg.click('#bShow'); check((await text('#vout')).strip() != '?' and await count('.rw') == 1, 'then revealed and added to the table')
        await pg.goto(BASE + 'higher-or-lower/'); await pg.wait_for_timeout(300); await pg.click('#size [data-n="10"]'); cur = int(await text('#cur')); await pg.click('[data-a=prob]')
        check(f'{10 - cur}' in (await text('#prob')) and '9' in (await text('#prob')), f'with {cur} showing from 1 to 10, P(higher) is {10 - cur} out of 9')
        await pg.click('[data-a=hi]'); nx = int(await text('#nxt')); check(('1' in await text('#streak')) == (nx > cur), 'the streak goes up only when the call is right')
        await pg.goto(BASE + 'bank-it/'); await pg.wait_for_timeout(300)
        ev = await pg.evaluate("(()=>{ const t=window.__test; t.st.nd=1; t.st.bad=1; const a=[t.safeP(), t.safeMean()]; t.st.nd=2; const b=[t.safeP(), t.safeMean()]; t.st.nd=1; return [a,b] })()")
        check(abs(ev[0][0] - 5/6) < 1e-9 and ev[0][1] == 4 and abs(ev[1][0] - 25/36) < 1e-9 and ev[1][1] == 8, 'safe-roll chances and averages are right for one and two dice')
        await pg.goto(BASE + 'codebreaker/#k=mult.1,div.1&c=BCDFG&m=SEVEN%20ATE%20NINE&q=Why'); await pg.wait_for_timeout(400)
        r = await pg.evaluate("(()=>{ const out=[]; for (const sk of [['mult.1','div.1'],['tables.2'],['fadd.2','fsimp.2'],['solve.2','expand.1']]) { window.__test.st.skills=sk; for (let i=0;i<15;i++){ window.__test.st.code='BCDF'+'GHJKLMNPQRSTVWXZ'[i]; const b=window.__test.build(); const answers=b.qs.map(q=>QB.strip(q.a)); if (new Set(answers).size!==answers.length) out.push(sk.join('+')+' repeat'); const decoded=b.qs.map(q=>b.key.find(k=>QB.strip(k.a)===QB.strip(q.a)).letter).join(''); if (decoded!==b.letters.join('')) out.push('decode'); } } return out })()")
        check(not r, 'sixty codebreakers all have different answers and decode to the message' + ('' if not r else ': ' + str(r[:3])))
        await pg.goto(BASE + 'codebreaker/#k=mult.1,div.1&c=BCDFG&m=IT%20HAD%20TOO%20MANY%20PROBLEMS&q=Why'); await pg.wait_for_timeout(400)
        pdf = await pg.pdf(prefer_css_page_size=True); check(pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages') == 2, 'a 20-letter codebreaker prints on two pages (sheet, answers)')

        print('Example pairs and Spot the Mistake')
        await pg.goto(BASE + 'example-pairs/#t=eq2&c=BCDFG'); await pg.wait_for_timeout(300)
        check(await count('#ex .ln') == 1, 'the example starts with only the question showing')
        await pg.click('#bStep'); await pg.click('#bStep'); check(await count('#ex .ln') == 3 and await pg.is_disabled('#bStep'), 'Next line reveals one line at a time, then stops')
        a = await text('#yt'); check(a.strip() != (await text('#ex')).strip() and await count('#yt .ln') == 1, 'your turn is a different question with only the question showing')
        await pg.click('#bAns'); check('x =' in (await text('#yt')).replace('\n', ' '), 'Answer shows the final line')
        await pg.click('#bMore'); check(a != await text('#yt'), 'Another gives a new matching question')
        pdf = await pg.pdf(prefer_css_page_size=True); check(pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages') == 2, 'prints a sheet and an answer page')
        await pg.goto(BASE + 'spot-the-mistake/#t=y7&c=BCDFG'); await pg.wait_for_timeout(300)
        bad = await pg.evaluate("window.__test.cards[0].m.bad"); wrong = 1 if bad != 1 else 2
        if wrong < await pg.locator('.mc >> nth=0').locator('button.wl').count():
            await pg.locator('.mc >> nth=0').locator('button.wl').nth(wrong).click(); check(await count('.mc.open') == 0, 'tapping a line that is not the mistake reveals nothing')
        await pg.wait_for_timeout(600); await pg.locator('.mc >> nth=0').locator('button.wl').nth(bad).click(); await pg.wait_for_timeout(100)
        check(await count('.mc.open') == 1 and await count('.mc.open .wl.bad') == 1 and await count('.mc.open .col.right') == 1, 'tapping the right line names the mistake and shows the correct working beside it')
        await pg.click('#bAll'); check(await count('.mc.open') == 4, 'Reveal all opens all four')

        print('One Thing Changes, Bingo, Toolkit')
        await pg.goto(BASE + 'one-thing-changes/#t=fof&c=BCDFG'); await pg.wait_for_timeout(300)
        res = await pg.evaluate("(()=>{ const t=window.__test, S=QB.strip, L='BCDFGHJKLMNPQRSTVWXZ', bad=[]; let n=0; for (const tp of t.TOPICS) for (let k=0;k<120;k++){ t.st.t=tp.id; t.st.code=L[k%20]+L[(k*7)%20]+L[(k*3+1)%20]+L[Math.floor(k/20)]+L[(k*11)%20]; t.build(); const rows=t.rows; if(rows.length!==8) bad.push(tp.id+' '+rows.length+' rows'); if(new Set(rows.map(r=>r.q)).size!==8) bad.push(tp.id+' repeat'); rows.forEach((r,i)=>{ n++; if(i>0&&!r.what) bad.push('no note'); const q=S(r.q), a=S(r.a); let m; if(tp.id==='fof'){ m=q.match(/^(\\d+)\\/(\\d+) of (\\d+)$/); if(!m||Math.abs(Number(a)-m[1]/m[2]*m[3])>1e-9) bad.push(q+' '+a); } if(tp.id==='pct'){ m=q.match(/^([\\d.]+)% of (\\d+)$/); if(!m||Math.abs(Number(a.replace(/,/g,''))-m[1]*m[2]/100)>1e-9) bad.push(q+' '+a); } if(tp.id==='pv'){ m=q.replace(/,/g,'').match(/^([\\d.]+) \u00d7 ([\\d.]+)$/); if(!m||Math.abs(Number(a.replace(/,/g,''))-m[1]*m[2])>1e-9) bad.push(q+' '+a); } }); } t.st.t='fof'; t.st.code='BCDFG'; t.build(); return [n, bad.slice(0,5)] })()")
        check(res[0] >= 6000 and not res[1], f'{res[0]} sequence questions: always eight, never repeated, answers right' + ('' if not res[1] else ': ' + str(res[1])))
        await pg.goto(BASE + 'one-thing-changes/#t=fof&c=BCDFG'); await pg.wait_for_timeout(300)
        check(await count('.row.wait') == 7, 'only the first question shows to begin with'); await pg.click('#bNext'); check(await count('.row.wait') == 6, 'Next question shows one more')
        await pg.click('.row .a >> nth=1'); check(await count('.row .a.shown') == 1 and await count('.row .q small') == 1, 'tapping the box shows the answer and what changed')
        await pg.goto(BASE + 'bingo/#k=tables.2,fof.1&g=3&c=BCDFG'); await pg.wait_for_timeout(400)
        check(await count('.pool span') == 16 and await count('.pool span.h') == 0, 'sixteen answers to choose from before the game')
        for _ in range(4): await pg.click('#bNext'); await pg.wait_for_timeout(60)
        check(await count('.pool span.c') == 3, 'answers light up one question behind the caller')
        pdf = await pg.pdf(prefer_css_page_size=True); check(pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages') == 4, 'thirty cards print on four pages')
        await pg.goto(BASE + 'toolkit/'); await pg.wait_for_timeout(300); await pg.click('#tabs [data-t=timer]'); await pg.click('#pre [data-s="60"]'); await pg.click('#bGo'); await pg.wait_for_timeout(1300)
        check(re.match(r'0:5\d', (await text('#clock')).strip()) is not None, 'the timer counts down from one minute'); await pg.click('#bGo')
        await pg.click('#tabs [data-t=pick]'); picked = set()
        for _ in range(12): await pg.click('#bPick'); await pg.wait_for_timeout(1350); picked.add((await text('#name')).strip())
        check(len(picked) == 12, 'the picker gives all twelve pupils a turn before anyone has two')
        await pg.click('#tabs [data-t=groups]'); await pg.click('#gmode [data-m=size]'); await pg.fill('#gn', '3'); await pg.click('#bMake')
        check(await count('.gcard') == 4 and await count('.gcard li') == 12, 'twelve pupils in groups of three makes four groups')

        print('Area model, Equation balance, Loop cards')
        await pg.goto(BASE + 'area-model/#a=23&b=47&s=1'); await pg.wait_for_timeout(300)
        res = await pg.evaluate("""(()=>{ const t=window.__test, bad=[]; let n=0; const ev=(ts,x)=>ts.reduce((s,k)=>s+k.c*x**k.p,0);
          for (let L=0;L<t.LEVELS.length;L++) for (let k=0;k<150;k++){ const [a,b]=t.LEVELS[L][1](); if(!t.set(a,b,true)){bad.push('parse '+a+' | '+b);continue;} n++;
            for (const x of [0,1,2.5,-3]) { const lhs=ev(t.A,x)*ev(t.B,x); if (Math.abs(lhs-ev(t.collect(t.cells),x))>1e-6||Math.abs(lhs-ev(t.cells,x))>1e-6) { bad.push(a+' | '+b); break; } }
            if (L<5 && Math.abs(Number(a)*Number(b)-Number(t.join(t.collect(t.cells)).replace(/,/g,'')))>1e-9) bad.push(a+'*'+b); }
          t.set('23','47',false); return [n, bad.slice(0,5)]; })()""")
        check(res[0] >= 1300 and not res[1], f'{res[0]} grids: the boxes always add up to the true product' + ('' if not res[1] else ': ' + str(res[1])))
        await pg.goto(BASE + 'area-model/#a=23&b=47&s=1'); await pg.reload(); await pg.wait_for_timeout(300)
        check(await count('.am-grid .cell') == 4 and await count('.am-grid .cell.on') == 0, '23 x 47 opens as four empty boxes'); await pg.click('#bNext'); await pg.click('#bNext')
        check(await count('.am-grid .cell.on') == 2 and '800 + 120' in await text('#readout'), 'Next part fills in one box at a time')
        await pg.click('#bAll'); check('1,081' in await text('#readout'), 'Show all gives 23 x 47 = 1,081')
        await pg.fill('#fa', 'x+3'); await pg.fill('#fb', 'x-5'); await pg.click('#bDraw'); await pg.click('#bAll'); t = (await text('#readout')).replace('\n', ' ')
        check('\u2212 2x \u2212 15' in t.replace('x2', 'x\u00b2'), 'brackets expand: (x + 3)(x - 5) ends in - 2x - 15'); check(await pg.locator('#bScale').is_disabled(), 'To scale switches off for algebra')
        await pg.goto(BASE + 'balance/#e=3.2.1.10'); await pg.wait_for_timeout(400)
        res = await pg.evaluate("""(()=>{ const t=window.__test, bad=[]; let n=0;
          for (let L=0;L<t.LEVELS.length;L++) for (let k=0;k<150;k++){ const e=t.LEVELS[L][1](); if(!t.load(e)){bad.push('invalid');continue;} n++; const want=(e.d-e.b)/(e.a-e.c); let guard=0;
            while(!t.solved() && guard++<80){ const q=t.eq; let ok; if(q.a>0&&q.c>0) ok=t.apply('x',-1); else { const bagL=q.a>0; ok=(bagL?q.b:q.d)>0 ? t.apply('1',-1) : t.apply('div',bagL?q.a:q.c); } const [l,r]=t.wt(); if(!ok||l!==r){ bad.push('step '+JSON.stringify(e)); break; } }
            const q=t.eq; if(!t.solved()||(q.a?q.d:q.b)!==want) bad.push('unsolved '+JSON.stringify(e)); }
          t.load({a:3,b:2,c:1,d:10}); return [n, bad.slice(0,5)]; })()""")
        check(res[0] == 750 and not res[1], f'{res[0]} equations solve on the scales and stay level at every step' + ('' if not res[1] else ': ' + str(res[1])))
        await pg.goto(BASE + 'balance/#e=3.2.1.10'); await pg.reload(); await pg.wait_for_timeout(400)
        await pg.click('#who [data-w=L]'); await pg.click('#ops [data-t="1"][data-n="-1"]'); check('\u2260' in await text('#readout') and await count('.log li.off') == 1, 'taking from one side only tips the scales'); await pg.click('#bUndo'); await pg.click('#who [data-w=both]')
        await pg.click('#ops [data-t="x"][data-n="-1"]'); await pg.click('#ops [data-t="1"][data-n="-1"]'); await pg.click('#ops [data-t="1"][data-n="-1"]'); await pg.click('#ops [data-t="div"][data-n="2"]')
        check(await count('.log li') == 5 and await count('.log li.chk') == 1 and 'holds 4' in await text('#readout'), 'four moves solve 3x + 2 = x + 10, with the working and a check')
        await pg.goto(BASE + 'loop-cards/#k=tables.2,fof.1&n=24&c=BCDFG'); await pg.wait_for_timeout(400)
        ok = await pg.evaluate("(()=>{ const cs=[...document.querySelectorAll('.card')], s=window.__test.set, a=s.map(q=>QB.strip(q.a)); return cs.length===24 && new Set(a).size===24 && cs.every((c,i)=>c.querySelector('div b').textContent.replace(/\\s+/g,'')===QB.strip(s[(i+23)%24].a).replace(/\\s+/g,'')) })()")
        check(ok and await count('.card .st') == 1, '24 loop cards join up in one loop with no answer used twice')
        pdf = await pg.pdf(prefer_css_page_size=True); check(pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages') == 4, 'the cards print eight to a page with a teacher\'s list')

        print('Jigsaw maker')
        await pg.goto(BASE + 'jigsaw/#k=tables.2,fof.1&s=t4&d=0&c=BCDFG'); await pg.wait_for_timeout(500)
        res = await pg.evaluate("""(()=>{ const t=window.__test, bad=[]; let n=0;
          for (const sh of ['t3','t4','hex']) for (const d of [false,true]) for (const sk of [['tables.2'],['neg.2','bidmas.1'],['fsimp.2','fof.1'],['solve.1','solve.2'],['expand.1','collect.1']]) { t.st.shape=sh; t.st.decoy=d; t.st.skills=sk; t.draw(); const j=t.jig, name=sh+' '+d+' '+sk.join('+'); if (j.short!=null) { bad.push(name+' short'); continue; } n++;
            const edges={}; j.tris.forEach((tr,ti)=>tr.forEach((p,k)=>{ const q=tr[(k+1)%3], key=[p.join(','),q.join(',')].sort().join('|'); (edges[key]=edges[key]||[]).push(j.labs[ti][k]); }));
            let inner=0; const all=[]; for (const k in edges) { const e=edges[k]; if (e.length===2) { inner++; if(!j.pairs.find(q=>(q.q===e[0]&&q.a===e[1])||(q.q===e[1]&&q.a===e[0]))) bad.push(name+' pair'); all.push(e[0],e[1]); } else { if (d ? !e[0] : e[0]) bad.push(name+' edge'); if (e[0]) all.push(e[0]); } }
            const plain=all.map(s=>QB.strip(s).trim()); if (new Set(plain).size!==plain.length) bad.push(name+' repeat'); if (inner!=={t3:9,t4:18,hex:30}[sh] || j.tris.length!=={t3:9,t4:16,hex:24}[sh]) bad.push(name+' count');
            if (![...j.slots].sort((a,b)=>a-b).every((v,i)=>v===i)) bad.push(name+' slots'); }
          t.st.shape='t4'; t.st.decoy=false; t.st.skills=['tables.2','fof.1']; t.draw(); return [n, bad.slice(0,5)]; })()""")
        check(res[0] == 30 and not res[1], f'{res[0]} jigsaws: every join is a question beside its own answer, nothing repeated' + ('' if not res[1] else ': ' + str(res[1])))
        check(await count('.frame') == 2 and await count('.frame >> nth=0 >> .lb') == 36, 'the big triangle is one sheet of 16 pieces with 36 labels, plus a solution')
        pdf = await pg.pdf(prefer_css_page_size=True); check(pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages') == 2, 'it prints on exactly two pages')
        await pg.select_option('#shape', 'hex'); await pg.wait_for_timeout(200); check(await count('.frame') == 3, 'the hexagon takes two sheets of pieces and a solution')

        print('Place value counters and Hundred square')
        await pg.goto(BASE + 'place-value-counters/'); await pg.wait_for_timeout(400)
        bad = await pg.evaluate("(()=>{const t=window.__test, bad=[]; for (let k=0;k<200;k++){ const n=Math.floor(Math.random()*999999), s=(n/100).toFixed(2); t.setOut(s); if (t.total()!==n) bad.push(s); if (t.P.list.length!==String(n).split('').reduce((a,b)=>a+ +b,0)) bad.push('count '+s);} return bad.slice(0,5)})()")
        check(not bad, 'any number up to 9,999.99 sets out as the right counters' + ('' if not bad else ': ' + str(bad)))
        res = await pg.evaluate("(()=>{const t=window.__test; t.setOut('352'); const h=t.P.list.find(p=>p.t==='h'); t.P.sel.add(h.id); t.breakUp(); return [t.count('h'), t.count('t'), t.fmt(t.total())]})()"); check(res == [2, 15, '352'], 'swapping one hundred gives ten more tens and the same number')
        await pg.evaluate("window.__test.groupTen()"); await pg.wait_for_timeout(700); res = await pg.evaluate("(()=>{const t=window.__test; return [t.count('h'), t.count('t'), t.fmt(t.total())]})()"); check(res == [3, 5, '352'], 'swapping ten tens gives the hundred back')
        res = await pg.evaluate("(()=>{const t=window.__test; t.scale(-1); const a=t.fmt(t.total()); t.scale(1); t.scale(1); return [a, t.fmt(t.total())]})()"); check(res == ['35.2', '3,520'], 'dividing and multiplying by 10 moves every counter: 352, 35.2, 3,520')
        await pg.click('#bClear'); await pg.click('.tray-pc[data-t=d]'); await pg.click('.tray-pc[data-t=m]'); check('1,000.1' in await text('#readout'), 'tapping the tray adds counters and the strip shows the number')
        await pg.goto(BASE + 'hundred-square/'); await pg.wait_for_timeout(400)
        await pg.fill('#n', '3'); await pg.click('#bFill'); await pg.click('#tools [data-t=b]'); await pg.fill('#n', '4'); await pg.click('#bFill')
        res = await pg.evaluate("(()=>{const c=window.__test.st.cells; return [c.filter(m=>m&1).length, c.filter(m=>m&2).length, c.filter(m=>(m&3)===3).length]})()"); check(res == [33, 25, 8], 'multiples of 3 and of 4 colour 33 and 25 squares, with 8 common multiples in both')
        await pg.click('#bClear'); await pg.click('#tools [data-t=cov]'); await pg.select_option('#kind', 'prime'); await pg.click('#bFill'); check(await count('#sq .cov') == 25, 'covering the primes hides 25 numbers')
        await pg.click('#bClear'); await pg.click('#tools [data-t=go]'); await pg.click('#sq [data-i="33"]')
        for j in ['10', '10', '1', '1', '1']: await pg.click(f'#jump [data-j="{j}"]')
        check('34 + 20 + 3 = 57' in (await text('#readout')).replace('\n', ' '), 'the counter writes 34 + 20 + 3 = 57')
        await pg.goto(BASE + 'hundred-square/#s=0'); await pg.reload(); await pg.wait_for_timeout(300); check((await text('#sq [data-i="0"]')).strip() == '0' and (await text('#sq [data-i="99"]')).strip() == '99', 'the square can run from 0 to 99')

        print('Number line')
        await pg.goto(BASE + 'number-line/#l=-10.20.1.1.0.1&j=7.14'); await pg.wait_for_timeout(400)
        check('\u22123 + 7 = 4' in (await text('#readout')).replace('\n', ' '), 'a link opens the line with its jumps: -3 + 7 = 4')
        await pg.fill('#size', '3'); await pg.click('#bBack'); await pg.click('#bBack'); check('\u22123 + 7 \u2212 3 \u2212 3 = \u22122' in (await text('#readout')).replace('\n', ' '), 'equal jumps back carry on the calculation')
        await pg.fill('#size', '0.5'); await pg.click('#bFwd'); await pg.wait_for_timeout(100); check('whole number of steps' in await text('.toast'), 'a jump that does not fit the line is explained')
        await pg.goto(BASE + 'number-line/#l=0.8.1.4.1.1&j=1.2.3.5'); await pg.reload(); await pg.wait_for_timeout(400); res = await pg.evaluate("(()=>{const t=window.__test; return [t.html(t.K(5)).replace(/<[^>]+>/g,'|'), t.ticks()]})()"); check(res[0].startswith('1|') and res[1] == 1, 'quarters count as fractions and mixed numbers')
        async def tapline(frac):
            g = await pg.evaluate("(()=>{const r=document.querySelector('#line').getBoundingClientRect(), s=window.__test.st, W=Math.max(320,document.querySelector('#wrap').clientWidth), H=document.querySelector('#wrap').clientHeight, fs=Math.max(14,Math.min(W/42,H/9,32)), pad=Math.max(26,fs*1.6); return [r.left+pad, (W-2*pad)/s.N, r.top+r.height*.66]})()")
            await pg.mouse.click(g[0] + g[1] * frac, g[2])
        await pg.select_option('#preset', '0'); await pg.click('#mode [data-m=zoom]'); await tapline(3.5); await pg.wait_for_timeout(100); await tapline(4.5); await pg.wait_for_timeout(100)
        res = await pg.evaluate("(()=>{const t=window.__test; return [t.plain(t.K(0)), t.plain(t.K(10)), t.plain(t.K(3))]})()"); check(res == ['3.4', '3.5', '3.43'], 'zooming in twice turns 0 to 10 into 3.4 to 3.5 in hundredths')
        await pg.click('#bUndo'); await pg.click('#bUndo'); res = await pg.evaluate("(()=>{const t=window.__test; return [t.plain(t.K(0)), t.plain(t.K(10))]})()"); check(res == ['0', '10'], 'Undo zooms back out')
        await pg.click('#mode [data-m=mark]'); await tapline(7); check('7' in await text('#readout'), 'Mark shows the number tapped'); await pg.click('#bMyst'); await pg.wait_for_timeout(100); check(await count('#line [data-act=myst]') == 1, 'the mystery arrow appears')
        bad = await pg.evaluate("(()=>{const t=window.__test, bad=[]; t.PRESETS.forEach((p,i)=>{ document.querySelector('#preset').value=i; document.querySelector('#preset').dispatchEvent(new Event('change')); const a=t.K(0)/t.st.den, b=t.K(t.st.N)/t.st.den; if(!(b>a)||!document.querySelector('#line path')) bad.push(p[0]); }); return bad})()"); check(not bad, 'all twelve ready-made lines draw' + ('' if not bad else ': ' + str(bad)))

        print('Teaching clock')
        await pg.goto(BASE + 'clock/#t=565'); await pg.wait_for_timeout(400)
        res = await pg.evaluate("(()=>{const t=window.__test; return [0,15,30,45,59,720,751,940,1438,547].map(m=>t.h24(m)+' '+t.h12(m)+' '+t.words(m))})()")
        want = ["00:00 12:00 am twelve o'clock (midnight)", '00:15 12:15 am quarter past twelve', '00:30 12:30 am half past twelve', '00:45 12:45 am quarter to one', '00:59 12:59 am one minute to one', "12:00 12:00 pm twelve o'clock (midday)", '12:31 12:31 pm twenty-nine minutes to one', '15:40 3:40 pm twenty to four', '23:58 11:58 pm two minutes to twelve', '09:07 9:07 am seven minutes past nine']
        check(res == want, 'times read correctly in words, 12-hour and 24-hour' + ('' if res == want else ': ' + str([r for r, w in zip(res, want) if r != w])))
        check('twenty-five past nine' in await text('#readout') and '09:25' in await text('#readout'), 'a link opens the clock at 9:25')
        box = await pg.locator('#clock').bounding_box(); cx = box['x'] + box['width'] / 2; cy = box['y'] + box['height'] / 2; R = min(box['width'], box['height']) / 260 * 85
        await pg.click('#bTimer'); await pg.mouse.move(cx + R * math.sin(math.radians(150)), cy - R * math.cos(math.radians(150))); await pg.mouse.down()
        for k in range(1, 41): a = 150 + 450 * k / 40; await pg.mouse.move(cx + R * math.sin(math.radians(a)), cy - R * math.cos(math.radians(a)))
        await pg.mouse.up(); check('1 hour 15 minutes later' in await text('.note') and '10:40' in await text('#readout'), 'dragging the minute hand a turn and a quarter carries the hour on: 1 hour 15 minutes later')
        await pg.click('#bTimer'); await pg.click('#bMake'); await pg.evaluate("(()=>{const t=window.__test; t.st.T = 720 + t.st.task.t; t.draw();})()"); check('Got it' in await text('.note'), 'Time to make ticks when the hands are right')
        await pg.click('#bRead'); check(await count('.chip.off') == 3, 'Time to read hides all three boxes'); await pg.click('.chip[data-k=words]'); check(await count('.chip.off') == 2, 'tapping a box shows it')

        print('Chance lab')
        await pg.goto(BASE + 'chance-lab/#e=d2'); await pg.wait_for_timeout(400)
        res = await pg.evaluate("""(()=>{ const t=window.__test, bad=[], th={}; for (const k of Object.keys(t.EXPS)) { t.st.exp=k; t.build(); const m=t.model; if (m.outcomes.reduce((s,o)=>s+m.ways[o],0)!==m.total) bad.push(k+' ways'); th[k]=m.outcomes.map(o=>o+'='+t.frac(m.ways[o],m.total)).join(' '); t.go(12000); m.outcomes.forEach(o=>{ if(Math.abs((t.counts[o]||0)/t.n - m.ways[o]/m.total)>.02) bad.push(k+' '+o); }); } t.st.exp='d2'; t.build(); t.draw(); return [bad, th.d2, th.c3, th.dd]; })()""")
        check(not res[0], 'eight experiments: 12,000 trials of each land within 2% of the theory' + ('' if not res[0] else ': ' + str(res[0])))
        check(res[1] == '2=1/36 3=1/18 4=1/12 5=1/9 6=5/36 7=1/6 8=5/36 9=1/9 10=1/12 11=1/18 12=1/36' and res[2] == '0=1/8 1=3/8 2=3/8 3=1/8' and res[3] == '0=1/6 1=5/18 2=2/9 3=1/6 4=1/9 5=1/18', 'the theoretical probabilities are right for two dice and three coins')
        await pg.click('#b1'); await pg.click('#b10'); await pg.click('#b100'); check('111 trials' in await text('#trials') and await count('.col') == 11, 'Once, x10 and x100 add up to 111 trials across 11 totals')
        await pg.click('#bExp'); check(await count('.col .cb em') == 11, 'What theory expects adds a line to every bar')
        await pg.select_option('#exp', 'sp'); await pg.fill('#labels', '1, 1, 2, 3, 3, 3'); await pg.press('#labels', 'Enter'); await pg.locator('#labels').blur(); await pg.wait_for_timeout(150)
        ok = await pg.evaluate("""(()=>{ const t=window.__test; let good=0; for(let i=0;i<30;i++){ t.go(1); const deg=parseFloat(document.querySelector('#show .wheel').style.transform.match(/rotate\\(([-\\d.]+)deg/)[1]), ls=t.model.parts[0], at=(((-deg)%360)+360)%360; if (ls[Math.floor(at/(360/ls.length))]===document.querySelector('#last').firstChild.textContent.replace('Result: ','')) good++; } return [good, t.model.outcomes.map(o=>o+'='+t.frac(t.model.ways[o],t.model.total)).join(' ')] })()""")
        check(ok == [30, '1=1/3 2=1/6 3=1/2'], 'a home-made spinner has the right chances and always stops on the result it shows')

        print('Fraction, decimal, percentage grid')
        await pg.goto(BASE + 'fdp-grid/'); await pg.wait_for_timeout(400)
        chips = lambda: pg.evaluate("[...document.querySelectorAll('.chip b')].map(b=>b.innerText.replace(/\\s+/g,' ').trim())")
        for _ in range(50): await pg.click('.fig[data-g="0"] [data-a=more]')
        check(await chips() == ['50 100 = 1 2', '0.5', '50%'] and await pg.evaluate("window.__test.st.g[0].on.every(i => i % 10 < 5)"), 'fifty hundredths shade as five full columns and read 50/100 = 1/2, 0.5, 50%')
        await pg.select_option('.fig[data-g="0"] [data-a=parts]', '4'); check(await chips() == ['2 4 = 1 2', '0.5', '50%'] and await count('.sq .on') == 2, 'changing to quarters keeps the same amount shaded')
        await pg.select_option('.fig[data-g="0"] [data-a=parts]', '8'); await pg.click('.fig[data-g="0"] [data-a=less]'); check(await chips() == ['3 8', '0.375', '37.5%'], 'three eighths is 0.375 and 37.5%')
        await pg.click('#bTwo'); await pg.select_option('.fig[data-g="0"] [data-a=parts]', '5'); await pg.click('.fig[data-g="0"] .sq [data-i="0"]'); await pg.click('.fig[data-g="0"] .sq [data-i="1"]')
        for _ in range(3): await pg.click('.fig[data-g="1"] [data-a=more]')
        check((await text('.cmp')).strip() == '>' and (await chips())[1] == '0.4' and (await chips())[4] == '0.3', 'two squares compare: 2/5 is greater than 3/10')
        await pg.click('#bTwo'); await pg.select_option('.fig[data-g="0"] [data-a=parts]', '100'); await pg.click('#bTask'); v = await pg.evaluate("window.__test.st.task.v")
        for _ in range(round(v * 100)): await pg.click('.fig[data-g="0"] [data-a=more]')
        check('Got it' in await text('#task') and await count('.chip.off') == 3, 'Amount to shade hides the answers and ticks when the shading is right')

        print('Multiplication square')
        await pg.goto(BASE + 'multiplication-square/'); await pg.wait_for_timeout(400)
        await pg.click('#sq [data-a="7"][data-b="8"]'); t = (await text('#readout')).replace('\n', ' ')
        check(all(f in t for f in ['7 \u00d7 8 = 56', '8 \u00d7 7 = 56', '56 \u00f7 7 = 8', '56 \u00f7 8 = 7']) and await count('#sq .arr') == 56, 'tapping 56 gives its fact family and a 7 by 8 array')
        await pg.click('#bSame'); await pg.click('#sq [data-a="6"][data-b="6"]'); check('36 appears 5 times' in await text('#readout') and await count('#sq .same') == 4, 'Same answers finds 36 in five places'); await pg.click('#bSame')
        bad = await pg.evaluate("[...document.querySelectorAll('#sq button[data-a]')].filter(b => +b.textContent !== b.dataset.a * b.dataset.b).length"); check(bad == 0 and await count('#sq button[data-a]') == 144, 'all 144 products are right')
        await pg.click('#tool [data-t=cov]'); await pg.click('#sq [data-c="7"]'); check(await count('#sq .cov') == 12, 'in Cover, tapping an edge number hides that whole table')
        await pg.click('#bMix'); link = await pg.evaluate('location.href'); rows = await pg.evaluate("window.__test.st.rows.join()"); await pg.goto('about:blank'); await pg.goto(link); await pg.wait_for_timeout(300)
        check(await count('#sq .cov') == 12 and await pg.evaluate("window.__test.st.rows.join()") == rows and await pg.evaluate("[...document.querySelectorAll('#sq button[data-a]')].every(b => +b.textContent === b.dataset.a * b.dataset.b)"), 'a mixed-up, part-covered square comes back from its link with every product still right')
        await pg.click('#bClear'); await pg.click('#bAsk'); check('= ?' in await text('#readout') and await count('#sq .cov.sel') == 1, 'Ask me one covers a fact and asks it')

        print('Coordinate grid')
        await pg.goto(BASE + 'coordinate-grid/'); await pg.wait_for_timeout(400)
        async def gtap(x, y):
            pt = await pg.evaluate(f"(()=>{{const m=document.querySelector('#grid').getScreenCTM(); const p=new DOMPoint({x},{-y}).matrixTransform(m); return [p.x,p.y]}})()"); await pg.mouse.click(pt[0], pt[1])
        for x, y in [(1, 1), (5, 1), (5, 3), (1, 3), (1, 1)]: await gtap(x, y)
        t = (await text('#readout')).replace('\n', ' '); check('Area 8' in t and 'Perimeter 12' in t and 'C (5, 3)' in t, 'tapping four corners draws a rectangle with area 8 and perimeter 12')
        bad = await pg.evaluate("""(()=>{ const T=window.__test.TF, P=[3,2], bad=[]; const chk=(k,v,w)=>{ const g=T[k].f(v)(P); if(g[0]!==w[0]||g[1]!==w[1]) bad.push(k+JSON.stringify(v)); };
          chk('rx',[],[3,-2]); chk('ry',[],[-3,2]); chk('rd',[],[2,3]); chk('re',[],[-2,-3]); chk('rv',[1],[-1,2]); chk('rh',[-1],[3,-4]); chk('t',[-4,5],[-1,7]); chk('r',[0,0,90],[-2,3]); chk('r',[0,0,270],[2,-3]); chk('r',[1,1,180],[-1,0]); chk('r',[1,1,90],[0,3]); chk('e',[0,0,2],[6,4]); chk('e',[1,0,-1],[-1,-2]); chk('e',[1,0,0.5],[2,1]); return bad; })()""")
        check(not bad, 'reflections, translations, rotations and enlargements all send (3, 2) to the right place' + ('' if not bad else ': ' + str(bad)))
        await pg.click('#bTf'); await pg.fill('#ta', '-3'); await pg.fill('#tb', '-6'); await pg.click('.tfs [data-k=t]'); await pg.wait_for_timeout(150); check('Translation' in await text('#readout') and '3 left, 6 down' in await text('#readout') and await count('#grid polygon') == 2, 'Transform draws the image and describes the translation')
        await pg.click('#bClear'); ok = True
        for _ in range(12):
            await pg.click('#bClear'); await pg.click('#bMyst'); await pg.wait_for_timeout(60)
            if not await pg.evaluate("(()=>{const t=window.__test, s=t.st, o=s.shapes[s.shapes.length-1], f=s.tf[0]; return !!o && !!f && s.hideTf && t.onGrid(o.map(t.TF[f.k].f(f.v)))})()"): ok = False
        check(ok and 'What is the transformation' in await text('#readout'), 'Mystery move always lands on the grid with its description hidden')
        link = await pg.evaluate('location.href'); await pg.click('#readout [data-act=show]'); said = (await text('#readout')).strip(); await pg.goto('about:blank'); await pg.goto(link); await pg.wait_for_timeout(300); check('What is the transformation' in await text('#readout'), 'the link keeps the answer hidden'); await pg.click('#readout [data-act=show]'); check((await text('#readout')).strip() == said, 'and shows the same answer when tapped')
        await pg.select_option('#view', 'sq'); await pg.click('#bClear')
        for x, y in [(1, 1), (6, 1), (6, 3), (4, 3), (4, 5), (1, 5), (1, 1)]: await gtap(x, y)
        t = (await text('#readout')).replace('\n', ' '); check('Area 16 squares' in t and 'Perimeter 18' in t, 'an L-shape on squared paper has area 16 and perimeter 18')

        print('Angle maker')
        await pg.goto(BASE + 'angles/#a=60'); await pg.wait_for_timeout(400)
        check(await pg.evaluate("[0,35,90,91,180,200,360].map(a=>window.__test.type(a)).join()") == 'no turn,acute,right angle,obtuse,straight line,reflex,full turn', 'angles are named by type')
        box = await pg.locator('#ang').bounding_box(); cx = box['x'] + box['width'] / 2; cy = box['y'] + box['height'] / 2; R = min(box['width'], box['height']) / 264 * 100
        async def swing(a0, a1):
            await pg.mouse.move(cx + R * math.cos(math.radians(a0)), cy - R * math.sin(math.radians(a0))); await pg.mouse.down()
            for k in range(1, 31): a = a0 + (a1 - a0) * k / 30; await pg.mouse.move(cx + R * math.cos(math.radians(a)), cy - R * math.sin(math.radians(a)))
            await pg.mouse.up()
        await pg.select_option('#snap', '5'); await swing(60, 135); check('135\u00b0' in await text('#readout') and 'obtuse' in await text('#readout'), 'dragging the arm to 135 degrees reads 135 and obtuse')
        await swing(135, 250); check(await pg.evaluate("window.__test.st.a") == 250 and 'reflex' in await text('#readout'), 'the arm carries on round to a reflex angle')
        await pg.click('#bPro'); check(await count('#ang text.pn') == 36, 'the protractor becomes a full circle for a reflex angle'); await pg.click('#bPro')
        await pg.select_option('#kind', 'line'); await swing(170, 70); await pg.click('.chip[data-k=other]'); check('180\u00b0 \u2212 70\u00b0 = 110\u00b0' in await text('#readout'), 'on a straight line the other angle is worked out: 180 - 70 = 110')
        await pg.select_option('#kind', 'one'); await pg.click('#bMake'); tg = await pg.evaluate("window.__test.st.task.target"); await pg.evaluate(f"(()=>{{window.__test.st.a={tg}; window.__test.draw();}})()"); check('Got it' in await text('.note'), 'Angle to make ticks at the right size')
        await pg.click('#bEst'); check(await count('.chip.off') == 2, 'Angle to measure hides the size and the type')

        print('Coins and notes')
        await pg.goto(BASE + 'money/'); await pg.wait_for_timeout(400)
        res = await pg.evaluate("""(()=>{ const t=window.__test, val={n20:2000,n10:1000,n5:500,p200:200,p100:100,p50:50,p20:20,p10:10,p5:5,p2:2,p1:1}, coins=Object.values(val), best=new Array(2001).fill(1e9); let bad=0; best[0]=0;
          for(let a=1;a<=2000;a++) for(const c of coins) if(c<=a&&best[a-c]+1<best[a]) best[a]=best[a-c]+1;
          for(let a=1;a<=2000;a++){ const f=t.fewest(a); if(f.length!==best[a]||f.reduce((s,k)=>s+val[k],0)!==a) bad++; } return [bad, t.money(85), t.money(100), t.money(1234)]; })()""")
        check(res == [0, '85p', '\u00a31.00', '\u00a312.34'], 'the fewest coins for every amount up to 20 pounds match an exhaustive search')
        for c in ['p50', 'p20', 'p20', 'p2', 'p1', 'p1', 'n5']: await pg.click(f'.tray-pc[data-t={c}]')
        check('\u00a35.94' in await text('#readout') and '7 coins and notes' in await text('#readout'), 'seven coins and notes add up to 5.94')
        await pg.click('#bFew'); await pg.wait_for_timeout(500); check(await pg.evaluate("[window.__test.P.list.length, window.__test.total()]") == [6, 594], 'Fewest coins swaps them for six worth the same')
        await pg.select_option('#level', '500'); await pg.click('#bMake'); await pg.wait_for_timeout(150); check(await pg.evaluate("window.__test.P.list.length === 0 && window.__test.task.target > 0"), 'Amount to make clears the paper and sets a target')
        await pg.evaluate("(()=>{const t=window.__test; t.setOut(t.fewest(t.task.target));})()"); await pg.wait_for_timeout(400); check('Got it' in await text('#readout') and 'fewest' in await text('#readout'), 'making the amount gives a tick and says it is the fewest')
        await pg.click('#bChange'); await pg.wait_for_timeout(150); tk = await pg.evaluate("window.__test.task"); m = re.search(r'costs \u00a3(\d+\.\d\d)\. You pay with \u00a3(\d+\.\d\d)', tk['text']); check(m is not None and round((float(m.group(2)) - float(m.group(1))) * 100) == tk['target'], 'Change to give asks for the right change')

        print('Factor tree')
        await pg.goto(BASE + 'factor-tree/'); await pg.wait_for_timeout(400)
        res = await pg.evaluate("""(()=>{ const t=window.__test, bad=[]; let n=0; const grow=node=>{ if(t.isPrime(node.v)) return; const ps=t.pairs(node.v), p=ps[Math.floor(Math.random()*ps.length)]; node.kids=[{v:p[0],kids:null},{v:p[1],kids:null}]; node.kids.forEach(grow); }, gcd=(a,b)=>b?gcd(b,a%b):a;
          for (let k=0;k<200;k++){ const a=2+Math.floor(Math.random()*9998), b2=2+Math.floor(Math.random()*998); t.st.two=true; t.st.t[0]={v:a,kids:null}; t.st.t[1]={v:b2,kids:null}; grow(t.st.t[0]); grow(t.st.t[1]); t.draw(); n++;
            if(!t.done(t.st.t[0])||t.leaves(t.st.t[0]).reduce((s,l)=>s*l.v,1)!==a) bad.push('tree '+a); const back=t.dec(t.enc(t.st.t[0])); if(!back||t.enc(back)!==t.enc(t.st.t[0])) bad.push('link '+a);
            const txt=document.querySelector('#readout .hl').textContent, m=txt.match(/HCF is ([\\d,]+)\\..*= ([\\d,]+)\\.$/); if(!m||+m[1].replace(/,/g,'')!==gcd(a,b2)||+m[2].replace(/,/g,'')!==a/gcd(a,b2)*b2) bad.push('hcf '+a+','+b2); }
          t.st.two=false; t.st.t[0]={v:360,kids:null}; t.draw(); return [n, bad.slice(0,4)]; })()""")
        check(res[0] == 200 and not res[1], f'{res[0]} random trees end in primes that multiply back, with the right HCF and LCM' + ('' if not res[1] else ': ' + str(res[1])))
        await pg.click('.nd[data-p=""]'); await pg.wait_for_timeout(120); check(await count('.pairs button') == 11, '360 offers its eleven factor pairs'); await pg.click('.pairs [data-i="4"]'); await pg.wait_for_timeout(120)
        check(await pg.evaluate("window.__test.enc(window.__test.st.t[0])") == '360(6,60)' and await count('.nd') == 3, 'choosing 6 x 60 grows two branches')
        await pg.click('.nd[data-p="0"]'); await pg.wait_for_timeout(120); await pg.click('.pairs [data-i="0"]'); await pg.wait_for_timeout(120); check(await count('.nd circle') == 2, 'primes are circled as they appear')
        await pg.click('.nd[data-p=""]'); await pg.wait_for_timeout(120); check(await count('.nd') == 1, 'tapping a split number takes the split back')
        await pg.goto(BASE + 'factor-tree/#t=84(2,42(2,21(3,7)))_126(2,63(3,21(3,7)))'); await pg.reload(); await pg.wait_for_timeout(300); t = (await text('#readout')).replace('\n', ' ')
        check('HCF is 42' in t and '= 252' in t and '84 = 2 \u00d7 2 \u00d7 3 \u00d7 7' in t, 'a link opens two finished trees: HCF of 84 and 126 is 42 and LCM is 252')

        print('Chart maker')
        await pg.goto(BASE + 'chart-maker/#k=bar&n=Favourite%20fruit&y=Children&d=Apples:7|Bananas:4|Grapes:9|Oranges:3|Pears:5|Strawberries:11'); await pg.wait_for_timeout(400)
        res = await pg.evaluate("""(()=>{ const t=window.__test, bad=[]; let n=0; for (let k=0;k<200;k++){ const e=t.EX[k%t.EX.length], d=e[2].map(l=>[l,(1+Math.floor(Math.random()*e[4]))*e[3]]), val=l=>d.find(r=>r[0]===l)[1], num=s=>+String(s).replace(/,/g,''); t.st.type=k%2?'line':'bar';
            t.ask(d).forEach(q=>{ n++; let m; if((m=q.q.match(/^What is the value for (.+)\\?$/))) { if(num(q.a)!==val(m[1])) bad.push(q.q); }
              else if(q.q==='Which has the greatest value?') { if(val(q.a)!==Math.max(...d.map(r=>r[1]))||d.filter(r=>r[1]===val(q.a)).length!==1) bad.push(q.q); }
              else if(q.q==='Which has the smallest value?') { if(val(q.a)!==Math.min(...d.map(r=>r[1]))||d.filter(r=>r[1]===val(q.a)).length!==1) bad.push(q.q); }
              else if((m=q.q.match(/^How much greater is (.+) than (.+)\\?$/))) { if(num(q.a)!==val(m[1])-val(m[2])||num(q.a)<=0) bad.push(q.q); }
              else if((m=q.q.match(/^What is the total for (.+) and (.+)\\?$/))) { if(num(q.a)!==val(m[1])+val(m[2])) bad.push(q.q); }
              else if(/^What is the total of all/.test(q.q)) { if(num(q.a)!==d.reduce((s,r)=>s+r[1],0)) bad.push(q.q); }
              else if(/rise the most/.test(q.q)) { const [x,y]=q.a.split(' and '), i=d.findIndex(r=>r[0]===y), up=d[i][1]-d[i-1][1]; if(d[i-1][0]!==x||d.some((r,j)=>j>0&&j!==i&&d[j][1]-d[j-1][1]>=up)) bad.push(q.q); }
              else bad.push('unknown '+q.q); }); }
          t.st.type='bar'; t.draw(); return [n, bad.slice(0,4), [7,12,24,60,140].map(t.autoStep).join(), t.autoKey([10,20,35]), t.autoKey([4,8,12,20])]; })()""")
        check(res[0] > 1000 and not res[1], f'{res[0]} chart questions all have the right answer' + ('' if not res[1] else ': ' + str(res[1])))
        check(res[2] == '1,2,5,10,20' and res[3] == 5 and res[4] == 2, 'scales and pictogram keys are chosen sensibly')
        check(await count('#card rect') == 6 and 'Favourite fruit' in await text('#card'), 'a link opens a bar chart with six bars')
        h = await pg.evaluate("[...document.querySelectorAll('#card rect')].map(r => +r.getAttribute('height'))"); check(abs(h[2] / h[3] - 3) < .01 and abs(h[5] / h[1] - 11 / 4) < .01, 'the bars are drawn in proportion to the numbers')
        await pg.click('#type [data-t=pic]'); check(await count('#card circle') == 7 + 4 + 9 + 3 + 5 + 11 + 1, 'the pictogram draws one picture for each, plus the key')
        await pg.select_option('#step', '2'); check(await count('#card circle') == 3 + 2 + 4 + 1 + 2 + 5 + 1 and await count('#card svg > path[fill="#ffc93c"]') == 5, 'worth 2 each, the odd numbers end in half a picture')
        await pg.click('#type [data-t=tally]'); check(await count('.tally tr') == 7 and await pg.evaluate("document.querySelectorAll('.tally tr')[3].querySelectorAll('svg path').length") == 5, 'the tally chart bundles 9 as a gate of five and four more')
        await pg.click('#type [data-t=bar]'); await pg.fill('#rows [data-i="0"][data-k="1"]', '14'); await pg.wait_for_timeout(100); check(await pg.evaluate("window.__test.data()[0][1]") == 14, 'typing a new number redraws the chart')
        await pg.click('#qs [data-q="0"]'); check(await count('#qs li button:not(.off)') == 1, 'tapping a dashed box shows that answer only')

        print('Venn diagram sorter')
        await pg.goto(BASE + 'venn/#a=2&b=0&n=3.4.6.7.9.10.12.15.18.20.25.27'); await pg.wait_for_timeout(400)
        async def vclick(r):
            x, y = {'a': (200, 275), 'ab': (450, 275), 'b': (700, 275), 'o': (450, 505)}[r]
            pt = await pg.evaluate(f"(()=>{{const m=document.querySelector('#venn').getScreenCTM(); const p=new DOMPoint({x},{y}).matrixTransform(m); return [p.x,p.y]}})()"); await pg.mouse.click(pt[0], pt[1])
        nums = await pg.evaluate("window.__test.st.nums.map(n=>[n.v, window.__test.where(n.v)])")
        check(nums == [[3, 'a'], [4, 'b'], [6, 'ab'], [7, 'o'], [9, 'a'], [10, 'b'], [12, 'ab'], [15, 'a'], [18, 'ab'], [20, 'b'], [25, 'o'], [27, 'a']], 'multiples of 3 and even numbers sort 12 numbers into the right four regions')
        for k, (v, w) in enumerate(nums):
            await pg.click(f'#waiting .chip[data-i="{k}"]'); await vclick(w if k else 'o')
        await pg.click('#bCheck'); check(await count('#venn .chip.bad') == 1 and await count('#venn .chip.good') == 11 and '11 of 12' in await text('#readout'), 'Check finds the one number put in the wrong place')
        await pg.click('#venn .chip.bad'); await vclick('a'); check('All correct' in await text('#readout'), 'moving it to the right place makes all twelve correct')
        await pg.click('#bMyst'); await pg.wait_for_timeout(150); check(await count('#venn .chip') == 6 and await count('#waiting .chip') == 6 and await pg.evaluate("[...document.querySelectorAll('#venn text')].slice(0,2).map(t=>t.textContent).join('')") == '??', 'Mystery rules hides both labels and places half the numbers')
        check(await pg.evaluate("document.querySelector('#pa').selectedOptions[0].textContent + document.querySelector('#pb').selectedOptions[0].textContent") == 'Hidden ruleHidden rule', 'and the two lists do not give the rules away')
        cur = await pg.evaluate("window.__test.st.nums.map((n,i)=>[i,n.at,window.__test.where(n.v)]).filter(x=>!x[1])[0]"); wrong = [r for r in ['a', 'ab', 'b', 'o'] if r != cur[2]][0]
        await pg.click(f'#waiting .chip[data-i="{cur[0]}"]'); await vclick(wrong); await pg.wait_for_timeout(100); check(await count('#waiting .chip') == 6 and 'does not belong' in await text('.toast'), 'a wrong guess is refused'); await vclick(cur[2]); check(await count('#waiting .chip') == 5, 'and the right place is accepted')
        bad = await pg.evaluate("(()=>{const t=window.__test; let bad=0; for(let a=0;a<t.PROPS.length;a++) for(let b=0;b<t.PROPS.length;b++){ if(a===b) continue; t.st.a=a; t.st.b=b; t.deal(); if(new Set(t.st.nums.map(n=>n.v)).size!==12) bad++; } return bad})()"); check(bad == 0, 'every pair of rules deals twelve different numbers')

        print('Column methods')
        await pg.goto(BASE + 'column-methods/#o=add&a=368&b=257'); await pg.wait_for_timeout(400)
        res = await pg.evaluate("""(()=>{ const t=window.__test, bad=[]; let n=0; const R=(lo,hi)=>lo+Math.floor(Math.random()*(hi-lo+1));
          const read=(M,row)=>{ const fr=M.f[M.f.length-1]; let s=''; for(let c=0;c<M.W;c++){ const cell=fr.cells[row+'.'+c]; if(cell&&!cell.op&&!cell.rem) s+=cell.t; } return s; };
          for (let k=0;k<1600;k++){ const op=['add','sub','mul','div'][k%4]; let a=R(1,99999), b=op==='add'?R(1,99999):op==='sub'?R(1,a):R(2,9); if(k%40<8){ a=[1000,3002,10000,9999,5005,700,90909,10][k%8]; if(op==='sub') b=R(1,a); }
            const M=t.frames(op,a,b); n++; const want=op==='add'?a+b:op==='sub'?a-b:op==='mul'?a*b:Math.floor(a/b);
            if(String(want)!==read(M, op==='add'||op==='mul'?2:op==='sub'?3:0)) bad.push(op+' '+a+','+b);
            if(op==='div'){ const rem=M.f[M.f.length-1].cells['0.'+(String(a).length+1)]; if((a%b)?(!rem||rem.t!=='r '+(a%b)):!!rem) bad.push('rem '+a+','+b); }
            if(op==='sub'){ const fr=M.f[M.f.length-1], A=String(a).split('').map(Number), B=String(b).padStart(A.length,'0').split('').map(Number); A.forEach((d,i)=>{ const top=fr.cells['0.'+(i+1)], eff=top?+top.t:d, ans=fr.cells['3.'+(i+1)]; if(eff-B[i]<0||eff-B[i]>9||(ans&&+ans.t!==eff-B[i])||(!!top!==!!fr.cells['1.'+(i+1)].strike)) bad.push('exchange '+a+'-'+b); }); }
            if(!M.f.every(fr=>fr.say.length>5&&!/undefined|NaN/.test(fr.say))) bad.push('say '+op); }
          return [n, bad.slice(0,5)]; })()""")
        check(res[0] == 1600 and not res[1], f'{res[0]} written calculations finish with the right answer, remainders and exchanges' + ('' if not res[1] else ': ' + str(res[1])))
        await pg.click('#bNext'); check('8 + 7 = 15' in await text('#readout') and 'carry 1 into the tens' in await text('#readout') and await count('.work2 .ans') == 1, 'the first step adds the ones and carries a ten')
        await pg.click('#bAll'); check('625' in await text('#readout') and await count('.work2 .ans') == 3 and await count('.work2 .sm:not(:empty)') == 2, 'Show it all finishes 368 + 257 = 625 with two carries')
        await pg.goto(BASE + 'column-methods/#o=sub&a=3002&b=1456&s=1'); await pg.reload(); await pg.wait_for_timeout(300); t = await text('#readout'); check('no tens to exchange' in t and '1 thousand for 10 hundreds' in t and await count('.work2 .strike') == 4, 'subtraction exchanges across zeros and crosses out four digits')
        await pg.fill('#fa', '45'); await pg.fill('#fb', '70'); await pg.click('#bSet'); await pg.wait_for_timeout(100); check('bigger number first' in await text('.toast'), 'a subtraction that would go negative is refused with a reason')
        await pg.goto(BASE + 'column-methods/#o=div&a=9175&b=4'); await pg.reload(); await pg.click('#bAll'); check('2,293 remainder 3' in await text('#readout') and (await text('.work2 .rem')).strip() == 'r 3' and await count('.work2 .pre') == 3, 'short division carries three remainders and ends with remainder 3')

        print('Straight line graphs')
        await pg.goto(BASE + 'line-graphs/'); await pg.wait_for_timeout(400)
        res = await pg.evaluate("""(()=>{ const t=window.__test, S=s=>s.replace(/<span class="frac"><span>(\\d+)<\\/span><span>(\\d+)<\\/span><\\/span>/g,'$1/$2').replace(/<[^>]+>/g,'').replace(/\\u2212/g,'-'), val=s=>{ const m=s.match(/^(-?)(\\d+)\\/(\\d+)$/); return m ? (m[1]?-1:1)*m[2]/m[3] : +s; }; let bad=0, n=0;
          for(let a=-6;a<=6;a++) for(let b=-6;b<=6;b++) for(let c=-4;c<=4;c+=2) for(let d=-3;d<=3;d+=3){ if(a===b) continue; n++; const x=val(S(t.rat(2*(d-c),a-b))), yy=val(S(t.rat(a*d-b*c,a-b))); if(Math.abs(t.y({m2:a,c},x)-yy)>1e-9||Math.abs(t.y({m2:b,c:d},x)-yy)>1e-9) bad++; }
          return [n, bad, [[4,-3],[2,0],[-2,5],[1,2],[-1,-4],[0,6],[-5,0]].map(([m2,c])=>S(t.eq({m2,c}))).join(' | ')]; })()""")
        check(res[1] == 0 and res[0] > 2000, f'{res[0]} pairs of lines: the crossing point lies exactly on both')
        check(res[2] == 'y = 2x - 3 | y = x | y = -x + 5 | y = 1/2x + 2 | y = -1/2x - 4 | y = 6 | y = -5/2x', 'equations are written properly, including halves, negatives and flat lines')
        chips = lambda: pg.evaluate("[...document.querySelectorAll('#readout .chip')].map(c=>c.innerText.replace(/\\s+/g,' ').trim()).join(' | ')")
        await pg.click('#la [data-k=m2][data-d="-1"]'); await pg.click('#la [data-k=c][data-d="1"]'); t = await chips(); check('y = 3 2 x \u2212 2' in t and 'Gradient 3 2' in t and 'y-intercept \u22122' in t, 'the buttons change the gradient to 3/2 and the intercept to -2')
        await pg.click('#bTab'); check('\u22125 \u22123.5 \u22122 \u22120.5 1' in await chips(), 'the table of values matches the line'); await pg.click('#bTab')
        await pg.click('#bTwo'); await pg.evaluate("(()=>{const t=window.__test; t.st.L[1]={m2:-2,c:3}; t.draw();})()"); check('The lines cross at (2, 1)' in await chips(), 'a second line shows where the two cross: (2, 1)')
        await pg.evaluate("(()=>{const t=window.__test; t.st.L[1]={m2:3,c:4}; t.draw();})()"); check('Parallel' in await chips(), 'equal gradients are called parallel'); await pg.click('#bTwo')
        await pg.click('#bMyst'); check(await count('.chip.off') == 3 and 'Gradient ? Intercept ?' in (await text('#la')).replace('\n', ' '), 'Mystery line hides the equation, and the buttons do not give it away')

        print('Averages explorer')
        await pg.goto(BASE + 'averages/'); await pg.wait_for_timeout(400)
        res = await pg.evaluate("""(()=>{ const t=window.__test, J=v=>{ const s=t.stats(v); return (+s.mean.toFixed(3))+'/'+s.median+'/'+(s.modes.join('&')||'none')+'/'+s.range; }; return [[3,7,4,9,7],[5,5,5,5,5],[1,2,3,4],[2,2,3,3],[2,2,3,3,4],[10,0],[1,1,2,2,3,3]].map(J).join(' '); })()""")
        check(res == '6/7/7/6 5/5/5/0 2.5/2.5/none/3 2.5/2.5/none/1 2.8/3/2&3/2 5/5/none/10 2/2/none/2', 'mean, median, mode and range are right, including no mode and two modes')
        chips = lambda: pg.evaluate("[...document.querySelectorAll('#readout .chip, #readout .note')].map(c=>c.innerText.replace(/\\s+/g,' ').trim()).join(' | ')")
        t = await chips(); check('Mean 6 30 \u00f7 5' in t and 'Range 6 9 \u2212 3' in t and 'put them in order first' in t, 'the boxes show each answer and how it was worked out')
        await pg.click('#bSort'); check(await pg.evaluate("window.__test.st.v.join()") == '3,4,7,7,9' and await count('#cards .mid') == 1, 'Put in order sorts the cards and rings the middle one')
        await pg.click('#cards [data-i="4"]')
        for _ in range(8): await pg.click('#bMore')
        t = await chips(); check('Mean 7.6 38 \u00f7 5' in t and 'Median 7' in t and 'Range 14' in t, 'making the biggest number bigger moves the mean and the range but not the median')
        await pg.click('#bShare'); check(await pg.evaluate("[...document.querySelectorAll('#tow text')].filter(x=>x.textContent==='7.6').length") == 5, 'Share out equally levels every tower at the mean')
        await pg.click('#bTask'); ok = await pg.evaluate("""(()=>{ const t=window.__test, T=t.st.task; for(let a=1;a<=10;a++)for(let b=a;b<=10;b++)for(let c=b;c<=10;c++)for(let d=c;d<=10;d++)for(let e=d;e<=10;e++){ const S=t.stats([a,b,c,d,e]), ok={mean:S.mean===T.mean, median:S.median===T.median, mode:S.modes.length===1&&S.modes[0]===T.mode, range:S.range===T.range}; if(T.keys.every(k=>ok[k])) { t.st.v=[a,b,c,d,e]; t.draw(); return true; } } return false; })()"""); check(ok and 'Done!' in await text('.note'), 'a challenge can be solved and is recognised when it is')

        print('Every page: board, laptop and phone')
        for path in ['', *PAGES, *EXTRA]:
            for (wd, ht, name) in [(1920, 1080, 'board'), (1366, 768, 'laptop'), (390, 844, 'phone')]:
                await pg.set_viewport_size({'width': wd, 'height': ht}); await pg.goto('about:blank'); await pg.goto(BASE + path); await pg.wait_for_timeout(350)
                m = await pg.evaluate("({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight, fit: document.body.classList.contains('fit') })")
                ok = m['sw'] <= m['cw'] + 1 and (not m['fit'] or name == 'phone' or m['sh'] <= m['ch'] + 1)
                if not ok: check(False, f'{path or "home"} at {name} size: scroll {m}')
        check(True, 'no sideways scrolling anywhere; nothing scrolls on board or laptop where it should not')
        await pg.set_viewport_size({'width': 1366, 'height': 768})
        await pg.goto(BASE); hrefs = await pg.evaluate("[...document.querySelectorAll('a.tile')].map(a => a.href)")
        for h in hrefs:
            r = await ctx.request.get(h); check(r.status == 200, f'home page link works: {h.replace(BASE, "")}') if r.status != 200 else None
        check(len(hrefs) >= 47, f'home page lists {len(hrefs)} things')
        check(not errs, 'no errors in the browser console' + ('' if not errs else ': ' + ' | '.join(errs[:5])))
        await b.close()
    print('\n' + ('ALL PASSED' if not fails else f'{len(fails)} FAILED:\n  ' + '\n  '.join(fails)))
    sys.exit(1 if fails else 0)
asyncio.run(main())
