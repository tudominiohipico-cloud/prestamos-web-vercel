import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getAdminFromRequest } from "@/lib/admin-auth";
import { logAudit } from "@/lib/audit";

// DELETE /api/admin/houses/[id] — borra una casa de empeño y todo lo asociado
// Solo el super admin puede hacerlo
// Borra en cascada: usuarios, clientes, préstamos, pagos, etc. de ESA casa
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (!admin.is_super_admin) {
    return NextResponse.json({ error: "Solo el dueño del sistema puede borrar casas" }, { status: 403 });
  }

  const { id } = await params;
  const houseId = Number(id);
  if (!Number.isFinite(houseId) || houseId < 1) {
    return NextResponse.json({ error: "id inválido" }, { status: 422 });
  }

  try {
    // 1. Obtener info de la casa antes de borrar
    const houseRes = await query("SELECT id, name FROM houses WHERE id = $1", [houseId]);
    if (houseRes.rows.length === 0) {
      return NextResponse.json({ error: "Casa no encontrada" }, { status: 404 });
    }
    const houseName = houseRes.rows[0].name;

    // 2. Obtener los user_ids de los usuarios de esa casa
    const usersRes = await query("SELECT id FROM users WHERE house_id = $1", [houseId]);
    const userIds = usersRes.rows.map((r: any) => r.id);

    // 3. Obtener los client_ids de los clientes de esa casa
    const clientsRes = await query("SELECT id, user_id FROM clients WHERE house_id = $1", [houseId]);
    const clientIds = clientsRes.rows.map((r: any) => r.id);
    const clientUserIds = clientsRes.rows.map((r: any) => r.user_id).filter(Boolean);

    // 4. Obtener los loan_ids de los préstamos de esos clientes
    let loanIds: number[] = [];
    if (clientIds.length > 0) {
      const loansRes = await query(
        "SELECT id FROM loans WHERE client_id = ANY($1::int[])",
        [clientIds]
      );
      loanIds = loansRes.rows.map((r: any) => r.id);
    }

    // 5. Borrar en orden (respetando foreign keys)
    // payments
    if (loanIds.length > 0) {
      await query("DELETE FROM payments WHERE loan_id = ANY($1::int[])", [loanIds]);
    }
    // no_pagos
    if (loanIds.length > 0) {
      await query("DELETE FROM no_pagos WHERE loan_id = ANY($1::int[])", [loanIds]);
    }
    // daily_collections
    if (loanIds.length > 0) {
      await query("DELETE FROM daily_collections WHERE loan_id = ANY($1::int[])", [loanIds]);
    }
    // collaterals
    if (loanIds.length > 0) {
      await query("DELETE FROM collaterals WHERE loan_id = ANY($1::int[])", [loanIds]);
    }
    // digital_payments
    if (loanIds.length > 0) {
      await query("DELETE FROM digital_payments WHERE loan_id = ANY($1::int[])", [loanIds]);
    }
    // offline_payments
    if (loanIds.length > 0) {
      await query("DELETE FROM offline_payments WHERE loan_id = ANY($1::int[])", [loanIds]);
    }
    // loans
    if (clientIds.length > 0) {
      await query("DELETE FROM loans WHERE client_id = ANY($1::int[])", [clientIds]);
    }
    // motorizados (si tienen user_id de esa casa)
    if (userIds.length > 0) {
      await query("DELETE FROM motorizados WHERE user_id = ANY($1::int[])", [userIds]);
    }
    // capital_transactions
    try { await query("DELETE FROM capital_transactions WHERE house_id = $1", [houseId]); } catch {}
    // expenses (puede no tener house_id)
    try { await query("DELETE FROM expenses WHERE house_id = $1", [houseId]); } catch {}
    // clients (incluye borrar sus QR tokens)
    try { await query("DELETE FROM clients WHERE house_id = $1", [houseId]); } catch {}
    // users de esa casa (dueños, admins, cobradores, clientes)
    try { await query("DELETE FROM users WHERE house_id = $1", [houseId]); } catch {}
    // También borrar los users que eran clientes (por si no tenían house_id)
    if (clientUserIds.length > 0) {
      await query("DELETE FROM users WHERE id = ANY($1::int[])", [clientUserIds]);
    }
    // house_config
    try { await query("DELETE FROM house_config WHERE house_id = $1", [houseId]); } catch {}
    // notifications de esa casa
    try { await query("DELETE FROM notifications WHERE house_id = $1", [houseId]); } catch {}
    // Finalmente, borrar la casa
    await query("DELETE FROM houses WHERE id = $1", [houseId]);

    // Auditar
    await logAudit({
      userId: admin.id, action: "delete_house", entity: "house",
      entityId: houseId, ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim(),
      details: { house_name: houseName, deleted_data: { users: userIds.length, clients: clientIds.length, loans: loanIds.length } },
    });

    return NextResponse.json({
      ok: true,
      message: `Casa "${houseName}" borrada correctamente junto con todos sus datos (${userIds.length} usuarios, ${clientIds.length} clientes, ${loanIds.length} préstamos).`,
    });
  } catch (e: any) {
    console.error("[delete house] error:", e);
    return NextResponse.json({ error: "Error del servidor: " + e.message }, { status: 500 });
  }
}
