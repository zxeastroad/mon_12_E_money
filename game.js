let gameState = null, unlockedPlayerId = null, autoCamera = true, isAnimating = false;
let canvas, ctx, camAngle = 0, camPitch = 0.55, camZoom = 1.0, activeAnim = null;
let curtainOpen = 0, gavelAngle = 0, scanProgress = 0;
let lift0 = 0, lift1 = 0, lift2 = 0, lift3 = 0;

function initThree() {
  const container = document.getElementById('canvas-container');
  canvas = document.createElement('canvas');
  container.appendChild(canvas);
  ctx = canvas.getContext('2d');
  const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
  window.addEventListener('resize', resize); resize();
  let dragging = false, lastX = 0;
  canvas.addEventListener('mousedown', e => { dragging = true; lastX = e.clientX; });
  window.addEventListener('mouseup', () => { dragging = false; });
  window.addEventListener('mousemove', e => { if (dragging) { camAngle += (e.clientX - lastX) * 0.008; lastX = e.clientX; } });
  canvas.addEventListener('wheel', e => { camZoom = Math.max(0.6, Math.min(1.6, camZoom - e.deltaY * 0.001)); });
  requestAnimationFrame(renderLoop);
}

function proj(x, y, z) {
  const cos = Math.cos(camAngle), sin = Math.sin(camAngle);
  const rx = x * cos - z * sin, rz = x * sin + z * cos;
  const ry = y * Math.cos(camPitch) - rz * Math.sin(camPitch);
  const depth = y * Math.sin(camPitch) + rz * Math.cos(camPitch) + 9.5;
  const scale = (460 * camZoom) / Math.max(2, depth);
  return { x: canvas.width / 2 + rx * scale, y: canvas.height / 2 - ry * scale + 35 };
}

