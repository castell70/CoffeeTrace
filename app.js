import jsPDF from 'https://esm.sh/jspdf@2.5.1';
import QRCode from 'https://esm.sh/qrcode@1.5.1';
import { Chart, registerables } from 'https://esm.sh/chart.js@4.4.0';
Chart.register(...registerables);

const STORAGE_KEY = 'cafe-trace-sim-v1';

const todayISO = () => new Date().toISOString().slice(0, 10);
const id = () => Math.random().toString(36).slice(2, 10);

const defaultData = {
  organizations: [],
  farms: [],
  lots: [],
  events: [],
  packages: [],
  company: { name: '', address: '', taxId: '', contact: '' }
};

let db = loadDB();

function loadDB() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : structuredClone(defaultData);
  } catch {
    return structuredClone(defaultData);
  }
}

function saveDB() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  renderAll();
}

function showToast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2500);
}

// Message box: alert + confirm promise wrapper
function showMessageBox({ title = 'Aviso', message = '', showCancel = false } = {}) {
  return new Promise((resolve) => {
    const modal = document.getElementById('messageBox');
    const body = document.getElementById('messageBody');
    const titleEl = document.getElementById('messageTitle');
    const ok = document.getElementById('messageOk');
    const cancel = document.getElementById('messageCancel');
    const close = document.getElementById('messageClose');

    if (!modal || !body || !ok) return resolve(false);

    titleEl.textContent = title;
    body.innerHTML = String(message);
    if (showCancel) cancel.classList.remove('hidden'); else cancel.classList.add('hidden');

    function cleanup() {
      modal.classList.add('hidden');
      ok.removeEventListener('click', onOk);
      cancel.removeEventListener('click', onCancel);
      close.removeEventListener('click', onCancel);
      document.removeEventListener('keydown', onKey);
    }
    function onOk() { cleanup(); resolve(true); }
    function onCancel() { cleanup(); resolve(false); }
    function onKey(e) {
      if (e.key === 'Escape') { onCancel(); }
      if (e.key === 'Enter') { onOk(); }
    }

    ok.addEventListener('click', onOk);
    cancel.addEventListener('click', onCancel);
    close.addEventListener('click', onCancel);
    document.addEventListener('keydown', onKey);

    modal.classList.remove('hidden');
    ok.focus();
  });
}

function safeText(v) {
  return (v ?? '').toString().replace(/[&<>"']/g, s => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[s]));
}

function orgTypeLabel(type) {
  return {
    producer: 'Productor',
    mill: 'Beneficio',
    roaster: 'Tostador',
    exporter: 'Exportador',
    distributor: 'Distribuidor',
    retailer: 'Comercial'
  }[type] || type;
}

function lotTypeLabel(type) {
  return {
    cherry: 'Cherry', parchment: 'Parchment', green: 'Green', roasted: 'Roasted', packaged: 'Packaged'
  }[type] || type;
}

function stageLabel(stage) {
  return {
    harvest: 'Cosecha', processing: 'Beneficiado', drying: 'Secado', milling: 'Trilla / Clasificación', roasting: 'Tueste', packaging: 'Empaque'
  }[stage] || stage;
}

function eventLabel(type) {
  return {
    harvest: 'Cosecha', wash: 'Lavado', ferment: 'Fermentación', dry: 'Secado', mill: 'Trilla / Clasificación', roast: 'Tueste', pack: 'Empaque', ship: 'Despacho'
  }[type] || type;
}

function getOrg(orgId) { return db.organizations.find(o => o.id === orgId); }
function getFarm(farmId) { return db.farms.find(f => f.id === farmId); }
function getLot(lotId) { return db.lots.find(l => l.id === lotId); }

function populateSelect(selectId, items, placeholder, mapFn) {
  const el = document.getElementById(selectId);
  if (!el) return;
  const opts = ['<option value="">' + safeText(placeholder) + '</option>']
    .concat(items.map(item => {
      const mapped = mapFn(item);
      return `<option value="${safeText(mapped.value)}">${safeText(mapped.label)}</option>`;
    }));
  el.innerHTML = opts.join('');
}

function renderHero() {
  document.getElementById('heroKpis').innerHTML = [
    { value: db.organizations.length, label: 'Actores' },
    { value: db.farms.length, label: 'Fincas' },
    { value: db.lots.length, label: 'Lotes' },
    { value: db.packages.length, label: 'Bolsas finales' }
  ].map(k => `<div class="kpi"><div class="value">${k.value}</div><div class="label">${k.label}</div></div>`).join('');

  document.getElementById('statsRow').innerHTML = [
    { value: db.events.length, label: 'Eventos registrados' },
    { value: db.lots.filter(l => l.stage === 'roasting' || l.stage === 'packaging').length, label: 'Lotes en valor agregado' },
    { value: db.organizations.filter(o => o.type === 'producer').length, label: 'Productores' },
    { value: db.packages.length ? 'Activa' : 'Pendiente', label: 'Consulta pública' }
  ].map(k => `<div class="mini"><strong>${safeText(k.value)}</strong><span>${safeText(k.label)}</span></div>`).join('');
}

function renderOrganizations() {
  const list = document.getElementById('orgList');
  if (!db.organizations.length) {
    list.innerHTML = '<div class="empty">Aún no hay actores registrados.</div>';
  } else {
    list.innerHTML = db.organizations.map(o => `
      <div class="card">
        <div class="card-top">
          <div>
            <h4>${safeText(o.name)}</h4>
            <p>${safeText(o.country || '')} ${o.region ? '· ' + safeText(o.region) : ''}</p>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <span class="badge">${safeText(orgTypeLabel(o.type))}</span>
            <button class="btn ghost" style="padding:8px 10px; font-weight:600;" onclick="editOrg('${safeText(o.id)}')" title="Editar actor">✎</button>
            <button class="btn ghost" style="padding:8px 10px; font-weight:600;" onclick="deleteOrg('${safeText(o.id)}')" title="Eliminar actor">🗑</button>
          </div>
        </div>
        <p>${safeText(o.address || 'Sin dirección registrada')}</p>
        <p style="margin-top:8px; color:var(--muted); font-size:0.92rem;">${o.email ? '✉ ' + safeText(o.email) : ''} ${o.phone ? '&nbsp;📞 ' + safeText(o.phone) : ''}</p>
      </div>
    `).join('');
  }

  populateSelect('farmOrgSelect', db.organizations, 'Selecciona organización', o => ({ value: o.id, label: `${o.name} · ${orgTypeLabel(o.type)}` }));
  populateSelect('lotOrgSelect', db.organizations, 'Selecciona organización', o => ({ value: o.id, label: `${o.name} · ${orgTypeLabel(o.type)}` }));
  populateSelect('eventOrgSelect', db.organizations, 'Selecciona organización', o => ({ value: o.id, label: `${o.name} · ${orgTypeLabel(o.type)}` }));
}

function renderFarms() {
  const list = document.getElementById('farmList');
  if (!db.farms.length) {
    list.innerHTML = '<div class="empty">Aún no hay fincas registradas.</div>';
  } else {
    list.innerHTML = db.farms.map(f => {
      const org = getOrg(f.organizationId);
      return `
        <div class="card">
          <div class="card-top">
            <div>
              <h4>${safeText(f.name)}</h4>
              <p>${safeText(f.municipality || 'Municipio no indicado')} ${f.altitude ? '· ' + safeText(f.altitude + ' msnm') : ''}</p>
            </div>
            <div style="display:flex; gap:8px; align-items:center;">
              <span class="badge success">${safeText(f.variety || 'Variedad')}</span>
              <button class="btn ghost" style="padding:8px 10px; font-weight:600;" onclick="editFarm('${safeText(f.id)}')" title="Editar finca">✎</button>
              <button class="btn ghost" style="padding:8px 10px; font-weight:600;" onclick="deleteFarm('${safeText(f.id)}')" title="Eliminar finca">🗑</button>
            </div>
          </div>
          <p>Propietario: ${safeText(org ? org.name : 'Sin organización')}</p>
          <p>Área: ${safeText(f.area || 'N/D')} ha · Registro: ${safeText(f.registryNumber || 'N/D')}</p>
          <p style="margin-top:8px; color:var(--muted); font-size:0.92rem;">Contacto: ${safeText(f.contactPerson || 'N/D')}</p>
        </div>
      `;
    }).join('');
  }
  populateSelect('lotFarmSelect', db.farms, 'Selecciona finca', f => ({ value: f.id, label: f.name }));
}

function renderLots() {
  const list = document.getElementById('lotList');
  if (!db.lots.length) {
    list.innerHTML = '<div class="empty">Aún no hay lotes registrados.</div>';
  } else {
    list.innerHTML = db.lots.map(l => {
      const org = getOrg(l.organizationId);
      const farm = getFarm(l.farmId);
      const eventCount = db.events.filter(e => e.lotId === l.id).length;
      return `
        <div class="card">
          <div class="card-top">
            <div>
              <h4>${safeText(l.code)}</h4>
              <p>${safeText(lotTypeLabel(l.type))} · ${safeText(stageLabel(l.stage))}</p>
            </div>
            <div style="display:flex; gap:8px; align-items:center;">
              <span class="badge">${safeText(l.weight)} kg</span>
              <button class="btn ghost" style="padding:8px 10px; font-weight:600;" onclick="editLot('${safeText(l.id)}')" title="Editar lote">✎</button>
              <button class="btn ghost" style="padding:8px 10px; font-weight:600;" onclick="deleteLot('${safeText(l.id)}')" title="Eliminar lote">🗑</button>
            </div>
          </div>
          <p>Responsable: ${safeText(org ? org.name : 'Sin organización')}</p>
          <p>Finca: ${safeText(farm ? farm.name : 'No asociada')}</p>
          <p>Eventos registrados: ${eventCount}</p>
          ${l.notes ? `<p>${safeText(l.notes)}</p>` : ''}
        </div>
      `;
    }).join('');
  }
  populateSelect('eventLotSelect', db.lots, 'Selecciona lote', l => ({ value: l.id, label: `${l.code} · ${lotTypeLabel(l.type)}` }));
  populateSelect('packageLotSelect', db.lots, 'Selecciona lote', l => ({ value: l.id, label: `${l.code} · ${stageLabel(l.stage)}` }));
}

// Edit and delete helpers for lots
window.editLot = function(lotId) {
  const lot = db.lots.find(l => l.id === lotId);
  if (!lot) return;
  const form = document.getElementById('lotForm');
  if (!form) return;

  // ensure selects populated
  populateSelect('lotOrgSelect', db.organizations, 'Selecciona organización', o => ({ value: o.id, label: `${o.name} · ${orgTypeLabel(o.type)}` }));
  populateSelect('lotFarmSelect', db.farms, 'Selecciona finca', f => ({ value: f.id, label: f.name }));

  form.querySelector('input[name="code"]').value = lot.code || '';
  form.querySelector('select[name="type"]').value = lot.type || 'cherry';
  form.querySelector('select[name="stage"]').value = lot.stage || 'harvest';
  form.querySelector('input[name="weight"]').value = lot.weight || '';
  form.querySelector('select[name="organizationId"]').value = lot.organizationId || '';
  form.querySelector('select[name="farmId"]').value = lot.farmId || '';
  form.querySelector('textarea[name="notes"]').value = lot.notes || '';

  // set hidden id for edit mode
  let hid = form.querySelector('input[name="id"]');
  if (!hid) {
    hid = document.createElement('input');
    hid.type = 'hidden';
    hid.name = 'id';
    form.appendChild(hid);
  }
  hid.value = lot.id;

  // navigate to lots section
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.section === 'lots'));
  document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
  document.getElementById('lots').classList.remove('hidden');

  form.querySelector('input[name="code"]').focus();
};

