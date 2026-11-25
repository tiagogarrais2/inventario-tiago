"use client";
import React, { useState, useEffect, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Button from "../../components/Button";
import { useFocusTrap } from "../../lib/useFocusTrap";

export default function RelatorioPage({ params }) {
  const unwrappedParams = React.use(params);
  const [nome, setNome] = useState(unwrappedParams?.nome || "");

  const { data: session, status } = useSession();
  const router = useRouter();
  const [itensPorSala, setItensPorSala] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasAccess, setHasAccess] = useState(false);
  const [nomeExibicao, setNomeExibicao] = useState("");
  const [accessLoading, setAccessLoading] = useState(true);
  const [salaSelecionada, setSalaSelecionada] = useState("");
  const [todasSalas, setTodasSalas] = useState([]);
  const [servidores, setServidores] = useState([]);
  const [modalAberto, setModalAberto] = useState(false);
  const [itemSelecionado, setItemSelecionado] = useState(null);
  const { modalRef: modalInventarioRef } = useFocusTrap({
    isOpen: modalAberto,
    onClose: () => setModalAberto(false),
  });
  const [formData, setFormData] = useState({
    dataInventario: new Date().toISOString().split("T")[0],
    inventariante: "",
    salaEncontrada: "",
    statusInventario: "",
    cargaAtual: "",
    estadoConservacao: "",
    observacoes: "",
  });

  // Filtros de visualização e ordenação das salas
  const [ordenacaoSalas, setOrdenacaoSalas] = useState("maisNaoInventariados");
  const [ocultarConcluidas, setOcultarConcluidas] = useState(false);

  // Filtros internos dos itens
  const [filtroStatus, setFiltroStatus] = useState("todos"); // "todos", "pendentes", "inventariados"
  const [termoBusca, setTermoBusca] = useState("");
  const [filtroCarga, setFiltroCarga] = useState("");
  const [filtroMarcador, setFiltroMarcador] = useState("todos"); // "todos", "movidos", "semEtiqueta", "comCorrecao", "cadastrados"
  const [ordenacaoItens, setOrdenacaoItens] = useState("padrao"); // "padrao", "pendentes-primeiro", "tombo-asc", "tombo-desc", "descricao-asc"

  // Lista fixa de status
  const STATUS_OPTIONS = [
    "Em Uso",
    "Ativo",
    "Baixado",
    "Ocioso",
    "Em Manutenção",
    "Recuperável",
    "Em Desfazimento",
    "Extraviado/Desaparecido",
    "Pendente",
  ];

  // Lista fixa de estados de conservação
  const ESTADOS_CONSERVACAO = [
    "Bom",
    "Regular",
    "Ocioso",
    "Recuperável",
    "Antieconômico",
  ];

  // Verificar permissões de acesso
  useEffect(() => {
    async function verificarPermissoes() {
      if (status === "loading") return;

      if (status === "unauthenticated") {
        router.push("/");
        return;
      }

      try {
        const response = await fetch(
          `/api/verificar-acesso?inventario=${encodeURIComponent(nome)}`
        );
        const data = await response.json();

        if (response.ok) {
          setHasAccess(data.hasAccess);
          if (data.nomeExibicao) setNomeExibicao(data.nomeExibicao);
        } else {
          setHasAccess(false);
        }
      } catch (error) {
        console.error("Erro ao verificar permissões:", error);
        setHasAccess(false);
      }

      setAccessLoading(false);
    }

    verificarPermissoes();
  }, [nome, status, router]);

  useEffect(() => {
    if (!hasAccess || accessLoading) return;

    async function fetchRelatorio() {
      try {
        // Buscar todas as salas, itens, correções e servidores em paralelo
        const [salasRes, itensRes, correcoesRes, servidoresRes] =
          await Promise.all([
            fetch(`/api/salas?inventario=${encodeURIComponent(nome)}`),
            fetch(`/api/inventario?inventario=${encodeURIComponent(nome)}`),
            fetch(`/api/correcoes-todas/${encodeURIComponent(nome)}`),
            fetch(`/api/servidores?inventario=${encodeURIComponent(nome)}`),
          ]);

        if (!salasRes.ok) {
          const errorData = await salasRes.json();
          throw new Error(errorData.error || "Erro ao carregar salas.");
        }
        if (!itensRes.ok) {
          const errorData = await itensRes.json();
          throw new Error(errorData.error || "Erro ao carregar inventário.");
        }
        if (!correcoesRes.ok) {
          console.warn(
            "Erro ao carregar correções, continuando sem elas:",
            await correcoesRes.text()
          );
        }

        if (!servidoresRes.ok) {
          console.warn(
            "Erro ao carregar servidores, continuando sem lista de servidores:",
            await servidoresRes.text()
          );
          setServidores([]);
        } else {
          const servidoresData = await servidoresRes.json();
          setServidores(servidoresData);
        }

        const salas = await salasRes.json();
        const itens = await itensRes.json();
        const correcoesData = correcoesRes.ok
          ? await correcoesRes.json()
          : { correcoesPorItem: {} };
        const correcoesPorItem = correcoesData.correcoesPorItem || {};

        // Guardar todas as salas para o dropdown
        setTodasSalas(salas.sort());

        // Agrupar itens por sala
        const agrupado = {};
        salas.forEach((sala) => {
          agrupado[sala] = [];
        });

        // Agrupar itens por sala e incluir correções (já carregadas)
        for (const item of itens) {
          const sala = item.salaEncontrada || item.sala || "Sala não definida";

          if (!agrupado[sala]) {
            agrupado[sala] = [];
          }

          // Adicionar item com suas correções (já carregadas da API)
          agrupado[sala].push({
            ...item,
            historicoCorrecoes: correcoesPorItem[item.numero] || [],
          });
        }

        setItensPorSala(agrupado);
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    }
    fetchRelatorio();
  }, [nome, hasAccess, accessLoading]);

  // Estatísticas calculadas por sala
  const statsSalas = useMemo(() => {
    const stats = {};
    for (const sala of todasSalas) {
      const itens = itensPorSala[sala] || [];
      const total = itens.length;
      const inventariados = itens.filter((i) => !!i.dataInventario).length;
      const pendentes = total - inventariados;
      const percentualInventariados = total > 0 ? (inventariados / total) * 100 : 0;
      const percentualPendentes = total > 0 ? (pendentes / total) * 100 : 0;
      stats[sala] = {
        total,
        inventariados,
        pendentes,
        percentualInventariados,
        percentualPendentes,
      };
    }
    return stats;
  }, [todasSalas, itensPorSala]);

  // Totais consolidados
  const totaisGerais = useMemo(() => {
    let totalItens = 0;
    let inventariados = 0;
    for (const sala of todasSalas) {
      const st = statsSalas[sala];
      if (st) {
        totalItens += st.total;
        inventariados += st.inventariados;
      }
    }
    const pendentes = totalItens - inventariados;
    const progresso =
      totalItens > 0 ? ((inventariados / totalItens) * 100).toFixed(1) : "0.0";

    return {
      totalSalas: todasSalas.length,
      totalItens,
      inventariados,
      pendentes,
      progresso,
    };
  }, [todasSalas, statsSalas]);

  // Salas ordenadas e filtradas
  const salasOrdenadas = useMemo(() => {
    let lista = [...todasSalas];

    lista.sort((salaA, salaB) => {
      const stA = statsSalas[salaA] || {
        pendentes: 0,
        total: 0,
        percentualPendentes: 0,
      };
      const stB = statsSalas[salaB] || {
        pendentes: 0,
        total: 0,
        percentualPendentes: 0,
      };

      if (ordenacaoSalas === "maisNaoInventariados") {
        if (stB.pendentes !== stA.pendentes) return stB.pendentes - stA.pendentes;
        if (stB.total !== stA.total) return stB.total - stA.total;
        return salaA.localeCompare(salaB, undefined, { numeric: true });
      }

      if (ordenacaoSalas === "maiorPorcentagemPendentes") {
        if (stB.percentualPendentes !== stA.percentualPendentes) {
          return stB.percentualPendentes - stA.percentualPendentes;
        }
        if (stB.pendentes !== stA.pendentes) return stB.pendentes - stA.pendentes;
        return salaA.localeCompare(salaB, undefined, { numeric: true });
      }

      if (ordenacaoSalas === "menosNaoInventariados") {
        if (stA.pendentes !== stB.pendentes) return stA.pendentes - stB.pendentes;
        return salaA.localeCompare(salaB, undefined, { numeric: true });
      }

      // alfabetica
      return salaA.localeCompare(salaB, undefined, { numeric: true });
    });

    if (ocultarConcluidas) {
      lista = lista.filter((sala) => {
        const st = statsSalas[sala];
        return !st || st.pendentes > 0;
      });
    }

    return lista;
  }, [todasSalas, statsSalas, ordenacaoSalas, ocultarConcluidas]);

  // Top salas com mais pendências para foco prioritário
  const topSalasPendentes = useMemo(() => {
    return [...todasSalas]
      .filter((sala) => (statsSalas[sala]?.pendentes || 0) > 0)
      .sort(
        (a, b) =>
          (statsSalas[b]?.pendentes || 0) - (statsSalas[a]?.pendentes || 0)
      )
      .slice(0, 5);
  }, [todasSalas, statsSalas]);

  // Lista de servidores presentes nos itens filtráveis
  const servidoresDaSala = useMemo(() => {
    const nomesSet = new Set();
    const salasParaAnalisar =
      salaSelecionada && salaSelecionada !== "todas"
        ? [salaSelecionada]
        : todasSalas;

    for (const s of salasParaAnalisar) {
      const itens = itensPorSala[s] || [];
      for (const item of itens) {
        if (item.cargaAtual && item.cargaAtual.trim()) {
          nomesSet.add(item.cargaAtual.trim());
        }
      }
    }

    return Array.from(nomesSet).sort((a, b) => a.localeCompare(b));
  }, [salaSelecionada, todasSalas, itensPorSala]);

  // Filtragem e ordenação inteligente de itens
  const filtrarEOrdenarItens = (itens) => {
    if (!itens || itens.length === 0) return [];

    let resultado = itens.filter((item) => {
      // Filtro de status
      if (filtroStatus === "pendentes" && item.dataInventario) return false;
      if (filtroStatus === "inventariados" && !item.dataInventario) return false;

      // Filtro de servidor / carga
      if (filtroCarga && (item.cargaAtual || "").trim() !== filtroCarga)
        return false;

      // Filtro por marcador especial
      if (filtroMarcador === "movidos") {
        const movido =
          item.salaEncontrada && item.sala && item.salaEncontrada !== item.sala;
        if (!movido) return false;
      } else if (filtroMarcador === "semEtiqueta") {
        if (!item.numero?.startsWith("99999")) return false;
      } else if (filtroMarcador === "comCorrecao") {
        const temCorr =
          item.temCorrecoes ||
          (item.historicoCorrecoes && item.historicoCorrecoes.length > 0);
        if (!temCorr) return false;
      } else if (filtroMarcador === "cadastrados") {
        if (!item.cadastradoDuranteInventario) return false;
      }

      // Filtro textual
      if (termoBusca.trim()) {
        const termo = termoBusca.toLowerCase().trim();
        const numMatch = (item.numero || "").toLowerCase().includes(termo);
        const descMatch = (item.descricao || "").toLowerCase().includes(termo);
        const cargaMatch = (item.cargaAtual || "").toLowerCase().includes(termo);
        const obsMatch = (item.observacoesInventario || "")
          .toLowerCase()
          .includes(termo);
        if (!numMatch && !descMatch && !cargaMatch && !obsMatch) return false;
      }

      return true;
    });

    // Ordenação dos itens
    resultado.sort((a, b) => {
      if (ordenacaoItens === "pendentes-primeiro") {
        const pendA = !a.dataInventario ? 0 : 1;
        const pendB = !b.dataInventario ? 0 : 1;
        if (pendA !== pendB) return pendA - pendB;
        return (a.numero || "").localeCompare(b.numero || "", undefined, {
          numeric: true,
        });
      }

      if (ordenacaoItens === "tombo-asc") {
        return (a.numero || "").localeCompare(b.numero || "", undefined, {
          numeric: true,
        });
      }

      if (ordenacaoItens === "tombo-desc") {
        return (b.numero || "").localeCompare(a.numero || "", undefined, {
          numeric: true,
        });
      }

      if (ordenacaoItens === "descricao-asc") {
        return (a.descricao || "").localeCompare(b.descricao || "");
      }

      return 0;
    });

    return resultado;
  };

  // Função para abrir modal de inventário
  const abrirModalInventario = (item, salaDoItem) => {
    setItemSelecionado(item);
    setFormData({
      dataInventario: new Date().toISOString().split("T")[0],
      inventariante: session?.user?.email || "",
      salaEncontrada:
        salaDoItem || salaSelecionada || item.salaEncontrada || item.sala || "",
      statusInventario: item.statusInventario || "Em Uso",
      cargaAtual: item.cargaAtual || "",
      estadoConservacao: item.estadoConservacao || "Bom",
      observacoes: "",
    });
    setModalAberto(true);
  };

  // Função para enviar dados do inventário
  const enviarInventario = async () => {
    if (!itemSelecionado) return;

    if (!formData.cargaAtual.trim()) {
      alert('Campo "Carga Atual" é obrigatório.');
      return;
    }
    if (!formData.estadoConservacao) {
      alert('Campo "Estado de Conservação" é obrigatório.');
      return;
    }

    try {
      const response = await fetch("/api/update-inventario", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: nome,
          numero: itemSelecionado.numero,
          salaEncontrada: formData.salaEncontrada,
          sala: itemSelecionado.salaEncontrada || itemSelecionado.sala,
          dataInventario: new Date().toISOString(),
          status: formData.statusInventario,
          estadoConservacao: formData.estadoConservacao,
          cargaAtual: formData.cargaAtual,
          inventariante: formData.inventariante,
        }),
      });

      if (response.ok) {
        // Atualizar o estado local em todas as listas de salas
        const novosItensPorSala = { ...itensPorSala };
        for (const s of Object.keys(novosItensPorSala)) {
          novosItensPorSala[s] = novosItensPorSala[s].map((item) =>
            item.numero === itemSelecionado.numero
              ? { ...item, ...formData, dataInventario: formData.dataInventario }
              : item
          );
        }

        setItensPorSala(novosItensPorSala);
        setModalAberto(false);
        setItemSelecionado(null);
        alert("Item inventariado com sucesso!");
      } else {
        throw new Error("Erro ao inventariar item");
      }
    } catch (error) {
      console.error("Erro:", error);
      alert("Erro ao inventariar item. Tente novamente.");
    }
  };

  const limparFiltrosItens = () => {
    setFiltroStatus("todos");
    setTermoBusca("");
    setFiltroCarga("");
    setFiltroMarcador("todos");
    setOrdenacaoItens("padrao");
  };

  const temFiltroAtivo =
    filtroStatus !== "todos" ||
    termoBusca.trim() !== "" ||
    filtroCarga !== "" ||
    filtroMarcador !== "todos" ||
    ordenacaoItens !== "padrao";

  // Renderizador unificado do Card de Item
  const renderItemCard = (item, index, salaAtual) => {
    return (
      <li
        key={item.numero || index}
        style={{
          marginBottom: "12px",
          padding: "14px",
          border: item.cadastradoDuranteInventario
            ? "2px solid #007bff"
            : item.dataInventario
              ? "2px solid #28a745"
              : item.temCorrecoes
                ? "2px solid #ff9800"
                : "1px solid #ccc",
          backgroundColor: item.dataInventario ? "#d4edda" : "#f8d7da",
          color: item.dataInventario ? "#155724" : "#721c24",
          borderRadius: "6px",
          position: "relative",
          boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
        }}
      >
        {/* Badges alinhados no topo */}
        <div
          style={{
            position: "absolute",
            top: "-10px",
            right: "10px",
            display: "flex",
            gap: "6px",
            flexWrap: "wrap",
            justifyContent: "flex-end",
            maxWidth: "75%",
          }}
        >
          {item.dataInventario && (
            <span
              style={{
                backgroundColor: "#28a745",
                color: "white",
                padding: "2px 8px",
                fontSize: "11px",
                borderRadius: "10px",
                fontWeight: "bold",
                boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
              }}
            >
              ✅ INVENTARIADO
            </span>
          )}
          {item.temCorrecoes && (
            <span
              style={{
                backgroundColor: "#ff9800",
                color: "white",
                padding: "2px 8px",
                fontSize: "11px",
                borderRadius: "10px",
                fontWeight: "bold",
                boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
              }}
            >
              📋 CORRIGIDO
            </span>
          )}
          {item.cadastradoDuranteInventario && (
            <span
              style={{
                backgroundColor: "#007bff",
                color: "white",
                padding: "2px 8px",
                fontSize: "11px",
                borderRadius: "10px",
                fontWeight: "bold",
                boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
              }}
            >
              📝 CADASTRADO
            </span>
          )}
          {item.salaEncontrada &&
            item.sala &&
            item.salaEncontrada !== item.sala && (
              <span
                style={{
                  backgroundColor: "#9c27b0",
                  color: "white",
                  padding: "2px 8px",
                  fontSize: "11px",
                  borderRadius: "10px",
                  fontWeight: "bold",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
                }}
              >
                🚚 MOVIDO
              </span>
            )}
        </div>

        {/* Badge SEM ETIQUETA à esquerda */}
        {item.numero?.startsWith("99999") && (
          <div
            style={{
              position: "absolute",
              top: "-10px",
              left: "10px",
              backgroundColor: "#e67e22",
              color: "white",
              padding: "2px 8px",
              fontSize: "11px",
              borderRadius: "10px",
              fontWeight: "bold",
              boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
            }}
          >
            🏷️ SEM ETIQUETA
          </div>
        )}

        <div style={{ marginTop: "4px", lineHeight: "1.6" }}>
          <div>
            <strong>Número de Tombamento:</strong>{" "}
            <span style={{ fontSize: "15px", fontWeight: "bold" }}>
              {item.numero}
            </span>
          </div>
          <div>
            <strong>Descrição:</strong> {item.descricao || "N/A"}
          </div>
          <div>
            <strong>Status do Bem:</strong>{" "}
            {item.statusInventario || item.status || "N/A"}
          </div>
          <div>
            <strong>Responsável / Carga Atual:</strong>{" "}
            <span style={{ fontWeight: 600 }}>{item.cargaAtual || "N/A"}</span>
          </div>
          <div>
            <strong>Inventariante:</strong>{" "}
            {item.inventariante?.nome || item.inventariante || "N/A"}
          </div>
          <div>
            <strong>Data do Inventário:</strong>{" "}
            {item.dataInventario ? (
              <span style={{ fontWeight: "bold", color: "#155724" }}>
                {new Date(item.dataInventario).toLocaleDateString("pt-BR")}
              </span>
            ) : (
              <span style={{ fontWeight: "bold", color: "#721c24" }}>
                ⏳ Não inventariado (Pendente)
              </span>
            )}
          </div>

          {item.observacoesInventario && (
            <div style={{ marginTop: "4px" }}>
              <strong>📝 Observações:</strong> {item.observacoesInventario}
            </div>
          )}

          {item.salaEncontrada &&
            item.sala &&
            item.salaEncontrada !== item.sala && (
              <div style={{ marginTop: "4px", color: "#9c27b0" }}>
                <strong>🚚 Item movido:</strong> Encontrado na sala{" "}
                <strong>{item.salaEncontrada}</strong> (Sala original cadastrada:{" "}
                <strong>{item.sala}</strong>)
              </div>
            )}

          {item.cadastradoDuranteInventario && (
            <div style={{ marginTop: "4px", color: "#007bff" }}>
              <strong>🔖 Item cadastrado durante o inventário</strong>
            </div>
          )}

          {item.numero?.startsWith("99999") && (
            <div style={{ marginTop: "4px", color: "#e67e22" }}>
              <strong>🏷️ Sobra de inventário — Bem sem etiqueta</strong>
            </div>
          )}

          {item.temCorrecoes && (
            <div style={{ marginTop: "6px" }}>
              <strong style={{ color: "#ff9800" }}>
                📋 Este item possui {item.totalCorrecoes || item.historicoCorrecoes?.length || 1} correção(ões) de dados
              </strong>
              {item.ultimaCorrecao && (
                <div style={{ fontSize: "12px", color: "#ff9800", marginTop: "2px" }}>
                  Última correção: {new Date(item.ultimaCorrecao).toLocaleString("pt-BR")}
                </div>
              )}

              {/* Histórico completo de correções */}
              {item.historicoCorrecoes && item.historicoCorrecoes.length > 0 && (
                <div
                  style={{
                    marginTop: "10px",
                    padding: "10px",
                    backgroundColor: "#fff3cd",
                    border: "1px solid #ffeaa7",
                    borderRadius: "5px",
                    fontSize: "13px",
                  }}
                >
                  <strong style={{ color: "#856404" }}>
                    HISTÓRICO DE CORREÇÕES:
                  </strong>
                  {item.historicoCorrecoes.map((correcao, idx) => {
                    const dataCorrecao = new Date(
                      correcao.createdAt
                    ).toLocaleString("pt-BR");

                    let dadosCorrigidos = {};
                    let observacoesLimpas = correcao.observacoes || "";

                    const regexCampos = /Campos alterados: (.+)/;
                    const match = observacoesLimpas.match(regexCampos);

                    if (match) {
                      observacoesLimpas = observacoesLimpas
                        .replace(/\n\nCampos alterados:.+/, "")
                        .trim();
                      const camposTexto = match[1];
                      const campos = camposTexto.split(" | ");

                      campos.forEach((campo) => {
                        const [nomeCampo, valores] = campo.split(": ");
                        if (valores) {
                          const [original, novo] = valores.split(" → ");
                          dadosCorrigidos[nomeCampo] = {
                            original: original?.replace(/&quot;/g, "") || "",
                            novo: novo?.replace(/&quot;/g, "") || "",
                          };
                        }
                      });
                    }

                    return (
                      <div
                        key={idx}
                        style={{
                          marginTop: "8px",
                          paddingTop: "8px",
                          borderTop: idx > 0 ? "1px solid #ddd" : "none",
                        }}
                      >
                        <div style={{ fontWeight: "bold", color: "#856404" }}>
                          Correção #{idx + 1} • {dataCorrecao} • Por:{" "}
                          {correcao.inventariante?.nome ||
                            correcao.inventariante?.email ||
                            "Usuário não identificado"}
                        </div>

                        {Object.keys(dadosCorrigidos).length > 0 &&
                          Object.entries(dadosCorrigidos).map(([campo, valor]) => (
                            <div key={campo} style={{ marginTop: "4px" }}>
                              <div style={{ fontWeight: "bold", fontSize: "12px" }}>
                                {campo}
                              </div>
                              <div style={{ fontSize: "12px" }}>
                                Valor original: &quot;{valor?.original || "Não informado"}&quot; → Novo valor: &quot;{valor?.novo || "Não informado"}&quot;
                              </div>
                            </div>
                          ))}

                        {observacoesLimpas && (
                          <div style={{ marginTop: "6px" }}>
                            <div style={{ fontWeight: "bold", fontSize: "12px" }}>
                              📝 Observações
                            </div>
                            <div style={{ fontSize: "12px", fontStyle: "italic" }}>
                              {observacoesLimpas}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Botão de inventário para itens pendentes */}
          {!item.dataInventario && (
            <div style={{ marginTop: "12px" }}>
              <Button
                onClick={() => abrirModalInventario(item, salaAtual)}
                style={{
                  backgroundColor: "#28a745",
                  color: "white",
                  padding: "6px 14px",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontSize: "13px",
                  fontWeight: "bold",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = "#218838";
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = "#28a745";
                }}
              >
                📝 Inventariar Item
              </Button>
            </div>
          )}
        </div>
      </li>
    );
  };

  // Loading de autenticação
  if (status === "loading" || accessLoading) {
    return (
      <div className="flex justify-center items-center min-h-[50vh]">
        <div className="text-lg">Verificando permissões...</div>
      </div>
    );
  }

  // Usuário não autenticado
  if (status === "unauthenticated") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-4">
        <h1 className="text-2xl font-bold text-gray-800">Acesso Restrito</h1>
        <p className="text-gray-600 text-center">
          Você precisa estar autenticado para acessar relatórios.
        </p>
      </div>
    );
  }

  // Usuário não tem acesso ao inventário
  if (!hasAccess) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-4">
        <h1 className="text-2xl font-bold text-red-600">Acesso Negado</h1>
        <p className="text-gray-600 text-center">
          Você não tem permissão para acessar este relatório.
        </p>
        <Button
          onClick={() => router.push("/")}
          className="bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 px-4 rounded transition duration-200"
        >
          Voltar ao Início
        </Button>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ padding: "30px", textAlign: "center" }}>
        <p style={{ fontSize: "18px", color: "#666" }}>Carregando dados das salas e itens...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: "30px" }}>
        <p style={{ color: "red", fontWeight: "bold" }}>Erro: {error}</p>
        <Button onClick={() => router.push(`/inventario/${nome}`)}>
          Voltar ao Inventário
        </Button>
      </div>
    );
  }

  return (
    <div style={{ padding: "20px", maxWidth: "1280px", margin: "0 auto" }}>
      {/* Barra de Navegação Superior */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "15px",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <a
          href={`/inventario/${nome}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            color: "#007bff",
            textDecoration: "none",
            fontWeight: "600",
            fontSize: "14px",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.textDecoration = "underline";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.textDecoration = "none";
          }}
        >
          ← Voltar ao Painel do Inventário
        </a>

        <div style={{ fontSize: "13px", color: "#6c757d" }}>
          Inventário: <strong>{nomeExibicao || nome}</strong>
        </div>
      </div>

      {/* Título Principal */}
      <div style={{ marginBottom: "20px" }}>
        <h1
          style={{
            fontSize: "24px",
            fontWeight: "bold",
            color: "#2c3e50",
            margin: "0 0 5px 0",
          }}
        >
          🏢 Relatório de Itens por Sala
        </h1>
        <p style={{ margin: 0, color: "#6c757d", fontSize: "14px" }}>
          Acompanhe e ordene as salas com maior concentração de bens pendentes de conferência.
        </p>
      </div>

      {/* Cards de Métricas Gerais */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "12px",
          marginBottom: "20px",
        }}
      >
        <div
          style={{
            backgroundColor: "#f8f9fa",
            border: "1px solid #e9ecef",
            borderRadius: "8px",
            padding: "14px",
            boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ fontSize: "12px", color: "#6c757d", textTransform: "uppercase", fontWeight: "bold" }}>
            Total de Salas
          </div>
          <div style={{ fontSize: "24px", fontWeight: "bold", color: "#2c3e50", marginTop: "4px" }}>
            {totaisGerais.totalSalas}
          </div>
          <div style={{ fontSize: "11px", color: "#6c757d", marginTop: "2px" }}>
            Salas registradas no sistema
          </div>
        </div>

        <div
          style={{
            backgroundColor: "#f8f9fa",
            border: "1px solid #e9ecef",
            borderRadius: "8px",
            padding: "14px",
            boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ fontSize: "12px", color: "#6c757d", textTransform: "uppercase", fontWeight: "bold" }}>
            Total de Bens
          </div>
          <div style={{ fontSize: "24px", fontWeight: "bold", color: "#2c3e50", marginTop: "4px" }}>
            {totaisGerais.totalItens}
          </div>
          <div style={{ fontSize: "11px", color: "#6c757d", marginTop: "2px" }}>
            Itens vinculados a salas
          </div>
        </div>

        <div
          style={{
            backgroundColor: "#d4edda",
            border: "1px solid #c3e6cb",
            borderRadius: "8px",
            padding: "14px",
            boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ fontSize: "12px", color: "#155724", textTransform: "uppercase", fontWeight: "bold" }}>
            Inventariados
          </div>
          <div style={{ fontSize: "24px", fontWeight: "bold", color: "#155724", marginTop: "4px" }}>
            {totaisGerais.inventariados}
            <span style={{ fontSize: "14px", fontWeight: "normal", marginLeft: "8px" }}>
              ({totaisGerais.progresso}%)
            </span>
          </div>
          <div style={{ fontSize: "11px", color: "#155724", marginTop: "2px" }}>
            Bens localizados e conferidos
          </div>
        </div>

        <div
          style={{
            backgroundColor: totaisGerais.pendentes > 0 ? "#fff3cd" : "#e2e3e5",
            border: totaisGerais.pendentes > 0 ? "1px solid #ffeeba" : "1px solid #d6d8db",
            borderRadius: "8px",
            padding: "14px",
            boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
          }}
        >
          <div
            style={{
              fontSize: "12px",
              color: totaisGerais.pendentes > 0 ? "#856404" : "#383d41",
              textTransform: "uppercase",
              fontWeight: "bold",
            }}
          >
            Pendentes
          </div>
          <div
            style={{
              fontSize: "24px",
              fontWeight: "bold",
              color: totaisGerais.pendentes > 0 ? "#dc3545" : "#383d41",
              marginTop: "4px",
            }}
          >
            {totaisGerais.pendentes}
          </div>
          <div
            style={{
              fontSize: "11px",
              color: totaisGerais.pendentes > 0 ? "#856404" : "#383d41",
              marginTop: "2px",
            }}
          >
            Foco de trabalho da comissão
          </div>
        </div>
      </div>

      {/* Painel de Seleção e Ordenação das Salas */}
      <div
        style={{
          marginBottom: "20px",
          padding: "16px",
          border: "1px solid #dcdcdc",
          borderRadius: "8px",
          backgroundColor: "#ffffff",
          boxShadow: "0 2px 4px rgba(0,0,0,0.03)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginBottom: "12px",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "17px", color: "#2c3e50" }}>
            🏢 Seleção e Ordenação de Salas
          </h2>

          {/* Controle de ordenação e filtro das salas */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <label style={{ fontSize: "13px", fontWeight: "bold", color: "#495057" }}>
              Ordenar salas por:
            </label>
            <select
              value={ordenacaoSalas}
              onChange={(e) => setOrdenacaoSalas(e.target.value)}
              style={{
                padding: "6px 10px",
                border: "1px solid #ced4da",
                borderRadius: "4px",
                fontSize: "13px",
                backgroundColor: "white",
                fontWeight: "500",
              }}
            >
              <option value="maisNaoInventariados">
                ⏳ Mais itens não inventariados (prioridade)
              </option>
              <option value="maiorPorcentagemPendentes">
                📊 Maior % de pendências
              </option>
              <option value="alfabetica">
                🔤 Ordem alfabética (A-Z)
              </option>
              <option value="menosNaoInventariados">
                ✅ Menos itens não inventariados
              </option>
            </select>

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "13px",
                color: "#495057",
                cursor: "pointer",
                userSelect: "none",
                marginLeft: "8px",
              }}
            >
              <input
                type="checkbox"
                checked={ocultarConcluidas}
                onChange={(e) => setOcultarConcluidas(e.target.checked)}
                style={{ cursor: "pointer" }}
              />
              Ocultar salas 100% concluídas
            </label>
          </div>
        </div>

        {/* Dropdown de Salas com contadores de pendências */}
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <select
            value={salaSelecionada}
            onChange={(e) => setSalaSelecionada(e.target.value)}
            style={{
              padding: "9px 12px",
              border: "2px solid #007bff",
              borderRadius: "5px",
              fontSize: "14px",
              minWidth: "320px",
              maxWidth: "100%",
              backgroundColor: "white",
              fontWeight: "bold",
              color: "#333",
            }}
          >
            <option value="">Selecione uma sala para visualizar...</option>
            <option value="todas">
              🏢 Todas as salas ({totaisGerais.pendentes} pendentes / {totaisGerais.totalItens} total)
            </option>
            {salasOrdenadas.map((sala) => {
              const st = statsSalas[sala] || { pendentes: 0, total: 0 };
              const indicador =
                st.pendentes > 0 ? `⏳ ${st.pendentes} pendente(s)` : `✅ Concluída`;
              return (
                <option key={sala} value={sala}>
                  {sala} — {indicador} ({st.total} total)
                </option>
              );
            })}
          </select>

          {salaSelecionada && salaSelecionada !== "todas" && (
            <span style={{ fontSize: "14px", color: "#495057" }}>
              Sala selecionada: <strong>{salaSelecionada}</strong> —{" "}
              {statsSalas[salaSelecionada]?.pendentes > 0 ? (
                <span style={{ color: "#dc3545", fontWeight: "bold" }}>
                  {statsSalas[salaSelecionada]?.pendentes} item(ns) pendente(s)
                </span>
              ) : (
                <span style={{ color: "#28a745", fontWeight: "bold" }}>
                  Todos os {statsSalas[salaSelecionada]?.total || 0} itens conferidos!
                </span>
              )}{" "}
              de {statsSalas[salaSelecionada]?.total || 0} no total
            </span>
          )}

          {salaSelecionada === "todas" && (
            <span style={{ fontSize: "14px", color: "#495057" }}>
              Exibindo <strong>{salasOrdenadas.length}</strong> sala(s) com{" "}
              <strong>{totaisGerais.pendentes}</strong> itens pendentes no geral
            </span>
          )}
        </div>

        {/* Atalhos Rápidos para Top Salas com mais pendências */}
        {topSalasPendentes.length > 0 && (
          <div
            style={{
              marginTop: "14px",
              paddingTop: "12px",
              borderTop: "1px dashed #e2e8f0",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontSize: "12px",
                fontWeight: "bold",
                color: "#c0392b",
                textTransform: "uppercase",
              }}
            >
              🎯 Foco prioritário (mais pendências):
            </span>
            {topSalasPendentes.map((sala) => {
              const st = statsSalas[sala];
              const isAtiva = salaSelecionada === sala;
              return (
                <button
                  key={sala}
                  type="button"
                  onClick={() => setSalaSelecionada(sala)}
                  style={{
                    backgroundColor: isAtiva ? "#dc3545" : "#fff",
                    color: isAtiva ? "#fff" : "#c0392b",
                    border: "1px solid #dc3545",
                    borderRadius: "16px",
                    padding: "3px 10px",
                    fontSize: "12px",
                    fontWeight: "600",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  title={`Clique para ir direto para a sala ${sala}`}
                >
                  {sala} ({st?.pendentes} pendente{st?.pendentes > 1 ? "s" : ""})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Painel de Filtros Inteligentes dos Itens (ativo quando uma sala ou todas são selecionadas) */}
      {salaSelecionada && (
        <div
          style={{
            marginBottom: "25px",
            padding: "16px",
            backgroundColor: "#f1f5f9",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "12px",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <div style={{ fontWeight: "bold", fontSize: "15px", color: "#1e293b" }}>
              🔍 Filtros de Itens {salaSelecionada === "todas" ? "(Todas as Salas)" : `(Sala: ${salaSelecionada})`}
            </div>
            {temFiltroAtivo && (
              <button
                type="button"
                onClick={limparFiltrosItens}
                style={{
                  backgroundColor: "#64748b",
                  color: "white",
                  border: "none",
                  padding: "4px 10px",
                  borderRadius: "4px",
                  fontSize: "12px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                ✕ Limpar Filtros
              </button>
            )}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "12px",
            }}
          >
            {/* Busca textual */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: "bold",
                  color: "#475569",
                  marginBottom: "4px",
                }}
              >
                Buscar por texto / tombamento:
              </label>
              <input
                type="text"
                value={termoBusca}
                onChange={(e) => setTermoBusca(e.target.value)}
                placeholder="Nº tombamento, descrição, carga..."
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  border: "1px solid #94a3b8",
                  borderRadius: "4px",
                  fontSize: "13px",
                  backgroundColor: "white",
                }}
              />
            </div>

            {/* Filtro de Status do Item */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: "bold",
                  color: "#475569",
                  marginBottom: "4px",
                }}
              >
                Status da Conferência:
              </label>
              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  border: "1px solid #94a3b8",
                  borderRadius: "4px",
                  fontSize: "13px",
                  backgroundColor: "white",
                }}
              >
                <option value="todos">Todos os itens</option>
                <option value="pendentes">⏳ Apenas Não Inventariados (Pendentes)</option>
                <option value="inventariados">✅ Apenas Inventariados</option>
              </select>
            </div>

            {/* Filtro por Servidor / Carga Atual */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: "bold",
                  color: "#475569",
                  marginBottom: "4px",
                }}
              >
                Responsável / Carga Atual:
              </label>
              <select
                value={filtroCarga}
                onChange={(e) => setFiltroCarga(e.target.value)}
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  border: "1px solid #94a3b8",
                  borderRadius: "4px",
                  fontSize: "13px",
                  backgroundColor: "white",
                }}
              >
                <option value="">Todos os servidores</option>
                {servidoresDaSala.map((serv) => (
                  <option key={serv} value={serv}>
                    {serv}
                  </option>
                ))}
              </select>
            </div>

            {/* Marcadores especiais */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: "bold",
                  color: "#475569",
                  marginBottom: "4px",
                }}
              >
                Marcadores Especiais:
              </label>
              <select
                value={filtroMarcador}
                onChange={(e) => setFiltroMarcador(e.target.value)}
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  border: "1px solid #94a3b8",
                  borderRadius: "4px",
                  fontSize: "13px",
                  backgroundColor: "white",
                }}
              >
                <option value="todos">Todos os marcadores</option>
                <option value="movidos">🚚 Apenas itens movidos de sala</option>
                <option value="semEtiqueta">🏷️ Apenas sem etiqueta (99999)</option>
                <option value="comCorrecao">📋 Apenas com correções</option>
                <option value="cadastrados">📝 Apenas cadastrados no inventário</option>
              </select>
            </div>

            {/* Ordenação dos itens */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: "bold",
                  color: "#475569",
                  marginBottom: "4px",
                }}
              >
                Ordenar Itens por:
              </label>
              <select
                value={ordenacaoItens}
                onChange={(e) => setOrdenacaoItens(e.target.value)}
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  border: "1px solid #94a3b8",
                  borderRadius: "4px",
                  fontSize: "13px",
                  backgroundColor: "white",
                }}
              >
                <option value="padrao">Padrão da lista</option>
                <option value="pendentes-primeiro">⏳ Pendentes primeiro</option>
                <option value="tombo-asc">🔢 Tombamento (crescente)</option>
                <option value="tombo-desc">🔢 Tombamento (decrescente)</option>
                <option value="descricao-asc">🔤 Descrição (A-Z)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Mensagem quando nenhuma sala for selecionada */}
      {!salaSelecionada && (
        <div
          style={{
            padding: "30px",
            border: "1px dashed #cbd5e1",
            backgroundColor: "#f8fafc",
            color: "#64748b",
            textAlign: "center",
            borderRadius: "8px",
            marginBottom: "20px",
            fontSize: "15px",
          }}
        >
          🏢 Selecione uma sala específica ou escolha <strong>&quot;Todas as salas&quot;</strong> no menu acima para começar a conferência.
        </div>
      )}

      {/* Visualização de uma Sala Selecionada */}
      {salaSelecionada && salaSelecionada !== "todas" && (() => {
        const itensDaSala = itensPorSala[salaSelecionada] || [];
        const itensFiltrados = filtrarEOrdenarItens(itensDaSala);
        const st = statsSalas[salaSelecionada] || {
          total: itensDaSala.length,
          inventariados: 0,
          pendentes: itensDaSala.length,
          percentualInventariados: 0,
        };

        return (
          <div style={{ marginBottom: "30px" }}>
            {/* Cabeçalho da Sala com Barra de Progresso */}
            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                padding: "16px",
                marginBottom: "15px",
                boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                  marginBottom: "10px",
                }}
              >
                <h2 style={{ margin: 0, fontSize: "20px", color: "#1e293b" }}>
                  Sala: {salaSelecionada}
                </h2>
                <div style={{ fontSize: "13px" }}>
                  <span style={{ color: "#155724", fontWeight: "bold" }}>
                    ✅ {st.inventariados} inventariado(s)
                  </span>{" "}
                  •{" "}
                  <span style={{ color: "#721c24", fontWeight: "bold" }}>
                    ⏳ {st.pendentes} pendente(s)
                  </span>{" "}
                  • Total: <strong>{st.total}</strong>
                </div>
              </div>

              {/* Barra de Progresso */}
              <div
                style={{
                  height: "8px",
                  backgroundColor: "#e2e8f0",
                  borderRadius: "4px",
                  overflow: "hidden",
                  marginBottom: "8px",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${st.percentualInventariados}%`,
                    backgroundColor: "#28a745",
                    transition: "width 0.3s ease",
                  }}
                />
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "12px",
                  color: "#64748b",
                }}
              >
                <span>Progresso da sala: {st.percentualInventariados.toFixed(1)}%</span>
                <span>
                  Mostrando <strong>{itensFiltrados.length}</strong> de{" "}
                  <strong>{itensDaSala.length}</strong> itens
                </span>
              </div>
            </div>

            {itensDaSala.length === 0 ? (
              <div
                style={{
                  padding: "20px",
                  border: "1px solid #ddd",
                  backgroundColor: "#f8f9fa",
                  color: "#6c757d",
                  textAlign: "center",
                  fontStyle: "italic",
                  borderRadius: "5px",
                }}
              >
                📦 Nenhum item encontrado nesta sala.
              </div>
            ) : itensFiltrados.length === 0 ? (
              <div
                style={{
                  padding: "20px",
                  border: "1px solid #e2e8f0",
                  backgroundColor: "#fff",
                  color: "#64748b",
                  textAlign: "center",
                  borderRadius: "5px",
                }}
              >
                🔍 Nenhum item corresponde aos filtros selecionados.
              </div>
            ) : (
              <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {itensFiltrados.map((item, index) =>
                  renderItemCard(item, index, salaSelecionada)
                )}
              </ul>
            )}
          </div>
        );
      })()}

      {/* Visualização de Todas as Salas */}
      {salaSelecionada === "todas" && (
        <div style={{ marginBottom: "30px" }}>
          <div
            style={{
              padding: "12px 16px",
              backgroundColor: "#e0f2fe",
              border: "1px solid #bae6fd",
              borderRadius: "6px",
              color: "#0369a1",
              fontSize: "14px",
              marginBottom: "20px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <div>
              🏢 <strong>Visualização consolidada de todas as salas</strong> — ordenadas por:{" "}
              <em>
                {ordenacaoSalas === "maisNaoInventariados" && "Mais itens não inventariados (prioridade)"}
                {ordenacaoSalas === "maiorPorcentagemPendentes" && "Maior % de pendências"}
                {ordenacaoSalas === "alfabetica" && "Ordem alfabética (A-Z)"}
                {ordenacaoSalas === "menosNaoInventariados" && "Menos itens não inventariados"}
              </em>
            </div>
            {ocultarConcluidas && (
              <span style={{ fontSize: "12px", fontWeight: "bold" }}>
                (Salas 100% concluídas estão ocultas)
              </span>
            )}
          </div>

          {salasOrdenadas.length === 0 ? (
            <div
              style={{
                padding: "20px",
                border: "1px solid #ddd",
                backgroundColor: "#f8f9fa",
                color: "#6c757d",
                textAlign: "center",
                fontStyle: "italic",
                borderRadius: "5px",
              }}
            >
              📦 Nenhuma sala encontrada com os critérios atuais.
            </div>
          ) : (
            salasOrdenadas.map((sala) => {
              const itensDaSala = itensPorSala[sala] || [];
              const itensFiltrados = filtrarEOrdenarItens(itensDaSala);
              const st = statsSalas[sala] || {
                total: itensDaSala.length,
                inventariados: 0,
                pendentes: itensDaSala.length,
                percentualInventariados: 0,
              };

              // Se o usuário está buscando ou filtrando itens e esta sala não tem itens correspondentes, ocultar
              if (temFiltroAtivo && itensFiltrados.length === 0) {
                return null;
              }

              return (
                <div
                  key={sala}
                  style={{
                    marginBottom: "30px",
                    border: "1px solid #e2e8f0",
                    borderRadius: "8px",
                    padding: "16px",
                    backgroundColor: "#ffffff",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
                  }}
                >
                  {/* Cabeçalho da sala individual na listagem geral */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "10px",
                      marginBottom: "10px",
                    }}
                  >
                    <h3 style={{ margin: 0, fontSize: "18px", color: "#1e293b" }}>
                      Sala: {sala}
                    </h3>

                    <div style={{ fontSize: "13px" }}>
                      <span style={{ color: "#155724", fontWeight: "bold" }}>
                        ✅ {st.inventariados}
                      </span>{" "}
                      •{" "}
                      <span style={{ color: "#721c24", fontWeight: "bold" }}>
                        ⏳ {st.pendentes} pendente(s)
                      </span>{" "}
                      • Total: <strong>{st.total}</strong>
                    </div>
                  </div>

                  {/* Barra de Progresso da sala */}
                  <div
                    style={{
                      height: "6px",
                      backgroundColor: "#e2e8f0",
                      borderRadius: "3px",
                      overflow: "hidden",
                      marginBottom: "12px",
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${st.percentualInventariados}%`,
                        backgroundColor: "#28a745",
                      }}
                    />
                  </div>

                  {itensDaSala.length === 0 ? (
                    <div
                      style={{
                        padding: "12px",
                        backgroundColor: "#f8f9fa",
                        color: "#6c757d",
                        textAlign: "center",
                        fontStyle: "italic",
                        borderRadius: "4px",
                        fontSize: "13px",
                      }}
                    >
                      📦 Nenhum item cadastrado nesta sala.
                    </div>
                  ) : itensFiltrados.length === 0 ? (
                    <div
                      style={{
                        padding: "12px",
                        backgroundColor: "#f8f9fa",
                        color: "#6c757d",
                        textAlign: "center",
                        borderRadius: "4px",
                        fontSize: "13px",
                      }}
                    >
                      🔍 Nenhum item nesta sala atende aos filtros atuais.
                    </div>
                  ) : (
                    <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                      {itensFiltrados.map((item, index) =>
                        renderItemCard(item, index, sala)
                      )}
                    </ul>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Modal de Inventário */}
      {modalAberto && itemSelecionado && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1000,
          }}
        >
          <div
            ref={modalInventarioRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-inventario-titulo"
            tabIndex={-1}
            style={{
              backgroundColor: "white",
              padding: "24px",
              borderRadius: "8px",
              maxWidth: "520px",
              width: "90%",
              maxHeight: "85vh",
              overflowY: "auto",
              boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
            }}
          >
            <h3 id="modal-inventario-titulo" style={{ marginTop: 0, color: "#1e293b" }}>
              📝 Inventariar Item: {itemSelecionado.numero}
            </h3>
            <p style={{ marginBottom: "15px", fontSize: "14px", color: "#475569" }}>
              <strong>Descrição:</strong> {itemSelecionado.descricao || "N/A"}
            </p>

            <div style={{ marginBottom: "15px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                Data do Inventário:
                <input
                  type="date"
                  value={formData.dataInventario}
                  readOnly
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "4px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                    backgroundColor: "#f8f9fa",
                  }}
                />
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                Inventariante:
                <input
                  type="text"
                  value={formData.inventariante}
                  readOnly
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "4px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                    backgroundColor: "#f8f9fa",
                  }}
                />
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                Sala Encontrada:
                <select
                  value={formData.salaEncontrada}
                  onChange={(e) =>
                    setFormData({ ...formData, salaEncontrada: e.target.value })
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "4px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                  }}
                >
                  <option value="">Selecione uma sala</option>
                  {todasSalas.map((sala) => (
                    <option key={sala} value={sala}>
                      {sala}
                    </option>
                  ))}
                </select>
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                Status do Inventário:
                <select
                  value={formData.statusInventario}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      statusInventario: e.target.value,
                    })
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "4px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                  }}
                >
                  {STATUS_OPTIONS.map((statusOp) => (
                    <option key={statusOp} value={statusOp}>
                      {statusOp}
                    </option>
                  ))}
                </select>
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                Carga Atual (Responsável):
                <select
                  value={formData.cargaAtual}
                  onChange={(e) =>
                    setFormData({ ...formData, cargaAtual: e.target.value })
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "4px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                  }}
                >
                  <option value="">Selecione um servidor</option>
                  {servidores.map((servidor) => (
                    <option key={servidor} value={servidor}>
                      {servidor}
                    </option>
                  ))}
                </select>
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                Estado de Conservação:
                <select
                  value={formData.estadoConservacao}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      estadoConservacao: e.target.value,
                    })
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "4px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                  }}
                >
                  {ESTADOS_CONSERVACAO.map((estado) => (
                    <option key={estado} value={estado}>
                      {estado}
                    </option>
                  ))}
                </select>
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "8px",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                Observações:
                <textarea
                  value={formData.observacoes}
                  onChange={(e) =>
                    setFormData({ ...formData, observacoes: e.target.value })
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "4px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                    minHeight: "60px",
                  }}
                />
              </label>
            </div>

            <div
              style={{
                display: "flex",
                gap: "10px",
                justifyContent: "flex-end",
              }}
            >
              <Button
                onClick={enviarInventario}
                style={{
                  backgroundColor: "#28a745",
                  color: "white",
                  padding: "8px 16px",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = "#218838";
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = "#28a745";
                }}
              >
                ✅ Confirmar Inventário
              </Button>
              <Button
                onClick={() => setModalAberto(false)}
                style={{
                  backgroundColor: "#6c757d",
                  color: "white",
                  padding: "8px 16px",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = "#5a6268";
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = "#6c757d";
                }}
              >
                ❌ Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