function drawBox3D(cx, cy, cz, w, h, d, color, stroke = '#d4af37') {
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const p0 = proj(cx - hw, cy + hh, cz - hd);
  const p1 = proj(cx + hw, cy + hh, cz - hd);
  const p2 = proj(cx + hw, cy + hh, cz + hd);
  const p3 = proj(cx - hw, cy + hh, cz + hd);
  const p4 = proj(cx - hw, cy - hh, cz + hd);
  const p5 = proj(cx + hw, cy - hh, cz + hd);
  ctx.fillStyle = color; ctx.strokeStyle = stroke; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.moveTo(p3.x, p3.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p5.x, p5.y); ctx.lineTo(p4.x, p4.y);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

function renderLoop() {
  requestAnimationFrame(renderLoop);
  if (!ctx) return;
  ctx.fillStyle = '#0b1628'; ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (activeAnim) {
    isAnimating = true; activeAnim.t += 0.025;
    const t = Math.min(1, activeAnim.t);
    if (activeAnim.type === 'REVEAL_ITEM') curtainOpen = t;
    else if (activeAnim.type === 'APPRAISE_DONE') scanProgress = Math.sin(t * Math.PI);
    else {
      const idx = gameState ? gameState.players.findIndex(p => p.id === activeAnim.pid) : -1;
      const val = Math.sin(t * Math.PI) * 0.45;
      if (idx === 0) lift0 = val; else if (idx === 1) lift1 = val; else if (idx === 2) lift2 = val; else if (idx === 3) lift3 = val;
      if (activeAnim.type !== 'BID_RAISE') gavelAngle = Math.sin(t * Math.PI) * 0.7;
    }
    if (t >= 1) { activeAnim = null; isAnimating = false; gavelAngle = 0; scanProgress = 0; lift0 = lift1 = lift2 = lift3 = 0; renderHUD(); }
  }

  drawBox3D(0, -0.1, 0, 8.8, 0.25, 6.8, '#3b2314', '#d4af37');
  drawBox3D(0, 0.03, 0.2, 6.8, 0.05, 4.8, '#13274a', '#d4af37');
  drawBox3D(0, 0.4, -2.4, 1.8, 0.8, 0.8, '#3b2314', '#d4af37');
  drawBox3D(0.55, 0.9 + Math.sin(gavelAngle) * 0.2, -2.1, 0.35, 0.14, 0.18, '#d4af37', '#fff');
  drawBox3D(0, 0.2, 0, 1.6, 0.35, 1.6, '#2b1a10', '#d4af37');

  if (gameState && gameState.current_item) {
    drawBox3D(0, 0.65, 0, 0.65, 0.55, 0.65, '#f3d98b', '#fff');
    const p = proj(0, 1.25, 0);
    ctx.fillStyle = '#f3d98b'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('【' + gameState.current_item.category + '】', p.x, p.y);
  }
  const cOff = 0.55 + curtainOpen * 0.65;
  drawBox3D(-cOff, 0.8, -0.4, 1.0, 1.3, 0.08, '#16315e', '#d4af37');
  drawBox3D(cOff, 0.8, -0.4, 1.0, 1.3, 0.08, '#16315e', '#d4af37');

  const mEvent = gameState && gameState.market_event;
  drawBox3D(2.7, 0.75, -1.3, 1.6, 0.9, 0.1, '#1b3664', '#d4af37');
  const bp = proj(2.7, 0.85, -1.3);
  ctx.fillStyle = '#f3d98b'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(mEvent ? (mEvent.category + ' ' + mEvent.label) : '市場行情板', bp.x, bp.y);

  if (scanProgress > 0.01) {
    drawBox3D(-2.5 + scanProgress * 2.5, 0.85, -1.1 + scanProgress * 1.1, 0.45, 0.45, 0.1, 'rgba(136,204,255,0.6)', '#d4af37');
  }

  const count = gameState ? gameState.players.length : 3;
  drawBidder(0, -2.5, 1.3, '#e05a47', lift0);
  drawBidder(1, -0.9, 2.1, '#4cc38a', lift1);
  drawBidder(2, 0.9, 2.1, '#4ea8de', lift2);
  if (count >= 4) drawBidder(3, 2.5, 1.3, '#f4a261', lift3);
}

function drawBidder(i, sx, sz, col, lift) {
  drawBox3D(sx, 0.3, sz, 0.45, 0.55, 0.45, col, '#f5efe6');
  drawBox3D(sx + 0.32, 0.55 + lift, sz, 0.26, 0.22, 0.05, '#d4af37', '#fff');
  const sp = proj(sx, 0.95 + lift, sz);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
  const pObj = gameState ? gameState.players.at(i) : null;
  ctx.fillText(pObj ? pObj.name : ('#' + (i + 1)), sp.x, sp.y);
}

function setCameraPreset(m) {
  if (m === 'default') { camAngle = 0; camPitch = 0.55; camZoom = 1.0; }
  else if (m === 'top') { camAngle = 0; camPitch = 1.25; camZoom = 0.95; }
  else { camAngle = 0.15; camPitch = 0.35; camZoom = 1.45; }
}
function finishAnim() { if (activeAnim) activeAnim.t = 1; }
function triggerEventAnimation(ev) {
  if (!ev) return;
  if (ev.type === 'REVEAL_ITEM') { curtainOpen = 0; if (autoCamera) setCameraPreset('stage'); activeAnim = { type: 'REVEAL_ITEM', t: 0 }; }
  else if (ev.type === 'BID_RAISE' || ev.type === 'HAMMER_SOLD' || ev.type === 'HAMMER_UNSOLD') { if (autoCamera) setCameraPreset('default'); activeAnim = { type: ev.type, pid: ev.player_id || ev.winner_id, t: 0 }; }
  else if (ev.type === 'APPRAISE_DONE') { activeAnim = { type: 'APPRAISE_DONE', t: 0 }; }
}

async function apiNewGame(names) {
  const res = await fetch('/api/new_game', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ players: names }) });
  const data = await res.json();
  if (!data.ok) return alert(data.error);
  gameState = data.state; unlockedPlayerId = null;
  document.getElementById('setup-modal').classList.add('hidden');
  document.getElementById('settlement-modal').classList.add('hidden');
  triggerEventAnimation(gameState.last_event); checkHandoff();
}

async function submitAction(payload) {
  if (isAnimating) return;
  const res = await fetch('/api/action', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ game_id: gameState.game_id, version: gameState.version, viewer_id: unlockedPlayerId, ...payload })
  });
  const data = await res.json();
  if (data.state) gameState = data.state;
  const errEl = document.getElementById('error-feedback');
  if (!data.ok) { errEl.textContent = data.error; errEl.classList.remove('hidden'); return renderHUD(); }
  errEl.classList.add('hidden');
  if (gameState.active_player_id !== unlockedPlayerId) unlockedPlayerId = null;
  triggerEventAnimation(gameState.last_event); checkHandoff();
}