window.deleteLot = async function(lotId) {
  const ok = await showMessageBox({ title: 'Confirmar eliminación', message: '¿Eliminar este lote? Los eventos asociados mantendrán la referencia vacía.', showCancel: true });
  if (!ok) return;
  db.lots = db.lots.filter(l => l.id !== lotId);
  // clear lot references in events and packages
  db.events.forEach(ev => { if (ev.lotId === lotId) ev.lotId = ''; });
  db.packages.forEach(p => { if (p.lotId === lotId) p.lotId = ''; });
  saveDB();
  showToast('Lote eliminado.');
};

function renderPackages() {
  const list = document.getElementById('packageList');
  if (!db.packages.length) {
    list.innerHTML = '<div class="empty">Aún no hay productos empacados.</div>';
  } else {
    list.innerHTML = db.packages.map(p => {
      const lot = getLot(p.lotId);
      return `
        <div class="card">
          <div class="card-top">
            <div>
              <h4>${safeText(p.packageCode)}</h4>
              <p>${safeText(p.sku)} · ${safeText(p.netWeight)} g</p>
            </div>
            <div style="display:flex; gap:8px; align-items:center;">
              <span class="badge warning">QR listo</span>
              <button class="btn ghost" style="padding:8px 10px; font-weight:600;" onclick="editPackage('${safeText(p.id)}')" title="Editar producto">✎</button>
              <button class="btn ghost" style="padding:8px 10px; font-weight:600;" onclick="deletePackage('${safeText(p.id)}')" title="Eliminar producto">🗑</button>
            </div>
          </div>
          <p>Lote base: ${safeText(lot ? lot.code : 'Sin lote')}</p>
          <p>Empaque: ${safeText(p.packagingDate || 'N/D')}</p>
          <div class="actions"><button class="btn ghost" onclick="showPublicByCode('${safeText(p.packageCode)}')">Ver experiencia pública</button></div>
        </div>
      `;
    }).join('');
  }
}

// Edit and delete helpers for packages
window.editPackage = function(pkgId) {
  const pkg = db.packages.find(p => p.id === pkgId);
  if (!pkg) return;
  const form = document.getElementById('packageForm');
  if (!form) return;

  // ensure lot select is populated
  populateSelect('packageLotSelect', db.lots, 'Selecciona lote', l => ({ value: l.id, label: `${l.code} · ${stageLabel(l.stage)}` }));

  form.querySelector('select[name="lotId"]').value = pkg.lotId || '';
  form.querySelector('input[name="sku"]').value = pkg.sku || '';
  form.querySelector('input[name="packageCode"]').value = pkg.packageCode || '';
  form.querySelector('input[name="netWeight"]').value = pkg.netWeight || '';
  form.querySelector('input[name="roastDate"]').value = pkg.roastDate || '';
  form.querySelector('input[name="packagingDate"]').value = pkg.packagingDate || '';

  // set hidden id for edit mode
  let hid = form.querySelector('input[name="id"]');
  if (!hid) {
    hid = document.createElement('input');
    hid.type = 'hidden';
    hid.name = 'id';
    form.appendChild(hid);
  }
  hid.value = pkg.id;

  // navigate to packaging section and focus sku
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.section === 'packaging'));
  document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
  document.getElementById('packaging').classList.remove('hidden');
  form.querySelector('input[name="sku"]').focus();
};

