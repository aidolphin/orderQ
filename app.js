const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const money = n => `NPR ${Number(n||0).toLocaleString('en-IN')}`;
const nowISO = () => new Date().toISOString();
const genId = p => `${p}${Date.now().toString().slice(-6)}${Math.floor(Math.random()*90+10)}`;

const seed = {
  users: [
    {username:'frontdesk', password:'1234', role:'Front Desk'},
    {username:'kitchen', password:'1234', role:'Kitchen'},
    {username:'owner', password:'1234', role:'Owner'},
    {username:'accountant', password:'1234', role:'Accounting'}
  ],
  branches: [
    {id:'pokhara', name:'Pokhara Branch'},
    {id:'kathmandu', name:'Kathmandu Branch'},
    {id:'butwal', name:'Butwal Branch'}
  ],
  menu: [
    {id:'m1',name:'Margherita Pizza',price:650,category:'Pizza'},
    {id:'m2',name:'Chicken Burger',price:380,category:'Burger'},
    {id:'m3',name:'Veg Chowmein',price:250,category:'Noodles'},
    {id:'m4',name:'Buff Momo',price:280,category:'Momo'},
    {id:'m5',name:'Chicken Thukpa',price:320,category:'Soup'},
    {id:'m6',name:'French Fries',price:220,category:'Snacks'},
    {id:'m7',name:'Milk Tea',price:90,category:'Drinks'},
    {id:'m8',name:'Cold Drink',price:120,category:'Drinks'}
  ],
  customers: [
    {id:'C001',name:'John Smith',phone:'9800000000',address:'Pokhara'},
    {id:'C002',name:'Sarah Lee',phone:'9811111111',address:'Lakeside'},
    {id:'C003',name:'David Kim',phone:'9822222222',address:'Kathmandu'}
  ],
  orders: [
    {id:'ORD001',customer:'John Smith',phone:'9800000000',items:[{name:'Margherita Pizza',qty:2,price:650}],amount:1300,status:'Preparing',payment:'Cash',paid:true,branch:'pokhara',note:'Less spicy',createdAt:new Date(Date.now()-55*60000).toISOString()},
    {id:'ORD002',customer:'Sarah Lee',phone:'9811111111',items:[{name:'Chicken Burger',qty:1,price:380},{name:'Cold Drink',qty:1,price:120}],amount:500,status:'Ready',payment:'Online',paid:true,branch:'pokhara',note:'',createdAt:new Date(Date.now()-35*60000).toISOString()},
    {id:'ORD003',customer:'David Kim',phone:'9822222222',items:[{name:'Buff Momo',qty:2,price:280}],amount:560,status:'Completed',payment:'Cash',paid:true,branch:'kathmandu',note:'',createdAt:new Date(Date.now()-18*60000).toISOString()}
  ],
  expenses:[
    {id:'EXP001',title:'Vegetables',amount:1800,branch:'pokhara',createdAt:nowISO()},
    {id:'EXP002',title:'Gas refill',amount:2200,branch:'pokhara',createdAt:nowISO()}
  ]
};

let state = load();
let session = JSON.parse(sessionStorage.getItem('roms_session') || 'null');
let cart = {};
let selectedCustomer = null;
let installPrompt = null;

function load(){
  const raw = localStorage.getItem('roms_pwa_data');
  if(!raw){ localStorage.setItem('roms_pwa_data', JSON.stringify(seed)); return structuredClone(seed); }
  try { return {...structuredClone(seed), ...JSON.parse(raw)}; } catch { return structuredClone(seed); }
}
function save(){ localStorage.setItem('roms_pwa_data', JSON.stringify(state)); }
function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),2200); }
function statusClass(s){ return `status-${s.toLowerCase().replaceAll(' ','-')}`; }
function roleNav(role){
  if(role==='Front Desk') return ['frontdesk','orders'];
  if(role==='Kitchen') return ['kitchen'];
  if(role==='Accounting') return ['accounting','orders'];
  return ['owner','orders','accounting','branches'];
}
function navName(n){ return ({frontdesk:'Front Desk',kitchen:'Kitchen',owner:'Dashboard',orders:'Orders',accounting:'Accounting',branches:'Branches'})[n]; }

