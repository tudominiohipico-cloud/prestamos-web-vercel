import { NextRequest } from "next/server";
import { renderPage } from "@/lib/render";

export async function GET(req: NextRequest) {
  return renderPage({
    req,
    activeKey: "loans",
    title: "Todos los préstamos",
    subtitle: "Lista completa con búsqueda por contrato o cliente",
    content: `
      <div class="panel">
        <div class="panel-header">
          <h2>Buscar préstamo</h2>
        </div>
        <div class="panel-body">
          <div class="form-grid">
            <div class="field">
              <label for="searchInput">Buscar (contrato o nombre del cliente)</label>
              <input type="text" id="searchInput" placeholder="Ej: PST-000001 o María" oninput="filterLoans()">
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
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h2>Préstamos (<span id="totalLoans">0</span>)</h2>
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
                <th>Saldo</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="loansBody">
              <tr><td colspan="11" class="empty-state">Cargando...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `,
    script: `
      let allLoans = [];

      async function loadAllLoans() {
        const body = document.getElementById('loansBody');
        body.innerHTML = '<tr><td colspan="11" class="empty-state">Cargando...</td></tr>';
        try {
          allLoans = await api('/api/loans/all');
          filterLoans();
        } catch (e) {
          body.innerHTML = '<tr><td colspan="11" class="empty-state">Error: ' + esc(e.message) + '</td></tr>';
        }
      }

      function filterLoans() {
        const search = (document.getElementById('searchInput').value || '').toLowerCase().trim();
        const status = document.getElementById('statusFilter').value;
        const body = document.getElementById('loansBody');

        let filtered = allLoans;
        if (search) {
          filtered = filtered.filter(l =>
            (l.contract_number || '').toLowerCase().includes(search) ||
            (l.client_name || '').toLowerCase().includes(search)
          );
        }
        if (status) {
          filtered = filtered.filter(l => l.status === status);
        }

        // Ordenar alfabéticamente por nombre del cliente
        filtered.sort((a, b) => (a.client_name || '').localeCompare(b.client_name || ''));

        document.getElementById('totalLoans').textContent = filtered.length;

        if (filtered.length === 0) {
          body.innerHTML = '<tr><td colspan="11" class="empty-state">No se encontraron préstamos.</td></tr>';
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
          const totalACobrar = Number(l.total_a_cobrar) || (Number(l.amount) + (Number(l.amount) * Number(l.interest_rate) / 100));
          const saldo = totalACobrar - (Number(l.total_pagado) || 0);
          return '<tr>' +
            '<td><strong>' + esc(l.contract_number || '-') + '</strong></td>' +
            '<td>' + esc(l.client_name || '-') + '</td>' +
            '<td>' + fmtBs(l.amount) + '</td>' +
            '<td>' + fmtBs(totalACobrar) + '</td>' +
            '<td>' + (l.interest_rate || 0) + '%</td>' +
            '<td>' + (l.dias_plazo || '-') + '</td>' +
            '<td>' + esc(l.fecha_inicio || '-') + '</td>' +
            '<td style="' + vencColor + '">' + esc(l.fecha_fin || '-') + vencLabel + '</td>' +
            '<td><strong>' + fmtBs(saldo) + '</strong></td>' +
            '<td><span class="badge ' + (l.status === 'active' ? 'badge-active' : 'badge-pending') + '">' + esc(l.status) + '</span></td>' +
            '<td><a class="btn btn-sm btn-gold" href="/payments?loan_id=' + l.id + '">Ver pagos</a></td>' +
            '</tr>';
        }).join('');
      }

      loadAllLoans();
    `,
  });
}
