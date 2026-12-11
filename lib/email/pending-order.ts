import type { Order, OrderItem } from "@/generated/prisma/client";

type PendingOrder = Pick<Order, "id" | "orderNumber" | "customerName" | "email" | "customerPhone" | "customerCompany" | "customerTaxId" | "billingAddress" | "shippingAddress" | "totalCents" | "currency"> & {
  items: Pick<OrderItem, "name" | "sku" | "quantity" | "unitCents" | "totalCents">[];
};
const escape = (value: string | null | undefined) => (value ?? "-").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
function address(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "-";
  const fields = value as Record<string, unknown>;
  return ["contactName", "addressLine1", "addressLine2", "postalCode", "city", "province", "country"].flatMap((key) => typeof fields[key] === "string" && fields[key] ? [fields[key]] : []).join(", ") || "-";
}

export function pendingOrderEmail(order: PendingOrder, to: string, appUrl: string) {
  const money = (cents: number) => new Intl.NumberFormat("es-ES", { style: "currency", currency: order.currency }).format(cents / 100);
  const url = new URL(`/admin/orders/${encodeURIComponent(order.id)}`, appUrl).toString();
  const details = [
    ["Cliente", order.customerName], ["Email", order.email], ["Teléfono", order.customerPhone],
    ["Empresa", order.customerCompany], ["NIF/CIF", order.customerTaxId],
    ["Facturación", address(order.billingAddress)], ["Envío", address(order.shippingAddress)],
  ];
  return {
    to,
    replyTo: order.email,
    subject: `Nuevo pedido pendiente de revisión ${order.orderNumber}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:760px;margin:auto;color:#151515">
      <h1>Nuevo pedido ${escape(order.orderNumber)}</h1>
      <p>El cliente ha enviado un pedido para revisión. No se ha realizado ningún cobro por la web.</p>
      ${details.map(([label, value]) => `<p><strong>${label}:</strong> ${escape(value)}</p>`).join("")}
      <table style="width:100%;border-collapse:collapse" border="1" cellpadding="10">
        <thead><tr><th>Producto / talla / color</th><th>Referencia</th><th>Unidades</th><th>Precio unitario</th><th>Importe base</th></tr></thead>
        <tbody>${order.items.map((item) => `<tr><td>${escape(item.name)}</td><td>${escape(item.sku)}</td><td>${item.quantity}</td><td>${money(item.unitCents)}</td><td>${money(item.totalCents)}</td></tr>`).join("")}</tbody>
      </table>
      <p><strong>Subtotal base: ${money(order.totalCents)}</strong></p>
      <p>IVA, transporte y condiciones pendientes de confirmar.</p>
      <p><a href="${escape(url)}">Revisar el pedido en administración</a></p>
    </div>`,
    text: `Nuevo pedido ${order.orderNumber}. Sin cobro por la web.\n${details.map(([label, value]) => `${label}: ${value ?? "-"}`).join("\n")}\n${order.items.map((item) => `${item.sku ?? "-"} · ${item.name} · ${item.quantity} uds · ${money(item.totalCents)}`).join("\n")}\nSubtotal base: ${money(order.totalCents)}. IVA y envío pendientes.\n${url}`,
  };
}