function renderLogin(){
  $('#app').innerHTML = `
  <main class="login-shell">
    <section class="login-card">
      <div class="brand"><div class="brand-mark">R</div><div><h1>ROMS</h1><p>Restaurant Order Management System</p></div></div>
      <form id="loginForm">
        <div class="field"><label>Username</label><input id="username" autocomplete="username" placeholder="frontdesk" required></div>
        <div class="field"><label>Password</label><input id="password" type="password" autocomplete="current-password" placeholder="1234" required></div>
        <button class="btn btn-primary" style="width:100%" type="submit">Sign in</button>
      </form>
      <div class="demo-note"><strong>Demo accounts</strong><br>frontdesk / 1234 · kitchen / 1234 · owner / 1234 · accountant / 1234</div>
    </section>
  </main>`;
  $('#loginForm').addEventListener('submit', e=>{
    e.preventDefault();
    const u=state.users.find(x=>x.username===$('#username').value.trim() && x.password===$('#password').value);
    if(!u) return toast('Invalid demo login');
    session={username:u.username,role:u.role,branch:'pokhara'};
    sessionStorage.setItem('roms_session',JSON.stringify(session));
    renderApp(roleNav(u.role)[0]);
  });
}

function renderApp(page){
  if(!session) return renderLogin();
  const allowed=roleNav(session.role); if(!allowed.includes(page)) page=allowed[0];
  $('#app').innerHTML = `
  <div class="app-shell">
    <aside class="sidebar" id="sidebar">
      <div class="brand"><div class="brand-mark">R</div><div><h1 style="font-size:20px">ROMS</h1><p>Restaurant POS</p></div></div>
      <div class="pill" style="background:#1e293b;color:#e2e8f0;width:100%;justify-content:center">${session.role}</div>
      <nav class="nav">${allowed.map(n=>`<button data-page="${n}" class="${n===page?'active':''}">${icon(n)} ${navName(n)}</button>`).join('')}</nav>
      <div class="side-footer"><button class="btn" id="logoutBtn" style="width:100%">↪ Logout</button></div>
    </aside>
    <section class="main">
      <header class="topbar">
        <div style="display:flex;align-items:center;gap:10px"><button class="btn mobile-menu" id="menuBtn">☰</button><div><h2>${navName(page)}</h2><small style="color:var(--muted)">${state.branches.find(b=>b.id===session.branch)?.name||''}</small></div></div>
        <div class="top-actions">
          <button class="btn btn-soft install-btn" id="installBtn">Install App</button>
          <span class="pill"><span class="online-dot"></span><span class="label">Online</span></span>
        </div>
      </header>
      <div class="content" id="page"></div>
    </section>
  </div>`;
  $$('.nav button').forEach(b=>b.onclick=()=>renderApp(b.dataset.page));
  $('#logoutBtn').onclick=()=>{sessionStorage.removeItem('roms_session');session=null;renderLogin();};
  $('#menuBtn')?.addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
  setupInstallButton();
  ({frontdesk:renderFrontDesk,kitchen:renderKitchen,owner:renderOwner,orders:renderOrders,accounting:renderAccounting,branches:renderBranches})[page]();
}
function icon(n){return ({frontdesk:'▦',kitchen:'♨',owner:'◫',orders:'☷',accounting:'₨',branches:'⌂'})[n];}

