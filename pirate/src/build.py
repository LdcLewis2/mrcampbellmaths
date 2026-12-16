"""Builds the two Pirate Game pages from these source files.
Run from this folder:  python3 build.py   (needs Node for the ship artwork)"""
import subprocess, os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
ship = subprocess.check_output(['node', '-e', "process.stdout.write(require('./common.js').SHIP)"]).decode()
css, js, sheet = open('common.css').read(), open('common.js').read(), open('sheet_fragment.html').read()
live = ''.join(open(f).read() for f in ['live_head.html', 'live_conn.js', 'live_logic.js', 'live_start.js'])
for src, out in [(open('paper.html').read(), '../caller.html'), (live, '../index.html')]:
    s = src.replace('<!--SHEET-->', sheet).replace('/*COMMON_CSS*/', css).replace('/*COMMON_JS*/', js).replace('<!--SHIP-->', ship)
    open(out, 'w').write(s); print('built', out)
