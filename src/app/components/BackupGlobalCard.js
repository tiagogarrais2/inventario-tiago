"use client";

import { useState, useEffect } from "react";
import Button from "./Button";
import { calcularStatusBackup } from "../lib/backupStatusHelper";

export default function BackupGlobalCard() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [gerandoBackup, setGerandoBackup] = useState(false);
  const [ultimoBackupISO, setUltimoBackupISO] = useState(null);
  const [detalhesBackup, setDetalhesBackup] = useState(null);

  const carregarStatus = async () => {
    try {
      setLoadingStatus(true);
      const res = await fetch("/api/backup-status?tipo=global");
      if (res.ok) {
        const data = await res.json();
        if (data.isAdmin) {
          setIsAdmin(true);
          setUltimoBackupISO(data.ultimoBackup);
          setDetalhesBackup(data);
        } else {
          setIsAdmin(false);
        }
      } else {
        setIsAdmin(false);
      }
    } catch (err) {
      console.error("Erro ao carregar status do backup global:", err);
      setIsAdmin(false);
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    carregarStatus();
  }, []);

  const handleBaixarBackupGlobal = async () => {
    try {
      setGerandoBackup(true);
      const res = await fetch("/api/backup-global");

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Erro ao gerar backup global do sistema.");
      }

      const disposition = res.headers.get("content-disposition");
      let filename = `backup-global-completo-${new Date().toISOString().slice(0, 10)}.json`;
      if (disposition && disposition.includes("filename=")) {
        const match = disposition.match(/filename="?([^";]+)"?/);
        if (match && match[1]) filename = match[1];
      }

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      window.URL.revokeObjectURL(downloadUrl);
      document.body.removeChild(link);

      // Atualiza o status local para verde imediatamente
      setUltimoBackupISO(new Date().toISOString());
      carregarStatus();
    } catch (err) {
      console.error("Erro ao baixar backup global:", err);
      alert(`❌ Erro ao gerar backup global: ${err.message}`);
    } finally {
      setGerandoBackup(false);
    }
  };

  // Não renderiza nada para usuários que não são Administradores Gerais
  if (!isAdmin) {
    return null;
  }

  const statusInfo = calcularStatusBackup(ultimoBackupISO);

  return (
    <div
      style={{
        maxWidth: "600px",
        margin: "24px auto",
        padding: "18px 20px",
        backgroundColor: statusInfo.bgCard,
        border: `1.5px solid ${statusInfo.borda}`,
        borderRadius: "10px",
        boxShadow: "0 2px 6px rgba(0,0,0,0.06)",
        transition: "all 0.3s ease",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
          marginBottom: "10px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "20px" }}>🛡️</span>
          <h3
            style={{
              margin: 0,
              fontSize: "16px",
              fontWeight: "bold",
              color: "#1e293b",
            }}
          >
            Disaster Recovery (Backup Global)
          </h3>
        </div>

        {/* Badge de status adaptativo */}
        <span
          style={{
            backgroundColor: statusInfo.bgBadge,
            color: statusInfo.textoBadge,
            padding: "3px 10px",
            borderRadius: "12px",
            fontSize: "12px",
            fontWeight: "bold",
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
          }}
        >
          {loadingStatus ? "Carregando status..." : statusInfo.rotulo}
        </span>
      </div>

      <p
        style={{
          margin: "0 0 14px 0",
          fontSize: "13px",
          color: "#475569",
          lineHeight: "1.5",
        }}
      >
        {statusInfo.aviso}
      </p>

      {/* Botão de Backup Global com Cor Adaptativa */}
      <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={handleBaixarBackupGlobal}
          disabled={gerandoBackup}
          style={{
            backgroundColor: statusInfo.cor,
            color: "#ffffff",
            border: "none",
            borderRadius: "6px",
            padding: "10px 18px",
            fontSize: "14px",
            fontWeight: "bold",
            cursor: gerandoBackup ? "not-allowed" : "pointer",
            boxShadow: "0 2px 4px rgba(0,0,0,0.15)",
            transition: "all 0.2s ease",
            opacity: gerandoBackup ? 0.7 : 1,
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
          }}
          onMouseEnter={(e) => {
            if (!gerandoBackup) {
              e.currentTarget.style.backgroundColor = statusInfo.corHover;
              e.currentTarget.style.transform = "translateY(-1px)";
            }
          }}
          onMouseLeave={(e) => {
            if (!gerandoBackup) {
              e.currentTarget.style.backgroundColor = statusInfo.cor;
              e.currentTarget.style.transform = "translateY(0)";
            }
          }}
        >
          {gerandoBackup ? (
            <>⏳ Gerando Backup Global Completo...</>
          ) : (
            <>💾 Fazer Backup Completo do Sistema (Todos os Inventários)</>
          )}
        </button>

        {detalhesBackup?.usuario && (
          <span style={{ fontSize: "11px", color: "#64748b" }}>
            Último download por: <strong>{detalhesBackup.usuario.nome || detalhesBackup.usuario.email}</strong>
          </span>
        )}
      </div>
    </div>
  );
}
