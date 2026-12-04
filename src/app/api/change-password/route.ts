import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getUserFromRequest, hashPassword, verifyPassword, sanitize, getIp } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

// POST /api/change-password — el cliente (o cualquier usuario) cambia su propia clave
// Body: { current_password: "...", new_password: "..." }
export async function POST(req: NextRequest) {
  const user = getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  let body: any;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const currentPassword = body.current_password || "";
  const newPassword = sanitize(body.new_password || "").trim();

  if (!currentPassword) {
    return NextResponse.json({ error: "Debes escribir tu clave actual" }, { status: 422 });
  }
  if (newPassword.length < 4) {
    return NextResponse.json({ error: "La nueva clave debe tener mínimo 4 caracteres" }, { status: 422 });
  }
  if (currentPassword === newPassword) {
    return NextResponse.json({ error: "La nueva clave debe ser diferente a la actual" }, { status: 422 });
  }

  try {
    // Obtener el hash actual del usuario
    const userRes = await query("SELECT password_hash FROM users WHERE id = $1", [user.id]);
    if (userRes.rows.length === 0) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }

    // Verificar la clave actual
    const ok = await verifyPassword(currentPassword, userRes.rows[0].password_hash);
    if (!ok) {
      return NextResponse.json({ error: "Tu clave actual es incorrecta" }, { status: 401 });
    }

    // Hashear y guardar la nueva clave
    const hash = await hashPassword(newPassword);
    await query("UPDATE users SET password_hash = $1 WHERE id = $2", [hash, user.id]);

    await logAudit({
      userId: user.id, action: "change_own_password", entity: "user",
      entityId: user.id, ip: getIp(req),
    });

    return NextResponse.json({
      ok: true,
      message: "Tu clave se cambió correctamente.",
    });
  } catch (e: any) {
    console.error("[change-password] error:", e);
    return NextResponse.json({ error: "Error del servidor" }, { status: 500 });
  }
}
