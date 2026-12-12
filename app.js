/* BUSINESS CONTROL — PWA local-first. Datos en este dispositivo (localStorage). */
'use strict';
const KEY = 'bc_v1';
const DEF = {
  settings: { greenMin: 20, redBelow: 0, vehicleWeekly: 220, fundPickup: 2, fundDelivery: 5, driverPay: 10, gas: 5, other: 0, reinvestPct: 50, initialCash: 0, pinHash: '' },
  products: [], purchases: [], sales: [], fund: []
};
let S = load();
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d) return { ...DEF, ...d, settings: { ...DEF.settings, ...(d.settings || {}) } }; } catch (e) {}
  return JSON.parse(JSON.stringify(DEF));
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
const money = n => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = n => (isFinite(n) ? n.toFixed(1) : '0.0') + '%';
const r2 = n => Math.round(n * 100) / 100;
const dkey = d => { d = new Date(d); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fdate = d => new Date(d).toLocaleDateString('es-CA', { day: 'numeric', month: 'short' });
const todayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const weekStart = () => { const d = todayStart(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
const monthStart = () => { const d = todayStart(); d.setDate(1); return d; };
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 2200); }

/* ---------- Cálculo central ---------- */
function status(margin, net) {
  if (net < 0 || margin < S.settings.redBelow) return 'red';
  return margin < S.settings.greenMin ? 'yellow' : 'green';
}
const SL = { green: 'Rentable', yellow: 'Margen reducido: revisa el precio', red: 'Pérdida' };
function calc(unitCost, qty, total, o) {
  const rev = total, cogs = r2(unitCost * qty), gross = r2(rev - cogs);
  const gas = o.gas || 0, driver = o.driver || 0, other = o.other || 0, fund = o.fund || 0;
  const opNet = r2(gross - gas - driver - other);   // ganancia después de gastos reales
  const net = r2(opNet - fund);                     // ganancia neta libre (después de reservar el fondo)
  const margin = rev > 0 ? net / rev * 100 : 0;
  return { rev, cogs, gross, gas, driver, other, fund, opNet, net, margin, st: status(margin, net) };
}
const priceFor = (cost, m) => m >= 100 ? 0 : r2(cost / (1 - m / 100)); // cost = todo lo que sale
const prod = id => S.products.find(p => p.id === id);

/* ---------- Navegación ---------- */
let view = 'home', draft = null, hist = { tab: 'sales', from: '', to: '', pid: '' }, sub = null;
const TITLES = { home: 'Resumen', sale: 'Nueva venta', products: 'Productos', fund: 'Fondo del vehículo', history: 'Historial', settings: 'Ajustes' };
function go(v, s) { view = v; sub = s || null; if (v === 'sale' && !s) draft = null; render(); window.scrollTo(0, 0); }
function render() {
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  $('#title').textContent = sub && sub.title || TITLES[view];
  $('#view').innerHTML = ({ home: vHome, sale: vSale, products: vProducts, fund: vFund, history: vHistory, settings: vSettings })[view]();
  if (view === 'sale') updateCalc();
}

/* ---------- Inicio ---------- */
function sumSales(from) { return S.sales.filter(s => new Date(s.date) >= from); }
function totals() {
  const sl = S.sales, sum = (a, k) => r2(a.reduce((t, x) => t + (x[k] || 0), 0));
  const purchases = sum(S.purchases, 'total');
  const gross = sum(sl, 'gross'), rev = sum(sl, 'rev');
  const exp = r2(sum(sl, 'gas') + sum(sl, 'driver') + sum(sl, 'other'));
  const fundIn = r2(sum(sl, 'fund'));
  const net = sum(sl, 'net');
  const fundManual = r2(S.fund.filter(f => !f.saleId).reduce((t, f) => t + f.amount, 0));
  const fundBal = r2(S.fund.reduce((t, f) => t + f.amount, 0));
  const cash = r2(S.settings.initialCash + rev - purchases - exp - fundIn - 0);
  const invUnits = S.products.reduce((t, p) => t + p.stock, 0);
  const invValue = r2(S.products.reduce((t, p) => t + p.stock * p.unitCost, 0));
  const reinvest = r2(Math.max(0, net) * S.settings.reinvestPct / 100);
  return { purchases, gross, rev, exp, net, fundBal, fundManual, cash, invUnits, invValue, reinvest };
}
function vHome() {
  const T = totals();
  const d = sumSales(todayStart()), w = sumSales(weekStart()), m = sumSales(monthStart());
  const rv = a => r2(a.reduce((t, s) => t + s.rev, 0));
  const warn = S.products.filter(p => p.stock <= 0).length;
  return `
  <div class="grid mb">
    <div class="kpi main"><small>Ganancia neta total</small><b>${money(T.net)}</b></div>
    <div class="kpi main"><small>Dinero disponible</small><b>${money(T.cash)}</b></div>
  </div>
  <div class="grid mb">
    <div class="kpi"><small>Ventas hoy</small><b>${money(rv(d))}</b></div>
    <div class="kpi"><small>Ventas semana</small><b>${money(rv(w))}</b></div>
    <div class="kpi"><small>Ventas mes</small><b>${money(rv(m))}</b></div>
    <div class="kpi"><small>Ganancia bruta</small><b>${money(T.gross)}</b></div>
    <div class="kpi"><small>Gastos (gasolina, conductora, otros)</small><b>${money(T.exp)}</b></div>
    <div class="kpi"><small>Inversión en mercancía</small><b>${money(T.purchases)}</b></div>
    <div class="kpi"><small>Inventario (${T.invUnits} uds)</small><b>${money(T.invValue)}</b></div>
    <div class="kpi"><small>Para reinvertir (${S.settings.reinvestPct}%)</small><b>${money(T.reinvest)}</b></div>
  </div>
  <div class="card"><h3>Fondo del vehículo</h3>
    <div class="line"><span>${money(T.fundBal)} de ${money(S.settings.vehicleWeekly)}</span><span class="mu">${pct(Math.min(100, T.fundBal / S.settings.vehicleWeekly * 100 || 0))}</span></div>
    <div class="bar"><i style="width:${Math.max(0, Math.min(100, T.fundBal / S.settings.vehicleWeekly * 100 || 0))}%"></i></div></div>
  <div class="card"><h3>Últimos 7 días</h3>${chart7()}</div>
  ${warn ? `<div class="card"><b>${warn}</b> producto(s) sin existencias.</div>` : ''}
  ${S.products.length ? '' : `<div class="card">Empieza registrando tu primer producto en <b>Productos</b>.</div>`}
  <button class="btn" data-act="go" data-v="sale">＋ Nueva venta</button>`;
}
function chart7() {
  const days = [];
  for (let i = 6; i >= 0; i--) { const d = todayStart(); d.setDate(d.getDate() - i); days.push(d); }
  const data = days.map(d => { const k = dkey(d); const a = S.sales.filter(s => dkey(s.date) === k); return { l: ['D', 'L', 'M', 'X', 'J', 'V', 'S'][d.getDay()], rev: a.reduce((t, s) => t + s.rev, 0), net: a.reduce((t, s) => t + s.net, 0) }; });
  const max = Math.max(1, ...data.map(x => x.rev));
  const bars = data.map((x, i) => { const h = x.rev / max * 80, hn = Math.max(0, x.net) / max * 80, X = 8 + i * 44;
    return `<rect x="${X}" y="${90 - h}" width="30" height="${h}" rx="4" fill="#cfe3d9"/><rect x="${X}" y="${90 - hn}" width="30" height="${hn}" rx="4" fill="#1b5e46"/><text x="${X + 15}" y="104" text-anchor="middle">${x.l}</text>`; }).join('');
  return `<svg viewBox="0 0 320 110" width="100%">${bars}</svg><div class="hint">Claro: ventas · Oscuro: ganancia neta</div>`;
}

/* ---------- Productos ---------- */
function vProducts() {
  if (sub && sub.kind === 'pform') return pForm(sub.id);
  if (sub && sub.kind === 'restock') return restockForm(sub.id);
  return `<button class="btn" style="margin:0 0 12px" data-act="pnew">＋ Nuevo producto</button>
  <div class="card">${S.products.length ? S.products.map(p => `
   <div class="item" data-act="pedit" data-id="${p.id}"><div class="t"><b>${esc(p.name)}</b><small>${esc(p.supplier || 'Sin proveedor')} · costo ${money(p.unitCost)}/ud · precio ${money(p.price)}</small></div>
   <div class="v ${p.stock <= 0 ? 'neg' : ''}">${p.stock}<br><small class="mu">en stock</small></div></div>`).join('') : '<div class="mu">Aún no hay productos.</div>'}</div>`;
}
function pForm(id) {
  const p = id ? prod(id) : null;
  return `<div class="card">
  <label>Nombre</label><input id="pn" value="${esc(p?.name)}" placeholder="Cajas de ...">
  <label>Proveedor</label><input id="ps" value="${esc(p?.supplier)}">
  ${p ? '' : `<div class="row"><div><label>Cantidad comprada</label><input id="pq" inputmode="decimal" value="" oninput="pcalc()"></div>
  <div><label>Precio de adquisición total</label><input id="pt" inputmode="decimal" oninput="pcalc()"></div></div>`}
  <div class="hint" id="pu">${p ? '' : 'Costo unitario: —'}</div>
  ${p ? `<div class="row"><div><label>Costo unitario</label><input id="pc" inputmode="decimal" value="${p.unitCost}"></div><div><label>Existencias</label><input id="pe" inputmode="decimal" value="${p.stock}"></div></div>` : ''}
  <label>Precio habitual de venta (por unidad)</label><input id="pp" inputmode="decimal" value="${p ? p.price : ''}">
  <label>Notas (opcional)</label><textarea id="pno">${esc(p?.notes)}</textarea>
  <button class="btn" data-act="psave" data-id="${id || ''}">Guardar</button>
  ${p ? `<button class="btn alt" data-act="prestock" data-id="${id}">Reponer inventario (nueva compra)</button><button class="btn red" data-act="pdel" data-id="${id}">Eliminar producto</button>` : ''}
  <button class="btn alt" data-act="go" data-v="products">Cancelar</button></div>`;
}
window.pcalc = () => { const q = num($('#pq').value), t = num($('#pt').value); $('#pu').textContent = q > 0 ? `Costo unitario: ${money(t / q)} (${money(t)} ÷ ${q})` : 'Costo unitario: —'; };
function restockForm(id) {
  const p = prod(id);
  return `<div class="card"><b>${esc(p.name)}</b><div class="hint">Stock actual ${p.stock} · costo actual ${money(p.unitCost)}/ud. El costo se promedia con el inventario existente.</div>
  <div class="row"><div><label>Cantidad comprada</label><input id="rq" inputmode="decimal"></div><div><label>Precio total pagado</label><input id="rt" inputmode="decimal"></div></div>
  <button class="btn" data-act="rsave" data-id="${id}">Registrar compra</button><button class="btn alt" data-act="pedit" data-id="${id}">Cancelar</button></div>`;
}

/* ---------- Venta ---------- */
function vSale() {
  if (!S.products.length) return `<div class="card">Primero registra un producto en <b>Productos</b>.</div><button class="btn" data-act="go" data-v="products">Ir a productos</button>`;
  const d = draft || (draft = { pid: S.products[0].id, qty: 1, total: '', type: 'pickup' });
  const st = S.settings;
  return `<div class="card">
  <label>Producto</label><select id="sp" onchange="onProd()">${S.products.map(p => `<option value="${p.id}" ${p.id === d.pid ? 'selected' : ''}>${esc(p.name)} (${p.stock})</option>`).join('')}</select>
  <div class="row"><div><label>Cantidad</label><input id="sq" inputmode="decimal" value="${d.qty}" oninput="updateCalc()"></div>
  <div><label>Precio total de venta</label><input id="st" inputmode="decimal" value="${d.total}" placeholder="0.00" oninput="updateCalc()"></div></div>
  <div class="hint" id="sh"></div>
  <div class="seg"><button class="${d.type === 'pickup' ? 'on' : ''}" data-act="stype" data-t="pickup">Pickup</button><button class="${d.type === 'delivery' ? 'on' : ''}" data-act="stype" data-t="delivery">Delivery</button></div>
  <div id="dv" ${d.type === 'delivery' ? '' : 'hidden'}>
    <label>Nombre del cliente</label><input id="dc" value="${esc(d.customer)}">
    <label>Dirección de entrega</label><input id="da" value="${esc(d.address)}">
    <label>Ubicación o enlace de navegación</label><input id="dn" value="${esc(d.nav)}" placeholder="https://maps.apple.com/...">
    <button class="btn alt sm" data-act="loc">📍 Usar mi ubicación actual</button>
    <div class="row"><div><label>Tiempo de ida (min)</label><input id="dti" inputmode="numeric" value="${d.tin ?? ''}" oninput="updateCalc()"></div><div><label>Tiempo de regreso (min)</label><input id="dtr" inputmode="numeric" value="${d.tout ?? ''}" oninput="updateCalc()"></div></div>
    <div class="row"><div><label>Gasolina</label><input id="dg" inputmode="decimal" value="${d.gas ?? st.gas}" oninput="updateCalc()"></div><div><label>Pago conductora</label><input id="dd" inputmode="decimal" value="${d.driver ?? st.driverPay}" oninput="updateCalc()"></div></div>
    <label>Instrucciones especiales</label><textarea id="di">${esc(d.notes)}</textarea>
  </div>
  <div class="row"><div><label>Otros gastos</label><input id="so" inputmode="decimal" value="${d.other ?? st.other}" oninput="updateCalc()"></div>
  <div><label>Aporte al fondo</label><input id="sf" inputmode="decimal" value="${d.fund ?? (d.type === 'delivery' ? st.fundDelivery : st.fundPickup)}" oninput="updateCalc()"></div></div>
  </div>
  <div id="calc"></div>
  <button class="btn" data-act="ssave">Guardar venta</button>`;
}
function readDraft() {
  const g = id => $('#' + id)?.value ?? '';
  const type = draft.type;
  Object.assign(draft, { pid: g('sp'), qty: num(g('sq')), total: g('st'), other: g('so'), fund: g('sf') });
  if (type === 'delivery') Object.assign(draft, { customer: g('dc'), address: g('da'), nav: g('dn'), tin: g('dti'), tout: g('dtr'), gas: g('dg'), driver: g('dd'), notes: g('di') });
  return draft;
}
window.onProd = () => { const p = prod($('#sp').value); if (p && !num($('#st').value)) $('#st').value = ''; updateCalc(); };
window.updateCalc = () => {
  if (!$('#calc')) return;
  const d = readDraft(), p = prod(d.pid); if (!p) return;
  const qty = d.qty, total = num(d.total), st = S.settings, del = d.type === 'delivery';
  $('#sh').textContent = `Costo ${money(p.unitCost)}/ud · precio habitual ${money(p.price)} · stock ${p.stock}` + (qty > p.stock ? ' ⚠ cantidad mayor al stock' : '');
  const o = { gas: del ? num(d.gas) : 0, driver: del ? num(d.driver) : 0, other: num(d.other), fund: num(d.fund) };
  const c = calc(p.unitCost, qty, total, o);
  const cost = c.cogs + c.gas + c.driver + c.other + c.fund;
  const pMin = r2(c.cogs + c.gas + c.driver + c.other + c.fund), pGreen = priceFor(cost, st.greenMin);
  const dPick = calc(p.unitCost, qty, total, { gas: 0, driver: 0, other: num(d.other), fund: num(st.fundPickup) });
  const dDel = calc(p.unitCost, qty, total, { gas: num(d.gas ?? st.gas), driver: num(d.driver ?? st.driverPay), other: num(d.other), fund: num(st.fundDelivery) });
  const delCost = r2(dDel.gas + dDel.driver);
  const pGreenDel = priceFor(dDel.cogs + dDel.gas + dDel.driver + dDel.other + dDel.fund, st.greenMin);
  const pGreenPick = priceFor(dPick.cogs + dPick.other + dPick.fund, st.greenMin);
  $('#calc').innerHTML = total > 0 ? `
  <div class="badge ${c.st} mb"><span class="dot ${c.st}"></span><span>${SL[c.st]} · ${money(c.net)} · ${pct(c.margin)}</span></div>
  <div class="card"><h3>Desglose</h3>
   <div class="line"><span>Ingreso total</span><span>${money(c.rev)}</span></div>
   <div class="line"><span>Costo de mercancía</span><span>−${money(c.cogs)}</span></div>
   <div class="line tot"><span>Ganancia bruta</span><span>${money(c.gross)}</span></div>
   <div class="line"><span>Gasolina / transporte</span><span>−${money(c.gas)}</span></div>
   <div class="line"><span>Pago conductora</span><span>−${money(c.driver)}</span></div>
   <div class="line"><span>Otros gastos</span><span>−${money(c.other)}</span></div>
   <div class="line"><span>Aporte al fondo del vehículo</span><span>−${money(c.fund)}</span></div>
   <div class="line tot"><span>Ganancia neta</span><span class="${c.net < 0 ? 'neg' : 'pos'}">${money(c.net)}</span></div>
   <div class="line"><span>Margen</span><span>${pct(c.margin)}</span></div></div>` : `<div class="hint">Introduce el precio total para ver la ganancia.</div>`;
  $('#calc').innerHTML += `
  <div class="card"><h3>¿Cuánto cobrar?</h3>
   <div class="line"><span>Precio mínimo (ganancia neta $0)</span><b>${money(pMin)}</b></div>
   <div class="line"><span>Para margen verde (${st.greenMin}%)</span><b>${money(pGreen)}</b></div>
   <label>Ganancia neta deseada ($)</label><input id="tg" inputmode="decimal" oninput="tgCalc()" placeholder="ej. 15">
   <div class="line"><span>Debes cobrar</span><b id="tgo">—</b></div></div>
  <div class="card"><h3>Pickup vs. delivery (mismo precio)</h3><div class="cmp">
   <div>Pickup<b class="${dPick.net < 0 ? 'neg' : 'pos'}">${money(dPick.net)}</b>${pct(dPick.margin)} <span class="dot ${dPick.st}" style="display:inline-block;vertical-align:middle"></span></div>
   <div>Delivery<b class="${dDel.net < 0 ? 'neg' : 'pos'}">${money(dDel.net)}</b>${pct(dDel.margin)} <span class="dot ${dDel.st}" style="display:inline-block;vertical-align:middle"></span></div></div>
   <div class="hint">El delivery te cuesta ${money(delCost)} (gasolina + conductora). ${total > 0 ? (dDel.st === 'green' ? '✅ Puedes ofrecer delivery gratis con margen verde.' : dDel.st === 'yellow' ? `⚠ Con delivery gratis el margen baja; para mantener verde cobra ${money(pGreenDel)} (sin delivery bastaría ${money(pGreenPick)}).` : `⛔ Con delivery gratis pierdes dinero; cobra al menos ${money(pGreenDel)} para margen verde.`) : ''}</div></div>`;
  window._tgBase = pMin;
};
window.tgCalc = () => { $('#tgo').textContent = money(r2((window._tgBase || 0) + num($('#tg').value))); };

function saleSave() {
  const d = readDraft(), p = prod(d.pid), total = num(d.total), del = d.type === 'delivery';
  if (!p) return toast('Elige un producto');
  if (!(d.qty > 0)) return toast('Cantidad inválida');
  if (!(total > 0)) return toast('Introduce el precio de venta');
  if (d.qty > p.stock && !confirm(`Solo hay ${p.stock} en stock. ¿Registrar de todos modos?`)) return;
  const o = { gas: del ? num(d.gas) : 0, driver: del ? num(d.driver) : 0, other: num(d.other), fund: num(d.fund) };
  const c = calc(p.unitCost, d.qty, total, o);
  const s = { id: uid(), date: new Date().toISOString(), pid: p.id, name: p.name, qty: d.qty, unitCost: p.unitCost, type: d.type, ...c,
    customer: del ? d.customer : '', address: del ? d.address : '', nav: del ? d.nav : '', tin: del ? num(d.tin) : 0, tout: del ? num(d.tout) : 0, notes: del ? d.notes : '' };
  S.sales.push(s); p.stock = r2(p.stock - d.qty);
  if (c.fund > 0) S.fund.push({ id: uid(), date: s.date, amount: c.fund, saleId: s.id, note: 'Venta: ' + p.name });
  save(); draft = null; toast('Venta guardada');
  if (del) go('history', { kind: 'sale', id: s.id, title: 'Venta' }); else go('home');
}

/* ---------- Delivery: mensaje ---------- */
function navLink(s) {
  if (s.nav) return s.nav;
  return s.address ? 'https://maps.apple.com/?q=' + encodeURIComponent(s.address) : '';
}
function deliveryMsg(s) {
  const eta = (s.tin || 0) + (s.tout || 0);
  return [`📦 *ENTREGA*`, `Cliente: ${s.customer || '—'}`, `Dirección: ${s.address || '—'}`, `Navegación: ${navLink(s) || '—'}`,
    `Productos: ${s.name} × ${s.qty}`, s.notes ? `Instrucciones: ${s.notes}` : '', `Tiempo estimado: ida ${s.tin || 0} min${s.tout ? ' · regreso ' + s.tout + ' min' : ''}${eta ? ' (total ' + eta + ' min)' : ''}`,
    `Pago: ${money(s.driver)}`].filter(Boolean).join('\n');
}
async function shareMsg(s) {
  const text = deliveryMsg(s);
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Mensaje copiado'); } catch (e) {}
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
}

/* ---------- Fondo ---------- */
function vFund() {
  const bal = r2(S.fund.reduce((t, f) => t + f.amount, 0)), goal = S.settings.vehicleWeekly;
  const wk = r2(S.fund.filter(f => new Date(f.date) >= weekStart() && f.amount > 0).reduce((t, f) => t + f.amount, 0));
  const p = Math.max(0, Math.min(100, bal / goal * 100 || 0));
  return `<div class="card"><h3>Acumulado</h3><div style="font-size:30px;font-weight:800">${money(bal)}</div>
  <div class="bar" style="margin:8px 0"><i style="width:${p}%"></i></div>
  <div class="line"><span>Meta semanal</span><b>${money(goal)}</b></div>
  <div class="line"><span>Falta para la meta</span><b>${money(Math.max(0, goal - bal))}</b></div>
  <div class="line"><span>Aportado esta semana</span><b>${money(wk)}</b></div></div>
  <div class="card"><h3>Movimiento manual</h3><label>Monto ($)</label><input id="fa" inputmode="decimal">
  <label>Nota</label><input id="fn" placeholder="opcional">
  <button class="btn" data-act="fadd">Registrar aportación</button>
  <button class="btn alt" data-act="fpay">Registrar pago del alquiler (resta)</button></div>
  <div class="card"><h3>Historial</h3>${S.fund.length ? [...S.fund].reverse().map(f => `<div class="item"><div class="t"><b>${f.amount < 0 ? 'Pago de alquiler' : f.saleId ? 'Aporte de venta' : 'Aportación'}</b><small>${fdate(f.date)} ${esc(f.note || '')}</small></div><div class="v ${f.amount < 0 ? 'neg' : 'pos'}">${money(f.amount)}</div>${f.saleId ? '' : `<button class="btn red sm" style="width:auto;margin:0" data-act="fdel" data-id="${f.id}">✕</button>`}</div>`).join('') : '<div class="mu">Sin movimientos.</div>'}</div>`;
}

/* ---------- Historial ---------- */
function inRange(d) { const k = dkey(d); return (!hist.from || k >= hist.from) && (!hist.to || k <= hist.to); }
function vHistory() {
  if (sub && sub.kind === 'sale') return saleDetail(sub.id);
  const t = hist.tab;
  const tabs = [['sales', 'Ventas'], ['purchases', 'Compras'], ['fund', 'Fondo'], ['exp', 'Delivery']];
  const f = `<div class="card"><div class="seg" style="flex-wrap:wrap">${tabs.map(([k, l]) => `<button class="${t === k ? 'on' : ''}" data-act="htab" data-t="${k}">${l}</button>`).join('')}</div>
  <div class="row"><div><label>Desde</label><input type="date" id="hf" value="${hist.from}" onchange="hfil()"></div><div><label>Hasta</label><input type="date" id="ht" value="${hist.to}" onchange="hfil()"></div></div>
  <label>Producto</label><select id="hp" onchange="hfil()"><option value="">Todos</option>${S.products.map(p => `<option value="${p.id}" ${hist.pid === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>`;
  const ok = x => inRange(x.date) && (!hist.pid || x.pid === hist.pid);
  let list = '', sumTxt = '';
  if (t === 'sales' || t === 'exp') {
    let a = S.sales.filter(ok); if (t === 'exp') a = a.filter(s => s.type === 'delivery');
    sumTxt = t === 'sales' ? `${a.length} ventas · ingreso ${money(r2(a.reduce((x, s) => x + s.rev, 0)))} · neta ${money(r2(a.reduce((x, s) => x + s.net, 0)))}` : `${a.length} entregas · gasolina ${money(r2(a.reduce((x, s) => x + s.gas, 0)))} · conductora ${money(r2(a.reduce((x, s) => x + s.driver, 0)))}`;
    list = [...a].reverse().map(s => `<div class="item" data-act="sopen" data-id="${s.id}"><span class="dot ${s.st}"></span><div class="t"><b>${esc(s.name)} × ${s.qty}</b><small>${fdate(s.date)} · ${s.type === 'delivery' ? 'Delivery ' + esc(s.customer) : 'Pickup'}</small></div><div class="v">${t === 'sales' ? money(s.net) : money(s.gas + s.driver)}<br><small class="mu">${t === 'sales' ? pct(s.margin) : ''}</small></div></div>`).join('');
  } else if (t === 'purchases') {
    const a = S.purchases.filter(ok); sumTxt = `${a.length} compras · invertido ${money(r2(a.reduce((x, s) => x + s.total, 0)))}`;
    list = [...a].reverse().map(s => `<div class="item"><div class="t"><b>${esc(s.name)} × ${s.qty}</b><small>${fdate(s.date)} · ${money(s.total / s.qty)}/ud</small></div><div class="v">${money(s.total)}</div></div>`).join('');
  } else {
    const a = S.fund.filter(x => inRange(x.date)); sumTxt = `${a.length} movimientos · saldo ${money(r2(a.reduce((x, s) => x + s.amount, 0)))}`;
    list = [...a].reverse().map(s => `<div class="item"><div class="t"><b>${s.amount < 0 ? 'Pago de alquiler' : 'Aportación'}</b><small>${fdate(s.date)} ${esc(s.note || '')}</small></div><div class="v">${money(s.amount)}</div></div>`).join('');
  }
  return f + `<div class="card"><div class="hint">${sumTxt}</div>${list || '<div class="mu">Sin registros.</div>'}
   <button class="btn alt" data-act="csv">Exportar CSV (${tabs.find(x => x[0] === t)[1]})</button></div>`;
}
window.hfil = () => { hist.from = $('#hf').value; hist.to = $('#ht').value; hist.pid = $('#hp').value; render(); };
function saleDetail(id) {
  const s = S.sales.find(x => x.id === id); if (!s) return '<div class="card">No encontrada.</div>';
  return `<div class="badge ${s.st} mb"><span class="dot ${s.st}"></span><span>${SL[s.st]} · ${money(s.net)} · ${pct(s.margin)}</span></div>
  <div class="card"><b>${esc(s.name)} × ${s.qty}</b><div class="hint">${new Date(s.date).toLocaleString('es-CA')} · ${s.type === 'delivery' ? 'Delivery' : 'Pickup'}</div>
  ${[['Ingreso', s.rev], ['Costo de mercancía', -s.cogs], ['Ganancia bruta', s.gross], ['Gasolina', -s.gas], ['Conductora', -s.driver], ['Otros gastos', -s.other], ['Aporte al fondo', -s.fund], ['Ganancia neta', s.net]].map(([l, v], i, a) => `<div class="line ${i === 2 || i === 7 ? 'tot' : ''}"><span>${l}</span><span>${money(v)}</span></div>`).join('')}</div>
  ${s.type === 'delivery' ? `<div class="card"><div>${esc(s.customer)}<br><span class="mu">${esc(s.address)}</span></div></div><button class="btn" data-act="send" data-id="${s.id}">ENVIAR DELIVERY</button>` : ''}
  <button class="btn red" data-act="sdel" data-id="${s.id}">Eliminar venta (devuelve el stock)</button>
  <button class="btn alt" data-act="go" data-v="history">Volver</button>`;
}

/* ---------- Ajustes / copias ---------- */
function vSettings() {
  const st = S.settings;
  const f = (id, l, v) => `<div><label>${l}</label><input id="${id}" inputmode="decimal" value="${v}"></div>`;
  return `<div class="card"><h3>Rentabilidad</h3><div class="row">${f('g1', 'Verde desde margen %', st.greenMin)}${f('g2', 'Rojo por debajo de %', st.redBelow)}</div>
  <h3 style="margin-top:14px">Valores por defecto</h3>
  <div class="row">${f('g3', 'Meta semanal vehículo $', st.vehicleWeekly)}${f('g4', 'Gasolina por delivery $', st.gas)}</div>
  <div class="row">${f('g5', 'Pago conductora $', st.driverPay)}${f('g6', 'Otros gastos $', st.other)}</div>
  <div class="row">${f('g7', 'Aporte fondo (pickup) $', st.fundPickup)}${f('g8', 'Aporte fondo (delivery) $', st.fundDelivery)}</div>
  <div class="row">${f('g9', '% de ganancia a reinvertir', st.reinvestPct)}${f('g10', 'Efectivo inicial $', st.initialCash)}</div>
  <button class="btn" data-act="setsave">Guardar ajustes</button></div>
  <div class="card"><h3>Copias de seguridad</h3><div class="hint">Tus datos viven solo en este iPhone. Haz una copia con frecuencia y guárdala en Archivos o iCloud.</div>
  <button class="btn" data-act="backup">Descargar copia (JSON)</button>
  <button class="btn alt" data-act="restore">Restaurar copia</button><input type="file" id="rf" accept=".json,application/json" hidden>
  <button class="btn alt" data-act="csvall">Exportar todo a CSV</button></div>
  <div class="card"><h3>Seguridad</h3><div class="hint">Bloqueo con PIN en este dispositivo.</div><button class="btn alt" data-act="pin">${st.pinHash ? 'Cambiar PIN' : 'Crear PIN'}</button>${st.pinHash ? '<button class="btn red" data-act="nopin">Quitar PIN</button>' : ''}</div>`;
}
function download(name, text, mime) {
  const blob = new Blob([text], { type: mime });
  const file = new File([blob], name, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(() => {}); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
const csvCell = v => { v = String(v ?? ''); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const toCSV = (head, rows) => '﻿' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n');
function csvSales(a) { return toCSV(['Fecha', 'Producto', 'Cantidad', 'Tipo', 'Cliente', 'Ingreso', 'Costo mercancía', 'Ganancia bruta', 'Gasolina', 'Conductora', 'Otros', 'Fondo vehículo', 'Ganancia neta', 'Margen %'],
  a.map(s => [dkey(s.date), s.name, s.qty, s.type, s.customer, s.rev, s.cogs, s.gross, s.gas, s.driver, s.other, s.fund, s.net, r2(s.margin)])); }
const csvPurch = a => toCSV(['Fecha', 'Producto', 'Cantidad', 'Total', 'Costo unitario'], a.map(s => [dkey(s.date), s.name, s.qty, s.total, r2(s.total / s.qty)]));
const csvFund = a => toCSV(['Fecha', 'Monto', 'Nota', 'Origen'], a.map(f => [dkey(f.date), f.amount, f.note, f.saleId ? 'venta' : 'manual']));

/* ---------- PIN ---------- */
async function sha(t) {
  if (crypto?.subtle) return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('bc|' + t)))].map(b => b.toString(16).padStart(2, '0')).join('');
  let h = 0; for (const c of 'bc|' + t) h = (h * 31 + c.charCodeAt(0)) | 0; return 'x' + h;
}
function showLock(mode) {
  const L = $('#lock'); L.hidden = false;
  L.innerHTML = `<h1>BUSINESS CONTROL</h1><p>${mode === 'set' ? 'Crea un PIN (mínimo 4 dígitos)' : 'Introduce tu PIN'}</p><input id="pin" type="password" inputmode="numeric" autocomplete="off"><button class="btn" id="pgo">${mode === 'set' ? 'Guardar PIN' : 'Entrar'}</button>${mode === 'set' ? '<button class="btn" style="background:transparent;color:#bcd5c8" id="pcancel">Cancelar</button>' : ''}<div id="perr" class="hint" style="color:#ffb4b4"></div>`;
  $('#pin').focus();
  $('#pgo').onclick = async () => {
    const v = $('#pin').value;
    if (mode === 'set') { if (v.length < 4) return $('#perr').textContent = 'Mínimo 4 dígitos'; S.settings.pinHash = await sha(v); save(); L.hidden = true; toast('PIN guardado'); }
    else if (await sha(v) === S.settings.pinHash) L.hidden = true; else { $('#perr').textContent = 'PIN incorrecto'; $('#pin').value = ''; }
  };
  const c = $('#pcancel'); if (c) c.onclick = () => L.hidden = true;
}

/* ---------- Eventos ---------- */
document.addEventListener('click', async e => {
  const nb = e.target.closest('#nav button'); if (nb) return go(nb.dataset.v);
  const el = e.target.closest('[data-act]'); if (!el) return;
  const id = el.dataset.id, a = el.dataset.act;
  if (a === 'go') return go(el.dataset.v);
  if (a === 'pnew') return go('products', { kind: 'pform', title: 'Nuevo producto' });
  if (a === 'pedit') return go('products', { kind: 'pform', id, title: 'Editar producto' });
  if (a === 'prestock') return go('products', { kind: 'restock', id, title: 'Reponer' });
  if (a === 'psave') {
    const name = $('#pn').value.trim(); if (!name) return toast('Falta el nombre');
    const base = { name, supplier: $('#ps').value.trim(), price: num($('#pp').value), notes: $('#pno').value.trim() };
    if (id) { const p = prod(id); Object.assign(p, base, { unitCost: num($('#pc').value), stock: num($('#pe').value) }); }
    else { const q = num($('#pq').value), t = num($('#pt').value); if (!(q > 0)) return toast('Cantidad inválida');
      const p = { id: uid(), ...base, qtyBought: q, totalCost: t, unitCost: r2(t / q * 1) === t / q ? t / q : t / q, stock: q }; S.products.push(p);
      S.purchases.push({ id: uid(), date: new Date().toISOString(), pid: p.id, name, qty: q, total: t }); }
    save(); toast('Producto guardado'); return go('products');
  }
  if (a === 'rsave') { const p = prod(id), q = num($('#rq').value), t = num($('#rt').value); if (!(q > 0)) return toast('Cantidad inválida');
    p.unitCost = (p.stock > 0 ? p.stock * p.unitCost + t : t) / (p.stock > 0 ? p.stock + q : q); p.stock = r2(p.stock + q); p.qtyBought += q; p.totalCost = r2(p.totalCost + t);
    S.purchases.push({ id: uid(), date: new Date().toISOString(), pid: id, name: p.name, qty: q, total: t }); save(); toast('Compra registrada'); return go('products'); }
  if (a === 'pdel') { if (confirm('¿Eliminar producto? Las ventas pasadas se conservan.')) { S.products = S.products.filter(p => p.id !== id); save(); go('products'); } return; }
  if (a === 'stype') { readDraft(); draft.type = el.dataset.t; draft.fund = undefined; return render(); }
  if (a === 'loc') { navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => { $('#dn').value = `https://maps.apple.com/?ll=${p.coords.latitude},${p.coords.longitude}`; toast('Ubicación añadida'); }, () => toast('No se pudo obtener la ubicación'), { enableHighAccuracy: true, timeout: 10000 }) : toast('Sin geolocalización'); return; }
  if (a === 'ssave') return saleSave();
  if (a === 'sopen') return go('history', { kind: 'sale', id, title: 'Venta' });
  if (a === 'send') return shareMsg(S.sales.find(s => s.id === id));
  if (a === 'sdel') { if (!confirm('¿Eliminar esta venta?')) return; const s = S.sales.find(x => x.id === id), p = prod(s.pid); if (p) p.stock = r2(p.stock + s.qty);
    S.sales = S.sales.filter(x => x.id !== id); S.fund = S.fund.filter(f => f.saleId !== id); save(); return go('history'); }
  if (a === 'htab') { hist.tab = el.dataset.t; return render(); }
  if (a === 'fadd' || a === 'fpay') { const v = num($('#fa').value); if (!(v > 0)) return toast('Monto inválido');
    S.fund.push({ id: uid(), date: new Date().toISOString(), amount: a === 'fpay' ? -v : v, note: $('#fn').value }); save(); toast('Registrado'); return render(); }
  if (a === 'fdel') { S.fund = S.fund.filter(f => f.id !== id); save(); return render(); }
  if (a === 'setsave') { const g = i => num($('#' + i).value), st = S.settings;
    Object.assign(st, { greenMin: g('g1'), redBelow: g('g2'), vehicleWeekly: g('g3'), gas: g('g4'), driverPay: g('g5'), other: g('g6'), fundPickup: g('g7'), fundDelivery: g('g8'), reinvestPct: g('g9'), initialCash: g('g10') }); save(); return toast('Ajustes guardados'); }
  if (a === 'backup') return download('business-control-' + dkey(new Date()) + '.json', JSON.stringify(S, null, 1), 'application/json');
  if (a === 'restore') return $('#rf').click();
  if (a === 'csv') { const t = hist.tab, ok = x => inRange(x.date) && (!hist.pid || x.pid === hist.pid);
    if (t === 'purchases') return download('compras.csv', csvPurch(S.purchases.filter(ok)), 'text/csv');
    if (t === 'fund') return download('fondo.csv', csvFund(S.fund.filter(x => inRange(x.date))), 'text/csv');
    return download('ventas.csv', csvSales(S.sales.filter(ok).filter(s => t !== 'exp' || s.type === 'delivery')), 'text/csv'); }
  if (a === 'csvall') { download('ventas.csv', csvSales(S.sales), 'text/csv'); setTimeout(() => download('compras.csv', csvPurch(S.purchases), 'text/csv'), 600); setTimeout(() => download('fondo.csv', csvFund(S.fund), 'text/csv'), 1200); return; }
  if (a === 'pin') return showLock('set');
  if (a === 'nopin') { S.settings.pinHash = ''; save(); return render(); }
});
document.addEventListener('change', e => {
  if (e.target.id !== 'rf') return;
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader(); r.onload = () => { try { const d = JSON.parse(r.result); if (!d.products || !d.sales) throw 0;
    if (confirm('Esto reemplazará los datos actuales. ¿Continuar?')) { S = { ...DEF, ...d, settings: { ...DEF.settings, ...d.settings } }; save(); toast('Copia restaurada'); go('home'); } } catch (x) { toast('Archivo no válido'); } };
  r.readAsText(f);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) window._hid = Date.now(); else if (S.settings.pinHash && Date.now() - (window._hid || 0) > 300000) showLock('ask'); });

/* ---------- Arranque ---------- */
if (S.settings.pinHash) showLock('ask');
if (navigator.storage?.persist) navigator.storage.persist();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
render();