window.deletePackage = async function(pkgId) {
  const ok = await showMessageBox({ title: 'Confirmar eliminación', message: '¿Eliminar este producto empacado?', showCancel: true });
  if (!ok) return;
  db.packages = db.packages.filter(p => p.id !== pkgId);
  saveDB();
  showToast('Producto empacado eliminado.');
};

function renderTrace(code) {
  const view = document.getElementById('traceView');
  const lot = db.lots.find(l => l.code.toLowerCase() === code.toLowerCase());
  if (!lot) {
    view.innerHTML = '<div class="empty">No se encontró un lote con ese código.</div>';
    return;
  }
  const org = getOrg(lot.organizationId);
  const farm = getFarm(lot.farmId);
  const events = db.events.filter(e => e.lotId === lot.id).sort((a,b) => a.date.localeCompare(b.date));
  view.innerHTML = `
    <div class="card">
      <div class="card-top">
        <div>
          <h4>${safeText(lot.code)}</h4>
          <p>${safeText(lotTypeLabel(lot.type))} · ${safeText(stageLabel(lot.stage))}</p>
        </div>
        <span class="badge success">Trazable</span>
      </div>
      <p>Organización: ${safeText(org ? org.name : 'Sin dato')}</p>
      <p>Finca: ${safeText(farm ? farm.name : 'Sin dato')}</p>
      <p>Peso actual: ${safeText(lot.weight)} kg</p>
    </div>
    ${events.length ? events.map(e => {
      const eOrg = getOrg(e.organizationId);
      // add edit and delete buttons for each event
      return `<div class="timeline-item" id="event-${safeText(e.id)}">
        <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
          <div style="flex:1;">
            <h5 style="margin:0 0 6px;">${safeText(eventLabel(e.type))}</h5>
            <p style="margin:0 2px 4px;">Fecha: ${safeText(e.date)}</p>
            <p style="margin:0 2px 4px;">Actor: ${safeText(eOrg ? eOrg.name : 'Sin dato')}</p>
            <p style="margin:4px 0 0; color:var(--muted);">${safeText(e.notes || 'Sin detalle adicional')}</p>
          </div>
          <div style="margin-left:12px; display:flex; flex-direction:column; gap:8px; align-items:flex-end;">
            <button class="btn ghost" style="padding:8px 10px;" onclick="editEvent('${safeText(e.id)}')" title="Editar evento">✎</button>
            <button class="btn ghost" style="padding:8px 10px;" onclick="deleteEvent('${safeText(e.id)}')" title="Eliminar evento">🗑</button>
          </div>
        </div>
      </div>`;
    }).join('') : '<div class="empty">Este lote aún no tiene eventos detallados.</div>'}
  `;
}

window.showPublicByCode = function(code) {
  document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
  document.getElementById('public').classList.remove('hidden');
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.section === 'public'));
  document.getElementById('publicSearch').value = code;
  renderPublic(code);
};

async function renderPublic(code) {
  const result = document.getElementById('publicResult');
  const pkg = db.packages.find(p => p.packageCode.toLowerCase() === code.toLowerCase());
  if (!pkg) {
    result.innerHTML = '<div class="empty" style="margin-top:14px;">No se encontró una bolsa con ese código.</div>';
    return;
  }
  const lot = getLot(pkg.lotId);
  const org = lot ? getOrg(lot.organizationId) : null;
  const farm = lot ? getFarm(lot.farmId) : null;
  const events = lot ? db.events.filter(e => e.lotId === lot.id).sort((a,b) => a.date.localeCompare(b.date)) : [];

  // Build a compact traceability payload to encode in the QR
  const payload = {
    packageCode: pkg.packageCode,
    sku: pkg.sku,
    netWeight: pkg.netWeight,
    packagingDate: pkg.packagingDate || '',
    roastDate: pkg.roastDate || '',
    lot: lot ? { code: lot.code, type: lot.type, stage: lot.stage, weight: lot.weight } : null,
    farm: farm ? { name: farm.name, municipality: farm.municipality, altitude: farm.altitude } : null,
    organization: org ? { name: org.name, type: org.type, country: org.country } : null,
    events: events.map(e => ({ type: e.type, date: e.date, organization: getOrg(e.organizationId)?.name || '', notes: e.notes || '' }))
  };

  result.innerHTML = `
    <div class="public-view">
      <div class="public-head">
        <div>
          <h3 style="margin:0 0 8px;">Bolsa ${safeText(pkg.packageCode)}</h3>
          <p style="margin:0; color:var(--muted);">SKU: ${safeText(pkg.sku)} · ${safeText(pkg.netWeight)} g</p>
          <div class="pill-row">
            <span class="badge">Origen verificado</span>
            <span class="badge success">Trazabilidad visible</span>
          </div>
        </div>
        <div class="qr-box" aria-label="QR de trazabilidad"></div>
      </div>

      <div class="stats-row">
        <div class="mini"><strong>${safeText(farm ? farm.name : 'N/D')}</strong><span>Finca</span></div>
        <div class="mini"><strong>${safeText(org ? org.name : 'N/D')}</strong><span>Actor actual</span></div>
        <div class="mini"><strong>${safeText(lot ? lotTypeLabel(lot.type) : 'N/D')}</strong><span>Tipo de lote</span></div>
        <div class="mini"><strong>${safeText(pkg.packagingDate || 'N/D')}</strong><span>Fecha de empaque</span></div>
      </div>

      <div style="margin-top:18px; display:grid; gap:10px;">
        <div class="timeline-item"><h5>Resumen del producto</h5><p>Lote: ${safeText(lot ? lot.code : 'N/D')}</p><p>Fecha de tueste: ${safeText(pkg.roastDate || 'No registrada')}</p><p>Peso neto: ${safeText(pkg.netWeight)} g</p></div>
        ${events.map(e => {
          const eOrg = getOrg(e.organizationId);
          return `<div class="timeline-item"><h5>${safeText(eventLabel(e.type))}</h5><p>Fecha: ${safeText(e.date)}</p><p>Responsable: ${safeText(eOrg ? eOrg.name : 'Sin dato')}</p><p>${safeText(e.notes || 'Sin detalle adicional')}</p></div>`;
        }).join('')}
      </div>
    </div>
  `;

  // Render QR inside the qr-box using a canvas (avoids data URL images)
  try {
    const qrBox = result.querySelector('.qr-box');
    if (qrBox) {
      // clear previous content
      qrBox.innerHTML = '';
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      // ensure a sensible size for mobile and desktop
      const size = 140;
      canvas.width = size;
      canvas.height = size;
      qrBox.appendChild(canvas);

      const qrText = JSON.stringify(payload);
      // Use qrcode library to render to canvas
      await QRCode.toCanvas(canvas, qrText, { width: size, margin: 1, color: { dark: '#2d2018', light: '#ffffff' } });

      // add a visually-hidden text node for screen readers describing the QR content
      const sr = document.createElement('div');
      sr.style.position = 'absolute';
      sr.style.left = '-9999px';
      sr.style.width = '1px';
      sr.style.height = '1px';
      sr.style.overflow = 'hidden';
      sr.textContent = `QR con trazabilidad: ${pkg.packageCode}, lote ${lot ? lot.code : 'N/D'}`;
      qrBox.appendChild(sr);
    }
  } catch (err) {
    // fallback: show a simple placeholder if QR generation fails
    const qrBox = result.querySelector('.qr-box');
    if (qrBox) {
      qrBox.innerHTML = '<div style="padding:8px; color:var(--muted); font-size:0.9rem;">No fue posible generar el QR.</div>';
    }
    console.error('QR generation error', err);
  }
}

