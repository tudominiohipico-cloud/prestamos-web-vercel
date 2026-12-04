import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import fs from "fs";
import path from "path";

// /cambiar-clave — el cliente cambia su propia clave
export async function GET(req: NextRequest) {
  const user = getUserFromRequest(req);
  if (!user) {
    return NextResponse.redirect(new URL("/login-simple", req.url));
  }

  const css = fs.readFileSync(path.join(process.cwd(), "src", "app", "globals.css"), "utf8");

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Cambiar clave | Préstamos Web</title>
  <style>${css}</style>
</head>
<body>
  <div class="login-wrapper">
    <div class="login-card">
      <div class="login-logo">
        <h1>Préstamos<span>Web</span></h1>
        <p>Cambiar mi clave</p>
      </div>
      <div id="alert" class="alert" role="alert"></div>
      <form id="changeForm">
        <div class="field">
          <label for="current_password">Clave actual *</label>
          <input type="password" id="current_password" required>
        </div>
        <div class="field">
          <label for="new_password">Nueva clave *</label>
          <input type="password" id="new_password" required minlength="4" placeholder="Mínimo 4 caracteres">
        </div>
        <div class="field">
          <label for="confirm_password">Confirmar nueva clave *</label>
          <input type="password" id="confirm_password" required minlength="4">
        </div>
        <button type="submit" id="submitBtn" class="btn btn-primary btn-block">Cambiar clave</button>
        <div style="text-align:center; margin-top: 16px;">
          <a href="/mi-cuenta" style="color:#0b2545; font-size:13px; text-decoration:underline;">← Volver a mi cuenta</a>
        </div>
      </form>
    </div>
  </div>
  <script>
    function showAlert(msg, type) {
      const el = document.getElementById('alert');
      el.textContent = msg; el.className = 'alert alert-' + type; el.style.display = 'block';
      setTimeout(() => { el.style.display = 'none'; }, 5000);
    }
    document.getElementById('changeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('submitBtn');
      const current = document.getElementById('current_password').value;
      const nueva = document.getElementById('new_password').value;
      const confirmar = document.getElementById('confirm_password').value;
      if (nueva !== confirmar) {
        showAlert('Las claves nuevas no coinciden', 'error');
        return;
      }
      if (current === nueva) {
        showAlert('La nueva clave debe ser diferente a la actual', 'error');
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Cambiando...';
      try {
        const res = await fetch('/api/change-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ current_password: current, new_password: nueva }),
        });
        const data = await res.json();
        if (!res.ok) {
          showAlert(data.error || 'Error', 'error');
          btn.disabled = false;
          btn.textContent = 'Cambiar clave';
          return;
        }
        showAlert('Clave cambiada correctamente. Redirigiendo...', 'success');
        setTimeout(() => { window.location.href = '/mi-cuenta'; }, 2000);
      } catch (err) {
        showAlert('Error de conexión', 'error');
        btn.disabled = false;
        btn.textContent = 'Cambiar clave';
      }
    });
  </script>
</body>
</html>`;
  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