function checkHandoff() {
  if (gameState.phase === 'SETTLEMENT') { document.getElementById('handoff-modal').classList.add('hidden'); renderHUD(); showSettlement(); return; }
  const aid = gameState.active_player_id;
  if (aid && unlockedPlayerId !== aid) {
    const p = gameState.players.find(x => x.id === aid);
    document.getElementById('handoff-target-name').textContent = p ? p.name : '下一位';
    document.getElementById('handoff-modal').classList.remove('hidden');
  } else { document.getElementById('handoff-modal').classList.add('hidden'); }
  renderHUD();
}

function renderHUD() {
  if (!gameState) return;
  const pMap = { APPRAISAL: '鑑定階段', AUCTION: '拍賣競標', ROUND_RESULT: '本輪結算', SETTLEMENT: '終局結算' };
  document.getElementById('hud-round').textContent = '第 ' + Math.min(gameState.round, gameState.total_rounds) + ' / ' + gameState.total_rounds + ' 回合';
  document.getElementById('hud-phase').textContent = pMap[gameState.phase] || gameState.phase;
  const actP = gameState.players.find(p => p.id === gameState.active_player_id);
  document.getElementById('hud-actor').textContent = actP ? '輪到：' + actP.name : '回合結束';
  if (gameState.last_event) document.getElementById('event-banner').textContent = gameState.last_event.message;
  const list = document.getElementById('players-list'); list.innerHTML = '';
  gameState.players.forEach(p => {
    const d = document.createElement('div'); d.className = 'player-card ' + (p.id === gameState.active_player_id ? 'active-turn' : '');
    d.innerHTML = '<div class="player-card-header"><span>#' + p.seat + ' ' + p.name + '</span><span>💰 ' + p.money + 'k</span></div><div class="player-meta"><span>剩餘鑑定：' + p.appraisals_left + '次</span><span>得標：' + p.items_count + '件</span></div>';
    list.appendChild(d);
  });
  document.getElementById('current-item-name').textContent = gameState.current_item ? gameState.current_item.category : '無';
  document.getElementById('current-bid-info').textContent = '目前最高價：' + gameState.current_bid + 'k（' + (gameState.highest_bidder_name || '無') + '）';
  const hist = document.getElementById('bid-history-list'); hist.innerHTML = '';
  (gameState.bid_history || []).forEach(h => { const li = document.createElement('li'); li.textContent = h.player + '：' + h.action; hist.appendChild(li); });
  const notesEl = document.getElementById('private-notes-list');
  const me = gameState.players.find(p => p.id === unlockedPlayerId);
  notesEl.innerHTML = (me && me.private_notes && me.private_notes.length) ? me.private_notes.map(n => '<div>• 第' + n.round + '回合【' + n.category + '】→ <strong>' + n.result + '</strong></div>').join('') : '<p>尚無私密鑑定紀錄</p>';
  const box = document.getElementById('action-controls'); box.innerHTML = '';
  if (gameState.phase === 'APPRAISAL' && actP) {
    const b1 = document.createElement('button'); b1.className = 'btn-primary'; b1.textContent = '花費 10k 鑑定（剩 ' + actP.appraisals_left + ' 次）';
    b1.disabled = actP.appraisals_left <= 0 || actP.money < 10; b1.onclick = () => submitAction({ action: 'APPRAISE', player_id: actP.id, do_appraise: true });
    const b2 = document.createElement('button'); b2.className = 'btn-action'; b2.textContent = '跳過鑑定'; b2.onclick = () => submitAction({ action: 'APPRAISE', player_id: actP.id, do_appraise: false });
    box.append(b1, b2);
  } else if (gameState.phase === 'AUCTION' && actP) {
    const minB = gameState.current_bid + 10, qRow = document.createElement('div'); qRow.className = 'quick-bid-row';
    Array.of(10, 20, 30).forEach(inc => {
      const t = gameState.current_bid + inc, qb = document.createElement('button'); qb.className = 'btn-action'; qb.textContent = '喊 ' + t + 'k';
      qb.disabled = t > actP.money; qb.onclick = () => submitAction({ action: 'BID', player_id: actP.id, amount: t }); qRow.appendChild(qb);
    });
    const iRow = document.createElement('div'); iRow.className = 'bid-input-row';
    const inp = document.createElement('input'); inp.type = 'number'; inp.min = minB; inp.step = 10; inp.value = minB;
    const bb = document.createElement('button'); bb.className = 'btn-primary'; bb.textContent = '出價'; bb.onclick = () => submitAction({ action: 'BID', player_id: actP.id, amount: parseInt(inp.value, 10) });
    iRow.append(inp, bb);
    const pb = document.createElement('button'); pb.className = 'btn-danger'; pb.textContent = '棄標退出本輪'; pb.onclick = () => submitAction({ action: 'BID', player_id: actP.id, amount: 0 });
    box.append(qRow, iRow, pb);
  } else if (gameState.phase === 'ROUND_RESULT') {
    const nb = document.createElement('button'); nb.className = 'btn-primary'; nb.textContent = '進入下一階段'; nb.onclick = () => submitAction({ action: 'NEXT_ROUND' }); box.appendChild(nb);
  }
}

