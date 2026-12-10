import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/route";
import { NextResponse } from "next/server";
import {
  InventarioService,
  ItemInventarioService,
  PermissaoService,
  AuditoriaService,
  UsuarioService,
} from "../../../lib/services.js";

export async function POST(request) {
  // Verificar autenticação
  const session = await getServerSession(authOptions);

  if (!session) {
    return NextResponse.json(
      { error: "Acesso negado. Usuário não autenticado." },
      { status: 401 }
    );
  }

  try {
    const { nome, gerarNumeroSemEtiqueta, ...itemData } = await request.json();

    console.log(`📝 Iniciando cadastro de item no inventário: ${nome}`);
    console.log(`👤 Usuário: ${session.user.email}`);
    console.log(`📋 Dados do item:`, { gerarNumeroSemEtiqueta, ...itemData });

    // Verificar se o inventário existe
    const inventario = await InventarioService.findByName(nome);
    if (!inventario) {
      return NextResponse.json(
        { error: "Inventário não encontrado." },
        { status: 404 }
      );
    }

    // Verificar permissões de acesso
    const hasAccess = await PermissaoService.canAccessInventario(
      session.user.email,
      nome
    );

    if (!hasAccess) {
      return NextResponse.json(
        {
          error:
            "Você não tem permissão para adicionar itens neste inventário.",
        },
        { status: 403 }
      );
    }

    // Verificar se já existe item com este número (quando informado manualmente)
    if (!gerarNumeroSemEtiqueta && itemData.NUMERO) {
      const existingItem = await ItemInventarioService.findByNumero(
        nome,
        itemData.NUMERO
      );
      if (existingItem) {
        return NextResponse.json(
          {
            error: `Item com número ${itemData.NUMERO} já existe neste inventário.`,
          },
          { status: 400 }
        );
      }
    }

    // Buscar ou criar usuário atual
    const usuario = await UsuarioService.findOrCreateFromSession(session.user);

    // Preparar dados do item para o banco (mantendo formato esperado pelo service)
    const baseItemParaBanco = {
      STATUS: itemData.STATUS || "",
      ED: itemData.ED || "",
      "CONTA CONTABIL": itemData["CONTA CONTABIL"] || "",
      DESCRICAO: itemData.DESCRICAO || "",
      RÓTULOS: itemData.RÓTULOS || "",
      "CARGA ATUAL": itemData["CARGA ATUAL"] || "",
      "SETOR DO RESPONSÁVEL": itemData["SETOR DO RESPONSÁVEL"] || "",
      "CAMPUS DA CARGA": itemData["CAMPUS DA CARGA"] || "",
      "CARGA CONTÁBIL": itemData["CARGA CONTÁBIL"] || "",
      "VALOR AQUISIÇÃO": itemData["VALOR AQUISIÇÃO"] || "",
      "VALOR DEPRECIADO": itemData["VALOR DEPRECIADO"] || "",
      "NUMERO NOTA FISCAL": itemData["NUMERO NOTA FISCAL"] || "",
      "NÚMERO DE SÉRIE": itemData["NÚMERO DE SÉRIE"] || "",
      "DATA DA ENTRADA": itemData["DATA DA ENTRADA"] || null,
      "DATA DA CARGA": itemData["DATA DA CARGA"] || null,
      FORNECEDOR: itemData.FORNECEDOR || "",
      MARCA: itemData.MARCA || "",
      MODELO: itemData.MODELO || "",
      SALA: itemData.SALA || "",
      SETOR: itemData.SETOR || "",
      "ESTADO DE CONSERVAÇÃO": itemData["ESTADO DE CONSERVAÇÃO"] || "",
    };

    let numeroFinal = itemData.NUMERO?.toString() || "";
    let novoItem = null;

    if (gerarNumeroSemEtiqueta) {
      // Geração segura com retry automático em caso de colisão concorrente (P2002)
      const MAX_TENTATIVAS = 5;
      let candidato =
        await ItemInventarioService.findProximoNumeroSemEtiqueta(nome);

      for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
        try {
          const itemParaBanco = {
            ...baseItemParaBanco,
            NUMERO: candidato,
          };
          novoItem = await ItemInventarioService.create(nome, itemParaBanco);
          numeroFinal = candidato;
          break;
        } catch (createError) {
          const isUniqueCollision =
            createError?.code === "P2002" ||
            String(createError?.message || "").includes("Unique constraint");

          if (isUniqueCollision && tentativa < MAX_TENTATIVAS) {
            const sufixoAtual = parseInt(candidato.slice(5), 10) || 0;
            candidato = "99999" + (sufixoAtual + 1);
            console.warn(
              `⚠️ Colisão no número sem etiqueta, tentando ${candidato} (tentativa ${tentativa + 1}/${MAX_TENTATIVAS})`
            );
            continue;
          }
          throw createError;
        }
      }
    } else {
      const itemParaBanco = {
        ...baseItemParaBanco,
        NUMERO: numeroFinal,
      };
      console.log(`💾 Salvando item no banco:`, itemParaBanco);
      novoItem = await ItemInventarioService.create(nome, itemParaBanco);
    }

    console.log(`✅ Item criado com sucesso:`, novoItem);

    // Se o item foi cadastrado durante inventário (tem NUMERO gerado/informado),
    // marcar automaticamente como inventariado E como cadastrado durante inventário
    if (numeroFinal && itemData.SALA) {
      console.log(
        `📋 Item cadastrado durante inventário - marcando como inventariado e com flag especial`
      );

      const updateData = {
        dataInventario: new Date().toISOString(),
        salaEncontrada: itemData.SALA,
        statusInventario: itemData.STATUS || "Em Uso",
        observacoesInventario: itemData.observacoes?.trim() || null,
        inventarianteId: usuario.id,
        cadastradoDuranteInventario: true,
      };

      const itemAtualizado = await ItemInventarioService.updateInventario(
        nome,
        numeroFinal,
        updateData,
        session.user.email
      );

      console.log(
        `✅ Item marcado como inventariado e cadastrado durante inventário:`,
        itemAtualizado
      );
    }

    // Log de auditoria
    await AuditoriaService.log(
      "add_item",
      session.user,
      {
        numero: numeroFinal,
        descricao: itemData.DESCRICAO,
        item_id: novoItem.id,
        semEtiqueta: Boolean(gerarNumeroSemEtiqueta),
      },
      nome
    );

    console.log(`📋 Log de auditoria registrado para item ${numeroFinal}`);

    return NextResponse.json(
      {
        success: true,
        numero: numeroFinal,
        item: novoItem,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("❌ Erro ao adicionar item:", error);
    return NextResponse.json(
      { error: "Erro interno do servidor ao adicionar item." },
      { status: 500 }
    );
  }
}
