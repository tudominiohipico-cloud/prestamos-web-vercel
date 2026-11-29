import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getAdminFromRequest, hashPassword } from "@/lib/admin-auth";
import { logAudit } from "@/lib/audit";

// POST /api/admin/reset-system — borra TODOS los datos y deja solo el super-admin
// Solo el super-admin (dueño del sistema) puede hacerlo
// Requiere confirmación: body { confirm: "BORRAR TODO" }
export async function POST(req: NextRequest) {
  // 1. Verificar que sea super admin
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (!admin.is_super_admin) {
    return NextResponse.json({ error: "Solo el dueño del sistema puede resetear" }, { status: 403 });
  }

  // 2. Verificar confirmación
  let body: any;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  if (body.confirm !== "BORRAR TODO") {
    return NextResponse.json({
      error: "Confirmación requerida. Envía { confirm: 'BORRAR TODO' } para resetear."
    }, { status: 422 });
  }

  try {
    // 3. Borrar TODOS los datos de TODAS las tablas en orden (respetando foreign keys)
    // Orden inverso de dependencias
    await query("TRUNCATE TABLE audit_logs CASCADE");
    await query("TRUNCATE TABLE notifications CASCADE");
    await query("TRUNCATE TABLE no_pagos CASCADE");
    await query("TRUNCATE TABLE daily_collections CASCADE");
    await query("TRUNCATE TABLE capital_transactions CASCADE");
    await query("TRUNCATE TABLE payments CASCADE");
    await query("TRUNCATE TABLE collaterals CASCADE");
    await query("TRUNCATE TABLE digital_payments CASCADE");
    await query("TRUNCATE TABLE offline_payments CASCADE");
    await query("TRUNCATE TABLE loans CASCADE");
    await query("TRUNCATE TABLE motorizados CASCADE");
    await query("TRUNCATE TABLE clients CASCADE");
    await query("TRUNCATE TABLE expenses CASCADE");
    await query("TRUNCATE TABLE loan_products CASCADE");

    // 4. Borrar usuarios (tabla users) - excepto los que son admin_users
    await query("TRUNCATE TABLE users CASCADE");

    // 5. Borrar casas de empeño
    await query("TRUNCATE TABLE houses CASCADE");
    await query("TRUNCATE TABLE house_config CASCADE");

    // 6. Borrar admin_users y recrear SOLO a bolivar
    await query("TRUNCATE TABLE admin_users CASCADE");

    // 7. Recrear el super-admin bolivar con la clave liam1414
    const hash = await hashPassword("liam1414");
    await query(
      `INSERT INTO admin_users (username, password_hash, role, is_super_admin, house_id)
       VALUES ($1, $2, $3, TRUE, NULL)`,
      ["bolivar", hash, "super_admin"]
    );

    // 8. Registrar en auditoría (en la nueva tabla limpia)
    await logAudit({
      userId: 1, // bolivar
      action: "RESET_SYSTEM",
      entity: "system",
      entityId: "ALL",
      ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim(),
      details: { timestamp: new Date().toISOString(), reason: "Reset manual por super admin" },
    });

    return NextResponse.json({
      ok: true,
      message: "Sistema reseteado correctamente. Solo queda el usuario bolivar con clave liam1414.",
      remaining_user: "bolivar",
      remaining_password: "liam1414",
      login_url: "/login-simple",
      admin_url: "/admin/dashboard",
    });
  } catch (e: any) {
    console.error("[reset-system] error:", e);
    return NextResponse.json(
      { ok: false, error: e.message, stack: e.stack },
      { status: 500 }
    );
  }
}