function renderCompany() {
  // populate company form fields if present
  const c = db.company || {};
  const nameEl = document.getElementById('companyName');
  if (nameEl) nameEl.value = c.name || '';
  const addrEl = document.getElementById('companyAddress');
  if (addrEl) addrEl.value = c.address || '';
  const taxEl = document.getElementById('companyTax');
  if (taxEl) taxEl.value = c.taxId || '';
  const contactEl = document.getElementById('companyContact');
  if (contactEl) contactEl.value = c.contact || '';
}

/* Charts for executive summary */
let __charts = { orgs: null, lots: null };

function countsBy(array, keyFn) {
  const m = new Map();
  array.forEach(item => {
    const k = keyFn(item) || 'N/D';
    m.set(k, (m.get(k) || 0) + 1);
  });
  return Array.from(m.entries()).sort((a,b) => b[1]-a[1]);
}

function ensureCharts() {
  // initialize charts if canvases exist and not created yet
  const orgCanvas = document.getElementById('chartOrgs');
  const lotCanvas = document.getElementById('chartLots');
  if (orgCanvas && !__charts.orgs) {
    __charts.orgs = new Chart(orgCanvas.getContext('2d'), {
      type: 'doughnut',
      data: { labels: [], datasets: [{ data: [], backgroundColor: ['#6f4e37','#9b6b43','#c79a6b','#2f7d4f','#c07a18','#b14444'] }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth:10 } } } }
    });
  }
  if (lotCanvas && !__charts.lots) {
    __charts.lots = new Chart(lotCanvas.getContext('2d'), {
      type: 'bar',
      data: { labels: [], datasets: [{ label: 'Lotes', data: [], backgroundColor: '#9b6b43' }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: 'bottom', labels: { boxWidth: 10 } }
        },
        scales: {
          // ensure long category labels wrap to up to two lines
          x: {
            ticks: {
              maxRotation: 0,
              autoSkip: false,
              callback: function(tickValue, index, ticks) {
                // Chart v4 passes a TickItem / context; obtain label robustly
                const label = (this.getLabelForValue && typeof this.getLabelForValue === 'function')
                  ? this.getLabelForValue(tickValue)
                  : (tickValue && tickValue.label) ? tickValue.label : String(tickValue || '');
                const str = String(label);
                const maxLen = 16; // maximum chars before breaking to second line
                if (str.length <= maxLen) return str;
                // try to split on space near the middle for nicer breaks
                const mid = Math.floor(str.length / 2);
                // find nearest space before/after mid
                let splitIndex = str.lastIndexOf(' ', mid);
                if (splitIndex < 4) splitIndex = str.indexOf(' ', mid);
                if (splitIndex === -1 || splitIndex >= str.length - 2) splitIndex = Math.min(maxLen, Math.max(4, mid));
                return [str.slice(0, splitIndex).trim(), str.slice(splitIndex).trim()];
              }
            }
          },
          y: { beginAtZero: true, precision: 0 }
        }
      }
    });
  }
}

function renderCharts() {
  ensureCharts();
  // organizations by type
  if (__charts.orgs) {
    const rows = countsBy(db.organizations, o => orgTypeLabel(o.type));
    __charts.orgs.data.labels = rows.map(r => r[0]);
    __charts.orgs.data.datasets[0].data = rows.map(r => r[1]);
    __charts.orgs.update();
  }
  // lots by stage
  if (__charts.lots) {
    const rows = countsBy(db.lots, l => stageLabel(l.stage));
    __charts.lots.data.labels = rows.map(r => r[0]);
    __charts.lots.data.datasets[0].data = rows.map(r => r[1]);
    __charts.lots.update();
  }
}

function renderAll() {
  renderHero();
  renderOrganizations();
  renderFarms();
  renderLots();
  renderPackages();
  renderCompany();
  // update charts after DOM/UI updates
  try { renderCharts(); } catch (e) { /* fail silently if charts not available */ }
}

/* UI wiring */
document.querySelectorAll('.nav button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
    document.getElementById(btn.dataset.section).classList.remove('hidden');
  });
});

document.getElementById('orgForm').addEventListener('submit', e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const existingId = (fd.get('id') || '').toString().trim();
  const payload = {
    name: fd.get('name').toString().trim(),
    type: fd.get('type').toString(),
    country: fd.get('country').toString().trim(),
    region: fd.get('region').toString().trim(),
    address: fd.get('address').toString().trim(),
    email: (fd.get('email') || '').toString().trim(),
    phone: (fd.get('phone') || '').toString().trim()
  };

  if (existingId) {
    // edit existing
    const idx = db.organizations.findIndex(o => o.id === existingId);
    if (idx !== -1) {
      db.organizations[idx] = { ...db.organizations[idx], ...payload };
      showToast('Actor actualizado correctamente.');
    }
  } else {
    // new
    db.organizations.push({ id: id(), ...payload });
    showToast('Actor registrado correctamente.');
  }

  e.target.reset();
  // hide cancel edit if visible
  document.getElementById('orgCancelEdit')?.classList.add('hidden');
  saveDB();
});

document.getElementById('farmForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  if (!fd.get('organizationId')) {
    await showMessageBox({ title: 'Validación', message: 'Selecciona una organización para la finca.' });
    return;
  }

  const existingId = (fd.get('id') || '').toString().trim();
  const farmPayload = {
    organizationId: fd.get('organizationId').toString(),
    name: fd.get('name').toString().trim(),
    municipality: fd.get('municipality').toString().trim(),
    altitude: fd.get('altitude').toString().trim(),
    registryNumber: (fd.get('registryNumber') || '').toString().trim(),
    contactPerson: (fd.get('contactPerson') || '').toString().trim(),
    variety: fd.get('variety').toString().trim(),
    area: fd.get('area').toString().trim()
  };

  if (existingId) {
    // update existing farm
    const idx = db.farms.findIndex(f => f.id === existingId);
    if (idx !== -1) {
      db.farms[idx] = { ...db.farms[idx], ...farmPayload };
      showToast('Finca actualizada correctamente.');
    } else {
      // fallback: if id not found, create new
      db.farms.push({ id: id(), ...farmPayload });
      showToast('Finca registrada correctamente.');
    }
  } else {
    // create new farm
    db.farms.push({ id: id(), ...farmPayload });
    showToast('Finca registrada correctamente.');
  }

  // reset form and remove edit id if present
  e.target.reset();
  const hid = e.target.querySelector('input[name="id"]');
  if (hid) hid.remove();
  // hide generic cancel-edit button if visible
  document.getElementById('orgCancelEdit')?.classList.add('hidden');

  saveDB();
});