function renderFrontDesk(){
  $('#page').innerHTML=`
  <div class="grid grid-2">
    <section class="card">
      <div class="section-title"><h3>Customer</h3><button class="btn btn-soft" id="newCustomerBtn">+ New</button></div>
      <input class="search" id="customerSearch" placeholder="Search name or phone">
      <div id="customerResults" style="margin-top:10px"></div>
      <div id="selectedCustomer" style="margin-top:12px"></div>
    </section>
    <section class="card">
      <h3>Order details</h3>
      <div class="field"><label>Kitchen note</label><textarea id="orderNote" rows="3" placeholder="No onion, less spicy, table number..."></textarea></div>
      <div class="field"><label>Branch</label><select id="orderBranch">${state.branches.map(b=>`<option value="${b.id}" ${b.id===session.branch?'selected':''}>${b.name}</option>`).join('')}</select></div>
    </section>
  </div>
  <div class="grid grid-2" style="margin-top:16px">
    <section class="card"><div class="section-title"><h3>Menu</h3><span class="pill">${state.menu.length} items</span></div><div class="menu-list">${state.menu.map(m=>`<div class="menu-item"><div><strong>${m.name}</strong><small>${m.category} · ${money(m.price)}</small></div><button class="btn btn-soft add-menu" data-id="${m.id}">+</button></div>`).join('')}</div></section>
    <section class="card"><div class="section-title"><h3>Current Order</h3><button class="btn" id="clearCart">Clear</button></div><div id="cart"></div></section>
  </div>`;
  $('#customerSearch').addEventListener('input',showCustomers); showCustomers();
  $('.add-menu')?.addEventListener?.('click',()=>{}); $$('.add-menu').forEach(b=>b.onclick=()=>{cart[b.dataset.id]=(cart[b.dataset.id]||0)+1;renderCart();});
  $('#clearCart').onclick=()=>{cart={};renderCart();};
  $('#newCustomerBtn').onclick=openCustomerModal;
  renderSelectedCustomer(); renderCart();
}
function showCustomers(){
  const q=$('#customerSearch').value.toLowerCase();
  const list=state.customers.filter(c=>!q||c.name.toLowerCase().includes(q)||c.phone.includes(q)).slice(0,5);
  $('#customerResults').innerHTML=list.map(c=>`<button class="btn" data-customer="${c.id}" style="width:100%;margin:4px 0;text-align:left;background:#f8fafc">${c.name} <small style="color:var(--muted)">${c.phone}</small></button>`).join('')||'<div class="empty">No matching customer.</div>';
  $$('[data-customer]').forEach(b=>b.onclick=()=>{selectedCustomer=state.customers.find(c=>c.id===b.dataset.customer);renderSelectedCustomer();});
}
function renderSelectedCustomer(){
  const el=$('#selectedCustomer'); if(!el)return;
  el.innerHTML=selectedCustomer?`<div class="branch-card"><div><strong>${selectedCustomer.name}</strong><div style="color:var(--muted);font-size:13px">${selectedCustomer.phone} · ${selectedCustomer.address||'No address'}</div></div><span class="status status-ready">Selected</span></div>`:'<div class="empty">Select a customer or create a new one.</div>';
}
function renderCart(){
  const el=$('#cart'); if(!el)return;
  const lines=Object.entries(cart).filter(([,q])=>q>0).map(([id,qty])=>({...state.menu.find(m=>m.id===id),qty}));
  const total=lines.reduce((s,x)=>s+x.price*x.qty,0);
  el.innerHTML=lines.length?`${lines.map(x=>`<div class="cart-line"><div><strong>${x.name}</strong><small style="display:block;color:var(--muted)">${money(x.price)} each</small></div><div class="qty"><button data-minus="${x.id}">−</button><strong>${x.qty}</strong><button data-plus="${x.id}">+</button></div><strong>${money(x.price*x.qty)}</strong></div>`).join('')}<div class="total-row"><span>Total</span><span>${money(total)}</span></div><div class="toolbar" style="margin-top:14px"><button class="btn btn-success" data-pay="Cash">Cash & Send</button><button class="btn btn-primary" data-pay="Online">Online & Send</button><button class="btn btn-dark" id="sendUnpaid">Send Unpaid</button></div>`:'<div class="empty">Add menu items to start an order.</div>';
  $$('[data-minus]').forEach(b=>b.onclick=()=>{cart[b.dataset.minus]--;renderCart();});
  $$('[data-plus]').forEach(b=>b.onclick=()=>{cart[b.dataset.plus]++;renderCart();});
  $$('[data-pay]').forEach(b=>b.onclick=()=>createOrder(b.dataset.pay,true));
  $('#sendUnpaid')?.addEventListener('click',()=>createOrder('Pending',false));
}
function createOrder(payment,paid){
  if(!selectedCustomer) return toast('Select a customer first');
  const lines=Object.entries(cart).filter(([,q])=>q>0).map(([id,qty])=>{const m=state.menu.find(x=>x.id===id);return {name:m.name,qty,price:m.price};});
  if(!lines.length) return toast('Add at least one menu item');
  const order={id:genId('ORD'),customer:selectedCustomer.name,phone:selectedCustomer.phone,items:lines,amount:lines.reduce((s,x)=>s+x.price*x.qty,0),status:'New',payment,paid,branch:$('#orderBranch').value,note:$('#orderNote').value.trim(),createdAt:nowISO()};
  state.orders.unshift(order);save();cart={};toast(`${order.id} sent to kitchen`);openReceipt(order);renderFrontDesk();
}
function openCustomerModal(){
  modal(`<h3>New Customer</h3><form id="newCustomerForm"><div class="field"><label>Name</label><input id="ncName" required></div><div class="field"><label>Phone</label><input id="ncPhone" required></div><div class="field"><label>Address</label><input id="ncAddress"></div><div class="toolbar"><button class="btn btn-primary">Save Customer</button><button type="button" class="btn" data-close>Cancel</button></div></form>`);
  $('#newCustomerForm').onsubmit=e=>{e.preventDefault();const c={id:genId('C'),name:$('#ncName').value.trim(),phone:$('#ncPhone').value.trim(),address:$('#ncAddress').value.trim()};state.customers.unshift(c);save();selectedCustomer=c;closeModal();renderFrontDesk();toast('Customer saved');};
}

