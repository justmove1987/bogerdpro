import assert from "node:assert/strict";
import test from "node:test";
import { pendingOrderEmail } from "./pending-order";
import { sendTransactionalEmail } from "./resend";

const order = {
  id: "test-order", orderNumber: "TEST-123", email: "customer@example.invalid", customerName: "Client <test>",
  customerPhone: "+31 20 0000000", customerCompany: "Test BV", customerTaxId: "TEST-NIF",
  billingAddress: { addressLine1: "Teststraat 1", city: "Amsterdam", country: "Países Bajos" },
  shippingAddress: { addressLine1: "Testlaan 2", city: "Brussel", country: "Bélgica" },
  currency: "EUR", totalCents: 2500,
  items: [{ name: "Casaca <modelo> · Azul · M", sku: "TEST-M", quantity: 2, unitCents: 1250, totalCents: 2500 }],
};

test("pending order email contains admin destination, contact, addresses and exact order details", () => {
  const message = pendingOrderEmail(order, "admin@example.invalid", "https://www.bogerdpro.com");
  assert.equal(message.to, "admin@example.invalid");
  assert.equal(message.replyTo, order.email);
  for (const text of ["TEST-123", "TEST-M", "Azul", "Test BV", "TEST-NIF", "Amsterdam", "Brussel", "No se ha realizado ningún cobro", "/admin/orders/test-order"]) assert.ok(message.html.includes(text), text);
  assert.ok(message.html.includes("&lt;modelo&gt;"));
  assert.ok(message.html.includes("Client &lt;test&gt;"));
  assert.equal(message.html.includes("<modelo>"), false);
});

test("required order email fails explicitly when delivery is not configured", async () => {
  const key = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    await assert.rejects(sendTransactionalEmail(pendingOrderEmail(order, "admin@example.invalid", "https://www.bogerdpro.com"), { requireDelivery: true }), /RESEND_API_KEY/);
  } finally { if (key !== undefined) process.env.RESEND_API_KEY = key; }
});

test("mail transport targets Resend and validates actual provider acknowledgement without sending a real email", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "synthetic-test-key";
  let captured: Record<string, unknown> = {};
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "https://api.resend.com/emails");
      captured = JSON.parse(String(init?.body));
      return Response.json({ id: "provider-test-id" });
    };
    const result = await sendTransactionalEmail(pendingOrderEmail(order, "admin@example.invalid", "https://www.bogerdpro.com"), { requireDelivery: true });
    assert.equal(result.id, "provider-test-id");
    assert.deepEqual(captured.to, ["admin@example.invalid"]);
    assert.equal(captured.reply_to, order.email);
    globalThis.fetch = async () => Response.json({ message: "not authorized" }, { status: 401 });
    await assert.rejects(sendTransactionalEmail(pendingOrderEmail(order, "admin@example.invalid", "https://www.bogerdpro.com"), { requireDelivery: true }), /not authorized/);
    globalThis.fetch = async () => Response.json({});
    await assert.rejects(sendTransactionalEmail(pendingOrderEmail(order, "admin@example.invalid", "https://www.bogerdpro.com"), { requireDelivery: true }), /confirmado/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = originalKey;
  }
});
