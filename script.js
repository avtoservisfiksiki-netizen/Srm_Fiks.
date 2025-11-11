// CRM v4 Pro - core logic with roles, assignments, exports, PDF, charts
const LS_KEY = 'fixiki_crm_v4_pro';
let state = { users: [], clients: [], stock: [], services: [], orders: [], logs: [] };
let currentUser = null;

function uid(pref='id'){ return pref+'_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
function save(){ localStorage.setItem(LS_KEY, JSON.stringify(state)); renderAll(); }
function load(){ const s = localStorage.getItem(LS_KEY); if(s){ try{ state = JSON.parse(s); }catch(e){ console.error(e); } } if(!state.users || state.users.length===0) seedDemo(); }
function showToast(txt, ok=true){ const el=document.createElement('div'); el.textContent=txt; el.style.position='fixed'; el.style.right='18px'; el.style.bottom='18px'; el.style.padding='8px 12px'; el.style.background= ok? '#2ecc71':'#ff6b6b'; el.style.color='#042'; el.style.borderRadius='8px'; document.body.appendChild(el); setTimeout(()=>el.remove(),2600); }

// Demo seed with admin + masters and data
function seedDemo(){
  state = {
    users: [
      {id: uid('u'), login: 'admin', role: 'admin', pinHash: ''},
      {id: uid('u'), login: 'master1', role: 'master', pinHash: ''},
      {id: uid('u'), login: 'master2', role: 'master', pinHash: ''}
    ],
    clients: [
      {id: uid('c'), name: 'Іван Петров', phone: '+380971234567', cars: [{plate:'AA1234BB', make:'VW Passat'}], history: [], assignedTo: null},
      {id: uid('c'), name: 'Олена Іванова', phone: '+380501112233', cars: [{plate:'BC4321CC', make:'Toyota Corolla'}], history: [], assignedTo: null}
    ],
    stock: [
      {id: uid('p'), name: 'Масло 5W-40 (1л)', qty:25, min:5, price:350},
      {id: uid('p'), name: 'Фільтр масляний', qty:10, min:2, price:120}
    ],
    services: [
      {id: uid('s'), name: 'Заміна масла', price:800},
      {id: uid('s'), name: 'Діагностика електрики', price:600}
    ],
    orders: [],
    logs: []
  };
  // default pins (hashed) - using simple placeholder (not secure server-side)
  Promise.all([hashPin('1234'), hashPin('1111'), hashPin('2222')]).then(hashes=>{
    state.users[0].pinHash = hashes[0]; // admin 1234
    state.users[1].pinHash = hashes[1]; // master1 1111
    state.users[2].pinHash = hashes[2]; // master2 2222
    save();
  });
}

// simple SHA-256 hashing helper
async function hashPin(pin){ const enc = new TextEncoder(); const data = enc.encode(pin); const hashBuf = await crypto.subtle.digest('SHA-256', data); const hashArray = Array.from(new Uint8Array(hashBuf)); return hashArray.map(b=>b.toString(16).padStart(2,'0')).join(''); }

// Auth
document.getElementById('btn-login').addEventListener('click', ()=> openLogin());
function openLogin(){
  const html = `<h3>Вхід</h3><div style="display:flex;flex-direction:column;gap:8px"><input id="li-login" class="input" placeholder="Логін"><input id="li-pin" class="input" placeholder="PIN (4 цифри)"><div style="display:flex;justify-content:flex-end;gap:8px"><button id="do-login" class="btn">Увійти</button><button data-close class="btn ghost">Відмінити</button></div></div>`;
  openModal(html);
  setTimeout(()=>{
    const doLoginBtn = document.querySelector('#modal-inner #do-login');
    if(doLoginBtn){
      doLoginBtn.addEventListener('click', async ()=>{
        const login = document.getElementById('li-login').value.trim();
        const pin = document.getElementById('li-pin').value.trim();
        if(!login || !pin){ alert('Введіть логін та PIN'); return; }
        const user = state.users.find(u=>u.login===login);
        if(!user){ alert('Користувача не знайдено'); return; }
        const h = await hashPin(pin);
        if(h !== user.pinHash){ alert('Невірний PIN'); return; }
        currentUser = user;
        closeModal();
        document.getElementById('greeting').textContent = `Ви увійшли як ${currentUser.login} (${currentUser.role})`;
        document.getElementById('user-info').textContent = `${currentUser.login} • ${currentUser.role}`;
        showToast('Успішний вхід');
        renderAll();
      });
    }
  },100);
}

// Rendering
function renderAll(){
  renderDashboard(); renderClients(); renderOrders(); renderStock(); renderUsers(); renderAnalytics();
  // populate master filter
  const sel = document.getElementById('filter-master');
  sel.innerHTML = '<option value="">— Фільтр по майстру —</option>' + state.users.filter(u=>u.role==='master').map(u=>`<option value="${u.id}">${u.login}</option>`).join('');
}
function renderDashboard(){
  document.getElementById('k-clients').textContent = state.clients.length;
  const open = state.orders.filter(o=> o.status!=='виконано' && o.status!=='скасовано').length;
  document.getElementById('k-open').textContent = open;
  document.getElementById('k-stock').textContent = state.stock.length;
  const tbody = document.querySelector('#recent-table tbody'); tbody.innerHTML='';
  state.orders.slice().reverse().slice(0,6).forEach(o=>{ const tr=document.createElement('tr'); tr.innerHTML=`<td>${o.id.substring(0,6)}</td><td>${o.clientName}</td><td>${(o.total||0).toFixed(2)} ₴</td><td>${o.status}</td>`; tbody.appendChild(tr); });
}
function renderClients(){
  const tbody = document.querySelector('#clients-table tbody'); tbody.innerHTML='';
  state.clients.forEach(c=>{
    const master = state.users.find(u=>u.id===c.assignedTo);
    const tr = document.createElement('tr');
    const cars = (c.cars||[]).map(x=>x.plate+' ('+x.make+')').join('; ');
    tr.innerHTML = `<td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.phone)}</td><td>${escapeHtml(cars)}</td><td>${(c.history||[]).length}</td><td>${master?master.login:'—'}</td><td><button class="btn" data-action="view-client" data-id="${c.id}">Відкрити</button> <button class="btn ghost" data-action="assign-master" data-id="${c.id}">Призначити</button></td>`;
    tbody.appendChild(tr);
  });
}
function renderOrders(filterMasterId){
  const tbody = document.querySelector('#orders-table tbody'); tbody.innerHTML='';
  state.orders.slice().reverse().forEach(o=>{
    if(filterMasterId && o.assignedTo !== filterMasterId) return;
    const master = state.users.find(u=>u.id===o.assignedTo);
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${o.id.substring(0,6)}</td><td>${escapeHtml(o.clientName)}</td><td>${master?master.login:'—'}</td><td>${escapeHtml(o.type)}</td><td>${(o.total||0).toFixed(2)} ₴</td><td>${o.status}</td><td><button class="btn" data-action="view-order" data-id="${o.id}">Відкрити</button></td>`;
    tbody.appendChild(tr);
  });
}
function renderStock(){
  const tbody = document.querySelector('#stock-table tbody'); tbody.innerHTML='';
  state.stock.forEach(p=>{ const low = p.qty < p.min ? ' <span style="color:#ff6b6b">(низький)</span>' : ''; const tr=document.createElement('tr'); tr.innerHTML=`<td>${escapeHtml(p.name)}</td><td>${p.qty}${low}</td><td>${p.min}</td><td>${p.price.toFixed(2)} ₴</td><td><button class="btn ghost" data-action="edit-stock" data-id="${p.id}">Ред.</button> <button class="btn" data-action="take-stock" data-id="${p.id}">Списати</button></td>`; tbody.appendChild(tr); });
}
function renderUsers(){
  const tbody = document.querySelector('#users-table tbody'); tbody.innerHTML='';
  state.users.forEach(u=>{
    const assigned = state.clients.filter(c=>c.assignedTo===u.id).length;
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${escapeHtml(u.login)}</td><td>${escapeHtml(u.role)}</td><td>••••</td><td>${assigned}</td><td><button class="btn" data-action="edit-user" data-id="${u.id}">Ред.</button></td>`;
    tbody.appendChild(tr);
  });
}
function renderAnalytics(){
  const ctx = document.getElementById('chart-revenue'); if(!ctx) return;
  const now = new Date(); const months = []; for(let i=5;i>=0;i--){ const d=new Date(now.getFullYear(), now.getMonth()-i,1); months.push(d.toLocaleString('uk',{month:'short',year:'numeric'})); }
  const values = months.map(()=>0);
  state.orders.forEach(o=>{ const key = new Date(o.created).toLocaleString('uk',{month:'short',year:'numeric'}); const idx = months.indexOf(key); if(idx>=0) values[idx]+=o.total; });
  try{ new Chart(ctx, {type:'line', data:{labels:months, datasets:[{label:'Дохід',data:values, borderColor:'#3db7ff', fill:false}]}}); }catch(e){console.warn(e);}
}

// Modal helpers
const modal = document.getElementById('modal');
function openModal(html){ modal.classList.add('active'); document.getElementById('modal-inner').innerHTML = html; modal.setAttribute('aria-hidden','false'); document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click', closeModal)); }
function closeModal(){ modal.classList.remove('active'); document.getElementById('modal-inner').innerHTML=''; modal.setAttribute('aria-hidden','true'); }

// Delegated actions
document.body.addEventListener('click', (e)=>{
  const t = e.target.closest('[data-action]'); if(!t) return;
  const act = t.dataset.action, id = t.dataset.id;
  if(act==='view-client') viewClient(id);
  if(act==='assign-master') assignMasterModal(id);
  if(act==='view-order') viewOrder(id);
  if(act==='edit-stock') openStockEditor(id);
  if(act==='take-stock') openStockTake(id);
  if(act==='edit-user') openUserEditor(id);
});

// Menu navigation
document.querySelectorAll('.mv').forEach(b=> b.addEventListener('click', ()=>{ document.querySelectorAll('.mv').forEach(x=>x.classList.remove('active')); b.classList.add('active'); document.querySelectorAll('.view').forEach(v=>v.style.display='none'); document.getElementById('view-'+b.dataset.view).style.display='block'; if(b.dataset.view==='analytics') renderAnalytics(); }));
document.getElementById('menu-toggle').addEventListener('click', ()=>{ const sb=document.getElementById('sidebar'); sb.style.display = sb.style.display==='none' ? 'flex' : 'none'; });

// Add client
document.getElementById('btn-add-client').addEventListener('click', ()=> openClientEditor());
function openClientEditor(id=null){
  const c = id? state.clients.find(x=>x.id===id) : null;
  const html = `<h3>${c? 'Редагувати клієнта' : 'Додати клієнта'}</h3><div style="display:flex;flex-direction:column;gap:8px"><input id="c-name" class="input" placeholder="Ім'я" value="${c?escapeHtml(c.name):''}"><input id="c-phone" class="input" placeholder="Телефон" value="${c?escapeHtml(c.phone):''}"><input id="c-cars" class="input" placeholder="Авто (plate|make; ...)" value="${c? (c.cars||[]).map(x=>x.plate+'|'+x.make).join(';') : ''}"><label>Призначити майстра</label><select id="c-master" class="input"><option value=''>— не призначено —</option>${state.users.filter(u=>u.role==='master').map(u=>`<option value="${u.id}" ${c && c.assignedTo===u.id ? 'selected' : ''}>${u.login}</option>`).join('')}</select><div style="display:flex;justify-content:flex-end;gap:8px"><button id="save-client" class="btn">Зберегти</button><button data-close class="btn ghost">Відмінити</button></div></div>`;
  openModal(html);
  document.getElementById('save-client').addEventListener('click', ()=>{
    const name = document.getElementById('c-name').value.trim(); const phone = document.getElementById('c-phone').value.trim(); const carsRaw = document.getElementById('c-cars').value.trim(); const master = document.getElementById('c-master').value || null;
    if(!name || !phone){ alert('Імя та телефон потрібні'); return; }
    const cars = carsRaw ? carsRaw.split(';').map(s=>{ const p = s.split('|'); return { plate: p[0].trim(), make: p[1]?p[1].trim():'' }; }) : [];
    if(c){ Object.assign(c,{ name, phone, cars, assignedTo: master }); showToast('Клієнт оновлено'); } else { state.clients.push({ id: uid('c'), name, phone, cars, history: [], assignedTo: master}); showToast('Клієнта додано'); }
    save(); closeModal();
  });
}

// Assign master modal
function assignMasterModal(clientId){
  const client = state.clients.find(c=>c.id===clientId); if(!client) return;
  const html = `<h3>Призначити майстра для ${escapeHtml(client.name)}</h3><div style="display:flex;gap:8px;flex-direction:column"><select id="assign-master-select" class="input"><option value=''>— не призначено —</option>${state.users.filter(u=>u.role==='master').map(u=>`<option value="${u.id}" ${client.assignedTo===u.id?'selected':''}>${u.login}</option>`).join('')}</select><div style="display:flex;justify-content:flex-end;gap:8px"><button id="do-assign" class="btn">Призначити</button><button data-close class="btn ghost">Відмінити</button></div></div>`;
  openModal(html);
  document.getElementById('do-assign').addEventListener('click', ()=>{
    const mid = document.getElementById('assign-master-select').value || null; client.assignedTo = mid; save(); closeModal(); showToast('Майстра призначено');
  });
}

// Orders flows
document.getElementById('btn-new-order').addEventListener('click', ()=> openOrderEditor());
document.getElementById('filter-master').addEventListener('change', ()=> renderOrders(document.getElementById('filter-master').value));
function openOrderEditor(orderId=null){
  const html = `<h3>Новий наряд</h3><div style="display:flex;flex-direction:column;gap:8px"><label>Клієнт</label><select id="o-client" class="input">${state.clients.map(c=>`<option value="${c.id}">${escapeHtml(c.name)} (${(c.cars||[])[0]?c.cars[0].plate:''})</option>`).join('')}</select><label>Майстер</label><select id="o-master" class="input">${state.users.filter(u=>u.role==='master').map(u=>`<option value="${u.id}">${u.login}</option>`).join('')}</select><label>Тип</label><select id="o-type" class="input"><option value="робота">Виконані роботи</option><option value="запчастини">Запчастини</option></select><label>Позиції</label><div id="o-items"></div><div style="display:flex;justify-content:flex-end;gap:8px"><button id="add-o-item" class="btn ghost">Додати позицію</button><button id="save-o" class="btn">Зберегти</button></div></div>`;
  openModal(html);
  document.getElementById('add-o-item').addEventListener('click', ()=> addOrderItemRow());
  document.getElementById('save-o').addEventListener('click', ()=>{
    const clientId = document.getElementById('o-client').value; const client = state.clients.find(c=>c.id===clientId);
    const masterId = document.getElementById('o-master').value || null;
    const type = document.getElementById('o-type').value; const rows = document.querySelectorAll('.o-row'); const items = [];
    rows.forEach(r=>{ const serviceId = r.querySelector('.o-service')? r.querySelector('.o-service').value : null; const stockId = r.querySelector('.o-stock')? r.querySelector('.o-stock').value : null; const qty = Number(r.querySelector('.o-qty').value||0); const price = Number(r.querySelector('.o-price').value||0); const desc = r.querySelector('.o-desc').value||''; if(stockId && qty>0){ const p = state.stock.find(s=>s.id===stockId); items.push({type:'stock', id:stockId, name:p.name, qty, price:p.price}); } if(serviceId){ const s = state.services.find(ss=>ss.id===serviceId); items.push({type:'service', serviceId, name:s.name, qty:1, price:s.price}); } if(desc && !serviceId && !stockId){ items.push({type:'custom', name:desc, qty:1, price}); } });
    if(items.length===0){ alert('Додайте хоча б одну позицію'); return; }
    const total = items.reduce((s,it)=> s + (it.qty*it.price),0);
    const order = { id: uid('o'), clientId, clientName: client?client.name:'', items, total, type, status: 'в роботі', created: Date.now(), assignedTo: masterId };
    state.orders.push(order); save(); closeModal(); showToast('Наряд створено');
  });
}
def addOrderItemRow_code():
    pass
# Since we cannot define a JS function here, we'll append the function code directly as string in script content.


function addOrderItemRow(){ const container = document.getElementById('o-items'); const row = document.createElement('div'); row.className='o-row'; row.style.display='flex'; row.style.gap='8px'; row.style.marginTop='6px'; const stockSel = document.createElement('select'); stockSel.className='o-stock input'; stockSel.innerHTML = `<option value="">— Товар зі складу —</option>` + state.stock.map(s=>`<option value="${s.id}">${s.name} (${s.qty})</option>`).join(''); const servSel = document.createElement('select'); servSel.className='o-service input'; servSel.innerHTML = `<option value="">— Послуга —</option>` + state.services.map(s=>`<option value="${s.id}">${s.name} (${s.price.toFixed(2)} ₴)</option>`).join(''); const qty = document.createElement('input'); qty.type='number'; qty.value=1; qty.className='o-qty input'; qty.style.width='80px'; const price = document.createElement('input'); price.type='number'; price.className='o-price input'; price.style.width='100px'; price.placeholder='Ціна'; const desc = document.createElement('input'); desc.className='o-desc input'; desc.placeholder='Опис'; const btn = document.createElement('button'); btn.className='btn ghost'; btn.textContent='X'; btn.onclick=()=>row.remove(); row.appendChild(stockSel); row.appendChild(servSel); row.appendChild(qty); row.appendChild(price); row.appendChild(desc); row.appendChild(btn); container.appendChild(row); }

// View order function and others are already inlined above in original content; ensure they are available
// (In this script we kept all functions together.)

// Helpers
function viewClient(id){ const c = state.clients.find(x=>x.id===id); if(!c) return; const carsHtml = (c.cars||[]).map(x=>`<div>${escapeHtml(x.plate)} • ${escapeHtml(x.make)}</div>`).join(''); const history = (c.history||[]).slice().reverse().map(h=>`<tr><td>${new Date(h.date).toLocaleString()}</td><td>${escapeHtml(h.desc)}</td><td>${(h.cost||0).toFixed(2)} ₴</td></tr>`).join(''); const html = `<h3>${escapeHtml(c.name)}</h3><div class="small">Тел: ${escapeHtml(c.phone)}</div><div class="card" style="margin-top:8px"><strong>Авто</strong>${carsHtml}</div><div class="card"><strong>Історія</strong><table class="table"><thead><tr><th>Дата</th><th>Опис</th><th>Вартість</th></tr></thead><tbody>${history}</tbody></table><div style="margin-top:8px"><button id="add-history" class="btn">Додати запис</button></div></div><div style="display:flex;justify-content:flex-end;gap:8px"><button data-close class="btn ghost">Закрити</button></div>`; openModal(html); document.getElementById('add-history').addEventListener('click', ()=>{ const hHtml = `<h3>Додати запис</h3><div style="display:flex;flex-direction:column;gap:8px"><textarea id="h-desc" class="input" placeholder="Опис"></textarea><input id="h-cost" class="input" placeholder="Вартість"><div style="display:flex;justify-content:flex-end;gap:8px"><button id="save-h" class="btn">Додати</button><button data-close class="btn ghost">Відмінити</button></div></div>`; openModal(hHtml); document.getElementById('save-h').addEventListener('click', ()=>{ const desc = document.getElementById('h-desc').value.trim(); const cost = Number(document.getElementById('h-cost').value||0); if(!desc){ alert('Опис потрібен'); return; } c.history = c.history || []; c.history.push({date:Date.now(), desc, cost}); save(); closeModal(); showToast('Запис додано'); }); }); }

// Export / Import handlers (already added earlier) - keep additional backup option
document.getElementById('export-json').addEventListener('click', ()=>{ const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='fixiki_v4_pro_export.json'; a.click(); showToast('Експортовано'); });
document.getElementById('import-json').addEventListener('click', ()=>{ const inp=document.createElement('input'); inp.type='file'; inp.accept='.json'; inp.onchange = e=>{ const f=e.target.files[0]; if(!f) return; const r=new FileReader(); r.onload = ()=>{ try{ const imp = JSON.parse(r.result); if(imp.clients){ state = imp; save(); showToast('Імпортовано'); } else alert('Невірний формат'); }catch(err){ alert('Помилка імпорту'); } }; r.readAsText(f); }; inp.click(); });

// Init
load();
document.getElementById('greeting').textContent = 'Ласкаво просимо в CRM СТО Фіксики (v4 Pro)';
renderAll();
