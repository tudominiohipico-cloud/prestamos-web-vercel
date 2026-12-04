import { NextRequest } from "next/server";
import { renderPage } from "@/lib/render";

export async function GET(req: NextRequest) {
  return renderPage({
    req,
    activeKey: "prestamos",
    title: "Todos los préstamos",
    subtitle: "Lista completa con búsqueda y filtros",
    content: `
      <div class="panel">
        <div class="panel-header">
          <h2>Buscar y filtrar</h2>
        </div>
        <div class="panel-body">
          <div class="form-grid">
            <div class="field">
              <label for="searchContract">Buscar por contrato</label>
              <input type="text" id="searchContract" placeholder="Ej: PST-000001" oninput="filterLoans()">
            </div>
            <div class="field">
              <label for="searchName">Buscar por nombre del cliente</label>
              <input type="text" id="searchName" placeholder="Ej: María" oninput="filterLoans()">
            </div>
            <div class="field">
              <label for="statusFilter">Estado</label>
              <select id="statusFilter" onchange="filterLoans()">
                <option value="">Todos</option>
                <option value="active">Activos</option>
                <option value="vencido">Vencidos</option>
                <option value="pagado">Pagados</option>
              </select>
            </div>
            <div class="field">
              <label for="monthFilter">Mes de inicio</label>
              <input type="month" id="monthFilter" onchange="filterLoans()">
            </div>
            <div class="field">
              <label for="dayFilter">Día específico</label>
              <input type="date" id="dayFilter" onchange="filterLoans()">
            </div>
          </div>
          <div style="margin-top:10px;">
            <button class="btn btn-sm" style="background:#f1ede4;" onclick="clearFilters()">Limpiar filtros</button>
          </div>
        </div>
      </div>

      <div class="stats-grid" id="totalesPanel">
        <div class="stat-card" style="border-left-color:#13315c;">
          <div class="stat-label">Total préstamos</div>
          <div class="stat-value" id="totalLoans" style="font-size:22px;">0</div>
        </div>
        <div class="stat-card" style="border-left-color:#c9a14a;">
          <div class="stat-label">Capital prestado</div>
          <div class="stat-value" id="totalPrestado" style="font-size:22px;">—</div>
        </div>
        <div class="stat-card" style="border-left-color:#c62828;">
          <div class="stat-label">Total a cobrar</div>
          <div class="stat-value" id="totalACobrar" style="font-size:22px;">—</div>
        </div>
        <div class="stat-card" style="border-left-color:#2e7d32;">
          <div class="stat-label">Saldo pendiente</div>
          <div class="stat-value" id="totalSaldo" style="font-size:22px;">—</div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h2>Préstamos (<span id="countLoans">0</span>)</h2>
          <button class="btn btn-gold btn-sm" onclick="window.location.href='/loans'">+ Nuevo préstamo</button>
        </div>
        <div class="panel-body no-pad">
          <table>
            <thead>
              <tr>
                <th>Contrato</th>
                <th>Cliente</th>
                <th>Monto</th>
                <th>Total a cobrar</th>
                <th>Tasa</th>
                <th>Días</th>
                <th>Inicio</th>
                <th>Vencimiento</th>
                <th>Pagado</th>
                <th>Saldo</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="loansBody">
              <tr><td colspan="12" class="empty-state">Cargando...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `,
    script: `
      let allLoans = [];

      async function loadAllLoans() {
        const body = document.getElementById('loansBody');
        body.innerHTML = '<tr><td colspan="12" class="empty-state">Cargando...</td></tr>';
        try {
          allLoans = await api('/api/loans/all');
          filterLoans();
        } catch (e) {
          body.innerHTML = '<tr><td colspan="12" class="empty-state">Error: ' + esc(e.message) + '</td></tr>';
        }
      }

      function filterLoans() {
        const contract = (document.getElementById('searchContract').value || '').toLowerCase().trim();
        const name = (document.getElementById('searchName').value || '').toLowerCase().trim();
        const status = document.getElementById('statusFilter').value;
        const month = document.getElementById('monthFilter').value; // YYYY-MM
        const day = document.getElementById('dayFilter').value; // YYYY-MM-DD
        const body = document.getElementById('loansBody');

        let filtered = allLoans;
        if (contract) {
          filtered = filtered.filter(l => (l.contract_number || '').toLowerCase().includes(contract));
        }
        if (name) {
          filtered = filtered.filter(l => (l.client_name || '').toLowerCase().includes(name));
        }
        if (status) {
          filtered = filtered.filter(l => l.status === status);
        }
        if (month) {
          filtered = filtered.filter(l => (l.fecha_inicio || '').startsWith(month));
        }
        if (day) {
          filtered = filtered.filter(l => (l.fecha_inicio || '') === day);
        }

        // Ordenar alfabéticamente por nombre del cliente
        filtered.sort((a, b) => (a.client_name || '').localeCompare(b.client_name || ''));

        // Calcular totales
        let totalPrestado = 0;
        let totalACobrar = 0;
        let totalSaldo = 0;
        filtered.forEach(l => {
          const monto = Number(l.amount) || 0;
          const total = Number(l.total_a_cobrar) || (monto + monto * Number(l.interest_rate) / 100);
          const pagado = Number(l.total_pagado) || 0;
          const saldo = total - pagado;
          totalPrestado += monto;
          totalACobrar += total;
          totalSaldo += saldo;
        });

        document.getElementById('totalLoans').textContent = filtered.length;
        document.getElementById('totalPrestado').textContent = fmtBs(totalPrestado);
        document.getElementById('totalACobrar').textContent = fmtBs(totalACobrar);
        document.getElementById('totalSaldo').textContent = fmtBs(totalSaldo);
        document.getElementById('countLoans').textContent = filtered.length;

        if (filtered.length === 0) {
          body.innerHTML = '<tr><td colspan="12" class="empty-state">No se encontraron préstamos con esos filtros.</td></tr>';
          return;
        }

        const today = new Date().toISOString().slice(0, 10);
        body.innerHTML = filtered.map(l => {
          let vencLabel = '';
          let vencColor = '';
          if (l.fecha_fin && l.status === 'active') {
            const finDate = new Date(l.fecha_fin + 'T00:00:00');
            const todayDate = new Date(today + 'T00:00:00');
            const diff = Math.round((finDate - todayDate) / (1000*60*60*24));
            if (diff < 0) { vencLabel = '<br>⚠️ VENCIDO'; vencColor = 'color:#c62828;font-weight:bold;'; }
            else if (diff === 0) { vencLabel = '<br>⚠️ VENCE HOY'; vencColor = 'color:#c62828;font-weight:bold;'; }
            else if (diff <= 3) { vencLabel = '<br>⚠️ En ' + diff + ' días'; vencColor = 'color:#ff9800;'; }
          }
          const monto = Number(l.amount) || 0;
          const total = Number(l.total_a_cobrar) || (monto + monto * Number(l.interest_rate) / 100);
          const pagado = Number(l.total_pagado) || 0;
          const saldo = total - pagado;
          return '<tr>' +
            '<td><strong>' + esc(l.contract_number || '-') + '</strong></td>' +
            '<td>' + esc(l.client_name || '-') + '</td>' +
            '<td>' + fmtBs(monto) + '</td>' +
            '<td>' + fmtBs(total) + '</td>' +
            '<td>' + (l.interest_rate || 0) + '%</td>' +
            '<td>' + (l.dias_plazo || '-') + '</td>' +
            '<td>' + esc(l.fecha_inicio || '-') + '</td>' +
            '<td style="' + vencColor + '">' + esc(l.fecha_fin || '-') + vencLabel + '</td>' +
            '<td>' + fmtBs(pagado) + '</td>' +
            '<td><strong>' + fmtBs(saldo) + '</strong></td>' +
            '<td><span class="badge ' + (l.status === 'active' ? 'badge-active' : 'badge-pending') + '">' + esc(l.status) + '</span></td>' +
            '<td><a class="btn btn-sm btn-gold" href="/payments?loan_id=' + l.id + '">Ver pagos</a></td>' +
            '</tr>';
        }).join('');
      }

      function clearFilters() {
        document.getElementById('searchContract').value = '';
        document.getElementById('searchName').value = '';
        document.getElementById('statusFilter').value = '';
        document.getElementById('monthFilter').value = '';
        document.getElementById('dayFilter').value = '';
        filterLoans();
      }

      loadAllLoans();
    `,
  });
}