function renderKitchen(){
  const branch=session.branch;
  const active=state.orders.filter(o=>o.branch===branch && o.status!=='Completed');
  const cols=['New','Preparing','Ready'];
  $('#page').innerHTML=`<div class="section-title"><div><h3 style="margin:0">Kitchen Order Board</h3><small style="color:var(--muted)">Orders update instantly in this browser</small></div><button class="btn" id="refreshKitchen">↻ Refresh</button></div><div class="orders-board">${cols.map(s=>`<section class="order-column"><h4>${s} <span class="pill">${active.filter(o=>o.status===s).length}</span></h4>${active.filter(o=>o.status===s).map(kitchenCard).join('')||'<div class="empty">No orders</div>'}</section>`).join('')}</div>`;
  $$('[data-next]').forEach(b=>b.onclick=()=>{const o=state.orders.find(x=>x.id===b.dataset.next);o.status=o.status==='New'?'Preparing':o.status==='Preparing'?'Ready':'Completed';save();toast(`${o.id} → ${o.status}`);renderKitchen();});
  $('#refreshKitchen').onclick=renderKitchen;
}
function kitchenCard(o){const next=o.status==='New'?'Start Preparing':o.status==='Preparing'?'Mark Ready':'Complete Order';return `<article class="order-card"><div class="order-id">${o.id}</div><p><strong>${o.customer}</strong></p><p>${o.items.map(i=>`${i.name} ×${i.qty}`).join('<br>')}</p>${o.note?`<p style="padding:7px;background:#fff7ed;border-radius:8px"><strong>Note:</strong> ${o.note}</p>`:''}<p>${new Date(o.createdAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</p><button class="btn btn-success" style="width:100%" data-next="${o.id}">${next}</button></article>`;}

function metrics(){
  const orders=state.orders; const revenue=orders.filter(o=>o.paid).reduce((s,o)=>s+o.amount,0); const cash=orders.filter(o=>o.paid&&o.payment==='Cash').reduce((s,o)=>s+o.amount,0);const online=orders.filter(o=>o.paid&&o.payment==='Online').reduce((s,o)=>s+o.amount,0);const expenses=state.expenses.reduce((s,e)=>s+e.amount,0);return {orders:orders.length,revenue,cash,online,expenses,profit:revenue-expenses};
}
function renderOwner(){
  const m=metrics();
  const branchStats=state.branches.map(b=>({name:b.name,revenue:state.orders.filter(o=>o.branch===b.id&&o.paid).reduce((s,o)=>s+o.amount,0),orders:state.orders.filter(o=>o.branch===b.id).length}));
  const max=Math.max(...branchStats.map(x=>x.revenue),1);
  $('#page').innerHTML=`<div class="grid grid-4"><div class="card"><div class="metric-label">Sales</div><div class="metric-value">${money(m.revenue)}</div><div class="metric-sub">Paid orders</div></div><div class="card"><div class="metric-label">Orders</div><div class="metric-value">${m.orders}</div><div class="metric-sub">All branches</div></div><div class="card"><div class="metric-label">Cash</div><div class="metric-value">${money(m.cash)}</div></div><div class="card"><div class="metric-label">Online</div><div class="metric-value">${money(m.online)}</div></div></div><div class="grid grid-2" style="margin-top:16px"><section class="card"><h3>Branch Performance</h3>${branchStats.map(b=>`<div style="margin:16px 0"><div style="display:flex;justify-content:space-between"><strong>${b.name}</strong><span>${money(b.revenue)}</span></div><div class="bar"><span style="width:${Math.round(b.revenue/max*100)}%"></span></div><small style="color:var(--muted)">${b.orders} orders</small></div>`).join('')}</section><section class="card"><h3>Business Summary</h3><div class="branch-card"><span>Revenue</span><strong>${money(m.revenue)}</strong></div><div class="branch-card"><span>Expenses</span><strong>${money(m.expenses)}</strong></div><div class="branch-card"><span>Estimated Profit</span><strong>${money(m.profit)}</strong></div><div class="branch-card"><span>Active Branches</span><strong>${state.branches.length}</strong></div></section></div>`;
}

