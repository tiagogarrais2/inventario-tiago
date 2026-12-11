"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Button from "../../../components/Button";

const ESTADOS_CONSERVACAO = [
  "Bom",
  "Regular",
  "Ocioso",
  "Recuperável",
  "Antieconômico",
];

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

const INTERVALO_MS = 1000; // 1 segundo entre requisições

export default function LoteInventariarPage({ params }) {
  const unwrappedParams = React.use(params);
  const nome = unwrappedParams?.nome || "";

  const { data: session, status } = useSession();
  const router = useRouter();

  const [hasAccess, setHasAccess] = useState(false);
  const [accessLoading, setAccessLoading] = useState(true);
  const [nomeExibicao, setNomeExibicao] = useState("");
  const [loadingDados, setLoadingDados] = useState(true);
  const [error, setError] = useState("");

  const [salasOptions, setSalasOptions] = useState([]);
  const [servidoresOptions, setServidoresOptions] = useState([]);

  // Etapa 1: Contexto da visita na sala
  const [salaEncontrada, setSalaEncontrada] = useState("");
  const [dropdownSalaAberto, setDropdownSalaAberto] = useState(false);
  const [filtroSala, setFiltroSala] = useState("");
  const dropdownSalaRef = useRef(null);
  const [itensDaSala, setItensDaSala] = useState([]);
  const [carregandoItensSala, setCarregandoItensSala] = useState(false);
  const [filtroPilulaSala, setFiltroPilulaSala] = useState("");
  const [ocultarJaInventariados, setOcultarJaInventariados] = useState(false);
  const [painelPilulasAberto, setPainelPilulasAberto] = useState(true);
  const [statusInventario, setStatusInventario] = useState("Em Uso");
  const [estadoConservacao, setEstadoConservacao] = useState("Bom");

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        dropdownSalaRef.current &&
        !dropdownSalaRef.current.contains(e.target)
      ) {
        setDropdownSalaAberto(false);
      }
      if (
        dropdownCargaRef.current &&
        !dropdownCargaRef.current.contains(e.target)
      ) {
        setDropdownCargaAberto(false);
      }
      if (!e.target?.closest?.("[data-dropdown-lista]")) {
        setDropdownListaAlvo(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Etapa 2: Lista de tombos (um campo por tombo) e itens sem etiqueta
  const [tombosCampos, setTombosCampos] = useState([""]);
  const inputsTombosRef = useRef([]);
  const [previewTombos, setPreviewTombos] = useState({});
  const [detalhesPorTombo, setDetalhesPorTombo] = useState({});
  const [qtdSemEtiqueta, setQtdSemEtiqueta] = useState(0);
  const chaveSemEtiqueta = (idx) => `SEM_ETIQUETA_${idx}`;

  // Configurações padrão da conferência
  const [cargaAtualPadrao, setCargaAtualPadrao] = useState("");
  const [dropdownCargaAberto, setDropdownCargaAberto] = useState(false);
  const [filtroCarga, setFiltroCarga] = useState("");
  const dropdownCargaRef = useRef(null);

  // Auxiliares para copiar/buscar descrição (compartilhado entre tombos novos e sem etiqueta)
  const [alvoBuscaDescricao, setAlvoBuscaDescricao] = useState(null);
  const [dropdownListaAlvo, setDropdownListaAlvo] = useState(null);
  const descTextareasRef = useRef({});
  const [tomboReferencia, setTomboReferencia] = useState("");
  const [buscandoTomboRef, setBuscandoTomboRef] = useState(false);
  const [termoBuscaDescricao, setTermoBuscaDescricao] = useState("");
  const [buscandoDescricoes, setBuscandoDescricoes] = useState(false);
  const [descricoesEncontradas, setDescricoesEncontradas] = useState([]);
  const [feedbackCopia, setFeedbackCopia] = useState("");

  // Etapa 3: Processamento e resultado
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progressoAtual, setProgressoAtual] = useState({ atual: 0, total: 0 });
  const [logs, setLogs] = useState([]);
  const [resumo, setResumo] = useState(null);
  const [numerosSemEtiquetaGerados, setNumerosSemEtiquetaGerados] = useState(
    []
  );
  const [copiadoSucesso, setCopiadoSucesso] = useState(false);

  // Modal de inventário unitário ao clicar em uma pílula da sala
  const [modalItemPilula, setModalItemPilula] = useState(null);
  const [modalFormData, setModalFormData] = useState({
    salaEncontrada: "",
    status: "Em Uso",
    estadoConservacao: "Bom",
    cargaAtual: "",
    novaObservacao: "",
  });
  const [salvandoModalPilula, setSalvandoModalPilula] = useState(false);
  const [erroModalPilula, setErroModalPilula] = useState("");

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
      } catch (err) {
        console.error("Erro ao verificar permissões:", err);
        setHasAccess(false);
      }

      setAccessLoading(false);
    }

    verificarPermissoes();
  }, [nome, status, router]);

  // Carregar salas e servidores
  useEffect(() => {
    if (!hasAccess || accessLoading) return;

    async function carregarListas() {
      try {
        const [salasRes, servidoresRes] = await Promise.all([
          fetch(`/api/salas?inventario=${encodeURIComponent(nome)}`),
          fetch(`/api/servidores?inventario=${encodeURIComponent(nome)}`),
        ]);

        if (!salasRes.ok) {
          throw new Error("Erro ao carregar salas do inventário.");
        }

        const salasData = await salasRes.json();
        salasData.sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
        setSalasOptions(salasData);

        const salaSalva = localStorage.getItem("salaSelecionada");
        if (salaSalva && salasData.includes(salaSalva)) {
          setSalaEncontrada(salaSalva);
        }

        if (servidoresRes.ok) {
          const servidoresData = await servidoresRes.json();
          servidoresData.sort((a, b) => a.localeCompare(b, "pt-BR"));
          setServidoresOptions(servidoresData);
        }
      } catch (err) {
        console.error("Erro ao carregar dados iniciais:", err);
        setError(err.message);
      } finally {
        setLoadingDados(false);
      }
    }

    carregarListas();
  }, [nome, hasAccess, accessLoading]);

  // Carregar tombos existentes na sala selecionada para pílulas clicáveis
  const carregarItensDaSala = async (nomeSalaAlvo) => {
    if (!hasAccess || !nome || !nomeSalaAlvo) {
      setItensDaSala([]);
      return;
    }

    setCarregandoItensSala(true);
    try {
      const res = await fetch(
        `/api/inventario?inventario=${encodeURIComponent(nome)}&sala=${encodeURIComponent(nomeSalaAlvo)}&preview=1`
      );
      if (!res.ok) {
        setItensDaSala([]);
        return;
      }
      const dados = await res.json();
      const lista = Array.isArray(dados) ? dados : [];
      // Pendentes primeiro, depois já inventariados, ordenados por número
      lista.sort((a, b) => {
        const aInv = Boolean(a.dataInventario);
        const bInv = Boolean(b.dataInventario);
        if (aInv !== bInv) return aInv ? 1 : -1;
        return String(a.numero || "").localeCompare(
          String(b.numero || ""),
          "pt-BR",
          { numeric: true }
        );
      });
      setItensDaSala(lista);

      // Pré-popular cache de preview para clique instantâneo sem nova requisição
      setPreviewTombos((prev) => {
        const novo = { ...prev };
        for (const item of lista) {
          if (!item?.numero) continue;
          novo[item.numero] = {
            status: "encontrado",
            descricao: item.descricao || "(Sem descrição cadastrada)",
            sala: item.salaEncontrada || item.sala || "",
            dataInventario: item.dataInventario || null,
            cargaAtual: item.cargaAtual || "",
            observacoesInventario: item.observacoesInventario || "",
          };
        }
        return novo;
      });
    } catch (err) {
      console.error("Erro ao carregar itens da sala:", err);
      setItensDaSala([]);
    } finally {
      setCarregandoItensSala(false);
    }
  };

  useEffect(() => {
    if (!hasAccess || accessLoading) return;
    setFiltroPilulaSala("");
    carregarItensDaSala(salaEncontrada);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salaEncontrada, hasAccess, accessLoading, nome]);

  const gruposItensSalaFiltrados = useMemo(() => {
    const termo = filtroPilulaSala.trim().toLowerCase();
    const mapa = new Map();

    for (const item of itensDaSala) {
      if (ocultarJaInventariados && item.dataInventario) continue;

      const num = String(item.numero || "").trim();
      const desc = (item.descricao || "").trim() || "(Sem descrição cadastrada)";
      const carga = (item.cargaAtual || "").trim();

      if (termo) {
        const bateNumero = num.toLowerCase().includes(termo);
        const bateDesc = desc.toLowerCase().includes(termo);
        const bateCarga = carga.toLowerCase().includes(termo);
        if (!bateNumero && !bateDesc && !bateCarga) continue;
      }

      if (!mapa.has(desc)) {
        mapa.set(desc, {
          chave: desc,
          descricao: desc,
          itens: [],
        });
      }
      mapa.get(desc).itens.push(item);
    }

    const grupos = Array.from(mapa.values());
    grupos.sort((a, b) => {
      const aPend = a.itens.some((i) => !i.dataInventario);
      const bPend = b.itens.some((i) => !i.dataInventario);
      if (aPend !== bPend) return aPend ? -1 : 1;
      return a.descricao.localeCompare(b.descricao, "pt-BR");
    });

    return grupos;
  }, [itensDaSala, ocultarJaInventariados, filtroPilulaSala]);

  const handleAbrirModalPilula = (itemSala) => {
    if (!itemSala || isSubmitting) return;
    setErroModalPilula("");
    setModalFormData({
      salaEncontrada:
        salaEncontrada || itemSala.salaEncontrada || itemSala.sala || "",
      status: itemSala.status || statusInventario || "Em Uso",
      estadoConservacao:
        itemSala.estadoConservacao || estadoConservacao || "Bom",
      cargaAtual: itemSala.cargaAtual || cargaAtualPadrao || "",
      novaObservacao: "",
    });
    setModalItemPilula(itemSala);
  };

  const handleSalvarModalPilula = async (e) => {
    e.preventDefault();
    if (!modalItemPilula || salvandoModalPilula) return;

    if (!modalFormData.salaEncontrada) {
      setErroModalPilula("Selecione a Sala Encontrada.");
      return;
    }
    if (!modalFormData.cargaAtual) {
      setErroModalPilula(
        "Selecione um servidor em Carga Atual. Todos os bens precisam de um servidor ativo."
      );
      return;
    }

    setSalvandoModalPilula(true);
    setErroModalPilula("");

    try {
      const autorCarimbo =
        session?.user?.name || session?.user?.email || "Usuário";
      const dataCarimbo = new Date().toLocaleDateString("pt-BR");
      const obsLimpa = (modalFormData.novaObservacao || "").trim();
      const obsNova = obsLimpa
        ? `[${autorCarimbo} - ${dataCarimbo}]: ${obsLimpa}`
        : "";
      const obsAnterior = (modalItemPilula.observacoesInventario || "").trim();
      const observacoesFinal =
        obsAnterior && obsNova
          ? `${obsAnterior} | ${obsNova}`
          : obsNova || obsAnterior || "";

      const res = await fetch("/api/update-inventario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome,
          numero: modalItemPilula.numero,
          salaEncontrada: modalFormData.salaEncontrada,
          sala: modalItemPilula.sala || modalFormData.salaEncontrada,
          dataInventario: new Date().toISOString(),
          status: modalFormData.status,
          estadoConservacao: modalFormData.estadoConservacao,
          cargaAtual: modalFormData.cargaAtual,
          observacoes: observacoesFinal,
          inventariante: autorCarimbo,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErroModalPilula(data.error || "Erro ao salvar inventário do item.");
        return;
      }

      const agoraIso = new Date().toISOString();
      const numItem = String(modalItemPilula.numero || "").trim();

      // Atualiza pílula imediatamente (ou remove da lista da sala se foi movido para outra sala)
      setItensDaSala((prev) => {
        const atualizados =
          modalFormData.salaEncontrada !== salaEncontrada
            ? prev.filter((it) => String(it.numero || "").trim() !== numItem)
            : prev.map((it) =>
                String(it.numero || "").trim() === numItem
                  ? {
                      ...it,
                      salaEncontrada: modalFormData.salaEncontrada,
                      status: modalFormData.status,
                      estadoConservacao: modalFormData.estadoConservacao,
                      cargaAtual: modalFormData.cargaAtual,
                      observacoesInventario: observacoesFinal,
                      dataInventario: agoraIso,
                    }
                  : it
              );

        atualizados.sort((a, b) => {
          const aInv = Boolean(a.dataInventario);
          const bInv = Boolean(b.dataInventario);
          if (aInv !== bInv) return aInv ? 1 : -1;
          return String(a.numero || "").localeCompare(
            String(b.numero || ""),
            "pt-BR",
            { numeric: true }
          );
        });
        return atualizados;
      });

      setPreviewTombos((prev) => ({
        ...prev,
        [numItem]: {
          status: "encontrado",
          descricao:
            modalItemPilula.descricao || "(Sem descrição cadastrada)",
          sala: modalFormData.salaEncontrada,
          dataInventario: agoraIso,
          cargaAtual: modalFormData.cargaAtual,
          observacoesInventario: observacoesFinal,
        },
      }));

      setModalItemPilula(null);
    } catch (err) {
      console.error("Erro ao inventariar item pelo modal:", err);
      setErroModalPilula("Erro de rede ao salvar. Tente novamente.");
    } finally {
      setSalvandoModalPilula(false);
    }
  };

  const handleToggleTomboPilula = (itemSala) => {
    const numero = String(itemSala?.numero || "").trim();
    if (!numero || isSubmitting) return;

    const jaNaLista = tombosUnicos.includes(numero);
    if (jaNaLista) {
      const restantes = tombosCampos.filter((t) => t.trim() !== numero);
      if (restantes.length === 0 || restantes[restantes.length - 1].trim() !== "") {
        restantes.push("");
      }
      setTombosCampos(restantes);
      return;
    }

    setPreviewTombos((prev) => ({
      ...prev,
      [numero]: {
        status: "encontrado",
        descricao: itemSala.descricao || "(Sem descrição cadastrada)",
        sala: itemSala.salaEncontrada || itemSala.sala || "",
        dataInventario: itemSala.dataInventario || null,
        cargaAtual: itemSala.cargaAtual || "",
        observacoesInventario: itemSala.observacoesInventario || "",
      },
    }));

    setTombosCampos((prev) => {
      const preenchidos = prev.map((t) => t.trim()).filter(Boolean);
      if (!preenchidos.includes(numero)) {
        preenchidos.push(numero);
      }
      preenchidos.push("");
      return preenchidos;
    });
  };

  const handleAdicionarTodosPendentesSala = (itensPendentes) => {
    if (!itensPendentes || itensPendentes.length === 0 || isSubmitting) return;

    setPreviewTombos((prev) => {
      const novo = { ...prev };
      for (const item of itensPendentes) {
        if (!item?.numero) continue;
        novo[item.numero] = {
          status: "encontrado",
          descricao: item.descricao || "(Sem descrição cadastrada)",
          sala: item.salaEncontrada || item.sala || "",
          dataInventario: item.dataInventario || null,
          cargaAtual: item.cargaAtual || "",
          observacoesInventario: item.observacoesInventario || "",
        };
      }
      return novo;
    });

    setTombosCampos((prev) => {
      const preenchidos = prev.map((t) => t.trim()).filter(Boolean);
      const setExistente = new Set(preenchidos);
      for (const item of itensPendentes) {
        const num = String(item.numero || "").trim();
        if (num && !setExistente.has(num)) {
          preenchidos.push(num);
          setExistente.add(num);
        }
      }
      preenchidos.push("");
      return preenchidos;
    });
  };

  // Analisar e deduplicar tombos digitados/bipados nos campos individuais
  const { tombosUnicos, totalDigitados, duplicadosRemovidos, contagemPorTombo } =
    useMemo(() => {
      const brutos = tombosCampos.map((t) => t.trim()).filter(Boolean);

      const vistos = new Set();
      const unicos = [];
      const contagem = {};
      for (const tombo of brutos) {
        contagem[tombo] = (contagem[tombo] || 0) + 1;
        if (!vistos.has(tombo)) {
          vistos.add(tombo);
          unicos.push(tombo);
        }
      }

      return {
        tombosUnicos: unicos,
        totalDigitados: brutos.length,
        duplicadosRemovidos: brutos.length - unicos.length,
        contagemPorTombo: contagem,
      };
    }, [tombosCampos]);

  // Consultar descrição dos tombos digitados para conferência em tempo real
  const consultarTombosEmLotePreview = async (listaTombos) => {
    if (!hasAccess || !nome || listaTombos.length === 0) return;

    const pendentes = listaTombos.filter((t) => !previewTombos[t]);
    if (pendentes.length === 0) return;

    // Marcar como loading
    setPreviewTombos((prev) => {
      const novo = { ...prev };
      for (const t of pendentes) {
        if (!novo[t]) novo[t] = { status: "loading" };
      }
      return novo;
    });

    // Consultar em pequenos lotes de 3 para não sobrecarregar
    for (let i = 0; i < pendentes.length; i += 3) {
      const lote = pendentes.slice(i, i + 3);
      await Promise.all(
        lote.map(async (tombo) => {
          try {
            const res = await fetch(
              `/api/inventario?inventario=${encodeURIComponent(nome)}&tombo=${encodeURIComponent(tombo)}&preview=1`
            );
            if (res.ok) {
              const item = await res.json();
              setPreviewTombos((prev) => ({
                ...prev,
                [tombo]: {
                  status: "encontrado",
                  descricao: item.descricao || "(Sem descrição cadastrada)",
                  sala: item.salaEncontrada || item.sala || "",
                  dataInventario: item.dataInventario || null,
                  cargaAtual: item.cargaAtual || "",
                  observacoesInventario: item.observacoesInventario || "",
                },
              }));
            } else if (res.status === 404) {
              setPreviewTombos((prev) => ({
                ...prev,
                [tombo]: { status: "nao_encontrado" },
              }));
            } else {
              setPreviewTombos((prev) => ({
                ...prev,
                [tombo]: { status: "erro" },
              }));
            }
          } catch {
            setPreviewTombos((prev) => ({
              ...prev,
              [tombo]: { status: "erro" },
            }));
          }
        })
      );
    }
  };

  // Dispara consulta automática após 1 segundo sem alteração nos tombos
  useEffect(() => {
    if (!hasAccess || accessLoading || tombosUnicos.length === 0) return;
    const timer = setTimeout(() => {
      consultarTombosEmLotePreview(tombosUnicos);
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tombosUnicos, hasAccess, accessLoading]);

  // Manipulação dos campos individuais de tombo (com criação automática do próximo espaço)
  const handleAlterarCampoTombo = (index, valor) => {
    const novos = [...tombosCampos];
    novos[index] = valor;

    // Se digitou no último campo, já abre automaticamente o próximo em branco
    if (index === novos.length - 1 && valor.trim() !== "") {
      novos.push("");
    }

    // Evitar acúmulo de múltiplos campos em branco seguidos no final
    while (
      novos.length > 1 &&
      novos[novos.length - 1].trim() === "" &&
      novos[novos.length - 2].trim() === ""
    ) {
      novos.pop();
    }

    setTombosCampos(novos);
  };

  const handleRemoverCampoTombo = (index) => {
    if (tombosCampos.length === 1) {
      setTombosCampos([""]);
      return;
    }
    const restantes = tombosCampos.filter((_, i) => i !== index);
    if (restantes[restantes.length - 1]?.trim() !== "") {
      restantes.push("");
    }
    setTombosCampos(restantes);
  };

  const handleColarTombosNoCampo = (e, index) => {
    const textoColado = e.clipboardData?.getData("text") || "";
    const itens = textoColado
      .split(/[\n,;\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (itens.length > 1) {
      e.preventDefault();
      const novos = [...tombosCampos];
      novos.splice(index, 1, ...itens);
      if (novos[novos.length - 1]?.trim() !== "") {
        novos.push("");
      }
      setTombosCampos(novos);
      setTimeout(() => {
        consultarTombosEmLotePreview(itens);
      }, 50);
    }
  };

  const aplicarDescricaoParaAlvo = (
    alvo,
    textoDescricao,
    sugestaoCarga = ""
  ) => {
    if (!alvo) return;
    setDetalhesPorTombo((prev) => ({
      ...prev,
      [alvo]: {
        ...(prev[alvo] || {}),
        descricao: textoDescricao,
      },
    }));
    if (!cargaAtualPadrao && sugestaoCarga) {
      setCargaAtualPadrao(sugestaoCarga);
    }
  };

  const aplicarDescricaoParaTodosSemEtiqueta = (textoDescricao) => {
    const qtd = Math.max(0, parseInt(qtdSemEtiqueta, 10) || 0);
    if (qtd <= 1 || !textoDescricao.trim()) return;
    setDetalhesPorTombo((prev) => {
      const novo = { ...prev };
      for (let i = 0; i < qtd; i++) {
        const chave = chaveSemEtiqueta(i);
        novo[chave] = {
          ...(novo[chave] || {}),
          descricao: textoDescricao,
        };
      }
      return novo;
    });
  };

  const obterDescricaoAnteriorPara = (alvo) => {
    const qtd = Math.max(0, parseInt(qtdSemEtiqueta, 10) || 0);

    if (alvo.startsWith("SEM_ETIQUETA_")) {
      const idxSem = parseInt(alvo.replace("SEM_ETIQUETA_", ""), 10);
      for (let i = idxSem - 1; i >= 0; i--) {
        const desc = (
          detalhesPorTombo[chaveSemEtiqueta(i)]?.descricao || ""
        ).trim();
        if (desc) return desc;
      }
      for (let i = tombosUnicos.length - 1; i >= 0; i--) {
        const desc = (detalhesPorTombo[tombosUnicos[i]]?.descricao || "").trim();
        if (desc) return desc;
      }
      return "";
    }

    const idxAtual = tombosUnicos.indexOf(alvo);
    const limite = idxAtual > 0 ? idxAtual - 1 : tombosUnicos.length - 1;
    for (let i = limite; i >= 0; i--) {
      if (tombosUnicos[i] === alvo) continue;
      const desc = (detalhesPorTombo[tombosUnicos[i]]?.descricao || "").trim();
      if (desc) return desc;
    }
    for (let i = qtd - 1; i >= 0; i--) {
      const desc = (
        detalhesPorTombo[chaveSemEtiqueta(i)]?.descricao || ""
      ).trim();
      if (desc) return desc;
    }
    return "";
  };

  // Copiar descrição de um tombo de referência para o alvo ativo
  const handleCopiarDeTombo = async (tomboAlvo) => {
    const numero = (tomboAlvo ?? tomboReferencia).trim();
    if (!numero || !alvoBuscaDescricao) {
      if (!numero) setFeedbackCopia("⚠️ Informe um tombo de referência para copiar.");
      return;
    }

    setBuscandoTomboRef(true);
    setFeedbackCopia("");

    try {
      const res = await fetch(
        `/api/inventario?inventario=${encodeURIComponent(nome)}&tombo=${encodeURIComponent(numero)}&preview=1`
      );

      if (!res.ok) {
        if (res.status === 404) {
          setFeedbackCopia(`❌ Tombo ${numero} não encontrado neste inventário.`);
        } else {
          setFeedbackCopia(`❌ Erro ao buscar o tombo ${numero}.`);
        }
        return;
      }

      const item = await res.json();
      if (item.descricao) {
        aplicarDescricaoParaAlvo(
          alvoBuscaDescricao,
          item.descricao,
          item.cargaAtual
        );
        let msg = `✅ Descrição copiada do tombo ${numero}!`;
        if (!cargaAtualPadrao && item.cargaAtual) {
          msg += ` (Carga "${item.cargaAtual}" também sugerida)`;
        }
        setFeedbackCopia(msg);
      } else {
        setFeedbackCopia(
          `⚠️ O tombo ${numero} foi encontrado, mas não possui descrição cadastrada.`
        );
      }
    } catch (err) {
      console.error("Erro ao buscar tombo de referência:", err);
      setFeedbackCopia("❌ Erro de rede ao buscar tombo de referência.");
    } finally {
      setBuscandoTomboRef(false);
    }
  };

  // Buscar descrições únicas existentes no inventário por palavra-chave
  const handleBuscarDescricoes = async () => {
    const termo = termoBuscaDescricao.trim();
    if (termo.length < 2) {
      setFeedbackCopia("⚠️ Digite pelo menos 2 caracteres para buscar.");
      return;
    }

    setBuscandoDescricoes(true);
    setFeedbackCopia("");
    setDescricoesEncontradas([]);

    try {
      const res = await fetch(
        `/api/inventario?inventario=${encodeURIComponent(nome)}&busca=${encodeURIComponent(termo)}`
      );
      if (!res.ok) {
        setFeedbackCopia("❌ Erro ao buscar descrições.");
        return;
      }

      const itens = await res.json();
      if (!Array.isArray(itens) || itens.length === 0) {
        setFeedbackCopia(`ℹ️ Nenhum item encontrado com "${termo}".`);
        return;
      }

      // Extrair descrições únicas (até 15 sugestões)
      const mapaUnicas = new Map();
      for (const item of itens) {
        const desc = (item.descricao || "").trim();
        if (desc && !mapaUnicas.has(desc)) {
          mapaUnicas.set(desc, {
            descricao: desc,
            cargaAtual: item.cargaAtual || "",
            exemploNumero: item.numero,
          });
          if (mapaUnicas.size >= 15) break;
        }
      }

      setDescricoesEncontradas(Array.from(mapaUnicas.values()));
    } catch (err) {
      console.error("Erro ao buscar descrições:", err);
      setFeedbackCopia("❌ Erro de rede ao buscar descrições.");
    } finally {
      setBuscandoDescricoes(false);
    }
  };

  // Busca automática após 1 segundo sem alteração no tombo de referência
  useEffect(() => {
    if (!hasAccess || accessLoading) return;
    const numero = tomboReferencia.trim();
    if (!numero) return;
    const timer = setTimeout(() => {
      handleCopiarDeTombo(numero);
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tomboReferencia, hasAccess, accessLoading]);

  // Busca automática ao digitar texto de descrição (mín. 2 caracteres)
  useEffect(() => {
    if (!hasAccess || accessLoading) return;
    const termo = termoBuscaDescricao.trim();
    if (termo.length < 2) {
      setDescricoesEncontradas([]);
      return;
    }
    const timer = setTimeout(() => {
      handleBuscarDescricoes();
    }, 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termoBuscaDescricao, hasAccess, accessLoading]);

  // Processar inventário em lote
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!salaEncontrada) {
      alert("Selecione a Sala Encontrada antes de iniciar.");
      return;
    }

    const qtdSemEtiq = Math.max(0, parseInt(qtdSemEtiqueta, 10) || 0);
    if (tombosUnicos.length === 0 && qtdSemEtiq === 0) {
      alert(
        "Informe pelo menos um tombo na lista ou uma quantidade de itens sem etiqueta."
      );
      return;
    }

    const tombosNaoEncontrados = tombosUnicos.filter(
      (t) => previewTombos[t]?.status === "nao_encontrado"
    );

    const tomboSemCarga = tombosNaoEncontrados.find(
      (t) => !(detalhesPorTombo[t]?.cargaAtual || "").trim() && !cargaAtualPadrao
    );
    if (tomboSemCarga) {
      alert(
        `Selecione um servidor em 'Carga Atual' (no item ${tomboSemCarga} ou nos padrões da sala). Todos os bens precisam de um servidor ativo no ato do inventário.`
      );
      return;
    }

    for (let i = 0; i < qtdSemEtiq; i++) {
      const cargaSem = (
        detalhesPorTombo[chaveSemEtiqueta(i)]?.cargaAtual || ""
      ).trim();
      if (!cargaSem && !cargaAtualPadrao) {
        alert(
          `Selecione um servidor em 'Carga Atual' para o item sem etiqueta #${i + 1} (ou nos padrões da sala). Todos os bens precisam de um servidor ativo no ato do inventário.`
        );
        return;
      }
    }

    const tomboSemDescricao = tombosNaoEncontrados.find(
      (t) => !(detalhesPorTombo[t]?.descricao || "").trim()
    );
    if (tomboSemDescricao) {
      alert(
        `Informe a descrição do tombo ${tomboSemDescricao} (que não consta na base) antes de iniciar.`
      );
      return;
    }

    for (let i = 0; i < qtdSemEtiq; i++) {
      const descSem = (
        detalhesPorTombo[chaveSemEtiqueta(i)]?.descricao || ""
      ).trim();
      if (!descSem) {
        alert(
          `Informe a descrição do item sem etiqueta #${i + 1} antes de iniciar.`
        );
        return;
      }
    }

    const totalOperacoes = tombosUnicos.length + qtdSemEtiq;
    setIsSubmitting(true);
    setProgressoAtual({ atual: 0, total: totalOperacoes });
    setLogs([]);
    setResumo(null);
    setNumerosSemEtiquetaGerados([]);
    setCopiadoSucesso(false);

    const contadores = {
      confirmados: 0,
      movidos: 0,
      reinventariados: 0,
      cadastradosNovos: 0,
      semEtiqueta: 0,
      erros: 0,
    };
    const gerados = [];

    const adicionarLog = (msg) => {
      setLogs((prev) => [...prev, msg]);
    };

    const aguardarIntervalo = (indiceAtual) => {
      if (indiceAtual < totalOperacoes - 1) {
        return new Promise((resolve) => setTimeout(resolve, INTERVALO_MS));
      }
      return Promise.resolve();
    };

    const autorCarimbo =
      session?.user?.name || session?.user?.email || "Usuário";
    const dataCarimbo = new Date().toLocaleDateString("pt-BR");
    const formatarObsComCarimbo = (texto) => {
      const limpo = (texto || "").trim();
      return limpo ? `[${autorCarimbo} - ${dataCarimbo}]: ${limpo}` : "";
    };

    let operacaoIdx = 0;

    // 1. Processar tombos da lista
    for (const tombo of tombosUnicos) {
      setProgressoAtual({ atual: operacaoIdx + 1, total: totalOperacoes });

      try {
        // Consultar se o tombo já existe
        const buscaRes = await fetch(
          `/api/inventario?inventario=${encodeURIComponent(nome)}&tombo=${encodeURIComponent(tombo)}`
        );

        if (buscaRes.ok) {
          const itemExistente = await buscaRes.json();
          const salaOriginal =
            itemExistente.salaEncontrada || itemExistente.sala || "";
          const jaInventariado = Boolean(itemExistente.dataInventario);
          const foiMovido =
            Boolean(salaOriginal) && salaOriginal !== salaEncontrada;
          const detalheItem = detalhesPorTombo[tombo] || {};
          const cargaAnterior = (itemExistente.cargaAtual || "").trim();
          const cargaIndividual = (detalheItem.cargaAtual || "").trim();
          const cargaFinal =
            cargaIndividual || cargaAnterior || cargaAtualPadrao;

          if (!cargaFinal) {
            contadores.erros++;
            adicionarLog(
              `❌ ${tombo} — Item sem servidor na carga. Defina uma 'Carga Atual' para confirmar o inventário.`
            );
            await aguardarIntervalo(operacaoIdx);
            operacaoIdx++;
            continue;
          }

          const cargaAlterada =
            Boolean(cargaFinal) &&
            Boolean(cargaAnterior) &&
            cargaFinal !== cargaAnterior;

          const statusItem = detalheItem.status || statusInventario;
          const conservacaoItem =
            detalheItem.estadoConservacao || estadoConservacao;
          const obsAnterior = (itemExistente.observacoesInventario || "").trim();
          const obsNova = formatarObsComCarimbo(detalheItem.observacao);
          const observacoesFinal =
            obsAnterior && obsNova
              ? `${obsAnterior} | ${obsNova}`
              : obsNova || obsAnterior || "";

          // Confirmar inventário (atualizando carga apenas se autorizado e com servidor válido)
          const updateRes = await fetch("/api/update-inventario", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              nome,
              numero: tombo,
              salaEncontrada,
              sala: salaOriginal || salaEncontrada,
              dataInventario: new Date().toISOString(),
              status: statusItem,
              estadoConservacao: conservacaoItem,
              cargaAtual: cargaFinal,
              observacoes: observacoesFinal,
              inventariante: session?.user?.name || session?.user?.email || "",
            }),
          });

          if (updateRes.ok) {
            const infoCarga = cargaAlterada
              ? ` [Carga: ${cargaAnterior} → ${cargaFinal}]`
              : "";
            if (foiMovido) {
              contadores.movidos++;
              adicionarLog(
                `🚚 ${tombo} — Confirmado na sala ${salaEncontrada} (movido de "${salaOriginal}")${infoCarga}`
              );
            } else if (jaInventariado) {
              contadores.reinventariados++;
              const dataAnt = new Date(
                itemExistente.dataInventario
              ).toLocaleDateString("pt-BR");
              adicionarLog(
                `🔄 ${tombo} — Re-inventariado (já conferido antes em ${dataAnt})${infoCarga}`
              );
            } else {
              contadores.confirmados++;
              adicionarLog(`✅ ${tombo} — Inventário confirmado${infoCarga}`);
            }
          } else {
            const errData = await updateRes.json().catch(() => ({}));
            contadores.erros++;
            adicionarLog(
              `❌ ${tombo} — Erro ao confirmar: ${errData.error || "Falha na atualização"}`
            );
          }
        } else if (buscaRes.status === 404) {
          // Item não existe no banco -> incluir automaticamente no inventário
          const detalheItem = detalhesPorTombo[tombo] || {};
          const descricaoItem = (detalheItem.descricao || "").trim();

          if (!descricaoItem) {
            contadores.erros++;
            adicionarLog(
              `❌ ${tombo} — Não incluído: informe a descrição deste item antes de enviar.`
            );
            await aguardarIntervalo(operacaoIdx);
            operacaoIdx++;
            continue;
          }
          const cargaItemNovo =
            (detalheItem.cargaAtual || "").trim() || cargaAtualPadrao;
          if (!cargaItemNovo) {
            contadores.erros++;
            adicionarLog(
              `❌ ${tombo} — Não cadastrado: selecione um servidor em 'Carga Atual'.`
            );
            await aguardarIntervalo(operacaoIdx);
            operacaoIdx++;
            continue;
          }

          const addRes = await fetch("/api/add-inventario", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              nome,
              NUMERO: tombo,
              SALA: salaEncontrada,
              DESCRICAO: descricaoItem,
              STATUS: detalheItem.status || statusInventario,
              "ESTADO DE CONSERVAÇÃO":
                detalheItem.estadoConservacao || estadoConservacao,
              "CARGA ATUAL": cargaItemNovo,
              observacoes: formatarObsComCarimbo(detalheItem.observacao),
              "DATA DO INVENTARIO": new Date().toISOString().split("T")[0],
              "SERVIDOR(A) INVENTARIANTE":
                session?.user?.name || session?.user?.email || "",
            }),
          });

          const addData = await addRes.json().catch(() => ({}));
          if (addRes.ok) {
            contadores.cadastradosNovos++;
            adicionarLog(
              `📝 ${tombo} — Não constava na base; incluído no inventário`
            );
          } else {
            contadores.erros++;
            adicionarLog(
              `❌ ${tombo} — Erro ao incluir item no inventário: ${addData.error || "Erro desconhecido"}`
            );
          }
        } else {
          contadores.erros++;
          adicionarLog(`❌ ${tombo} — Erro ao consultar item no servidor.`);
        }
      } catch (err) {
        contadores.erros++;
        adicionarLog(`❌ ${tombo} — Erro de rede durante o processamento.`);
      }

      await aguardarIntervalo(operacaoIdx);
      operacaoIdx++;
    }

    // 2. Processar itens sem etiqueta (geração automática com anti-colisão no backend)
    for (let j = 1; j <= qtdSemEtiq; j++) {
      setProgressoAtual({ atual: operacaoIdx + 1, total: totalOperacoes });

      try {
        const detalheSemEtiq =
          detalhesPorTombo[chaveSemEtiqueta(j - 1)] || {};
        const addRes = await fetch("/api/add-inventario", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nome,
            gerarNumeroSemEtiqueta: true,
            SALA: salaEncontrada,
            DESCRICAO: (detalheSemEtiq.descricao || "").trim(),
            STATUS: detalheSemEtiq.status || statusInventario,
            "ESTADO DE CONSERVAÇÃO":
              detalheSemEtiq.estadoConservacao || estadoConservacao,
            "CARGA ATUAL":
              (detalheSemEtiq.cargaAtual || "").trim() || cargaAtualPadrao,
            observacoes: formatarObsComCarimbo(detalheSemEtiq.observacao),
            "DATA DO INVENTARIO": new Date().toISOString().split("T")[0],
            "SERVIDOR(A) INVENTARIANTE":
              session?.user?.name || session?.user?.email || "",
          }),
        });

        const addData = await addRes.json().catch(() => ({}));
        if (addRes.ok && addData.numero) {
          contadores.semEtiqueta++;
          gerados.push(addData.numero);
          adicionarLog(
            `🏷️ Sem etiqueta #${j} — Cadastrado com número ${addData.numero}`
          );
        } else {
          contadores.erros++;
          adicionarLog(
            `❌ Sem etiqueta #${j} — Erro ao cadastrar: ${addData.error || "Erro desconhecido"}`
          );
        }
      } catch (err) {
        contadores.erros++;
        adicionarLog(`❌ Sem etiqueta #${j} — Erro de rede ao cadastrar.`);
      }

      await aguardarIntervalo(operacaoIdx);
      operacaoIdx++;
    }

    setNumerosSemEtiquetaGerados(gerados);
    setResumo(contadores);
    setIsSubmitting(false);
    carregarItensDaSala(salaEncontrada);
  };

  const handleCopiarNumerosGerados = () => {
    if (numerosSemEtiquetaGerados.length === 0) return;
    navigator.clipboard.writeText(numerosSemEtiquetaGerados.join("\n"));
    setCopiadoSucesso(true);
    setTimeout(() => setCopiadoSucesso(false), 3000);
  };

  const limparDadosDaSala = () => {
    setTombosCampos([""]);
    setPreviewTombos({});
    setDetalhesPorTombo({});
    setQtdSemEtiqueta(0);
    setAlvoBuscaDescricao(null);
    setDropdownListaAlvo(null);
    setTomboReferencia("");
    setTermoBuscaDescricao("");
    setDescricoesEncontradas([]);
    setFeedbackCopia("");
    setLogs([]);
    setResumo(null);
    setNumerosSemEtiquetaGerados([]);
    setProgressoAtual({ atual: 0, total: 0 });
    setCopiadoSucesso(false);
  };

  // Limpar campos da sala concluída e preparar para a próxima sala
  const handleLimparParaProximaSala = () => {
    limparDadosDaSala();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Proteção contra perda acidental de dados digitados antes do envio
  useEffect(() => {
    const temDadosPendentes =
      (tombosUnicos.length > 0 || (parseInt(qtdSemEtiqueta, 10) || 0) > 0) &&
      !resumo;

    if (!temDadosPendentes) return;

    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [tombosUnicos.length, qtdSemEtiqueta, resumo]);

  const ajustarAlturaTextarea = (el) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };

  useEffect(() => {
    Object.values(descTextareasRef.current).forEach(ajustarAlturaTextarea);
  }, [detalhesPorTombo, previewTombos, qtdSemEtiqueta]);

  if (status === "loading" || accessLoading) {
    return (
      <div style={{ padding: "30px", textAlign: "center" }}>
        Verificando permissões...
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div style={{ padding: "30px", textAlign: "center" }}>
        <h2 style={{ color: "#dc3545" }}>Acesso Negado</h2>
        <p>Você não tem permissão para acessar este inventário.</p>
        <Button onClick={() => router.push("/")}>Voltar ao Início</Button>
      </div>
    );
  }

  if (loadingDados) {
    return (
      <div style={{ padding: "30px", textAlign: "center" }}>
        Carregando salas e servidores...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: "30px", color: "#dc3545" }}>
        <p>{error}</p>
        <Button onClick={() => router.push(`/inventario/${nome}`)}>
          ← Voltar ao Inventário
        </Button>
      </div>
    );
  }

  const renderBlocoDescricaoPadronizada = (alvo) => {
    const ehSemEtiqueta = alvo.startsWith("SEM_ETIQUETA_");
    const idxSemEtiqueta = ehSemEtiqueta
      ? parseInt(alvo.replace("SEM_ETIQUETA_", ""), 10)
      : -1;
    const qtdSemEtiqAtual = Math.max(0, parseInt(qtdSemEtiqueta, 10) || 0);
    const valorAtual = detalhesPorTombo[alvo]?.descricao || "";
    const descricaoAnterior = obterDescricaoAnteriorPara(alvo);
    const painelAberto = alvoBuscaDescricao === alvo;
    const listaDropdownAberto = dropdownListaAlvo === alvo;
    const podeAplicarAosDemais =
      ehSemEtiqueta &&
      qtdSemEtiqAtual > 1 &&
      Boolean(valorAtual.trim()) &&
      Array.from({ length: qtdSemEtiqAtual }, (_, i) =>
        (detalhesPorTombo[chaveSemEtiqueta(i)]?.descricao || "").trim()
      ).some((d) => d !== valorAtual.trim());
    const itensEncontradosUnicos = (() => {
      const descricoesVistas = new Set();
      return tombosUnicos.filter((t) => {
        if (previewTombos[t]?.status !== "encontrado") return false;
        const desc = (previewTombos[t]?.descricao || "").trim();
        if (!desc || descricoesVistas.has(desc)) return false;
        descricoesVistas.add(desc);
        return true;
      });
    })();

    return (
      <div
        style={{
          padding: "10px",
          backgroundColor: "#f0f9ff",
          border: "1px solid #bae6fd",
          borderRadius: "6px",
          marginBottom: "4px",
        }}
      >
        <label
          style={{
            display: "block",
            fontSize: "12px",
            fontWeight: "bold",
            color: "#0369a1",
            marginBottom: "4px",
          }}
        >
          {ehSemEtiqueta
            ? `Descrição do item sem etiqueta #${idxSemEtiqueta + 1}: *`
            : "Descrição para inclusão no inventário: *"}
        </label>

        <textarea
          ref={(el) => {
            descTextareasRef.current[alvo] = el;
            if (el) ajustarAlturaTextarea(el);
          }}
          rows={1}
          value={valorAtual}
          onChange={(e) => {
            aplicarDescricaoParaAlvo(alvo, e.target.value);
            ajustarAlturaTextarea(e.currentTarget);
          }}
          disabled={isSubmitting}
          placeholder="Ex: Carteira escolar universitária..."
          style={{
            width: "100%",
            maxWidth: "100%",
            minHeight: "36px",
            boxSizing: "border-box",
            padding: "7px 9px",
            border: valorAtual.trim()
              ? "1px solid #38bdf8"
              : "1px solid #f59e0b",
            borderRadius: "4px",
            backgroundColor: "white",
            fontSize: "13px",
            lineHeight: "1.4",
            overflow: "hidden",
            resize: "none",
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            overflowWrap: "anywhere",
            marginBottom: "6px",
            fontFamily: "inherit",
          }}
        />

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "6px",
            alignItems: "center",
          }}
        >
          {itensEncontradosUnicos.length > 0 && (
            <div
              data-dropdown-lista="true"
              style={{
                position: "relative",
                flex: "1 1 250px",
                minWidth: 0,
                maxWidth: "100%",
              }}
            >
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() =>
                  setDropdownListaAlvo(listaDropdownAberto ? null : alvo)
                }
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                  padding: "6px 10px",
                  border: "1px solid #0284c7",
                  borderRadius: "4px",
                  fontSize: "12px",
                  backgroundColor: listaDropdownAberto ? "#e0f2fe" : "#ffffff",
                  color: "#0369a1",
                  fontWeight: "600",
                  width: "100%",
                  maxWidth: "100%",
                  boxSizing: "border-box",
                  marginBottom: 0,
                  cursor: "pointer",
                  textAlign: "left",
                  whiteSpace: "normal",
                  wordBreak: "break-word",
                }}
              >
                <span>✨ Copiar de um item encontrado na lista</span>
                <span style={{ flexShrink: 0, fontSize: "11px" }}>
                  {listaDropdownAberto ? "▲" : "▼"}
                </span>
              </button>

              {listaDropdownAberto && (
                <div
                  style={{
                    position: "absolute",
                    top: "calc(100% + 4px)",
                    left: 0,
                    right: 0,
                    zIndex: 50,
                    maxHeight: "220px",
                    overflowY: "auto",
                    border: "1px solid #0284c7",
                    borderRadius: "6px",
                    backgroundColor: "#ffffff",
                    boxShadow: "0 6px 16px rgba(15, 23, 42, 0.14)",
                  }}
                >
                  {itensEncontradosUnicos.map((t) => {
                    const infoItem = previewTombos[t];
                    const desc = (infoItem?.descricao || "").trim();
                    return (
                      <button
                        key={t}
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => {
                          aplicarDescricaoParaAlvo(
                            alvo,
                            desc,
                            infoItem?.cargaAtual
                          );
                          setDropdownListaAlvo(null);
                        }}
                        style={{
                          display: "block",
                          width: "100%",
                          textAlign: "left",
                          padding: "8px 10px",
                          border: "none",
                          borderBottom: "1px solid #e2e8f0",
                          backgroundColor: "transparent",
                          cursor: "pointer",
                          fontSize: "12px",
                          lineHeight: "1.4",
                          color: "#0f172a",
                          whiteSpace: "normal",
                          wordBreak: "break-word",
                          overflowWrap: "anywhere",
                          marginBottom: 0,
                          borderRadius: 0,
                        }}
                      >
                        {desc}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {descricaoAnterior && descricaoAnterior !== valorAtual.trim() && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => aplicarDescricaoParaAlvo(alvo, descricaoAnterior)}
              title={descricaoAnterior}
              style={{
                width: "auto",
                marginBottom: 0,
                padding: "6px 9px",
                fontSize: "11px",
                backgroundColor: "#ffffff",
                color: "#0f766e",
                border: "1px solid #5eead4",
                borderRadius: "4px",
                cursor: "pointer",
                fontWeight: "600",
              }}
            >
              ↩️ Repetir descrição anterior
            </button>
          )}

          {podeAplicarAosDemais && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => aplicarDescricaoParaTodosSemEtiqueta(valorAtual)}
              style={{
                width: "auto",
                marginBottom: 0,
                padding: "6px 9px",
                fontSize: "11px",
                backgroundColor: "#ffffff",
                color: "#7c3aed",
                border: "1px solid #c4b5fd",
                borderRadius: "4px",
                cursor: "pointer",
                fontWeight: "600",
              }}
            >
              📋 Aplicar aos demais sem etiqueta
            </button>
          )}

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => {
              setFeedbackCopia("");
              setDescricoesEncontradas([]);
              setAlvoBuscaDescricao(painelAberto ? null : alvo);
            }}
            style={{
              width: "auto",
              marginBottom: 0,
              padding: "6px 9px",
              fontSize: "11px",
              backgroundColor: painelAberto ? "#e0f2fe" : "#ffffff",
              color: "#0369a1",
              border: "1px solid #7dd3fc",
              borderRadius: "4px",
              cursor: "pointer",
              fontWeight: "600",
            }}
          >
            {painelAberto ? "✕ Fechar busca" : "🔍 Buscar por tombo ou texto"}
          </button>
        </div>

        {painelAberto && (
          <div
            style={{
              marginTop: "8px",
              padding: "10px",
              backgroundColor: "#ffffff",
              border: "1px solid #cbd5e1",
              borderRadius: "6px",
            }}
          >
            <div
              style={{
                fontSize: "12px",
                fontWeight: "bold",
                color: "#1e293b",
                marginBottom: "8px",
              }}
            >
              📋 Buscar descrição na base por tombo ou palavra-chave:
            </div>

            <div
              style={{
                display: "flex",
                gap: "8px",
                flexWrap: "wrap",
                alignItems: "center",
                marginBottom: "8px",
              }}
            >
              <input
                type="text"
                value={tomboReferencia}
                onChange={(e) => {
                  const val = e.target.value;
                  setTomboReferencia(val);
                  if (!val.trim()) setFeedbackCopia("");
                }}
                onBlur={() => {
                  if (tomboReferencia.trim()) {
                    handleCopiarDeTombo();
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCopiarDeTombo();
                  }
                }}
                disabled={isSubmitting}
                placeholder="Tombo de referência (ex: 102345)"
                style={{
                  padding: "7px 10px",
                  border: "1px solid #94a3b8",
                  borderRadius: "4px",
                  fontSize: "13px",
                  width: "100%",
                  maxWidth: "100%",
                  flex: "1 1 180px",
                  minWidth: 0,
                  boxSizing: "border-box",
                }}
              />
              {buscandoTomboRef && (
                <span style={{ fontSize: "12px", color: "#64748b" }}>
                  ⏳ Buscando tombo...
                </span>
              )}
            </div>

            <div
              style={{
                display: "flex",
                gap: "8px",
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <input
                type="text"
                value={termoBuscaDescricao}
                onChange={(e) => {
                  const val = e.target.value;
                  setTermoBuscaDescricao(val);
                  if (val.trim().length < 2) setFeedbackCopia("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleBuscarDescricoes();
                  }
                }}
                disabled={isSubmitting}
                placeholder="Ou buscar por texto (ex: carteira, cadeira, mesa)"
                style={{
                  padding: "7px 10px",
                  border: "1px solid #94a3b8",
                  borderRadius: "4px",
                  fontSize: "13px",
                  width: "100%",
                  maxWidth: "100%",
                  minWidth: 0,
                  flex: "1 1 200px",
                  boxSizing: "border-box",
                }}
              />
              {buscandoDescricoes && (
                <span style={{ fontSize: "12px", color: "#64748b" }}>
                  ⏳ Buscando descrições...
                </span>
              )}
            </div>

            {feedbackCopia && (
              <div
                style={{
                  marginTop: "8px",
                  fontSize: "12px",
                  fontWeight: "600",
                  color: feedbackCopia.startsWith("✅")
                    ? "#15803d"
                    : feedbackCopia.startsWith("❌")
                      ? "#b91c1c"
                      : "#b45309",
                }}
              >
                {feedbackCopia}
              </div>
            )}

            {descricoesEncontradas.length > 0 && (
              <div
                style={{
                  marginTop: "10px",
                  maxHeight: "180px",
                  overflowY: "auto",
                  border: "1px solid #e2e8f0",
                  borderRadius: "4px",
                  backgroundColor: "#f8fafc",
                }}
              >
                <div
                  style={{
                    padding: "6px 10px",
                    fontSize: "11px",
                    fontWeight: "bold",
                    color: "#475569",
                    borderBottom: "1px solid #e2e8f0",
                  }}
                >
                  Clique em uma descrição para preencher:
                </div>
                {descricoesEncontradas.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      aplicarDescricaoParaAlvo(
                        alvo,
                        item.descricao,
                        item.cargaAtual
                      );
                      setDescricoesEncontradas([]);
                      setFeedbackCopia(
                        `✅ Descrição selecionada (modelo do tombo ${item.exemploNumero}).`
                      );
                    }}
                    style={{
                      display: "block",
                      width: "100%",
                      textAlign: "left",
                      padding: "8px 10px",
                      border: "none",
                      borderBottom: "1px solid #e2e8f0",
                      backgroundColor: "transparent",
                      cursor: "pointer",
                      fontSize: "12px",
                      color: "#1e293b",
                    }}
                  >
                    {item.descricao}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      style={{
        padding: "12px",
        width: "100%",
        maxWidth: "900px",
        margin: "0 auto",
        boxSizing: "border-box",
        overflowX: "hidden",
      }}
    >
      {/* Navegação superior */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "16px",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <a
          href={`/inventario/${nome}`}
          style={{
            color: "#007bff",
            textDecoration: "none",
            fontWeight: "600",
            fontSize: "14px",
          }}
        >
          ← Voltar para o Inventário
        </a>
        <span style={{ fontSize: "13px", color: "#6c757d" }}>
          Inventário: <strong>{nomeExibicao || nome}</strong>
        </span>
      </div>

      <h1 style={{ margin: "0 0 6px 0", fontSize: "24px", color: "#1e293b" }}>
        📋 Inventário em Lote (Sala Completa)
      </h1>
      <p style={{ margin: "0 0 20px 0", color: "#475569", fontSize: "14px" }}>
        Informe a sala, cole ou bipe a lista de tombos encontrados e a
        quantidade de itens sem etiqueta. O sistema confirma os existentes,
        atualiza movidos/re-inventariados e cadastra os novos automaticamente.
      </p>

      <form onSubmit={handleSubmit}>
        {/* BLOCO 1: Contexto da visita */}
        <div
          style={{
            padding: "16px",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
            backgroundColor: "#f8fafc",
            marginBottom: "18px",
          }}
        >
          <h3 style={{ margin: "0 0 12px 0", fontSize: "16px", color: "#1e293b" }}>
            1. Local da Conferência
          </h3>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))",
              gap: "12px",
            }}
          >
            <div
              ref={dropdownSalaRef}
              style={{ gridColumn: "1 / -1", minWidth: 0, position: "relative" }}
            >
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  fontWeight: "bold",
                  marginBottom: "4px",
                }}
              >
                Sala Encontrada: *
              </label>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setDropdownSalaAberto((prev) => !prev)}
                style={{
                  width: "100%",
                  maxWidth: "100%",
                  boxSizing: "border-box",
                  padding: "9px 12px",
                  border: "1px solid #94a3b8",
                  borderRadius: "4px",
                  backgroundColor: "white",
                  color: salaEncontrada ? "#0f172a" : "#64748b",
                  textAlign: "left",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                  cursor: isSubmitting ? "not-allowed" : "pointer",
                  fontSize: "14px",
                  lineHeight: "1.4",
                  whiteSpace: "normal",
                  wordBreak: "break-word",
                  overflowWrap: "anywhere",
                }}
              >
                <span style={{ flex: 1, minWidth: 0 }}>
                  {salaEncontrada || "Selecione a sala atual..."}
                </span>
                <span style={{ flexShrink: 0, fontSize: "12px", color: "#475569" }}>
                  {dropdownSalaAberto ? "▲" : "▼"}
                </span>
              </button>

              {dropdownSalaAberto && (
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    right: 0,
                    zIndex: 50,
                    marginTop: "4px",
                    backgroundColor: "white",
                    border: "1px solid #94a3b8",
                    borderRadius: "6px",
                    boxShadow: "0 8px 20px rgba(0,0,0,0.15)",
                    maxHeight: "280px",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <div
                    style={{
                      padding: "8px",
                      borderBottom: "1px solid #e2e8f0",
                      backgroundColor: "#f8fafc",
                    }}
                  >
                    <input
                      type="text"
                      value={filtroSala}
                      onChange={(e) => setFiltroSala(e.target.value)}
                      placeholder="🔍 Filtrar sala por nome ou número..."
                      autoFocus
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "7px 10px",
                        border: "1px solid #cbd5e1",
                        borderRadius: "4px",
                        fontSize: "13px",
                        marginBottom: 0,
                      }}
                    />
                  </div>
                  <div style={{ overflowY: "auto", maxHeight: "225px" }}>
                    {salasOptions
                      .filter((s) =>
                        s
                          .toLowerCase()
                          .includes(filtroSala.trim().toLowerCase())
                      )
                      .map((s) => {
                        const selecionada = s === salaEncontrada;
                        return (
                          <button
                            key={s}
                            type="button"
                            onClick={() => {
                              if (salaEncontrada && s !== salaEncontrada) {
                                limparDadosDaSala();
                              }
                              setSalaEncontrada(s);
                              localStorage.setItem("salaSelecionada", s);
                              setDropdownSalaAberto(false);
                              setFiltroSala("");
                            }}
                            style={{
                              display: "block",
                              width: "100%",
                              textAlign: "left",
                              padding: "9px 12px",
                              border: "none",
                              borderBottom: "1px solid #f1f5f9",
                              backgroundColor: selecionada
                                ? "#e0f2fe"
                                : "transparent",
                              color: selecionada ? "#0369a1" : "#1e293b",
                              fontWeight: selecionada ? "700" : "400",
                              fontSize: "13px",
                              lineHeight: "1.4",
                              whiteSpace: "normal",
                              wordBreak: "break-word",
                              overflowWrap: "anywhere",
                              cursor: "pointer",
                              marginBottom: 0,
                              borderRadius: 0,
                            }}
                          >
                            {selecionada ? "✅ " : ""}
                            {s}
                          </button>
                        );
                      })}
                    {salasOptions.filter((s) =>
                      s.toLowerCase().includes(filtroSala.trim().toLowerCase())
                    ).length === 0 && (
                      <div
                        style={{
                          padding: "12px",
                          fontSize: "13px",
                          color: "#64748b",
                          textAlign: "center",
                        }}
                      >
                        Nenhuma sala encontrada para &quot;{filtroSala}&quot;.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {salaEncontrada && (
            <div
              style={{
                marginTop: "14px",
                paddingTop: "12px",
                borderTop: "1px dashed #cbd5e1",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "8px",
                  marginBottom: painelPilulasAberto ? "8px" : 0,
                }}
              >
                <div style={{ fontSize: "13px", fontWeight: "bold", color: "#1e293b" }}>
                  📦 Tombos cadastrados nesta sala
                  {!carregandoItensSala && itensDaSala.length > 0 && (
                    <span
                      style={{
                        fontWeight: "normal",
                        color: "#475569",
                        marginLeft: "6px",
                        fontSize: "12px",
                      }}
                    >
                      ({itensDaSala.length} total •{" "}
                      <strong style={{ color: "#0369a1" }}>
                        {itensDaSala.filter((i) => !i.dataInventario).length} pendentes
                      </strong>
                      )
                    </span>
                  )}
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {itensDaSala.some((i) => !i.dataInventario) &&
                    itensDaSala.some((i) => Boolean(i.dataInventario)) && (
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() =>
                          setOcultarJaInventariados((prev) => !prev)
                        }
                        style={{
                          width: "auto",
                          marginBottom: 0,
                          padding: "4px 8px",
                          fontSize: "11px",
                          backgroundColor: ocultarJaInventariados
                            ? "#e0f2fe"
                            : "#ffffff",
                          color: "#0369a1",
                          border: "1px solid #bae6fd",
                          borderRadius: "4px",
                          cursor: "pointer",
                          fontWeight: "600",
                        }}
                      >
                        {ocultarJaInventariados
                          ? "👁️ Mostrar todos"
                          : "🎯 Só pendentes"}
                      </button>
                    )}

                  {itensDaSala.some(
                    (i) =>
                      !i.dataInventario &&
                      !tombosUnicos.includes(String(i.numero || "").trim())
                  ) && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() =>
                        handleAdicionarTodosPendentesSala(
                          itensDaSala.filter((i) => !i.dataInventario)
                        )
                      }
                      style={{
                        width: "auto",
                        marginBottom: 0,
                        padding: "4px 8px",
                        fontSize: "11px",
                        backgroundColor: "#f0fdf4",
                        color: "#15803d",
                        border: "1px solid #86efac",
                        borderRadius: "4px",
                        cursor: "pointer",
                        fontWeight: "600",
                      }}
                    >
                      + Adicionar pendentes
                    </button>
                  )}

                  {itensDaSala.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPainelPilulasAberto((prev) => !prev)}
                      style={{
                        width: "auto",
                        marginBottom: 0,
                        padding: "4px 8px",
                        fontSize: "11px",
                        backgroundColor: "#ffffff",
                        color: "#475569",
                        border: "1px solid #cbd5e1",
                        borderRadius: "4px",
                        cursor: "pointer",
                        fontWeight: "600",
                      }}
                    >
                      {painelPilulasAberto ? "▲ Recolher" : "▼ Expandir"}
                    </button>
                  )}
                </div>
              </div>

              {painelPilulasAberto && (
                <>
                  {carregandoItensSala ? (
                    <div style={{ fontSize: "12px", color: "#64748b", padding: "6px 0" }}>
                      ⏳ Carregando tombos da sala...
                    </div>
                  ) : itensDaSala.length === 0 ? (
                    <div style={{ fontSize: "12px", color: "#64748b", padding: "4px 0" }}>
                      Nenhum tombo cadastrado nesta sala ainda.
                    </div>
                  ) : (
                    <>
                      {itensDaSala.length > 5 && (
                        <input
                          type="text"
                          value={filtroPilulaSala}
                          onChange={(e) => setFiltroPilulaSala(e.target.value)}
                          placeholder="🔍 Filtrar por tombo, descrição ou servidor..."
                          style={{
                            width: "100%",
                            maxWidth: "340px",
                            boxSizing: "border-box",
                            padding: "5px 8px",
                            fontSize: "12px",
                            border: "1px solid #cbd5e1",
                            borderRadius: "4px",
                            marginBottom: "8px",
                            backgroundColor: "white",
                          }}
                        />
                      )}

                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "8px",
                        }}
                      >
                        {gruposItensSalaFiltrados.length === 0 ? (
                          <div
                            style={{
                              fontSize: "12px",
                              color: "#64748b",
                              padding: "8px",
                              backgroundColor: "#ffffff",
                              border: "1px solid #e2e8f0",
                              borderRadius: "6px",
                            }}
                          >
                            Nenhum item encontrado para o filtro aplicado.
                          </div>
                        ) : (
                          gruposItensSalaFiltrados.map((grupo) => {
                            const pendentesGrupo = grupo.itens.filter(
                              (i) => !i.dataInventario
                            );
                            const pendentesNaoSelecionados =
                              pendentesGrupo.filter(
                                (i) =>
                                  !tombosUnicos.includes(
                                    String(i.numero || "").trim()
                                  )
                              );

                            return (
                              <div
                                key={grupo.chave}
                                style={{
                                  padding: "8px 10px",
                                  backgroundColor: "#ffffff",
                                  border: "1px solid #e2e8f0",
                                  borderRadius: "6px",
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "flex-start",
                                    flexWrap: "wrap",
                                    gap: "6px",
                                    marginBottom: "6px",
                                  }}
                                >
                                  <div
                                    style={{
                                      flex: "1 1 220px",
                                      minWidth: 0,
                                      fontSize: "12px",
                                      lineHeight: "1.35",
                                      color: "#0f172a",
                                      fontWeight: "600",
                                      wordBreak: "break-word",
                                      overflowWrap: "anywhere",
                                    }}
                                  >
                                    {grupo.descricao}{" "}
                                    <span
                                      style={{
                                        fontWeight: "normal",
                                        color: "#64748b",
                                        fontSize: "11px",
                                      }}
                                    >
                                      ({grupo.itens.length}{" "}
                                      {grupo.itens.length === 1
                                        ? "item"
                                        : "itens"}
                                      {pendentesGrupo.length > 0
                                        ? ` • ${pendentesGrupo.length} ${pendentesGrupo.length === 1 ? "pendente" : "pendentes"}`
                                        : " • ✅ tudo conferido"}
                                      )
                                    </span>
                                  </div>

                                  {pendentesNaoSelecionados.length > 1 && (
                                    <button
                                      type="button"
                                      disabled={isSubmitting}
                                      onClick={() =>
                                        handleAdicionarTodosPendentesSala(
                                          pendentesNaoSelecionados
                                        )
                                      }
                                      style={{
                                        width: "auto",
                                        marginBottom: 0,
                                        padding: "3px 8px",
                                        fontSize: "11px",
                                        backgroundColor: "#f0fdf4",
                                        color: "#15803d",
                                        border: "1px solid #86efac",
                                        borderRadius: "4px",
                                        cursor: "pointer",
                                        fontWeight: "600",
                                        flexShrink: 0,
                                      }}
                                    >
                                      + Pendentes do grupo
                                    </button>
                                  )}
                                </div>

                                <div
                                  style={{
                                    display: "flex",
                                    flexWrap: "wrap",
                                    gap: "6px",
                                  }}
                                >
                                  {grupo.itens.map((item) => {
                                    const num = String(
                                      item.numero || ""
                                    ).trim();
                                    const selecionado =
                                      tombosUnicos.includes(num);
                                    const jaInventariado = Boolean(
                                      item.dataInventario
                                    );

                                    return (
                                      <button
                                        key={num}
                                        type="button"
                                        disabled={isSubmitting}
                                        onClick={() =>
                                          handleAbrirModalPilula(item)
                                        }
                                        title={
                                          item.cargaAtual
                                            ? `Carga: ${item.cargaAtual} (clique para inventariar)`
                                            : "Sem carga definida (clique para inventariar)"
                                        }
                                        style={{
                                          width: "auto",
                                          maxWidth: "100%",
                                          marginBottom: 0,
                                          padding: "5px 10px",
                                          borderRadius: "999px",
                                          fontSize: "12px",
                                          cursor: isSubmitting
                                            ? "not-allowed"
                                            : "pointer",
                                          border: selecionado
                                            ? "1px solid #0284c7"
                                            : jaInventariado
                                              ? "1px solid #86efac"
                                              : "1px solid #7dd3fc",
                                          backgroundColor: selecionado
                                            ? "#0284c7"
                                            : jaInventariado
                                              ? "#f0fdf4"
                                              : "#f0f9ff",
                                          color: selecionado
                                            ? "#ffffff"
                                            : jaInventariado
                                              ? "#15803d"
                                              : "#0369a1",
                                          transition: "all 0.15s ease",
                                          textAlign: "left",
                                          whiteSpace: "normal",
                                          wordBreak: "break-word",
                                        }}
                                      >
                                        <span
                                          style={{
                                            fontFamily: "monospace",
                                            fontSize: "13px",
                                            fontWeight: selecionado
                                              ? "700"
                                              : "600",
                                          }}
                                        >
                                          {selecionado
                                            ? `✓ ${num}`
                                            : jaInventariado
                                              ? `✅ ${num}`
                                              : num}
                                        </span>
                                        <span
                                          style={{
                                            fontSize: "11px",
                                            fontWeight: "500",
                                            marginLeft: "6px",
                                            opacity: selecionado ? 0.95 : 0.85,
                                          }}
                                        >
                                          •{" "}
                                          {item.cargaAtual
                                            ? item.cargaAtual
                                            : "Sem carga"}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: "11px",
                          color: "#64748b",
                          marginTop: "5px",
                        }}
                      >
                        Toque em um tombo para inventariar na hora, ou use
                        &quot;+ Pendentes&quot; para enviar em lote. (Azul claro =
                        pendente • Verde = já inventariado • Azul escuro = na fila)
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* BLOCO 2: Entrada rápida de tombos e sem etiqueta */}
        <div
          style={{
            padding: "16px",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
            backgroundColor: "#ffffff",
            marginBottom: "18px",
          }}
        >
          <h3 style={{ margin: "0 0 12px 0", fontSize: "16px", color: "#1e293b" }}>
            2. Itens Encontrados na Sala
          </h3>

          <div style={{ marginBottom: "14px" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                marginBottom: "6px",
              }}
            >
              <label style={{ fontSize: "13px", fontWeight: "bold" }}>
                Lista de Tombos (com etiqueta):
              </label>
              <span style={{ fontSize: "12px", color: "#475569" }}>
                <strong>{tombosUnicos.length}</strong> tombo(s) único(s)
                {duplicadosRemovidos > 0 && (
                  <span style={{ color: "#d97706", marginLeft: "6px" }}>
                    ({duplicadosRemovidos} duplicado(s) removido(s) de{" "}
                    {totalDigitados})
                  </span>
                )}
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {tombosCampos.map((valorCampo, idx) => {
                const tomboLimpo = valorCampo.trim();
                const info = tomboLimpo ? previewTombos[tomboLimpo] : null;
                const ehDuplicado =
                  tomboLimpo && (contagemPorTombo[tomboLimpo] || 0) > 1;

                return (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      flexWrap: "wrap",
                      padding: "8px",
                      borderRadius: "5px",
                      border: "1px solid #e2e8f0",
                      boxSizing: "border-box",
                      width: "100%",
                      maxWidth: "100%",
                      backgroundColor:
                        info?.status === "nao_encontrado"
                          ? "#fffbeb"
                          : "#f8fafc",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        flex: "1 1 260px",
                        minWidth: 0,
                        width: "100%",
                        maxWidth: "100%",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "12px",
                          fontWeight: "bold",
                          color: "#64748b",
                          flexShrink: 0,
                        }}
                      >
                        #{idx + 1}
                      </span>

                      <input
                        ref={(el) => {
                          inputsTombosRef.current[idx] = el;
                        }}
                        type="text"
                        value={valorCampo}
                        onChange={(e) =>
                          handleAlterarCampoTombo(idx, e.target.value)
                        }
                        onBlur={() => {
                          if (tomboLimpo) {
                            consultarTombosEmLotePreview([tomboLimpo]);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            if (tomboLimpo) {
                              consultarTombosEmLotePreview([tomboLimpo]);
                            }
                            setTimeout(() => {
                              inputsTombosRef.current[idx + 1]?.focus();
                            }, 20);
                          }
                        }}
                        onPaste={(e) => handleColarTombosNoCampo(e, idx)}
                        disabled={isSubmitting}
                        placeholder="Tombo + Enter"
                        style={{
                          flex: "1 1 190px",
                          minWidth: "min(100%, 190px)",
                          width: "100%",
                          maxWidth: "280px",
                          boxSizing: "border-box",
                          padding: "8px 10px",
                          border: ehDuplicado
                            ? "1.5px solid #d97706"
                            : "1px solid #94a3b8",
                          borderRadius: "4px",
                          fontFamily: "monospace",
                          fontSize: "15px",
                          backgroundColor: "white",
                        }}
                      />

                      {!isSubmitting && (
                        <button
                          type="button"
                          onClick={() => handleRemoverCampoTombo(idx)}
                          title={
                            tombosCampos.length === 1
                              ? "Limpar campo"
                              : "Remover este campo"
                          }
                          style={{
                            border: "none",
                            backgroundColor: "transparent",
                            color: "#94a3b8",
                            cursor: "pointer",
                            fontSize: "15px",
                            fontWeight: "bold",
                            padding: "4px 6px",
                            flexShrink: 0,
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {/* Descrição / status inline ao lado ou abaixo em telas pequenas */}
                    <div
                      style={{
                        flex: "2 1 220px",
                        minWidth: 0,
                        maxWidth: "100%",
                        fontSize: "12px",
                        lineHeight: "1.4",
                        wordBreak: "break-word",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {!tomboLimpo ? (
                        <span style={{ color: "#94a3b8" }}>
                          Aguardando número...
                        </span>
                      ) : !info || info.status === "loading" ? (
                        <span style={{ color: "#64748b" }}>
                          ⏳ Consultando descrição...
                        </span>
                      ) : info.status === "encontrado" ? (
                        <span style={{ color: "#15803d" }}>
                          ✅ {info.descricao}
                          {info.sala &&
                            salaEncontrada &&
                            info.sala !== salaEncontrada && (
                              <span
                                style={{
                                  color: "#7e22ce",
                                  marginLeft: "6px",
                                  fontWeight: "600",
                                }}
                              >
                                (Sala atual: {info.sala})
                              </span>
                            )}
                          {info.dataInventario && (
                            <span
                              style={{
                                color: "#0369a1",
                                marginLeft: "6px",
                              }}
                            >
                              • Já inventariado
                            </span>
                          )}
                          {info.cargaAtual ? (
                            <span
                              style={{
                                color: "#475569",
                                marginLeft: "6px",
                              }}
                            >
                              • Carga: <strong>{info.cargaAtual}</strong>
                            </span>
                          ) : (
                            <span
                              style={{
                                color: "#b45309",
                                marginLeft: "6px",
                                fontWeight: "600",
                              }}
                            >
                              • ⚠️ Sem carga definida
                            </span>
                          )}
                        </span>
                      ) : info.status === "nao_encontrado" ? (
                        <span style={{ color: "#b45309", fontWeight: "600" }}>
                          📝 Não consta na base (será incluído no inventário)
                        </span>
                      ) : (
                        <span style={{ color: "#dc2626" }}>
                          ❌ Erro ao consultar
                        </span>
                      )}

                      {ehDuplicado && (
                        <span
                          style={{
                            color: "#d97706",
                            marginLeft: "8px",
                            fontWeight: "bold",
                          }}
                        >
                          ⚠️ Duplicado (será enviado 1x)
                        </span>
                      )}
                    </div>

                    {/* Ajustes individuais do item: Status, Estado de Conservação e Observações */}
                    {tomboLimpo && (
                      <div
                        style={{
                          flex: "1 1 100%",
                          width: "100%",
                          marginTop: "6px",
                          paddingTop: "8px",
                          borderTop: "1px dashed #cbd5e1",
                          display: "flex",
                          flexDirection: "column",
                          gap: "6px",
                        }}
                      >
                        {info?.status === "nao_encontrado" &&
                          renderBlocoDescricaoPadronizada(tomboLimpo)}

                        {info?.observacoesInventario && (
                          <div
                            style={{
                              fontSize: "12px",
                              backgroundColor: "#f1f5f9",
                              color: "#334155",
                              padding: "6px 8px",
                              borderRadius: "4px",
                              border: "1px solid #cbd5e1",
                              wordBreak: "break-word",
                              overflowWrap: "anywhere",
                            }}
                          >
                            <strong>📝 Obs. anterior (somente leitura):</strong>{" "}
                            {info.observacoesInventario}
                          </div>
                        )}

                        {!detalhesPorTombo[tomboLimpo]?.editandoStatus ? (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              flexWrap: "wrap",
                              gap: "8px",
                              fontSize: "12px",
                              color: "#475569",
                              padding: "2px 0",
                            }}
                          >
                            <span>
                              Status:{" "}
                              <strong>
                                {detalhesPorTombo[tomboLimpo]?.status ||
                                  statusInventario}
                              </strong>{" "}
                              • Conservação:{" "}
                              <strong>
                                {detalhesPorTombo[tomboLimpo]
                                  ?.estadoConservacao || estadoConservacao}
                              </strong>
                              {(detalhesPorTombo[tomboLimpo]?.cargaAtual ||
                                info?.status === "nao_encontrado") && (
                                <>
                                  {" "}
                                  • Carga:{" "}
                                  <strong>
                                    {detalhesPorTombo[tomboLimpo]?.cargaAtual ||
                                      cargaAtualPadrao ||
                                      "Não definida"}
                                  </strong>
                                </>
                              )}
                            </span>
                            {!isSubmitting && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDetalhesPorTombo((prev) => ({
                                    ...prev,
                                    [tomboLimpo]: {
                                      ...(prev[tomboLimpo] || {}),
                                      editandoStatus: true,
                                    },
                                  }))
                                }
                                style={{
                                  width: "auto",
                                  marginBottom: 0,
                                  padding: "2px 8px",
                                  fontSize: "11px",
                                  backgroundColor: "#e2e8f0",
                                  color: "#334155",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "4px",
                                  cursor: "pointer",
                                  fontWeight: "600",
                                }}
                              >
                                ✏️ Alterar status/conservação/carga
                              </button>
                            )}
                          </div>
                        ) : (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: "6px",
                            }}
                          >
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns:
                                  "repeat(auto-fit, minmax(min(100%, 150px), 1fr))",
                                gap: "6px",
                              }}
                            >
                              <select
                                value={detalhesPorTombo[tomboLimpo]?.status || ""}
                                onChange={(e) =>
                                  setDetalhesPorTombo((prev) => ({
                                    ...prev,
                                    [tomboLimpo]: {
                                      ...(prev[tomboLimpo] || {}),
                                      status: e.target.value,
                                    },
                                  }))
                                }
                                disabled={isSubmitting}
                                aria-label={`Status do tombo ${tomboLimpo}`}
                                style={{
                                  width: "100%",
                                  boxSizing: "border-box",
                                  padding: "5px 8px",
                                  fontSize: "12px",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "4px",
                                  backgroundColor: "white",
                                  marginBottom: 0,
                                }}
                              >
                                <option value="">
                                  Status: Padrão ({statusInventario})
                                </option>
                                {STATUS_OPTIONS.map((st) => (
                                  <option key={st} value={st}>
                                    Status: {st}
                                  </option>
                                ))}
                              </select>

                              <select
                                value={
                                  detalhesPorTombo[tomboLimpo]
                                    ?.estadoConservacao || ""
                                }
                                onChange={(e) =>
                                  setDetalhesPorTombo((prev) => ({
                                    ...prev,
                                    [tomboLimpo]: {
                                      ...(prev[tomboLimpo] || {}),
                                      estadoConservacao: e.target.value,
                                    },
                                  }))
                                }
                                disabled={isSubmitting}
                                aria-label={`Estado de conservação do tombo ${tomboLimpo}`}
                                style={{
                                  width: "100%",
                                  boxSizing: "border-box",
                                  padding: "5px 8px",
                                  fontSize: "12px",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "4px",
                                  backgroundColor: "white",
                                  marginBottom: 0,
                                }}
                              >
                                <option value="">
                                  Conservação: Padrão ({estadoConservacao})
                                </option>
                                {ESTADOS_CONSERVACAO.map((est) => (
                                  <option key={est} value={est}>
                                    Conservação: {est}
                                  </option>
                                ))}
                              </select>

                              <select
                                value={
                                  detalhesPorTombo[tomboLimpo]?.cargaAtual || ""
                                }
                                onChange={(e) =>
                                  setDetalhesPorTombo((prev) => ({
                                    ...prev,
                                    [tomboLimpo]: {
                                      ...(prev[tomboLimpo] || {}),
                                      cargaAtual: e.target.value,
                                    },
                                  }))
                                }
                                disabled={isSubmitting}
                                aria-label={`Carga atual do tombo ${tomboLimpo}`}
                                style={{
                                  width: "100%",
                                  boxSizing: "border-box",
                                  padding: "5px 8px",
                                  fontSize: "12px",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "4px",
                                  backgroundColor: "white",
                                  marginBottom: 0,
                                  gridColumn: "1 / -1",
                                }}
                              >
                                <option value="">
                                  Carga:{" "}
                                  {info?.cargaAtual
                                    ? `Manter atual (${info.cargaAtual})`
                                    : cargaAtualPadrao
                                      ? `Padrão (${cargaAtualPadrao})`
                                      : "Usar padrão / manter atual"}
                                </option>
                                {servidoresOptions.map((serv) => (
                                  <option key={serv} value={serv}>
                                    Carga: {serv}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div style={{ display: "flex", justifyContent: "flex-end" }}>
                              <button
                                type="button"
                                onClick={() =>
                                  setDetalhesPorTombo((prev) => ({
                                    ...prev,
                                    [tomboLimpo]: {
                                      ...(prev[tomboLimpo] || {}),
                                      editandoStatus: false,
                                    },
                                  }))
                                }
                                style={{
                                  width: "auto",
                                  marginBottom: 0,
                                  padding: "2px 10px",
                                  fontSize: "11px",
                                  backgroundColor: "#0284c7",
                                  color: "white",
                                  border: "none",
                                  borderRadius: "4px",
                                  cursor: "pointer",
                                  fontWeight: "600",
                                }}
                              >
                                ✓ Concluir
                              </button>
                            </div>
                          </div>
                        )}

                        <input
                          type="text"
                          value={
                            detalhesPorTombo[tomboLimpo]?.observacao || ""
                          }
                          onChange={(e) =>
                            setDetalhesPorTombo((prev) => ({
                              ...prev,
                              [tomboLimpo]: {
                                ...(prev[tomboLimpo] || {}),
                                observacao: e.target.value,
                              },
                            }))
                          }
                          disabled={isSubmitting}
                          placeholder={
                            info?.observacoesInventario
                              ? "Adicionar nova observação (será acrescentada)..."
                              : "Adicionar observação para este item (opcional)..."
                          }
                          style={{
                            width: "100%",
                            boxSizing: "border-box",
                            padding: "6px 8px",
                            fontSize: "12px",
                            border: "1px solid #cbd5e1",
                            borderRadius: "4px",
                            backgroundColor: "white",
                            marginBottom: 0,
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div
            style={{
              marginTop: "14px",
              paddingTop: "14px",
              borderTop: "1px dashed #cbd5e1",
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "12px",
                alignItems: "center",
                marginBottom:
                  (parseInt(qtdSemEtiqueta, 10) || 0) > 0 ? "10px" : 0,
              }}
            >
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    fontWeight: "bold",
                    marginBottom: "4px",
                  }}
                >
                  🏷️ Quantidade de itens SEM etiqueta:
                </label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={qtdSemEtiqueta}
                  onChange={(e) => setQtdSemEtiqueta(e.target.value)}
                  disabled={isSubmitting}
                  style={{
                    width: "140px",
                    padding: "8px",
                    border: "1px solid #94a3b8",
                    borderRadius: "4px",
                    fontSize: "14px",
                    marginBottom: 0,
                  }}
                />
              </div>
              <span style={{ fontSize: "12px", color: "#64748b" }}>
                O sistema gerará novos números automaticamente para estes itens.
              </span>
            </div>

            {(parseInt(qtdSemEtiqueta, 10) || 0) > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {Array.from(
                  { length: Math.max(0, parseInt(qtdSemEtiqueta, 10) || 0) },
                  (_, i) => {
                    const chave = chaveSemEtiqueta(i);
                    const detalheItem = detalhesPorTombo[chave] || {};
                    const statusEfetivo =
                      detalheItem.status || statusInventario;
                    const estadoEfetivo =
                      detalheItem.estadoConservacao || estadoConservacao;

                    return (
                      <div
                        key={chave}
                        style={{
                          padding: "10px",
                          borderRadius: "6px",
                          border: "1px solid #cbd5e1",
                          backgroundColor: "#f8fafc",
                          display: "flex",
                          flexDirection: "column",
                          gap: "6px",
                        }}
                      >
                        <div
                          style={{
                            fontSize: "13px",
                            fontWeight: "bold",
                            color: "#0f172a",
                          }}
                        >
                          🏷️ Item sem etiqueta #{i + 1}
                        </div>

                        {renderBlocoDescricaoPadronizada(chave)}

                        {!detalheItem.editandoStatus ? (
                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "center",
                              gap: "8px",
                              fontSize: "12px",
                              color: "#475569",
                            }}
                          >
                            <span>
                              Status: <strong>{statusEfetivo}</strong>
                            </span>
                            <span>•</span>
                            <span>
                              Conservação: <strong>{estadoEfetivo}</strong>
                            </span>
                            <span>•</span>
                            <span>
                              Carga:{" "}
                              <strong>
                                {detalheItem.cargaAtual ||
                                  cargaAtualPadrao ||
                                  "Não definida"}
                              </strong>
                            </span>
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() =>
                                setDetalhesPorTombo((prev) => ({
                                  ...prev,
                                  [chave]: {
                                    ...(prev[chave] || {}),
                                    editandoStatus: true,
                                  },
                                }))
                              }
                              style={{
                                width: "auto",
                                marginBottom: 0,
                                padding: "2px 8px",
                                fontSize: "11px",
                                backgroundColor: "#ffffff",
                                color: "#0369a1",
                                border: "1px solid #bae6fd",
                                borderRadius: "4px",
                                cursor: "pointer",
                                fontWeight: "600",
                              }}
                            >
                              ✏️ Alterar status/conservação/carga
                            </button>
                          </div>
                        ) : (
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns:
                                "repeat(auto-fit, minmax(170px, 1fr))",
                              gap: "8px",
                              padding: "8px",
                              backgroundColor: "#f1f5f9",
                              borderRadius: "4px",
                              border: "1px solid #cbd5e1",
                            }}
                          >
                            <div>
                              <label
                                style={{
                                  display: "block",
                                  fontSize: "11px",
                                  fontWeight: "600",
                                  color: "#475569",
                                  marginBottom: "2px",
                                }}
                              >
                                Status deste item:
                              </label>
                              <select
                                value={statusEfetivo}
                                onChange={(e) =>
                                  setDetalhesPorTombo((prev) => ({
                                    ...prev,
                                    [chave]: {
                                      ...(prev[chave] || {}),
                                      status: e.target.value,
                                    },
                                  }))
                                }
                                disabled={isSubmitting}
                                style={{
                                  width: "100%",
                                  padding: "5px 6px",
                                  fontSize: "12px",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "4px",
                                  backgroundColor: "white",
                                  marginBottom: 0,
                                }}
                              >
                                <option value="Em Uso">Em Uso</option>
                                <option value="Em Manutenção">
                                  Em Manutenção
                                </option>
                                <option value="Ocioso">Ocioso</option>
                                <option value="Aguardando Baixa">
                                  Aguardando Baixa
                                </option>
                                <option value="Não Encontrado">
                                  Não Encontrado
                                </option>
                              </select>
                            </div>

                            <div>
                              <label
                                style={{
                                  display: "block",
                                  fontSize: "11px",
                                  fontWeight: "600",
                                  color: "#475569",
                                  marginBottom: "2px",
                                }}
                              >
                                Estado de conservação:
                              </label>
                              <select
                                value={estadoEfetivo}
                                onChange={(e) =>
                                  setDetalhesPorTombo((prev) => ({
                                    ...prev,
                                    [chave]: {
                                      ...(prev[chave] || {}),
                                      estadoConservacao: e.target.value,
                                    },
                                  }))
                                }
                                disabled={isSubmitting}
                                style={{
                                  width: "100%",
                                  padding: "5px 6px",
                                  fontSize: "12px",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "4px",
                                  backgroundColor: "white",
                                  marginBottom: 0,
                                }}
                              >
                                <option value="Bom">Bom</option>
                                <option value="Regular">Regular</option>
                                <option value="Ruim">Ruim</option>
                                <option value="Péssimo">Péssimo</option>
                              </select>
                            </div>

                            <div style={{ gridColumn: "1 / -1" }}>
                              <label
                                style={{
                                  display: "block",
                                  fontSize: "11px",
                                  fontWeight: "600",
                                  color: "#475569",
                                  marginBottom: "2px",
                                }}
                              >
                                Carga Atual deste item:
                              </label>
                              <select
                                value={detalheItem.cargaAtual || ""}
                                onChange={(e) =>
                                  setDetalhesPorTombo((prev) => ({
                                    ...prev,
                                    [chave]: {
                                      ...(prev[chave] || {}),
                                      cargaAtual: e.target.value,
                                    },
                                  }))
                                }
                                disabled={isSubmitting}
                                style={{
                                  width: "100%",
                                  padding: "5px 6px",
                                  fontSize: "12px",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "4px",
                                  backgroundColor: "white",
                                  marginBottom: 0,
                                }}
                              >
                                <option value="">
                                  {cargaAtualPadrao
                                    ? `Padrão (${cargaAtualPadrao})`
                                    : "Usar Carga Atual padrão"}
                                </option>
                                {servidoresOptions.map((serv) => (
                                  <option key={serv} value={serv}>
                                    {serv}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div
                              style={{
                                gridColumn: "1 / -1",
                                display: "flex",
                                justifyContent: "flex-end",
                              }}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setDetalhesPorTombo((prev) => ({
                                    ...prev,
                                    [chave]: {
                                      ...(prev[chave] || {}),
                                      editandoStatus: false,
                                    },
                                  }))
                                }
                                style={{
                                  width: "auto",
                                  marginBottom: 0,
                                  padding: "2px 10px",
                                  fontSize: "11px",
                                  backgroundColor: "#0284c7",
                                  color: "white",
                                  border: "none",
                                  borderRadius: "4px",
                                  cursor: "pointer",
                                  fontWeight: "600",
                                }}
                              >
                                ✓ Concluir
                              </button>
                            </div>
                          </div>
                        )}

                        <input
                          type="text"
                          value={detalheItem.observacao || ""}
                          onChange={(e) =>
                            setDetalhesPorTombo((prev) => ({
                              ...prev,
                              [chave]: {
                                ...(prev[chave] || {}),
                                observacao: e.target.value,
                              },
                            }))
                          }
                          disabled={isSubmitting}
                          placeholder={`Observação do item sem etiqueta #${i + 1} (opcional — ex: sem placa física)...`}
                          style={{
                            width: "100%",
                            maxWidth: "100%",
                            boxSizing: "border-box",
                            padding: "7px 9px",
                            fontSize: "12px",
                            border: "1px solid #cbd5e1",
                            borderRadius: "4px",
                            backgroundColor: "white",
                            marginBottom: 0,
                          }}
                        />
                      </div>
                    );
                  }
                )}
              </div>
            )}
          </div>
        </div>

        {/* BLOCO 3: Padrões da Sala (usados apenas para itens não alterados individualmente) */}
        <div
          style={{
            padding: "16px",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
            backgroundColor: "#f8fafc",
            marginBottom: "18px",
          }}
        >
          <h3 style={{ margin: "0 0 4px 0", fontSize: "16px", color: "#1e293b" }}>
            3. Padrões da Sala (para itens não alterados individualmente)
          </h3>
          <p style={{ margin: "0 0 12px 0", fontSize: "12px", color: "#64748b" }}>
            Valores padrão aplicados aos itens em que você não definiu outra
            opção individualmente acima.
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))",
              gap: "12px",
            }}
          >
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  fontWeight: "bold",
                  marginBottom: "4px",
                }}
              >
                Status do Inventário:
              </label>
              <select
                value={statusInventario}
                onChange={(e) => setStatusInventario(e.target.value)}
                disabled={isSubmitting}
                style={{
                  width: "100%",
                  padding: "8px",
                  border: "1px solid #94a3b8",
                  borderRadius: "4px",
                  backgroundColor: "white",
                }}
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  fontWeight: "bold",
                  marginBottom: "4px",
                }}
              >
                Estado de Conservação:
              </label>
              <select
                value={estadoConservacao}
                onChange={(e) => setEstadoConservacao(e.target.value)}
                disabled={isSubmitting}
                style={{
                  width: "100%",
                  padding: "8px",
                  border: "1px solid #94a3b8",
                  borderRadius: "4px",
                  backgroundColor: "white",
                }}
              >
                {ESTADOS_CONSERVACAO.map((est) => (
                  <option key={est} value={est}>
                    {est}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {((parseInt(qtdSemEtiqueta, 10) || 0) > 0 ||
            tombosUnicos.some(
              (t) =>
                previewTombos[t]?.status === "nao_encontrado" ||
                (previewTombos[t]?.status === "encontrado" &&
                  !previewTombos[t]?.cargaAtual)
            )) && (
            <div
              ref={dropdownCargaRef}
              style={{
                marginTop: "14px",
                paddingTop: "12px",
                borderTop: "1px solid #e2e8f0",
                position: "relative",
              }}
            >
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  fontWeight: "bold",
                  marginBottom: "4px",
                }}
              >
                Carga Atual padrão (para inclusões, sem etiqueta ou itens sem carga):
              </label>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setDropdownCargaAberto((prev) => !prev)}
              style={{
                width: "100%",
                maxWidth: "100%",
                boxSizing: "border-box",
                padding: "9px 12px",
                border: "1px solid #94a3b8",
                borderRadius: "4px",
                backgroundColor: "white",
                color: cargaAtualPadrao ? "#0f172a" : "#64748b",
                textAlign: "left",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "8px",
                cursor: isSubmitting ? "not-allowed" : "pointer",
                fontSize: "14px",
                lineHeight: "1.4",
                whiteSpace: "normal",
                wordBreak: "break-word",
                overflowWrap: "anywhere",
              }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                {cargaAtualPadrao ||
                  "Manter carga atual de cada item (ou selecione para inclusões/troca)..."}
              </span>
              <span style={{ flexShrink: 0, fontSize: "12px", color: "#475569" }}>
                {dropdownCargaAberto ? "▲" : "▼"}
              </span>
            </button>

            {dropdownCargaAberto && (
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  left: 0,
                  right: 0,
                  zIndex: 50,
                  marginTop: "4px",
                  backgroundColor: "white",
                  border: "1px solid #94a3b8",
                  borderRadius: "6px",
                  boxShadow: "0 8px 20px rgba(0,0,0,0.15)",
                  maxHeight: "280px",
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                <div
                  style={{
                    padding: "8px",
                    borderBottom: "1px solid #e2e8f0",
                    backgroundColor: "#f8fafc",
                  }}
                >
                  <input
                    type="text"
                    value={filtroCarga}
                    onChange={(e) => setFiltroCarga(e.target.value)}
                    placeholder="🔍 Filtrar servidor por nome..."
                    autoFocus
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "7px 10px",
                      border: "1px solid #cbd5e1",
                      borderRadius: "4px",
                      fontSize: "13px",
                      marginBottom: 0,
                    }}
                  />
                </div>
                <div style={{ overflowY: "auto", maxHeight: "225px" }}>
                  <button
                    type="button"
                    onClick={() => {
                      setCargaAtualPadrao("");
                      setDropdownCargaAberto(false);
                      setFiltroCarga("");
                    }}
                    style={{
                      display: "block",
                      width: "100%",
                      textAlign: "left",
                      padding: "9px 12px",
                      border: "none",
                      borderBottom: "1px solid #e2e8f0",
                      backgroundColor: !cargaAtualPadrao
                        ? "#f1f5f9"
                        : "transparent",
                      color: "#475569",
                      fontStyle: "italic",
                      fontSize: "13px",
                      cursor: "pointer",
                      marginBottom: 0,
                      borderRadius: 0,
                    }}
                  >
                    — Manter carga atual de cada item (limpar seleção)
                  </button>
                  {servidoresOptions
                    .filter((serv) =>
                      serv
                        .toLowerCase()
                        .includes(filtroCarga.trim().toLowerCase())
                    )
                    .map((serv) => {
                      const selecionado = serv === cargaAtualPadrao;
                      return (
                        <button
                          key={serv}
                          type="button"
                          onClick={() => {
                            setCargaAtualPadrao(serv);
                            setDropdownCargaAberto(false);
                            setFiltroCarga("");
                          }}
                          style={{
                            display: "block",
                            width: "100%",
                            textAlign: "left",
                            padding: "9px 12px",
                            border: "none",
                            borderBottom: "1px solid #f1f5f9",
                            backgroundColor: selecionado
                              ? "#e0f2fe"
                              : "transparent",
                            color: selecionado ? "#0369a1" : "#1e293b",
                            fontWeight: selecionado ? "700" : "400",
                            fontSize: "13px",
                            lineHeight: "1.4",
                            whiteSpace: "normal",
                            wordBreak: "break-word",
                            overflowWrap: "anywhere",
                            cursor: "pointer",
                            marginBottom: 0,
                            borderRadius: 0,
                          }}
                        >
                          {selecionado ? "✅ " : ""}
                          {serv}
                        </button>
                      );
                    })}
                  {servidoresOptions.filter((serv) =>
                    serv
                      .toLowerCase()
                      .includes(filtroCarga.trim().toLowerCase())
                  ).length === 0 && (
                    <div
                      style={{
                        padding: "12px",
                        fontSize: "13px",
                        color: "#64748b",
                        textAlign: "center",
                      }}
                    >
                      Nenhum servidor encontrado para &quot;{filtroCarga}&quot;.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          )}
        </div>

        {/* Botão de disparo */}
        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          <Button
            type="submit"
            disabled={isSubmitting}
            style={{
              backgroundColor: isSubmitting ? "#64748b" : "#16a34a",
              color: "white",
              padding: "10px 20px",
              fontSize: "15px",
              fontWeight: "bold",
              borderRadius: "6px",
              border: "none",
              cursor: isSubmitting ? "not-allowed" : "pointer",
            }}
          >
            {isSubmitting
              ? `⏳ Processando ${progressoAtual.atual} de ${progressoAtual.total}...`
              : "🚀 Iniciar Inventário em Lote"}
          </Button>
          {!isSubmitting && (tombosUnicos.length > 0 || Number(qtdSemEtiqueta) > 0) && (
            <span style={{ fontSize: "13px", color: "#475569" }}>
              Total na fila:{" "}
              <strong>
                {tombosUnicos.length +
                  Math.max(0, parseInt(qtdSemEtiqueta, 10) || 0)}
              </strong>{" "}
              item(ns) (~
              {tombosUnicos.length +
                Math.max(0, parseInt(qtdSemEtiqueta, 10) || 0)}{" "}
              s)
            </span>
          )}
        </div>
      </form>

      {/* Progresso em tempo real */}
      {logs.length > 0 && (
        <div
          style={{
            marginTop: "24px",
            padding: "16px",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
            backgroundColor: "#f8fafc",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "10px",
            }}
          >
            <h3 style={{ margin: 0, fontSize: "16px" }}>
              📊 Acompanhamento ({progressoAtual.atual}/{progressoAtual.total})
            </h3>
          </div>

          <div
            style={{
              height: "8px",
              backgroundColor: "#e2e8f0",
              borderRadius: "4px",
              overflow: "hidden",
              marginBottom: "12px",
            }}
          >
            <div
              style={{
                height: "100%",
                width:
                  progressoAtual.total > 0
                    ? `${(progressoAtual.atual / progressoAtual.total) * 100}%`
                    : "0%",
                backgroundColor: "#16a34a",
                transition: "width 0.3s ease",
              }}
            />
          </div>

          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: 0,
              maxHeight: "300px",
              overflowY: "auto",
              fontSize: "13px",
              lineHeight: "1.6",
            }}
          >
            {logs.map((msg, idx) => (
              <li
                key={idx}
                style={{
                  padding: "4px 6px",
                  borderBottom: "1px solid #e2e8f0",
                }}
              >
                {msg}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Resumo Final */}
      {resumo && (
        <div
          style={{
            marginTop: "20px",
            padding: "16px",
            border: "2px solid #16a34a",
            borderRadius: "8px",
            backgroundColor: "#f0fdf4",
          }}
        >
          <h3 style={{ margin: "0 0 12px 0", color: "#15803d" }}>
            🏁 Processamento Concluído
          </h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "10px",
              fontSize: "13px",
            }}
          >
            <div>✅ Confirmados: <strong>{resumo.confirmados}</strong></div>
            <div>🚚 Movidos: <strong>{resumo.movidos}</strong></div>
            <div>🔄 Re-inventariados: <strong>{resumo.reinventariados}</strong></div>
            <div>📝 Incluídos no inventário: <strong>{resumo.cadastradosNovos}</strong></div>
            <div>🏷️ Sem etiqueta: <strong>{resumo.semEtiqueta}</strong></div>
            <div style={{ color: resumo.erros > 0 ? "#dc2626" : "inherit" }}>
              ❌ Erros: <strong>{resumo.erros}</strong>
            </div>
          </div>

          {numerosSemEtiquetaGerados.length > 0 && (
            <div
              style={{
                marginTop: "14px",
                padding: "12px",
                backgroundColor: "#ffffff",
                border: "1px solid #bbf7d0",
                borderRadius: "6px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "8px",
                  flexWrap: "wrap",
                  gap: "8px",
                }}
              >
                <strong style={{ fontSize: "13px", color: "#1e293b" }}>
                  🏷️ Números gerados para itens sem etiqueta:
                </strong>
                <Button type="button" onClick={handleCopiarNumerosGerados}>
                  {copiadoSucesso ? "✅ Copiado!" : "📋 Copiar números"}
                </Button>
              </div>
              <div
                style={{
                  fontFamily: "monospace",
                  fontSize: "14px",
                  color: "#0f172a",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "8px",
                }}
              >
                {numerosSemEtiquetaGerados.map((num) => (
                  <span
                    key={num}
                    style={{
                      backgroundColor: "#fef3c7",
                      color: "#92400e",
                      padding: "2px 8px",
                      borderRadius: "4px",
                      fontWeight: "bold",
                    }}
                  >
                    {num}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div style={{ marginTop: "16px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <Button
              type="button"
              onClick={handleLimparParaProximaSala}
              style={{
                backgroundColor: "#0284c7",
                color: "white",
                padding: "9px 16px",
                borderRadius: "6px",
                border: "none",
                fontWeight: "bold",
                cursor: "pointer",
              }}
            >
              🧹 Limpar para próxima sala
            </Button>
          </div>
        </div>
      )}

      {/* Modal de Inventário Unitário ao clicar na pílula */}
      {modalItemPilula && (
        <div
          onClick={() => !salvandoModalPilula && setModalItemPilula(null)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 1000,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "10px",
              padding: "20px",
              width: "100%",
              maxWidth: "520px",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 12px 32px rgba(0, 0, 0, 0.25)",
              boxSizing: "border-box",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "8px",
                marginBottom: "10px",
              }}
            >
              <h3 style={{ margin: 0, fontSize: "17px", color: "#0f172a" }}>
                {modalItemPilula.dataInventario
                  ? `🔄 Novo Inventário / Atualização: ${modalItemPilula.numero}`
                  : `📝 Inventariar Item: ${modalItemPilula.numero}`}
              </h3>
              <button
                type="button"
                disabled={salvandoModalPilula}
                onClick={() => setModalItemPilula(null)}
                style={{
                  width: "auto",
                  marginBottom: 0,
                  border: "none",
                  backgroundColor: "transparent",
                  fontSize: "18px",
                  cursor: "pointer",
                  color: "#64748b",
                  padding: "2px 6px",
                }}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                fontSize: "13px",
                color: "#334155",
                backgroundColor: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: "6px",
                padding: "8px 10px",
                marginBottom: "12px",
                wordBreak: "break-word",
                overflowWrap: "anywhere",
              }}
            >
              <strong>Descrição:</strong>{" "}
              {modalItemPilula.descricao || "(Sem descrição cadastrada)"}
              {modalItemPilula.dataInventario && (
                <div style={{ marginTop: "4px", color: "#0369a1", fontSize: "12px" }}>
                  ℹ️ Já inventariado em{" "}
                  {new Date(modalItemPilula.dataInventario).toLocaleDateString(
                    "pt-BR"
                  )}
                </div>
              )}
            </div>

            <form
              onSubmit={handleSalvarModalPilula}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                padding: 0,
                margin: 0,
                boxShadow: "none",
                border: "none",
                backgroundColor: "transparent",
              }}
            >
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12px",
                    fontWeight: "bold",
                    marginBottom: "4px",
                    color: "#1e293b",
                  }}
                >
                  Sala Encontrada: *
                </label>
                <select
                  value={modalFormData.salaEncontrada}
                  onChange={(e) =>
                    setModalFormData((prev) => ({
                      ...prev,
                      salaEncontrada: e.target.value,
                    }))
                  }
                  disabled={salvandoModalPilula}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "8px",
                    border: "1px solid #94a3b8",
                    borderRadius: "4px",
                    backgroundColor: "white",
                    fontSize: "13px",
                    marginBottom: 0,
                  }}
                >
                  <option value="">Selecione a sala...</option>
                  {salasOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit, minmax(min(100%, 160px), 1fr))",
                  gap: "10px",
                }}
              >
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "12px",
                      fontWeight: "bold",
                      marginBottom: "4px",
                      color: "#1e293b",
                    }}
                  >
                    Status:
                  </label>
                  <select
                    value={modalFormData.status}
                    onChange={(e) =>
                      setModalFormData((prev) => ({
                        ...prev,
                        status: e.target.value,
                      }))
                    }
                    disabled={salvandoModalPilula}
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "8px",
                      border: "1px solid #94a3b8",
                      borderRadius: "4px",
                      backgroundColor: "white",
                      fontSize: "13px",
                      marginBottom: 0,
                    }}
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "12px",
                      fontWeight: "bold",
                      marginBottom: "4px",
                      color: "#1e293b",
                    }}
                  >
                    Estado de Conservação:
                  </label>
                  <select
                    value={modalFormData.estadoConservacao}
                    onChange={(e) =>
                      setModalFormData((prev) => ({
                        ...prev,
                        estadoConservacao: e.target.value,
                      }))
                    }
                    disabled={salvandoModalPilula}
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "8px",
                      border: "1px solid #94a3b8",
                      borderRadius: "4px",
                      backgroundColor: "white",
                      fontSize: "13px",
                      marginBottom: 0,
                    }}
                  >
                    {ESTADOS_CONSERVACAO.map((est) => (
                      <option key={est} value={est}>
                        {est}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12px",
                    fontWeight: "bold",
                    marginBottom: "4px",
                    color: "#1e293b",
                  }}
                >
                  Carga Atual (Servidor responsável): *
                </label>
                <select
                  value={modalFormData.cargaAtual}
                  onChange={(e) =>
                    setModalFormData((prev) => ({
                      ...prev,
                      cargaAtual: e.target.value,
                    }))
                  }
                  disabled={salvandoModalPilula}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "8px",
                    border: "1px solid #94a3b8",
                    borderRadius: "4px",
                    backgroundColor: "white",
                    fontSize: "13px",
                    marginBottom: 0,
                  }}
                >
                  <option value="">Selecione o servidor...</option>
                  {servidoresOptions.map((serv) => (
                    <option key={serv} value={serv}>
                      {serv}
                    </option>
                  ))}
                </select>
              </div>

              {modalItemPilula.observacoesInventario && (
                <div
                  style={{
                    fontSize: "12px",
                    backgroundColor: "#f1f5f9",
                    color: "#334155",
                    padding: "7px 9px",
                    borderRadius: "4px",
                    border: "1px solid #cbd5e1",
                    wordBreak: "break-word",
                    overflowWrap: "anywhere",
                  }}
                >
                  <strong>📝 Obs. anterior (somente leitura):</strong>{" "}
                  {modalItemPilula.observacoesInventario}
                </div>
              )}

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12px",
                    fontWeight: "bold",
                    marginBottom: "4px",
                    color: "#1e293b",
                  }}
                >
                  {modalItemPilula.observacoesInventario
                    ? "Adicionar nova observação (opcional):"
                    : "Observação (opcional):"}
                </label>
                <textarea
                  rows={2}
                  value={modalFormData.novaObservacao}
                  onChange={(e) =>
                    setModalFormData((prev) => ({
                      ...prev,
                      novaObservacao: e.target.value,
                    }))
                  }
                  disabled={salvandoModalPilula}
                  placeholder="Digite uma observação..."
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "8px",
                    border: "1px solid #94a3b8",
                    borderRadius: "4px",
                    fontSize: "13px",
                    fontFamily: "inherit",
                    marginBottom: 0,
                  }}
                />
              </div>

              {erroModalPilula && (
                <div
                  style={{
                    fontSize: "12px",
                    color: "#b91c1c",
                    backgroundColor: "#fef2f2",
                    border: "1px solid #fecaca",
                    padding: "8px",
                    borderRadius: "4px",
                  }}
                >
                  ❌ {erroModalPilula}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "8px",
                  marginTop: "6px",
                }}
              >
                <button
                  type="button"
                  disabled={salvandoModalPilula}
                  onClick={() => setModalItemPilula(null)}
                  style={{
                    width: "auto",
                    marginBottom: 0,
                    padding: "8px 14px",
                    backgroundColor: "#e2e8f0",
                    color: "#334155",
                    border: "none",
                    borderRadius: "6px",
                    fontWeight: "600",
                    cursor: "pointer",
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoModalPilula}
                  style={{
                    width: "auto",
                    marginBottom: 0,
                    padding: "8px 16px",
                    backgroundColor: salvandoModalPilula
                      ? "#64748b"
                      : modalItemPilula.dataInventario
                        ? "#0d6efd"
                        : "#16a34a",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "6px",
                    fontWeight: "bold",
                    cursor: salvandoModalPilula ? "not-allowed" : "pointer",
                  }}
                >
                  {salvandoModalPilula
                    ? "⏳ Salvando..."
                    : modalItemPilula.dataInventario
                      ? "🔄 Fazer Novo Inventário"
                      : "✅ Confirmar Inventário"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