document.getElementById('lotForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const code = fd.get('code').toString().trim();
  const existingId = (fd.get('id') || '').toString().trim();

  // validation: unique code except when editing the same lot
  const duplicate = db.lots.find(l => l.code.toLowerCase() === code.toLowerCase());
  if (duplicate && (!existingId || duplicate.id !== existingId)) {
    await showMessageBox({ title: 'Validación', message: 'Ese código de lote ya existe.' });
    return;
  }
  if (!fd.get('organizationId')) {
    await showMessageBox({ title: 'Validación', message: 'Selecciona la organización responsable del lote.' });
    return;
  }

  const payload = {
    code,
    type: fd.get('type').toString(),
    stage: fd.get('stage').toString(),
    weight: fd.get('weight').toString().trim(),
    organizationId: fd.get('organizationId').toString(),
    farmId: fd.get('farmId').toString(),
    notes: fd.get('notes').toString().trim()
  };

  if (existingId) {
    // update existing lot
    const idx = db.lots.findIndex(l => l.id === existingId);
    if (idx !== -1) {
      db.lots[idx] = { ...db.lots[idx], ...payload };
      showToast('Lote actualizado correctamente.');
    } else {
      // fallback: create new if not found
      db.lots.push({ id: id(), ...payload });
      showToast('Lote registrado correctamente.');
    }
  } else {
    // create new lot
    db.lots.push({ id: id(), ...payload });
    showToast('Lote creado correctamente.');
  }

  // reset form and remove edit id if present
  e.target.reset();
  const hid = e.target.querySelector('input[name="id"]');
  if (hid) hid.remove();
  saveDB();
});

document.getElementById('eventForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  if (!fd.get('lotId')) {
    await showMessageBox({ title: 'Validación', message: 'Selecciona un lote.' });
    return;
  }
  db.events.push({
    id: id(),
    lotId: fd.get('lotId').toString(),
    type: fd.get('type').toString(),
    date: fd.get('date').toString() || todayISO(),
    organizationId: fd.get('organizationId').toString(),
    notes: fd.get('notes').toString().trim()
  });
  e.target.reset();
  saveDB();
  showToast('Evento de trazabilidad guardado.');
});

document.getElementById('packageForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const packageCode = fd.get('packageCode').toString().trim();
  if (db.packages.some(p => p.packageCode.toLowerCase() === packageCode.toLowerCase())) {
    await showMessageBox({ title: 'Validación', message: 'Ese código de bolsa ya existe.' });
    return;
  }
  db.packages.push({
    id: id(),
    lotId: fd.get('lotId').toString(),
    sku: fd.get('sku').toString().trim(),
    packageCode,
    netWeight: fd.get('netWeight').toString().trim(),
    roastDate: fd.get('roastDate').toString(),
    packagingDate: fd.get('packagingDate').toString() || todayISO()
  });
  e.target.reset();
  saveDB();
  showToast('Producto empacado creado.');
});

document.getElementById('traceBtn').addEventListener('click', async () => {
  const code = document.getElementById('traceSearch').value.trim();
  if (!code) { await showMessageBox({ title: 'Validación', message: 'Ingresa un código de lote.' }); return; }
  renderTrace(code);
});

document.getElementById('publicBtn').addEventListener('click', async () => {
  const code = document.getElementById('publicSearch').value.trim();
  if (!code) { await showMessageBox({ title: 'Validación', message: 'Ingresa un código de bolsa.' }); return; }
  renderPublic(code);
});

document.getElementById('loadDemoBtn').addEventListener('click', () => {
  db = {
    organizations: [
      { id: 'org1', name: 'Finca y Productor El Mirador', type: 'producer', country: 'El Salvador', region: 'Apaneca-Ilamatepec', address: 'Ataco, Ahuachapán' },
      { id: 'org2', name: 'Beneficio Santa Rosa', type: 'mill', country: 'El Salvador', region: 'Sonsonate', address: 'Juayúa, Sonsonate' },
      { id: 'org3', name: 'Tostaduría Altura', type: 'roaster', country: 'El Salvador', region: 'San Salvador', address: 'San Salvador' },
      { id: 'org4', name: 'Casa Café Boutique', type: 'retailer', country: 'El Salvador', region: 'La Libertad', address: 'Santa Tecla' }
    ],
    farms: [
      { id: 'farm1', organizationId: 'org1', name: 'Finca El Mirador', municipality: 'Ataco', altitude: '1450', variety: 'Bourbon', area: '6.5' }
    ],
    lots: [
      { id: 'lot1', code: 'SV-2026-0001', type: 'cherry', stage: 'harvest', weight: '1250', organizationId: 'org1', farmId: 'farm1', notes: 'Lote de cosecha manual, selección madura.' },
      { id: 'lot2', code: 'SV-2026-0001-R', type: 'roasted', stage: 'roasting', weight: '780', organizationId: 'org3', farmId: 'farm1', notes: 'Tueste medio para espresso y filtrado.' },

      // Additional lots for new packed products
      { id: 'lot3', code: 'SV-2026-0002', type: 'parchment', stage: 'processing', weight: '950', organizationId: 'org1', farmId: 'farm1', notes: 'Selección por tamaño y densidad.' },
      { id: 'lot4', code: 'SV-2026-0003-R', type: 'roasted', stage: 'roasting', weight: '420', organizationId: 'org3', farmId: 'farm1', notes: 'Tueste claro para origen filtrado.' },
      { id: 'lot5', code: 'SV-2026-0004', type: 'green', stage: 'milling', weight: '600', organizationId: 'org2', farmId: 'farm1', notes: 'Lote para mezcla de exportación.' }
    ],
    events: [
      { id: 'e1', lotId: 'lot1', type: 'harvest', date: '2026-01-16', organizationId: 'org1', notes: 'Cosecha manual en punto óptimo de maduración.' },
      { id: 'e2', lotId: 'lot1', type: 'wash', date: '2026-01-17', organizationId: 'org2', notes: 'Proceso lavado con clasificación por densidad.' },
      { id: 'e3', lotId: 'lot1', type: 'dry', date: '2026-01-29', organizationId: 'org2', notes: 'Secado en camas africanas durante 12 días.' },
      { id: 'e4', lotId: 'lot2', type: 'roast', date: '2026-02-09', organizationId: 'org3', notes: 'Tueste medio, desarrollo balanceado para notas dulces.' },
      { id: 'e5', lotId: 'lot2', type: 'pack', date: '2026-02-10', organizationId: 'org4', notes: 'Empaque en bolsa trilaminada con válvula.' },

      // Events for lot3 (parchment -> processed -> dried -> milled -> roasted -> packed)
      { id: 'e6', lotId: 'lot3', type: 'harvest', date: '2026-02-01', organizationId: 'org1', notes: 'Cosecha temprana; buena uniformidad.' },
      { id: 'e7', lotId: 'lot3', type: 'wash', date: '2026-02-02', organizationId: 'org2', notes: 'Lavado y fermentación controlada.' },
      { id: 'e8', lotId: 'lot3', type: 'dry', date: '2026-02-14', organizationId: 'org2', notes: 'Secado hasta humedad objetivo.' },
      { id: 'e9', lotId: 'lot3', type: 'mill', date: '2026-02-16', organizationId: 'org2', notes: 'Trilla y clasificación por densidad.' },
      { id: 'e10', lotId: 'lot3', type: 'roast', date: '2026-03-01', organizationId: 'org3', notes: 'Tueste medio-ligero para notas florales.' },
      { id: 'e11', lotId: 'lot3', type: 'pack', date: '2026-03-02', organizationId: 'org4', notes: 'Empaque retail 250g con etiqueta de origen.' },

      // Events for lot4 (already roasted lot for single origin)
      { id: 'e12', lotId: 'lot4', type: 'roast', date: '2026-02-15', organizationId: 'org3', notes: 'Tueste claro, enfoque en acidez y frutos rojos.' },
      { id: 'e13', lotId: 'lot4', type: 'pack', date: '2026-02-16', organizationId: 'org4', notes: 'Bolsa de 250g etiqueta single origin.' },

      // Events for lot5 (green lot processed and exported/packed)
      { id: 'e14', lotId: 'lot5', type: 'mill', date: '2026-01-25', organizationId: 'org2', notes: 'Trilla y preparación para venta en verde.' },
      { id: 'e15', lotId: 'lot5', type: 'pack', date: '2026-02-05', organizationId: 'org4', notes: 'Empaque de muestra verde para cliente exportador.' }
    ],
    packages: [
      { id: 'pkg1', lotId: 'lot2', sku: 'BOURBON-340G', packageCode: 'PKG-2026-0001', netWeight: '340', roastDate: '2026-02-09', packagingDate: '2026-02-10' },

      // Three additional packed products with full traceability
      { id: 'pkg2', lotId: 'lot3', sku: 'ELMIRADOR-250G', packageCode: 'PKG-2026-0002', netWeight: '250', roastDate: '2026-03-01', packagingDate: '2026-03-02' },
      { id: 'pkg3', lotId: 'lot4', sku: 'SINGLE-250G', packageCode: 'PKG-2026-0003', netWeight: '250', roastDate: '2026-02-15', packagingDate: '2026-02-16' },
      { id: 'pkg4', lotId: 'lot5', sku: 'GREEN-SAMPLE-500G', packageCode: 'PKG-2026-0004', netWeight: '500', roastDate: '', packagingDate: '2026-02-05' }
    ],
    company: { name: 'Coffe Trace S.A.', address: 'Calle Principal 123, San Salvador', taxId: 'NIT-000000-0', contact: 'info@coffeetrace.example' }
  };
  saveDB();
  showToast('Datos demo cargados.');
});

