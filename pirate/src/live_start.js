/* ================= Start-up ================= */
$('#toHost').onclick = e => { e.preventDefault(); history.replaceState(null, '', pageUrl() + (LOCAL ? '&' : '?') + 'host'); hostStart(); };
$('#toJoin').onclick = e => { e.preventDefault(); history.replaceState(null, '', pageUrl()); landing(); };
function landing() {
  show('vLanding');
  if (params.get('code')) $('#jCode').value = params.get('code').toUpperCase();
  const saved = store.get('pirate-live-me', null);
  if (saved && !!saved.local === LOCAL) { const b = $('#jRejoin'); b.hidden = false; b.textContent = `Rejoin ${saved.code} as ${saved.name}`; b.onclick = () => pupilJoin(saved.code, saved.name); }
  $('#joinForm').onsubmit = async e => {
    e.preventDefault(); SND.unlock();
    const code = $('#jCode').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''), name = cleanName($('#jName').value);
    $('#jErr').textContent = '';
    if (code.length < 4) { $('#jErr').textContent = 'Type the code from the board.'; return; }
    if (!name) { $('#jErr').textContent = 'Type your first name.'; return; }
    try { if (!(await API.exists(code))) { $('#jErr').textContent = 'No game with that code. Check the board.'; return; } }
    catch (err) { $('#jErr').textContent = 'Could not reach the game. Check your internet and try again.'; return; }
    pupilJoin(code, name);
  };
}
if (params.has('host')) hostStart(); else landing();
}
</script>
</body>
</html>