function showSettlement() {
  const m = gameState.market_event;
  if (m) document.getElementById('market-result-banner').textContent = '📢 市場波動：【' + m.category + '】價格變動【' + m.label + '】';
  const c = document.getElementById('ranking-container'); c.innerHTML = '';
  (gameState.ranking || []).forEach(r => {
    const pf = gameState.players.find(p => p.id === r.player_id);
    const div = document.createElement('div'); div.className = 'rank-row ' + (r.rank === 1 ? 'rank-1' : '');
    const items = (pf && pf.items && pf.items.length) ? pf.items.map(it => '<div class="rank-item-detail">• ' + it.category + '（' + (it.is_fake ? '贗品' : '真品') + '）｜得標價：' + it.paid + 'k｜原始價值：' + it.value + 'k｜最終價值：' + it.final_val + 'k（盈虧：' + (it.profit >= 0 ? '+' : '') + it.profit + 'k）</div>').join('') : '<div class="rank-item-detail">• 未得標商品</div>';
    div.innerHTML = '<div><strong>第 ' + r.rank + ' 名：' + r.name + '</strong> — 總資產 <strong>' + r.total_wealth + 'k</strong>（現金 ' + r.cash + 'k + 商品 ' + r.items_value + 'k）</div>' + items;
    c.appendChild(div);
  });
  document.getElementById('settlement-modal').classList.remove('hidden');
}

function setupUI() {
  initThree();
  const sel = document.getElementById('player-count'), inps = Array.from(document.querySelectorAll('.player-name-input'));
  sel.addEventListener('change', () => inps.forEach((el, i) => el.classList.toggle('hidden', i >= parseInt(sel.value, 10))));
  document.getElementById('btn-start-game').onclick = () => apiNewGame(inps.slice(0, parseInt(sel.value, 10)).map((el, idx) => el.value.trim() || ('玩家' + (idx + 1))));
  document.getElementById('btn-unlock-turn').onclick = async () => {
    unlockedPlayerId = gameState.active_player_id; document.getElementById('handoff-modal').classList.add('hidden');
    const res = await fetch('/api/state?game_id=' + gameState.game_id + '&viewer_id=' + unlockedPlayerId);
    const d = await res.json(); if (d.ok) { gameState = d.state; renderHUD(); }
  };
  document.getElementById('btn-restart-game').onclick = () => { document.getElementById('settlement-modal').classList.add('hidden'); document.getElementById('setup-modal').classList.remove('hidden'); };
  document.getElementById('btn-cam-default').onclick = () => setCameraPreset('default');
  document.getElementById('btn-cam-top').onclick = () => setCameraPreset('top');
  document.getElementById('btn-cam-stage').onclick = () => setCameraPreset('stage');
  document.getElementById('btn-auto-cam').onclick = (e) => { autoCamera = !autoCamera; e.target.textContent = '自動運鏡：' + (autoCamera ? '開' : '關'); };
  document.getElementById('btn-skip-anim').onclick = () => finishAnim();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupUI); else setupUI();
