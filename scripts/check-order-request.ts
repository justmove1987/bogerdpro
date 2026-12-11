import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { encode } from "next-auth/jwt";
import { prisma } from "../lib/db/prisma";
import { customerPriceCents } from "../lib/pricing/brand-prices";

// Run against a local build with RESEND_API_KEY unset. No emails or payments are sent.
const origin = "http://localhost:3105";
const id = `order-regression-${randomUUID()}`;
let created = false;
async function main() {
  assert.equal(process.env.RESEND_API_KEY || "", "", "Disable mail delivery for this local regression check");
  assert.ok(process.env.NEXTAUTH_SECRET);
  const variant = await prisma.productVariant.findFirstOrThrow({
    where: { isActive: true, product: { isActive: true, status: "ACTIVE", brandId: { not: null } } },
    include: { product: { include: { brand: true } } },
  });
  const user = await prisma.user.create({ data: {
    id, name: "Synthetic Order Test", email: `${id}@example.invalid`, role: "CUSTOMER",
    customer: { create: { email: `${id}@example.invalid`, firstName: "Synthetic", lastName: "Order Test", companyName: "Test BV", phone: "+31 20 0000000", taxId: "TEST-ONLY", billingAddress: { country: "Países Bajos", city: "Amsterdam", addressLine1: "Teststraat 1" } } },
  }, include: { customer: true } });
  created = true;
  const token = await encode({ secret: process.env.NEXTAUTH_SECRET!, token: { sub: id, email: user.email, role: "CUSTOMER" }, maxAge: 1800 });
  const cookie = `next-auth.session-token=${token}; __Secure-next-auth.session-token=${token}`;
  const body = { items: [{ variantId: variant.id, quantity: 2 }] };
  const post = (path: string, value: unknown, auth = true) => fetch(`${origin}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(auth ? { Cookie: cookie } : {}) }, body: JSON.stringify(value) });
  assert.equal((await post("/api/quote-request", body, false)).status, 401);
  assert.equal((await post("/api/quote-request", body)).status, 403);
  assert.equal((await post("/api/quote-request", { items: [{ variantId: variant.id, quantity: 100 }] })).status, 400);
  console.log("PASS unauthenticated, unapproved and invalid orders rejected");
  await prisma.customer.update({ where: { userId: id }, data: { approvedAt: new Date() } });
  await prisma.userBrandDiscount.create({ data: { userId: id, brandId: variant.product.brandId!, percent: 15 } });
  const response = await post("/api/quote-request", body);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.notificationSent, false, "Missing email configuration must never be reported as a successful email");
  const order = await prisma.order.findUniqueOrThrow({ where: { id: result.orderId }, include: { items: true } });
  assert.equal(order.userId, id);
  assert.equal(order.customerId, user.customer!.id);
  assert.equal(order.status, "PENDING");
  assert.equal(order.paymentStatus, "PENDING");
  assert.equal(order.stripeCheckoutSession, null);
  assert.equal(order.stripePaymentIntent, null);
  assert.equal(order.customerPhone, "+31 20 0000000");
  assert.equal(order.customerCompany, "Test BV");
  assert.equal(order.customerTaxId, "TEST-ONLY");
  assert.deepEqual(order.shippingAddress, order.billingAddress);
  assert.equal((order.shippingAddress as Record<string, string>).country, "Países Bajos");
  const unit = Math.round(customerPriceCents(variant.priceCents, variant.product.brand) * 0.85);
  assert.equal(order.items[0].unitCents, unit);
  assert.equal(order.totalCents, unit * 2);
  assert.equal(order.items[0].quantity, 2);
  assert.ok(result.url.startsWith("/checkout/solicitud?order="));
  console.log("PASS order, discounts, contact and Dutch address saved with no charge; email failure did not lose the order");
  const legacyResponse = await post("/api/checkout", body);
  assert.equal(legacyResponse.status, 200);
  const legacy = await legacyResponse.json();
  assert.ok(legacy.url.startsWith("/checkout/solicitud?order="));
  const legacyOrder = await prisma.order.findUniqueOrThrow({ where: { id: legacy.orderId } });
  assert.equal(legacyOrder.paymentStatus, "PENDING");
  assert.equal(legacyOrder.stripeCheckoutSession, null);
  console.log("PASS old checkout endpoint also records a pending order without creating a card payment session");
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (created) {
    await prisma.order.deleteMany({ where: { userId: id } });
    await prisma.userBrandDiscount.deleteMany({ where: { userId: id } });
    await prisma.customer.deleteMany({ where: { userId: id } });
    await prisma.user.delete({ where: { id } });
  }
  await prisma.$disconnect();
  console.log("Removed synthetic order test data.");
});