document.getElementById('resetBtn').addEventListener('click', async () => {
  const ok = await showMessageBox({ title: 'Confirmar reinicio', message: 'Esto borrará los datos guardados en el navegador. ¿Deseas continuar?', showCancel: true });
  if (!ok) return;
  db = structuredClone(defaultData);
  saveDB();
  document.getElementById('traceView').innerHTML = '';
  document.getElementById('publicResult').innerHTML = '';
  showToast('Simulación reiniciada.');
});

/* Tools: export / import / clear storage */
function downloadJSON(filename = 'cafe-trace-export.json') {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

document.getElementById('exportBtn').addEventListener('click', () => {
  const filename = `cafe-trace-respaldo-${new Date().toISOString().slice(0,10)}.json`;
  downloadJSON(filename);
  showToast('Respaldo descargado.');
});

document.getElementById('copyJsonBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(db, null, 2));
    showToast('JSON copiado al portapapeles.');
  } catch {
    showToast('No se pudo copiar al portapapeles.');
  }
});

document.getElementById('chooseFileBtn').addEventListener('click', () => {
  document.getElementById('importFile').click();
});

document.getElementById('importFile').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(reader.result);
      const ok = await showMessageBox({ title: 'Confirmar importación', message: 'La importación sobrescribirá los datos actuales. ¿Deseas continuar?', showCancel: true });
      if (!ok) return;
      db = parsed;
      saveDB();
      showToast('Datos importados desde archivo.');
    } catch (err) {
      await showMessageBox({ title: 'Error', message: 'Archivo JSON inválido.' });
    }
  };
  reader.readAsText(f);
  e.target.value = '';
});

document.getElementById('importBtn').addEventListener('click', async () => {
  const txt = document.getElementById('importPaste').value.trim();
  if (!txt) { await showMessageBox({ title: 'Validación', message: 'Pega un JSON válido para importar.' }); return; }
  try {
    const parsed = JSON.parse(txt);
    const ok = await showMessageBox({ title: 'Confirmar importación', message: 'La importación sobrescribirá los datos actuales. ¿Deseas continuar?', showCancel: true });
    if (!ok) return;
    db = parsed;
    saveDB();
    document.getElementById('importPaste').value = '';
    showToast('Datos importados desde texto.');
  } catch {
    await showMessageBox({ title: 'Error', message: 'JSON inválido.' });
  }
});

/* Clear storage via custom confirmation modal */
(function setupClearConfirm() {
  const clearBtn = document.getElementById('clearStorageBtn');
  const modal = document.getElementById('confirmModal');
  const closeBtn = document.getElementById('confirmClose');
  const cancelBtn = document.getElementById('confirmCancel');
  const proceedBtn = document.getElementById('confirmProceed');

  async function openConfirm() {
    if (modal) {
      modal.classList.remove('hidden');
      proceedBtn?.focus();
    } else {
      // fallback to message box confirm
      const ok = await showMessageBox({ title: 'Confirmar limpieza', message: 'Esto borrará todos los datos en localStorage. ¿Deseas continuar?', showCancel: true });
      if (!ok) return;
      doClear();
    }
  }

  function closeConfirm() {
    if (modal) modal.classList.add('hidden');
  }

  function doClear() {
    localStorage.removeItem(STORAGE_KEY);
    db = structuredClone(defaultData);
    renderAll();
    const tv = document.getElementById('traceView');
    const pr = document.getElementById('publicResult');
    if (tv) tv.innerHTML = '';
    if (pr) pr.innerHTML = '';
    showToast('localStorage borrado.');
    closeConfirm();
  }

  if (clearBtn) clearBtn.addEventListener('click', openConfirm);
  if (closeBtn) closeBtn.addEventListener('click', closeConfirm);
  if (cancelBtn) cancelBtn.addEventListener('click', closeConfirm);
  if (proceedBtn) proceedBtn.addEventListener('click', doClear);

  // close modal on ESC or outside click
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) closeConfirm();
  });
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeConfirm();
    });
  }
})();

document.getElementById('traceSearch').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); document.getElementById('traceBtn').click(); }
});

document.getElementById('publicSearch').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); document.getElementById('publicBtn').click(); }
});

renderAll();

/* Reports: generar PDFs elegantes y profesionales usando jsPDF */
function styledHeader(doc, title) {
  doc.setFillColor(47, 36, 29); // dark brown
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('Coffe Trace', 14, 14);
  // add company name under brand if available
  if (db && db.company && db.company.name) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(db.company.name, 14, 20);
  }
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(title, 160, 14, { align: 'right' });
  doc.setDrawColor(200, 154, 107);
  doc.line(14, 30, 196, 30);
  doc.setTextColor(47, 36, 29);
  doc.setFontSize(10);
}

