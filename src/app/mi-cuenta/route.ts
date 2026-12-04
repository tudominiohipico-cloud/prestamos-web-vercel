import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";
import fs from "fs";
import path from "path";
import QRCode from "qrcode";

// /mi-cuenta — página del cliente (ve sus préstamos + su QR)
export async function GET(req: NextRequest) {
  const user = getUserFromRequest(req);
  if (!user) {
    return NextResponse.redirect(new URL("/login-simple", req.url));
  }

  // Verificar que sea un cliente (no dueño ni motorizado)
  if (user.role !== "client") {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  // Buscar el cliente vinculado a este user
  const clientRes = await query("SELECT * FROM clients WHERE user_id = $1", [user.id]);
  if (clientRes.rows.length === 0) {
    return NextResponse.redirect(new URL("/login-simple", req.url));
  }
  const client = clientRes.rows[0];

  // Verificar si el cliente tiene préstamos gota a gota (para mostrar o no el QR)
  const gotaRes = await query(
    "SELECT COUNT(*)::int as n FROM loans WHERE client_id = $1 AND tipo = 'gota' AND status = 'active'",
    [client.id]
  );
  const tieneGota = gotaRes.rows[0].n > 0;

  // Generar QR del cliente (solo si tiene gota a gota)
  let qrImage = "";
  if (tieneGota && client.qr_token) {
    const host = req.headers.get("host") || "prestamos-web-eight.vercel.app";
    const protocol = host.startsWith("localhost") ? "http" : "https";
    const qrUrl = `${protocol}://${host}/cobrar-qr?token=${client.qr_token}`;
    try {
      qrImage = await QRCode.toDataURL(qrUrl, {
        width: 250, margin: 2,
        color: { dark: "#0b2545", light: "#ffffff" },
      });
    } catch (e) {
      console.error("[mi-cuenta] QR error:", e);
    }
  }

  const css = fs.readFileSync(path.join(process.cwd(), "src", "app", "globals.css"), "utf8");

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Mi cuenta | Préstamos Web</title>
  <style>${css}</style>
  <style>
    .client-header { background: linear-gradient(135deg, #0b2545 0%, #13315c 100%);
      color: white; padding: 24px; border-radius: 12px; margin-bottom: 24px; }
    .client-header h1 { margin: 0; font-size: 22px; }
    .client-header p { margin: 4px 0 0; font-size: 13px; opacity: 0.8; }
    .qr-card { background: white; border: 1px solid var(--gray-border);
      border-radius: 12px; padding: 20px; text-align: center; }
    .qr-card img { max-width: 250px; width: 100%; border: 4px solid #0b2545; border-radius: 8px; }
    .client-menu { background: var(--navy); padding: 12px 20px; border-radius: 8px;
      margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; }
    .client-menu span { color: white; font-size: 14px; }
  </style>
</head>
<body>
  <div style="max-width:900px; margin:0 auto; padding:20px;">
    <div class="client-menu">
      <span>👋 Hola, ${client.name}</span>
      <div style="display:flex; gap:10px;">
        <a href="/cambiar-clave" style="background:rgba(201,161,74,0.2);color:#d9b96a;padding:6px 12px;border-radius:6px;font-size:13px;text-decoration:none;border:1px solid rgba(201,161,74,0.4);">🔑 Cambiar mi clave</a>
        <button onclick="window.doLogout()" style="background:rgba(255,255,255,0.15);color:white;border:1px solid rgba(201,161,74,0.3);padding:6px 12px;border-radius:6px;cursor:pointer;font-family:inherit;font-size:13px;">Cerrar sesión</button>
      </div>
    </div>

    <div class="client-header">
      <h1>📋 Mi cuenta</h1>
      <p>Aquí ves tus préstamos${tieneGota ? ', cuánto debes y tu QR para pagar' : ' y cuánto debes'}</p>
    </div>

    <div id="vencimientoBanner" style="display:none; padding:16px; border-radius:8px; margin-bottom:20px; font-weight:600;"></div>

    <div class="stats-grid">
      <div class="stat-card" style="border-left-color:#c62828;">
        <div class="stat-label">Total debes</div>
        <div class="stat-value" id="totalDeuda" style="font-size:22px;">Cargando...</div>
      </div>
      <div class="stat-card" style="border-left-color:#2e7d32;">
        <div class="stat-label">Ya pagado</div>
        <div class="stat-value" id="totalPagado" style="font-size:22px;">Cargando...</div>
      </div>
      <div class="stat-card" style="border-left-color:#c9a14a;">
        <div class="stat-label">Préstamos activos</div>
        <div class="stat-value" id="totalPrestamos" style="font-size:22px;">Cargando...</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header"><h2>Tus préstamos</h2></div>
      <div class="panel-body no-pad">
        <table>
          <thead>
            <tr>
              <th>Contrato</th>
              <th>Monto</th>
              <th>Total a pagar</th>
              <th>Ya pagado</th>
              <th>Saldo</th>
              <th>Cuota/día</th>
              <th>Termina</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody id="prestamosBody">
            <tr><td colspan="8" class="empty-state">Cargando...</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="qr-card" ${qrImage ? '' : 'style="display:none;"'}>
      <h3 style="color:#0b2545;margin-bottom:10px;">📱 Tu QR para pagar</h3>
      ${qrImage ? `<img src="${qrImage}" alt="Tu QR">` : ''}
      <p style="font-size:13px;color:#5c5c5c;margin-top:12px;">
        Muestra este QR al motorizado cuando te venga a cobrar.<br>
        También puedes hacerle una foto (screenshot) y guardarla en tu celular.
      </p>
      <p style="font-size:11px;color:#888;margin-top:8px;font-family:monospace;">
        Tu usuario: <strong>${client.cedula || user.username}</strong><br>
        (Te recomendamos cambiar tu clave después)
      </p>
    </div>
  </div>

  <script>
    async function doLogout() {
      try { await fetch('/api/logout', { method: 'POST' }); } catch {}
      localStorage.removeItem('pw_auth');
      window.location.href = '/login-simple';
    }
    function fmtBs(v){ if (v==null||isNaN(v)) return '-'; return 'Bs. ' + Number(v).toLocaleString('es-VE',{minimumFractionDigits:2,maximumFractionDigits:2}); }
    function esc(s){ return String(s||'').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]); }

    async function loadPrestamos() {
      const body = document.getElementById('prestamosBody');
      body.innerHTML = '<tr><td colspan="8" class="empty-state">Cargando...</td></tr>';
      try {
        const res = await fetch('/api/mi-cuenta', { credentials: 'include' });
        if (!res.ok) { body.innerHTML = '<tr><td colspan="8" class="empty-state">Error al cargar</td></tr>'; return; }
        const data = await res.json();
        if (!data.prestamos || data.prestamos.length === 0) {
          body.innerHTML = '<tr><td colspan="8" class="empty-state">No tienes préstamos activos.</td></tr>';
        } else {
          body.innerHTML = data.prestamos.map(p => {
            let venceLabel = '';
            if (p.dias_para_vencer !== null) {
              if (p.estado_vencimiento === 'vencido') venceLabel = ' <span style="color:#c62828;">⚠️ VENCIDO</span>';
              else if (p.estado_vencimiento === 'hoy') venceLabel = ' <span style="color:#c62828;">⚠️ VENCE HOY</span>';
              else if (p.estado_vencimiento === 'manana') venceLabel = ' <span style="color:#ff9800;">⚠️ Vence mañana</span>';
              else if (p.estado_vencimiento === 'proximo') venceLabel = ' <span style="color:#ff9800;">⚠️ Vence en ' + p.dias_para_vencer + ' días</span>';
            }
            return '<tr><td><strong>' + esc(p.contract_number) + '</strong></td><td>' + fmtBs(p.amount) + '</td><td>' + fmtBs(p.total_a_cobrar) + '</td><td>' + fmtBs(p.total_pagado) + '</td><td><strong>' + fmtBs(p.saldo) + '</strong></td><td>' + fmtBs(p.cuota_diaria) + '</td><td>' + esc(p.fecha_fin) + venceLabel + '</td><td><span class="badge badge-active">' + esc(p.status) + '</span></td></tr>';
          }).join('');
        }
        document.getElementById('totalDeuda').textContent = fmtBs(data.total_a_cobrar);
        document.getElementById('totalPagado').textContent = fmtBs(data.total_pagado);
        document.getElementById('totalPrestamos').textContent = data.prestamos.length;

        // === Mostrar banner de vencimiento ===
        const banner = document.getElementById('vencimientoBanner');
        const proximo = data.prestamos.find(p => p.estado_vencimiento === 'proximo');
        const manana = data.prestamos.find(p => p.estado_vencimiento === 'manana');
        const hoy = data.prestamos.find(p => p.estado_vencimiento === 'hoy');
        const vencido = data.prestamos.find(p => p.estado_vencimiento === 'vencido');
        if (vencido) {
          banner.style.display = 'block';
          banner.style.background = '#ffebee';
          banner.style.color = '#c62828';
          banner.style.border = '2px solid #c62828';
          banner.innerHTML = '🚨 <strong>¡ATENCIÓN!</strong> Tu préstamo <strong>' + esc(vencido.contract_number) + '</strong> está VENCIDO. Pága lo antes posible para evitar más recargos.';
        } else if (hoy) {
          banner.style.display = 'block';
          banner.style.background = '#ffebee';
          banner.style.color = '#c62828';
          banner.style.border = '2px solid #c62828';
          banner.innerHTML = '🚨 <strong>¡HOY VENCE!</strong> Tu préstamo <strong>' + esc(hoy.contract_number) + '</strong> vence HOY. Pága hoy mismo.';
        } else if (manana) {
          banner.style.display = 'block';
          banner.style.background = '#fff3cd';
          banner.style.color = '#856404';
          banner.style.border = '2px solid #ffc107';
          banner.innerHTML = '⚠️ <strong>Atención:</strong> Tu préstamo <strong>' + esc(manana.contract_number) + '</strong> vence MAÑANA. Prepárate para pagarlo.';
        } else if (proximo) {
          banner.style.display = 'block';
          banner.style.background = '#fff3cd';
          banner.style.color = '#856404';
          banner.style.border = '2px solid #ffc107';
          banner.innerHTML = '⚠️ <strong>Atención:</strong> Tu préstamo <strong>' + esc(proximo.contract_number) + '</strong> vence en ' + proximo.dias_para_vencer + ' días.';
        }
      } catch (e) {
        body.innerHTML = '<tr><td colspan="8" class="empty-state">Error: ' + esc(e.message) + '</td></tr>';
      }
    }
    loadPrestamos();
  </script>
</body>
</html>`;
  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
