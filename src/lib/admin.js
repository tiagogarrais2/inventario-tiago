/**
 * Helper de autorização para Administradores Gerais do sistema.
 * Política fail-closed: se ADMIN_EMAILS não estiver definido ou estiver vazio,
 * ninguém é considerado administrador geral.
 */

export function getAdminEmails() {
  const raw = process.env.ADMIN_EMAILS || "";
  return raw
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email) {
  if (!email || typeof email !== "string") return false;
  const admins = getAdminEmails();
  if (admins.length === 0) return false;
  return admins.includes(email.trim().toLowerCase());
}
