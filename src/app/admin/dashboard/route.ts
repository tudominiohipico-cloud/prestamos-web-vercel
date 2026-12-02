import { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getAdminFromRequest } from "@/lib/admin-auth";
import { query } from "@/lib/db";
import fs from "fs";
import path from "path";

export async function GET(req: NextRequest) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.redirect(new URL("/admin/login", req.url));
  }

  const css = fs.readFileSync(path.join(process.cwd(), "src", "app", "globals.css"), "utf8");

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Admin Dashboard | Préstamos Web</title>
  <style>${css}</style>
  <style>
    .admin-header {
      background: linear-gradient(135deg, #c62828 0%, #8b1a1a 100%);
      color: white; padding: 20px 24px; margin-bottom: 24px;
      border-radius: 12px;
    }
    .admin-header h1 { font-size: 22px; margin: 0; }
    .admin-header p { font-size: 13px; opacity: 0.85; margin-top: 4px; }
    .admin-actions { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 16px; }
    .admin-actions a { background: white; color: #c62828; padding: 10px 18px;
      border-radius: 8px; font-weight: 600; font-size: 14px; text-decoration: none; }
    .admin-actions a:hover { background: #f5f5f5; }
    table th { background: #c62828 !important; color: white !important; }
    .status-active { background: #e8f5e9; color: #2e7d32; padding: 3px 9px;
      border-radius: 10px; font-size: 11px; font-weight: 600; }
    .status-inactive { background: #ffebee; color: #c62828; padding: 3px 9px;
      border-radius: 10px; font-size: 11px; font-weight: 600; }
    .modal-overlay { display:none; position:fixed; inset:0; background:rgba(11,37,69,0.6);
      z-index:200; align-items:center; justify-content:center; padding:20px; }
    .modal-overlay.show { display:flex; }
  </style>
</head>
<body>
  <div class="layout">
    <aside class="sidebar">
      <div class="sidebar-brand">
        <h2>Préstamos<span>Web</span></h2>
        <span class="role-badge" style="background:rgba(198,40,40,0.2);color:#ff6b6b;">SUPER ADMIN</span>
        <div style="font-size:11px;color:rgba(255,255,255,0.6);margin-top:6px;">${admin.username}</div>
      </div>
      <ul class="sidebar-menu">
        <li><a href="/admin/dashboard" class="active"><span class="emoji">📊</span> Dashboard</a></li>
        <li><a href="/admin/houses"><span class="emoji">🏠</span> Casas de empeño</a></li>
      </ul>
      <div class="sidebar-footer">
        <button type="button" onclick="window.doLogout()" style="width:100%;padding:9px;background:rgba(255,255,255,0.08);color:#fff;border:1px solid rgba(201,161,74,0.3);border-radius:6px;cursor:pointer;font-size:13px;font-family:inherit;">Cerrar sesión</button>
      </div>
    </aside>
    <main class="main-content">
      <div class="admin-header">
        <h1>👑 Panel de Administración del Sistema</h1>
        <p>Bienvenido, ${admin.username}. Aquí gestionas las casas de empeño que alquilan tu sistema.</p>
        <div class="admin-actions">
          <a href="/admin/houses">🏠 Ver casas</a>
          <a href="#" onclick="openModal(); return false;">+ Nueva casa</a>
          <a href="/" target="_blank">↗ Ir al panel de usuarios</a>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat-card" style="border-left-color:#c62828;">
          <div class="stat-label">Casas activas</div>
          <div class="stat-value" id="totalHouses">—</div>
        </div>
        <div class="stat-card" style="border-left-color:#2e7d32;">
          <div class="stat-label">Ingreso mensual (plan fijo)</div>
          <div class="stat-value" id="monthlyIncome" style="font-size:22px;">—</div>
        </div>
        <div class="stat-card" style="border-left-color:#c9a14a;">
          <div class="stat-label">Comisión potencial (%)</div>
          <div class="stat-value" id="totalCommission" style="font-size:22px;">—</div>
        </div>
        <div class="stat-card" style="border-left-color:#13315c;">
          <div class="stat-label">Total usuarios en sistema</div>
          <div class="stat-value" id="totalUsers">—</div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h2>Casas de empeño registradas</h2>
        </div>
        <div class="panel-body no-pad">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Nombre</th>
                <th>Plan</th>
                <th>Cuota mensual</th>
                <th>Comisión %</th>
                <th>Usuarios</th>
                <th>Clientes</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="housesBody">
              <tr><td colspan="9" class="empty-state">Cargando...</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Zona peligrosa -->
      <div class="panel" style="border:2px solid #c62828;">
        <div class="panel-header" style="background:#ffebee;">
          <h2 style="color:#c62828;">⚠️ Zona peligrosa</h2>
        </div>
        <div class="panel-body">
          <p style="color:#c62828; font-weight:600; margin-bottom:14px;">
            El botón siguiente borra TODOS los datos del sistema (clientes, préstamos, pagos, casas, etc.).
            Solo queda tu usuario <code>bolivar</code> con tu clave <code>liam1414</code>.
            Esta acción NO se puede deshacer.
          </p>
          <button class="btn btn-danger" onclick="openResetModal()">🗑️ Resetear sistema a cero</button>
        </div>
      </div>
    </main>
  </div>

  <!-- Modal reset sistema -->
  <div class="modal-overlay" id="resetModal">
    <div class="modal" style="max-width:500px;">
      <div class="modal-header" style="background:#c62828;color:white;">
        <h3 style="color:white;">⚠️ Resetear sistema</h3>
        <button class="modal-close" onclick="closeResetModal()" style="color:white;">&times;</button>
      </div>
      <div class="modal-body">
        <div id="resetAlert" class="alert"></div>
        <div style="background:#ffebee; padding:14px; border-radius:8px; margin-bottom:16px; border:1px solid #ffcdd2;">
          <strong style="color:#c62828;">⚠️ ATENCIÓN:</strong>
          <p style="margin-top:8px; color:#c62828;">
            Vas a borrar TODOS los datos del sistema:
          </p>
          <ul style="margin-top:8px; color:#c62828; padding-left:20px;">
            <li>Todos los clientes</li>
            <li>Todos los préstamos</li>
            <li>Todos los pagos</li>
            <li>Todos los motorizados</li>
            <li>Todas las casas de empeño</li>
            <li>Todas las notificaciones</li>
            <li>Todo el historial de auditoría</li>
          </ul>
          <p style="margin-top:10px; color:#c62828; font-weight:600;">
            Solo queda tu usuario <code>bolivar</code> con tu clave <code>liam1414</code>.
          </p>
        </div>
        <p style="margin-bottom:10px; font-weight:600;">Para confirmar, escribe: <code>BORRAR TODO</code></p>
        <div class="field">
          <input type="text" id="resetConfirm" placeholder="Escribe BORRAR TODO" style="border-color:#c62828;">
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-sm" style="background:#f1ede4" onclick="closeResetModal()">Cancelar</button>
          <button type="button" class="btn btn-danger btn-sm" id="resetBtn" onclick="doReset()" disabled>🗑️ Sí, borrar todo</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Modal nueva casa -->
  <div class="modal-overlay" id="modal">
    <div class="modal">
      <div class="modal-header">
        <h3>Crear nueva casa de empeño</h3>
        <button class="modal-close" onclick="closeModal()">&times;</button>
      </div>
      <div class="modal-body">
        <div id="modalAlert" class="alert"></div>
        <form id="houseForm">
          <h4 style="margin-bottom:10px;color:#0b2545;font-size:14px;">Datos de la casa</h4>
          <div class="field">
            <label for="hName">Nombre de la casa *</label>
            <input type="text" id="hName" required placeholder="Ej: Casa Gota">
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="hPlan">Plan</label>
              <select id="hPlan">
                <option value="fixed">Cuota fija mensual</option>
                <option value="commission">% de comisión</option>
              </select>
            </div>
            <div class="field">
              <label for="hFee">Cuota mensual (Bs.)</label>
              <input type="number" step="0.01" id="hFee" value="0" placeholder="100">
            </div>
            <div class="field">
              <label for="hCommission">% Comisión</label>
              <input type="number" step="0.01" id="hCommission" value="0" placeholder="5">
            </div>
          </div>

          <h4 style="margin:20px 0 10px;color:#0b2545;font-size:14px;">Usuario dueño de la casa</h4>
          <div class="form-grid">
            <div class="field">
              <label for="oUser">Usuario del dueño *</label>
              <input type="text" id="oUser" required placeholder="ej: pedro_prestamista">
            </div>
            <div class="field">
              <label for="oPass">Contraseña del dueño *</label>
              <input type="text" id="oPass" required placeholder="Mínimo 6 caracteres" minlength="6">
            </div>
          </div>
          <div class="field">
            <label for="oEmail">Email del dueño (para recuperar contraseña)</label>
            <input type="email" id="oEmail" placeholder="pedro@correo.com">
          </div>
          <div class="form-actions">
            <button type="button" class="btn btn-sm" style="background:#f1ede4" onclick="closeModal()">Cancelar</button>
            <button type="submit" class="btn btn-primary btn-sm">Crear casa</button>
          </div>
        </form>
      </div>
    </div>
  </div>

  <script>
    function getToken(){ try { const a = JSON.parse(localStorage.getItem('pw_admin')); return a ? a.token : null; } catch { return null; } }
    async function api(path, method='GET', body=null){
      const opts = { method, headers: {} };
      if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
      const res = await fetch(path, opts);
      if (res.status === 401) { window.location.href = '/admin/login'; return; }
      const data = await res.json().catch(()=>({}));
      if (!res.ok) throw new Error(data.error || 'Error');
      return data;
    }
    async function doLogout() {
      try { await fetch('/api/admin/logout', { method: 'POST' }); } catch {}
      localStorage.removeItem('pw_admin');
      window.location.href = '/admin/login';
    }
    function fmtBs(v){ if (v==null||isNaN(v)) return '-'; return 'Bs. ' + Number(v).toLocaleString('es-VE',{minimumFractionDigits:2,maximumFractionDigits:2}); }
    function esc(s){ return String(s||'').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]); }
    function showAlert(id, msg, type='error'){
      const el = document.getElementById(id);
      if (!el) return alert(msg);
      el.textContent = msg; el.className = 'alert alert-' + type; el.style.display = 'block';
      setTimeout(()=>{ el.style.display='none'; }, 5000);
    }
    function openModal(){ document.getElementById('modal').classList.add('show'); }
    function closeModal(){ document.getElementById('modal').classList.remove('show'); }

    async function loadHouses() {
      const body = document.getElementById('housesBody');
      body.innerHTML = '<tr><td colspan="9" class="empty-state">Cargando...</td></tr>';
      try {
        const rows = await api('/api/admin/houses');
        if (rows.length === 0) {
          body.innerHTML = '<tr><td colspan="9" class="empty-state">Aún no hay casas. Crea la primera con el botón "+ Nueva casa".</td></tr>';
        } else {
          body.innerHTML = rows.map(function(h) {
            var planLabel = h.plan === 'fixed' ? 'Cuota fija' : '% Comisión';
            var planValue = h.plan === 'fixed' ? fmtBs(h.monthly_fee) : (h.plan === 'commission' ? (h.commission_pct + '%') : '-');
            var statusClass = h.status === 'active' ? 'status-active' : 'status-inactive';
            var safeName = h.name.replace(/'/g, "\\'").replace(/"/g, '&quot;');
            return '<tr><td>' + h.id + '</td><td>' + esc(h.name) + '</td><td>' + planLabel + '</td><td>' + (h.plan === 'fixed' ? fmtBs(h.monthly_fee) : '-') + '</td><td>' + (h.plan === 'commission' ? (h.commission_pct + '%') : '-') + '</td><td>' + h.user_count + '</td><td>' + h.client_count + '</td><td><span class="' + statusClass + '">' + esc(h.status) + '</span></td><td><button class="btn btn-sm btn-danger" onclick="deleteHouse(' + h.id + ', &quot;' + safeName + '&quot;)">🗑️ Borrar</button></td></tr>';
          }).join('');
        }

        // Stats
        const active = rows.filter(r => r.status === 'active');
        document.getElementById('totalHouses').textContent = active.length;
        const totalIncome = active.reduce((s, h) => s + (h.plan === 'fixed' ? Number(h.monthly_fee) : 0), 0);
        document.getElementById('monthlyIncome').textContent = fmtBs(totalIncome);
        const totalComm = active.reduce((s, h) => s + (h.plan === 'commission' ? Number(h.commission_pct) : 0), 0);
        document.getElementById('totalCommission').textContent = totalComm + '%';
        const totalUsers = rows.reduce((s, h) => s + Number(h.user_count || 0), 0);
        document.getElementById('totalUsers').textContent = totalUsers;
      } catch (e) {
        body.innerHTML = '<tr><td colspan="8" class="empty-state">Error: ' + esc(e.message) + '</td></tr>';
      }
    }

    document.getElementById('houseForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = {
        name: document.getElementById('hName').value.trim(),
        plan: document.getElementById('hPlan').value,
        monthly_fee: Number(document.getElementById('hFee').value),
        commission_pct: Number(document.getElementById('hCommission').value),
        owner_username: document.getElementById('oUser').value.trim(),
        owner_password: document.getElementById('oPass').value,
        owner_email: document.getElementById('oEmail').value.trim(),
      };
      try {
        await api('/api/admin/houses', 'POST', data);
        closeModal();
        showAlert('modalAlert', 'Casa creada correctamente', 'success');
        loadHouses();
        document.getElementById('houseForm').reset();
      } catch (err) {
        showAlert('modalAlert', err.message);
      }
    });

    // === Reset sistema ===
    function openResetModal() {
      document.getElementById('resetConfirm').value = '';
      document.getElementById('resetBtn').disabled = true;
      document.getElementById('resetAlert').style.display = 'none';
      document.getElementById('resetModal').classList.add('show');
    }
    function closeResetModal() { document.getElementById('resetModal').classList.remove('show'); }

    document.getElementById('resetConfirm').addEventListener('input', function(e) {
      document.getElementById('resetBtn').disabled = (e.target.value !== 'BORRAR TODO');
    });

    async function doReset() {
      const btn = document.getElementById('resetBtn');
      btn.disabled = true;
      btn.innerHTML = '⏳ Borrando...';
      try {
        const res = await fetch('/api/admin/reset-system', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirm: 'BORRAR TODO' }),
        });
        const data = await res.json();
        if (!res.ok) {
          document.getElementById('resetAlert').textContent = data.error || 'Error';
          document.getElementById('resetAlert').className = 'alert alert-error';
          document.getElementById('resetAlert').style.display = 'block';
          btn.disabled = false;
          btn.innerHTML = '🗑️ Sí, borrar todo';
          return;
        }
        document.getElementById('resetAlert').textContent = data.message + ' Redirigiendo al login...';
        document.getElementById('resetAlert').className = 'alert alert-success';
        document.getElementById('resetAlert').style.display = 'block';
        setTimeout(function() {
          window.location.href = '/login-simple';
        }, 2500);
      } catch (err) {
        document.getElementById('resetAlert').textContent = 'Error: ' + err.message;
        document.getElementById('resetAlert').className = 'alert alert-error';
        document.getElementById('resetAlert').style.display = 'block';
        btn.disabled = false;
        btn.innerHTML = '🗑️ Sí, borrar todo';
      }
    }

    async function deleteHouse(houseId, houseName) {
      if (!confirm('¿Seguro que quieres borrar la casa ' + houseName + '?\\n\\nEsto borrara TODOS sus datos: clientes, prestamos, pagos, usuarios, etc.\\n\\nEsta accion NO se puede deshacer.')) return;
      if (!confirm('ULTIMA CONFIRMACION:\\n\\n¿Borrar definitivamente la casa ' + houseName + ' y todo su contenido?')) return;
      try {
        var res = await fetch('/api/admin/houses/' + houseId, { method: 'DELETE' });
        var data = await res.json();
        if (!res.ok) {
          alert('Error: ' + (data.error || 'No se pudo borrar'));
          return;
        }
        alert(data.message);
        loadHouses();
      } catch (err) {
        alert('Error: ' + err.message);
      }
    }

    loadHouses();
  </script>
</body>
</html>`;
  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
