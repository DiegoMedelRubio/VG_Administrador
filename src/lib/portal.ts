// Portal del cliente — constantes y utilidades compartidas

// Los clientes se autentican con Supabase Auth usando un email sintético
// derivado de su nombre de usuario. Nunca ven ni usan este email.
export const CLIENT_EMAIL_DOMAIN = "clientes.vilgoa.local";

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${CLIENT_EMAIL_DOMAIN}`;
}

export function isValidUsername(u: string): boolean {
  return /^[a-z0-9._-]{3,32}$/.test(u.trim().toLowerCase());
}

// Estados del proyecto: etiqueta interna (admin) y etiqueta para el cliente.
export const PROJECT_STATUS: Record<
  string,
  { label: string; cls: string; client: string }
> = {
  borrador: { label: "Borrador", cls: "bg-faint/15 text-muted", client: "Sin enviar" },
  nuevo: { label: "Nuevo", cls: "bg-accent/15 text-accent", client: "Enviado" },
  en_revision: { label: "En revisión", cls: "bg-warn/15 text-warn", client: "En revisión" },
  necesita_medidas: { label: "Necesita medidas", cls: "bg-warn/15 text-warn", client: "Faltan medidas" },
  cambios_pedidos: { label: "Cambios pedidos", cls: "bg-bad/15 text-bad", client: "Cambios solicitados" },
  aprobado: { label: "Aprobado", cls: "bg-good/15 text-good", client: "Boceto aprobado" },
  en_produccion: { label: "En producción", cls: "bg-accent/15 text-accent", client: "En producción" },
  listo: { label: "Listo", cls: "bg-good/20 text-good", client: "Listo para recoger" },
};
