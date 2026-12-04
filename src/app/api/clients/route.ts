import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import { sanitize, getIp, hashPassword } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import crypto from "crypto";

// GET /api/clients - Listar todos los clientes
export async function GET(req: NextRequest) {
  const user = requireRole(req, ["owner", "admin", "collector"]);
  if (user instanceof NextResponse) return user;
  try {
    const res = await query(`
      SELECT c.id, c.name, c.email, c.phone, c.cedula, c.direccion,
             c.ref_personal_nombre, c.ref_personal_tel,
             c.ref_familiar_nombre, c.ref_familiar_tel,
             c.lugar_trabajo, c.ingreso_mensual, c.qr_token, c.user_id,
             c.created_at
      FROM clients c ORDER BY c.id DESC
    `);
    return NextResponse.json(res.rows);
  } catch (e: any) {
    return NextResponse.json({ error: "Error del servidor" }, { status: 500 });
  }
}

// POST /api/clients - Crear cliente (con ficha completa + usuario automático)
export async function POST(req: NextRequest) {
  const user = requireRole(req, ["owner", "admin", "collector"]);
  if (user instanceof NextResponse) return user;
  let body: any;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const name = sanitize(body.name).trim();
  const email = sanitize(body.email || "").trim().slice(0, 100);
  const phone = sanitize(body.phone || "").trim().slice(0, 30);
  const cedula = sanitize(body.cedula || "").trim().slice(0, 20);
  const direccion = sanitize(body.direccion || "").trim().slice(0, 300);
  const refPersonalNombre = sanitize(body.ref_personal_nombre || "").trim().slice(0, 100);
  const refPersonalTel = sanitize(body.ref_personal_tel || "").trim().slice(0, 30);
  const refFamiliarNombre = sanitize(body.ref_familiar_nombre || "").trim().slice(0, 100);
  const refFamiliarTel = sanitize(body.ref_familiar_tel || "").trim().slice(0, 30);
  const lugarTrabajo = sanitize(body.lugar_trabajo || "").trim().slice(0, 150);
  const ingresoMensual = Number(body.ingreso_mensual) || 0;

  if (name.length < 2) {
    return NextResponse.json({ error: "Nombre muy corto" }, { status: 422 });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Email inválido" }, { status: 422 });
  }

  // Generar QR token único
  const qrToken = crypto.randomBytes(16).toString("hex");

  // === Usuario y clave del cliente ===
  // Username: el que ponga el dueño en el formulario
  // Si no pone nada, usar cédula sin guiones; si tampoco tiene cédula, generar uno con nombre+sufijo
  // Clave: la que ponga el dueño en el formulario; si no pone nada, generar una de 4 dígitos
  let clienteUsername = "";
  let clientePassword = "";

  // Username
  const usernameFormulario = sanitize(body.cliente_username || "").trim().toLowerCase().slice(0, 50);
  if (usernameFormulario) {
    clienteUsername = usernameFormulario;
  } else if (cedula) {
    clienteUsername = cedula.replace(/[-\s.]/g, "").toLowerCase();
  } else {
    const nombreLimpio = name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 15);
    const sufijo = Math.floor(100 + Math.random() * 900);
    clienteUsername = `${nombreLimpio}${sufijo}`;
  }

  // Clave
  const claveFormulario = sanitize(body.clave || "").trim();
  if (claveFormulario.length >= 4) {
    clientePassword = claveFormulario;
  } else {
    clientePassword = String(Math.floor(1000 + Math.random() * 9000));
  }

  try {
    // 1. Crear el usuario del cliente en tabla users
    const hash = await hashPassword(clientePassword);
    const userRes = await query(
      `INSERT INTO users (username, password_hash, role, email)
       VALUES ($1, $2, 'client', $3)
       ON CONFLICT (username) DO UPDATE SET password_hash = $2
       RETURNING id`,
      [clienteUsername, hash, email || null]
    );
    const clienteUserId = userRes.rows[0].id;

    // 2. Crear el cliente en tabla clients, vinculado al user
    const res = await query(
      `INSERT INTO clients (
        name, email, phone, cedula, direccion,
        ref_personal_nombre, ref_personal_tel,
        ref_familiar_nombre, ref_familiar_tel,
        lugar_trabajo, ingreso_mensual, qr_token, user_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING id, name, email, phone, qr_token, cedula`,
      [name, email || null, phone || null, cedula || null, direccion || null,
       refPersonalNombre || null, refPersonalTel || null,
       refFamiliarNombre || null, refFamiliarTel || null,
       lugarTrabajo || null, ingresoMensual, qrToken, clienteUserId]
    );
    const clientId = res.rows[0].id;

    // 3. Actualizar el user con el client_id
    await query("UPDATE users SET client_id = $1 WHERE id = $2", [clientId, clienteUserId]);

    await logAudit({
      userId: user.id, action: "create_client", entity: "client",
      entityId: clientId, ip: getIp(req),
      details: {
        name, cedula, phone,
        cliente_username: clienteUsername,
        cliente_password_inicial: "(igual a la cédula)",
      },
    });

    return NextResponse.json({
      ...res.rows[0],
      cliente_username: clienteUsername,
      cliente_password_inicial: clientePassword,
      message: `Cliente creado. Su usuario es "${clienteUsername}" y su clave es "${clientePassword}". Dile al cliente que puede cambiarla al entrar.`,
    });
  } catch (e: any) {
    return NextResponse.json({ error: "Error del servidor: " + e.message }, { status: 500 });
  }
}
