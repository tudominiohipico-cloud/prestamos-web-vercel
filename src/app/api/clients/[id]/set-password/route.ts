import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import { sanitize, getIp, hashPassword } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

// POST /api/clients/[id]/set-password — el dueño asigna/cambia la clave del cliente
// Body: { password: "nueva_clave" }
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = requireRole(req, ["owner", "admin"]);
  if (user instanceof NextResponse) return user;

  const { id } = await params;
  const clientId = Number(id);
  if (!Number.isFinite(clientId) || clientId < 1) {
    return NextResponse.json({ error: "id inválido" }, { status: 422 });
  }

  let body: any;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const newPassword = sanitize(body.password || "").trim();
  if (newPassword.length < 4) {
    return NextResponse.json({ error: "Clave muy corta (mínimo 4 caracteres)" }, { status: 422 });
  }

  try {
    // Verificar que el cliente exista y obtener su user_id
    const clientRes = await query("SELECT id, name, user_id FROM clients WHERE id = $1", [clientId]);
    if (clientRes.rows.length === 0) {
      return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    }
    const client = clientRes.rows[0];
    if (!client.user_id) {
      return NextResponse.json({ error: "El cliente no tiene usuario vinculado" }, { status: 404 });
    }

    // Hashear la nueva clave
    const hash = await hashPassword(newPassword);
    await query("UPDATE users SET password_hash = $1 WHERE id = $2", [hash, client.user_id]);

    await logAudit({
      userId: user.id, action: "set_client_password", entity: "client",
      entityId: clientId, ip: getIp(req),
      details: { client_name: client.name, set_by: user.username },
    });

    return NextResponse.json({
      ok: true,
      message: `Clave del cliente "${client.name}" actualizada correctamente.`,
    });
  } catch (e: any) {
    console.error("[set-password] error:", e);
    return NextResponse.json({ error: "Error del servidor: " + e.message }, { status: 500 });
  }
}