function styledFooter(doc, pageNum) {
  const y = 290;
  doc.setDrawColor(230, 225, 220);
  doc.line(14, y - 6, 196, y - 6);
  doc.setFontSize(9);
  doc.setTextColor(120);
  // include company contact/tax if provided
  const companyLine = db && db.company && (db.company.taxId || db.company.contact)
    ? `${db.company.taxId || ''}${db.company.taxId && db.company.contact ? ' · ' : ''}${db.company.contact || ''}` : '';
  doc.text(`© Carlos Alfredo Castillo Flores — Coffe Trace — ${new Date().getFullYear()} · v3.2`, 14, y);
  if (db && db.company && db.company.address) {
    doc.text(`${db.company.address}${companyLine ? ' · ' + companyLine : ''}`, 14, y + 5);
  } else if (companyLine) {
    doc.text(companyLine, 14, y + 5);
  }
  doc.text(`Página ${pageNum}`, 196, y, { align: 'right' });
}

function autoTableRowsToSimpleTable(rows) {
  // a very small helper to format rows as array of arrays of strings
  return rows.map(r => r.map(c => (c === null || c === undefined) ? '' : String(c)));
}

async function generateOrgsPdf() {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  styledHeader(doc, 'Informe — Actores y Fincas');
  doc.setFontSize(11);
  doc.text('Actores', 14, 36);
  let y = 42;
  db.organizations.forEach((o, idx) => {
    if (y > 250) { styledFooter(doc, doc.internal.getNumberOfPages()); doc.addPage(); y = 32; styledHeader(doc, 'Informe — Actores y Fincas'); }
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`${idx + 1}. ${o.name}`, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`${orgTypeLabel(o.type)} · ${o.country || ''} ${o.region ? '· ' + o.region : ''}`, 14, y + 4);
    doc.text(`${o.address || ''}`, 14, y + 8);
    y += 14;
  });

  doc.setPage(1);
  // Fincas
  if (db.farms.length) {
    if (y > 230) { styledFooter(doc, doc.internal.getNumberOfPages()); doc.addPage(); styledHeader(doc, 'Informe — Actores y Fincas'); y = 36; }
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Fincas', 14, y + 6);
    y += 12;
    db.farms.forEach((f, idx) => {
      const org = getOrg(f.organizationId);
      if (y > 250) { styledFooter(doc, doc.internal.getNumberOfPages()); doc.addPage(); styledHeader(doc, 'Informe — Actores y Fincas'); y = 32; }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(`${idx + 1}. ${f.name}`, 14, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`Propietario: ${org ? org.name : 'N/D'} · Municipio: ${f.municipality || 'N/D'} · Altitud: ${f.altitude || 'N/D'} msnm`, 14, y + 4);
      doc.text(`Variedad: ${f.variety || 'N/D'} · Área: ${f.area || 'N/D'} ha`, 14, y + 8);
      y += 14;
    });
  }

  styledFooter(doc, doc.internal.getNumberOfPages());
  doc.save(`CoffeTrace_ActoresFincas_${new Date().toISOString().slice(0,10)}.pdf`);
}

async function generateLotsPdf() {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  styledHeader(doc, 'Informe — Lotes y Eventos');

  doc.setFontSize(11);
  doc.text('Lotes registrados', 14, 36);
  let y = 42;
  db.lots.forEach((l, idx) => {
    if (y > 240) { styledFooter(doc, doc.internal.getNumberOfPages()); doc.addPage(); styledHeader(doc, 'Informe — Lotes y Eventos'); y = 32; }
    const org = getOrg(l.organizationId);
    const farm = getFarm(l.farmId);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`${idx + 1}. ${l.code} — ${lotTypeLabel(l.type)}`, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Etapa: ${stageLabel(l.stage)} · Peso: ${l.weight} kg`, 14, y + 4);
    doc.text(`Organización: ${org ? org.name : 'N/D'} · Finca: ${farm ? farm.name : 'N/D'}`, 14, y + 8);
    if (l.notes) { doc.text(`Notas: ${l.notes}`, 14, y + 12); y += 16; } else { y += 12; }
    const events = db.events.filter(e => e.lotId === l.id).sort((a,b) => a.date.localeCompare(b.date));
    if (events.length) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      events.forEach(ev => {
        if (y > 240) { styledFooter(doc, doc.internal.getNumberOfPages()); doc.addPage(); styledHeader(doc, 'Informe — Lotes y Eventos'); y = 32; }
        const eOrg = getOrg(ev.organizationId);
        doc.text(`- ${eventLabel(ev.type)} | ${ev.date} | ${eOrg ? eOrg.name : 'N/D'} — ${ev.notes || ''}`, 16, y);
        y += 6;
      });
      doc.setFont('helvetica', 'normal');
    }
  });

  styledFooter(doc, doc.internal.getNumberOfPages());
  doc.save(`CoffeTrace_LotesEventos_${new Date().toISOString().slice(0,10)}.pdf`);
}

async function generatePackagesPdf() {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  styledHeader(doc, 'Informe — Productos Empacados');

  doc.setFontSize(11);
  doc.text('Productos empacados', 14, 36);
  let y = 42;
  db.packages.forEach((p, idx) => {
    if (y > 250) { styledFooter(doc, doc.internal.getNumberOfPages()); doc.addPage(); styledHeader(doc, 'Informe — Productos Empacados'); y = 32; }
    const lot = getLot(p.lotId);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`${idx + 1}. ${p.packageCode} — ${p.sku}`, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Peso neto: ${p.netWeight} g · Fecha empaque: ${p.packagingDate || 'N/D'} · Fecha tueste: ${p.roastDate || 'N/D'}`, 14, y + 4);
    doc.text(`Lote base: ${lot ? lot.code : 'N/D'} · Tipo: ${lot ? lotTypeLabel(lot.type) : 'N/D'}`, 14, y + 8);
    y += 14;
  });

  styledFooter(doc, doc.internal.getNumberOfPages());
  doc.save(`CoffeTrace_Productos_${new Date().toISOString().slice(0,10)}.pdf`);
}

/* wire report buttons after renderAll so DOM exists */
document.addEventListener('DOMContentLoaded', () => {
  const btnOrgs = document.getElementById('reportOrgsBtn');
  const btnLots = document.getElementById('reportLotsBtn');
  const btnPkgs = document.getElementById('reportPackagesBtn');
  if (btnOrgs) btnOrgs.addEventListener('click', async () => { await generateOrgsPdf(); showToast('PDF de Actores y Fincas generado.'); });
  if (btnLots) btnLots.addEventListener('click', async () => { await generateLotsPdf(); showToast('PDF de Lotes y Eventos generado.'); });
  if (btnPkgs) btnPkgs.addEventListener('click', async () => { await generatePackagesPdf(); showToast('PDF de Productos generado.'); });

  // company form wiring
  const companyForm = document.getElementById('companyForm');
  if (companyForm) {
    companyForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(companyForm);
      db.company = {
        name: (fd.get('name') || '').toString().trim(),
        address: (fd.get('address') || '').toString().trim(),
        taxId: (fd.get('taxId') || fd.get('taxId') || '').toString().trim(),
        contact: (fd.get('contact') || '').toString().trim()
      };
      // support both ids: inputs use names name,address,taxId,contact
      // ensure proper keys
      if (!db.company.taxId && fd.get('taxId') === null) db.company.taxId = (document.getElementById('companyTax')?.value || '').toString().trim();
      saveDB();
      showToast('Datos de empresa guardados.');
    });

    const resetBtn = document.getElementById('companyResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        const ok = await showMessageBox({ title: 'Confirmar', message: 'Restablecer los datos de empresa a vacío?', showCancel: true });
        if (!ok) return;
        db.company = { name: '', address: '', taxId: '', contact: '' };
        saveDB();
        showToast('Datos de empresa restablecidos.');
      });
    }
  }
});