function renderOrders(){
  $('#page').innerHTML=`<section class="card"><div class="section-title"><h3>All Orders</h3><div class="toolbar"><select id="statusFilter" class="search" style="width:auto"><option>All</option><option>New</option><option>Preparing</option><option>Ready</option><option>Completed</option></select><input id="orderSearch" class="search" style="width:210px" placeholder="Search order/customer"></div></div><div class="table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Branch</th><th>Total</th><th>Payment</th><th>Status</th><th></th></tr></thead><tbody id="orderRows"></tbody></table></div></section>`;
  const draw=()=>{const q=$('#orderSearch').value.toLowerCase(),s=$('#statusFilter').value;const rows=state.orders.filter(o=>(s==='All'||o.status===s)&&(!q||o.id.toLowerCase().includes(q)||o.customer.toLowerCase().includes(q)));$('#orderRows').innerHTML=rows.map(o=>`<tr><td><strong>${o.id}</strong><br><small>${new Date(o.createdAt).toLocaleString()}</small></td><td>${o.customer}</td><td>${o.items.map(i=>`${i.name} ×${i.qty}`).join(', ')}</td><td>${state.branches.find(b=>b.id===o.branch)?.name||o.branch}</td><td><strong>${money(o.amount)}</strong></td><td>${o.payment}${o.paid?'':' · Unpaid'}</td><td><span class="status ${statusClass(o.status)}">${o.status}</span></td><td><button class="btn" data-receipt="${o.id}">Receipt</button></td></tr>`).join('')||'<tr><td colspan="8"><div class="empty">No orders found.</div></td></tr>';$$('[data-receipt]').forEach(b=>b.onclick=()=>openReceipt(state.orders.find(o=>o.id===b.dataset.receipt)));};
  $('#statusFilter').onchange=draw;$('#orderSearch').oninput=draw;draw();
}

