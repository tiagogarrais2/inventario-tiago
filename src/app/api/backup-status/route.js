import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/route";
import prisma from "@/lib/db.js";
import { isAdminEmail } from "@/lib/admin.js";
import { InventarioService, UsuarioService } from "@/lib/services.js";

export async function GET(request) {
  const session = await getServerSession(authOptions);

  if (!session || !session.user) {
    return NextResponse.json(
      { error: "Acesso negado. Usuário não autenticado." },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const tipo = searchParams.get("tipo") || "global"; // "global" ou "inventario"
  const nomeInventario = searchParams.get("inventario");

  try {
    if (tipo === "global") {
      // Apenas Administradores Gerais podem consultar o status do backup global
      if (!isAdminEmail(session.user.email)) {
        return NextResponse.json(
          {
            isAdmin: false,
            error: "Acesso negado. Apenas Administradores Gerais podem acessar o status global.",
          },
          { status: 403 }
        );
      }

      // Buscar o log mais recente de backup global
      const ultimoLog = await prisma.auditLog.findFirst({
        where: {
          acao: "BACKUP_GLOBAL_GERADO",
        },
        orderBy: {
          timestamp: "desc",
        },
        include: {
          usuario: {
            select: { nome: true, email: true },
          },
        },
      });

      return NextResponse.json({
        isAdmin: true,
        tipo: "global",
        ultimoBackup: ultimoLog?.timestamp || null,
        usuario: ultimoLog?.usuario
          ? { nome: ultimoLog.usuario.nome, email: ultimoLog.usuario.email }
          : null,
        detalhes: ultimoLog?.detalhes || null,
      });
    }

    if (tipo === "inventario") {
      if (!nomeInventario) {
        return NextResponse.json(
          { error: "O parâmetro 'inventario' é obrigatório para tipo inventario." },
          { status: 400 }
        );
      }

      // Buscar o inventário e validar se o usuário é proprietário ou Admin Geral
      const invObj = await InventarioService.findByName(nomeInventario);
      if (!invObj) {
        return NextResponse.json(
          { error: "Inventário não encontrado." },
          { status: 404 }
        );
      }

      const usuario = await UsuarioService.findOrCreateFromSession(session.user);
      const autorizado =
        invObj.proprietarioId === usuario.id || isAdminEmail(session.user.email);

      if (!autorizado) {
        return NextResponse.json(
          { error: "Acesso negado. Apenas o(a) administrador(a) do inventário pode consultar este status." },
          { status: 403 }
        );
      }

      // Buscar o log mais recente de backup deste inventário específico
      const condicoes = [{ detalhes: { path: ["inventario"], equals: nomeInventario } }];
      if (invObj?.id) {
        condicoes.push({ inventarioId: invObj.id });
      }

      const ultimoLog = await prisma.auditLog.findFirst({
        where: {
          acao: "BACKUP_INVENTARIO_GERADO",
          OR: condicoes,
        },
        orderBy: {
          timestamp: "desc",
        },
        include: {
          usuario: {
            select: { nome: true, email: true },
          },
        },
      });

      return NextResponse.json({
        tipo: "inventario",
        inventario: nomeInventario,
        ultimoBackup: ultimoLog?.timestamp || null,
        usuario: ultimoLog?.usuario
          ? { nome: ultimoLog.usuario.nome, email: ultimoLog.usuario.email }
          : null,
        detalhes: ultimoLog?.detalhes || null,
      });
    }

    return NextResponse.json({ error: "Tipo inválido." }, { status: 400 });
  } catch (error) {
    console.error("[BACKUP STATUS] Erro ao consultar status do backup:", error);
    return NextResponse.json(
      { error: "Erro interno ao consultar status de backup." },
      { status: 500 }
    );
  }
}