/* Helper functions: editar y eliminar organización desde listado */
window.editOrg = function(orgId) {
  const org = db.organizations.find(o => o.id === orgId);
  if (!org) return;
  const form = document.getElementById('orgForm');
  if (!form) return;
  form.querySelector('input[name="id"]').value = org.id;
  form.querySelector('input[name="name"]').value = org.name || '';
  form.querySelector('select[name="type"]').value = org.type || 'producer';
  form.querySelector('input[name="country"]').value = org.country || '';
  form.querySelector('input[name="region"]').value = org.region || '';
  form.querySelector('input[name="address"]').value = org.address || '';
  form.querySelector('input[name="email"]').value = org.email || '';
  form.querySelector('input[name="phone"]').value = org.phone || '';
  // show cancel edit
  document.getElementById('orgCancelEdit')?.classList.remove('hidden');
  // scroll to actors section and focus name
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.section === 'actors'));
  document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
  document.getElementById('actors').classList.remove('hidden');
  form.querySelector('input[name="name"]').focus();
};

/* Helper functions: editar y eliminar evento desde vista de trazabilidad */
window.editEvent = function(eventId) {
  const ev = db.events.find(e => e.id === eventId);
  if (!ev) return;
  const form = document.getElementById('eventForm');
  if (!form) return;

  // ensure selects are populated
  populateSelect('eventLotSelect', db.lots, 'Selecciona lote', l => ({ value: l.id, label: `${l.code} · ${lotTypeLabel(l.type)}` }));
  populateSelect('eventOrgSelect', db.organizations, 'Selecciona organización', o => ({ value: o.id, label: `${o.name} · ${orgTypeLabel(o.type)}` }));

  // set values
  form.querySelector('select[name="lotId"]').value = ev.lotId || '';
  form.querySelector('select[name="type"]').value = ev.type || 'harvest';
  form.querySelector('input[name="date"]').value = ev.date || todayISO();
  form.querySelector('select[name="organizationId"]').value = ev.organizationId || '';
  form.querySelector('textarea[name="notes"]').value = ev.notes || '';

  // set hidden id for edit mode
  let hid = form.querySelector('input[name="id"]');
  if (!hid) {
    hid = document.createElement('input');
    hid.type = 'hidden';
    hid.name = 'id';
    form.appendChild(hid);
  }
  hid.value = ev.id;

  // navigate to lots section and focus date
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.section === 'lots'));
  document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
  document.getElementById('lots').classList.remove('hidden');
  form.querySelector('input[name="date"]').focus();
};

window.deleteEvent = async function(eventId) {
  const ok = await showMessageBox({ title: 'Confirmar eliminación', message: '¿Eliminar este evento de trazabilidad?', showCancel: true });
  if (!ok) return;
  db.events = db.events.filter(e => e.id !== eventId);
  saveDB();
  showToast('Evento eliminado.');
};

window.deleteOrg = async function(orgId) {
  const ok = await showMessageBox({ title: 'Confirmar eliminación', message: '¿Eliminar este actor y sus referencias en fincas/lotes? Esto no borra automáticamente fincas/lotes asociados.', showCancel: true });
  if (!ok) return;
  db.organizations = db.organizations.filter(o => o.id !== orgId);
  // also remove references in farms, lots, events if desired: here we keep data but remove org references
  db.farms.forEach(f => { if (f.organizationId === orgId) f.organizationId = ''; });
  db.lots.forEach(l => { if (l.organizationId === orgId) l.organizationId = ''; });
  db.events.forEach(ev => { if (ev.organizationId === orgId) ev.organizationId = ''; });
  saveDB();
  showToast('Actor eliminado.');
};

/* Helper functions: editar y eliminar finca desde listado */
window.editFarm = function(farmId) {
  const farm = db.farms.find(f => f.id === farmId);
  if (!farm) return;
  const form = document.getElementById('farmForm');
  if (!form) return;
  // ensure organization select is populated before setting value
  populateSelect('farmOrgSelect', db.organizations, 'Selecciona organización', o => ({ value: o.id, label: `${o.name} · ${orgTypeLabel(o.type)}` }));
  // set values
  form.querySelector('select[name="organizationId"]').value = farm.organizationId || '';
  form.querySelector('input[name="name"]').value = farm.name || '';
  form.querySelector('input[name="municipality"]').value = farm.municipality || '';
  form.querySelector('input[name="altitude"]').value = farm.altitude || '';
  form.querySelector('input[name="registryNumber"]').value = farm.registryNumber || '';
  form.querySelector('input[name="contactPerson"]').value = farm.contactPerson || '';
  form.querySelector('input[name="variety"]').value = farm.variety || '';
  form.querySelector('input[name="area"]').value = farm.area || '';
  // set hidden id for edit mode
  let hid = form.querySelector('input[name="id"]');
  if (!hid) {
    hid = document.createElement('input');
    hid.type = 'hidden';
    hid.name = 'id';
    form.appendChild(hid);
  }
  hid.value = farm.id;
  // show cancel edit if available
  document.getElementById('orgCancelEdit')?.classList.remove('hidden');
  // navigate to actors/farms panel
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.section === 'actors'));
  document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
  document.getElementById('actors').classList.remove('hidden');
  form.querySelector('input[name="name"]').focus();
};

window.deleteFarm = async function(farmId) {
  const ok = await showMessageBox({ title: 'Confirmar eliminación', message: '¿Eliminar esta finca? Los lotes asociados mantendrán la referencia vacía.', showCancel: true });
  if (!ok) return;
  db.farms = db.farms.filter(f => f.id !== farmId);
  // clear farm references in lots that used it
  db.lots.forEach(l => { if (l.farmId === farmId) l.farmId = ''; });
  saveDB();
  showToast('Finca eliminada.');
};

/* Help FAB: abre un modal de ayuda detallada */
const helpBtn = document.getElementById('helpFab');
const helpModal = document.getElementById('helpModal');
const helpClose = document.getElementById('helpClose');
const helpGotIt = document.getElementById('helpGotIt');

function openHelp() {
  if (helpModal) {
    helpModal.classList.remove('hidden');
    // trap focus minimally
    helpModal.querySelector('.help-close').focus();
  } else {
    showToast('Ayuda: carga datos demo o usa Herramientas → Exportar/Importar.');
  }
}
function closeHelp() {
  if (helpModal) helpModal.classList.add('hidden');
}

if (helpBtn) helpBtn.addEventListener('click', openHelp);
if (helpClose) helpClose.addEventListener('click', closeHelp);
if (helpGotIt) helpGotIt.addEventListener('click', closeHelp);

document.getElementById('orgCancelEdit')?.addEventListener('click', (e) => {
  const form = document.getElementById('orgForm');
  if (!form) return;
  form.reset();
  form.querySelector('input[name="id"]').value = '';
  document.getElementById('orgCancelEdit')?.classList.add('hidden');
});

// close modal on ESC or outside click
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && helpModal && !helpModal.classList.contains('hidden')) closeHelp();
});
if (helpModal) {
  helpModal.addEventListener('click', (e) => {
    if (e.target === helpModal) closeHelp();
  });
}