function renderAccounting(){
  const m=metrics();
  $('#page').innerHTML=`<div class="grid grid-3"><div class="card"><div class="metric-label">Revenue</div><div class="metric-value">${money(m.revenue)}</div></div><div class="card"><div class="metric-label">Expenses</div><div class="metric-value">${money(m.expenses)}</div></div><div class="card"><div class="metric-label">Profit</div><div class="metric-value">${money(m.profit)}</div></div></div><div class="grid grid-2" style="margin-top:16px"><section class="card"><div class="section-title"><h3>Transactions</h3><button class="btn" id="exportBtn">Export CSV</button></div><div class="table-wrap"><table><thead><tr><th>Order</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead><tbody>${state.orders.map(o=>`<tr><td>${o.id}</td><td>${o.payment}</td><td>${money(o.amount)}</td><td>${o.paid?'Paid':'Unpaid'}</td></tr>`).join('')}</tbody></table></div></section><section class="card"><div class="section-title"><h3>Expenses</h3><button class="btn btn-primary" id="addExpense">+ Add Expense</button></div>${state.expenses.map(e=>`<div class="branch-card"><div><strong>${e.title}</strong><small style="display:block;color:var(--muted)">${state.branches.find(b=>b.id===e.branch)?.name||''}</small></div><strong>${money(e.amount)}</strong></div>`).join('')||'<div class="empty">No expenses.</div>'}</section></div>`;
  $('#addExpense').onclick=()=>modal(`<h3>Add Expense</h3><form id="expenseForm"><div class="field"><label>Expense title</label><input id="exTitle" required></div><div class="field"><label>Amount</label><input id="exAmount" type="number" min="1" required></div><div class="field"><label>Branch</label><select id="exBranch">${state.branches.map(b=>`<option value="${b.id}">${b.name}</option>`).join('')}</select></div><div class="toolbar"><button class="btn btn-primary">Save</button><button type="button" class="btn" data-close>Cancel</button></div></form>`);
  document.addEventListener('submit',expenseHandler,{once:true});
  $('#exportBtn').onclick=exportCSV;
}
function expenseHandler(e){if(e.target.id!=='expenseForm')return;e.preventDefault();state.expenses.unshift({id:genId('EXP'),title:$('#exTitle').value.trim(),amount:Number($('#exAmount').value),branch:$('#exBranch').value,createdAt:nowISO()});save();closeModal();renderAccounting();toast('Expense recorded');}
function exportCSV(){const rows=[['Order','Customer','Payment','Amount','Status','Branch','Date'],...state.orders.map(o=>[o.id,o.customer,o.payment,o.amount,o.status,o.branch,o.createdAt])];const csv=rows.map(r=>r.map(v=>`"${String(v).replaceAll('"','""')}"`).join(',')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='roms-transactions.csv';a.click();URL.revokeObjectURL(a.href);}

function renderBranches(){
  $('#page').innerHTML=`<div class="grid grid-3">${state.branches.map(b=>{const orders=state.orders.filter(o=>o.branch===b.id),rev=orders.filter(o=>o.paid).reduce((s,o)=>s+o.amount,0);return `<section class="card"><div class="section-title"><h3>${b.name}</h3><span class="status status-ready">Active</span></div><div class="metric-label">Revenue</div><div class="metric-value">${money(rev)}</div><div class="branch-card"><span>Orders</span><strong>${orders.length}</strong></div><button class="btn btn-soft switch-branch" data-branch="${b.id}" style="width:100%">Use this branch</button></section>`}).join('')}</div><section class="card" style="margin-top:16px"><h3>Consolidated Summary</h3><div class="grid grid-3"><div><div class="metric-label">Branches</div><div class="metric-value">${state.branches.length}</div></div><div><div class="metric-label">Orders</div><div class="metric-value">${state.orders.length}</div></div><div><div class="metric-label">Revenue</div><div class="metric-value">${money(metrics().revenue)}</div></div></div></section>`;
  $$('.switch-branch').forEach(b=>b.onclick=()=>{session.branch=b.dataset.branch;sessionStorage.setItem('roms_session',JSON.stringify(session));renderApp('branches');toast('Active branch changed');});
}

function openReceipt(o){
  modal(`<div class="receipt"><h3>ROMS RESTAURANT</h3><div style="text-align:center;font-size:12px">${state.branches.find(b=>b.id===o.branch)?.name||''}<br>${new Date(o.createdAt).toLocaleString()}</div><hr><div class="receipt-row"><span>Order</span><strong>${o.id}</strong></div><div class="receipt-row"><span>Customer</span><span>${o.customer}</span></div><hr>${o.items.map(i=>`<div class="receipt-row"><span>${i.name} × ${i.qty}</span><span>${money(i.price*i.qty)}</span></div>`).join('')}<hr><div class="receipt-row" style="font-size:18px"><strong>TOTAL</strong><strong>${money(o.amount)}</strong></div><div class="receipt-row"><span>Payment</span><span>${o.payment}</span></div><div class="receipt-row"><span>Status</span><span>${o.paid?'PAID':'UNPAID'}</span></div><hr><div style="text-align:center">Thank you!</div></div><div class="toolbar no-print" style="margin-top:14px"><button class="btn btn-dark" onclick="window.print()">Print Receipt</button><button class="btn" data-close>Close</button></div>`);
}
function modal(html){const d=document.createElement('div');d.className='modal-backdrop';d.id='modal';d.innerHTML=`<div class="modal">${html}</div>`;document.body.appendChild(d);$$('[data-close]',d).forEach(b=>b.onclick=closeModal);d.addEventListener('click',e=>{if(e.target===d)closeModal();});}
function closeModal(){ $('#modal')?.remove(); }

window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;setupInstallButton();});
function setupInstallButton(){const b=$('#installBtn');if(!b)return;if(installPrompt)b.style.display='inline-flex';b.onclick=async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;b.style.display='none';};}
window.addEventListener('online',()=>toast('Back online'));window.addEventListener('offline',()=>toast('Offline mode active'));
if('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.error));
renderApp(session?.role ? roleNav(session.role)[0] : '');
