import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { encode } from "next-auth/jwt";
import { prisma } from "../lib/db/prisma";

// Test the real server-rendered forms and actions on a local build, never on a customer's account.
const origin = "http://localhost:3105";
const id = `account-regression-${randomUUID()}`;
const email = `${id}@example.invalid`;
const registeredEmail = `registration-${email}`;
const password = `Test-${randomUUID()}`;
const newPassword = `Test-${randomUUID()}`;
let created = false;
let collisionId: string | undefined;

function decode(value: string) {
  return value.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}
function form(html: string, marker: string) {
  const found = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((match) => match[0]).find((text) => text.includes(`id="${marker}"`));
  assert.ok(found, `Form not found: ${marker}`);
  return found;
}
function inputValue(html: string, id: string) {
  const input = [...html.matchAll(/<input\b[^>]*>/g)].map((match) => match[0]).find((text) => text.includes(`id="${id}"`));
  assert.ok(input, `Input not found: ${id}`);
  return decode(input.match(/\bvalue="([^"]*)"/)?.[1] ?? "");
}

async function main() {
  assert.ok(process.env.NEXTAUTH_SECRET, "NEXTAUTH_SECRET is required for the local test session");
  await prisma.user.create({ data: { id, email, name: "Regression Test", passwordHash: await bcrypt.hash(password, 4), role: "CUSTOMER", customer: { create: { email, firstName: "Initial", lastName: "Test" } } } });
  created = true;
  const token = await encode({ secret: process.env.NEXTAUTH_SECRET!, token: { sub: id, name: "Regression Test", email, role: "CUSTOMER" }, maxAge: 1800 });
  const headers = { Cookie: `next-auth.session-token=${token}; __Secure-next-auth.session-token=${token}`, Origin: origin };
  const page = async () => {
    const response = await fetch(`${origin}/cuenta`, { headers });
    assert.ok(response.url.startsWith(`${origin}/cuenta`), "The local fixture must be authenticated");
    assert.equal(response.status, 200);
    return response.text();
  };
  const submit = async (marker: string, values: Record<string, string>) => {
    const markup = form(await page(), marker);
    const data = new FormData();
    for (const match of markup.matchAll(/<input\b[^>]*>/g)) {
      const name = decode(match[0].match(/\bname="([^"]*)"/)?.[1] ?? "");
      if (name.startsWith("$ACTION_")) data.append(name, decode(match[0].match(/\bvalue="([^"]*)"/)?.[1] ?? ""));
    }
    assert.ok([...data.keys()].length, "Server action fields must be present");
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    const response = await fetch(`${origin}/cuenta`, { method: "POST", headers, body: data });
    assert.equal(response.status, 200);
    return response.text();
  };
  const customer = () => prisma.customer.findUniqueOrThrow({ where: { userId: id } });
  const billing = { firstName: "Test", lastName: "Persistence", companyName: "Synthetic BV", taxId: "NL-TEST-ONLY", phone: "+31 20 0000000", country: "Países Bajos", province: "Noord-Holland", city: "Amsterdam", postalCode: "1012 AB", addressLine1: "Teststraat 1", addressLine2: "Suite Test" };
  await submit("billing-country", billing);
  let saved = await customer();
  for (const field of ["firstName", "lastName", "companyName", "taxId", "phone"] as const) assert.equal(saved[field], billing[field], field);
  const address = saved.billingAddress as Record<string, string>;
  for (const field of ["country", "province", "city", "postalCode", "addressLine1", "addressLine2"] as const) assert.equal(address[field], billing[field], field);
  let html = await page();
  assert.equal(inputValue(html, "shipping-country"), "Países Bajos");
  assert.equal(inputValue(html, "billing-postal-code"), "1012 AB");
  console.log("PASS billing: all fields persisted, Dutch postal code and inherited shipping country survived reload");

  const shipping = { contactName: "Shipping Test", companyName: "Delivery NV", phone: "+32 2 0000000", country: "Bélgica", province: "Brussels", city: "Brussel", postalCode: "1000", addressLine1: "Testlaan 2", addressLine2: "Unit 3" };
  await submit("shipping-country", shipping);
  saved = await customer();
  assert.deepEqual(saved.shippingAddress, shipping);
  assert.deepEqual(saved.billingAddress, address);
  html = await page();
  for (const [input, field] of [["shipping-country", "country"], ["shipping-address-1", "addressLine1"], ["shipping-city", "city"], ["shipping-contact-name", "contactName"]]) assert.equal(inputValue(html, input), shipping[field as keyof typeof shipping]);
  console.log("PASS shipping: every independent delivery field persisted without changing billing");

  await submit("billing-country", { ...billing, phone: "+31 20 1111111", addressLine2: "" });
  saved = await customer();
  assert.equal(saved.phone, "+31 20 1111111");
  assert.equal((saved.billingAddress as Record<string, unknown>).addressLine2, null);
  assert.deepEqual(saved.shippingAddress, shipping);
  console.log("PASS editing and clearing billing: independent shipping was preserved");

  await submit("shipping-country", { sameAsBilling: "on" });
  assert.equal((await customer()).shippingAddress, null);
  html = await page();
  assert.equal(inputValue(html, "shipping-country"), "Países Bajos");
  assert.equal(inputValue(html, "shipping-phone"), "+31 20 1111111");
  await submit("billing-country", { ...billing, country: "Francia", city: "Paris", province: "Île-de-France", postalCode: "75001" });
  assert.equal(inputValue(await page(), "shipping-country"), "Francia");
  console.log("PASS same-as-billing: disabled fields accepted; relationship and subsequent address changes survived reload");

  const updatedEmail = `updated-${email}`;
  await submit("account-name", { name: "Updated Test Name", email: updatedEmail.toUpperCase() });
  const user = await prisma.user.findUniqueOrThrow({ where: { id } });
  saved = await customer();
  assert.equal(user.name, "Updated Test Name");
  assert.equal(user.email, updatedEmail);
  assert.equal(saved.email, updatedEmail);
  assert.equal(saved.taxId, billing.taxId);
  assert.equal(inputValue(await page(), "account-name"), "Updated Test Name");
  assert.equal(inputValue(await page(), "account-email"), updatedEmail);
  console.log("PASS profile: name and normalized email matched user/customer records and survived reload");

  const collision = await prisma.customer.create({ data: { email: `collision-${email}` } });
  collisionId = collision.id;
  await submit("account-name", { name: "Must Not Save", email: collision.email });
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id } })).email, updatedEmail);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id } })).name, "Updated Test Name");
  const beforeInvalid = await customer();
  await submit("billing-country", { ...billing, city: "x".repeat(101) });
  assert.deepEqual((await customer()).billingAddress, beforeInvalid.billingAddress);
  console.log("PASS validation: duplicate email and invalid address rejected with no partial changes");

  const previousHash = user.passwordHash;
  await submit("current-password", { currentPassword: "wrong-password", newPassword, confirmPassword: newPassword });
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id } })).passwordHash, previousHash);
  await submit("current-password", { currentPassword: password, newPassword, confirmPassword: "different-password" });
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id } })).passwordHash, previousHash);
  await submit("current-password", { currentPassword: password, newPassword, confirmPassword: newPassword });
  const finalUser = await prisma.user.findUniqueOrThrow({ where: { id } });
  assert.ok(await bcrypt.compare(newPassword, finalUser.passwordHash!));
  assert.equal(await bcrypt.compare(password, finalUser.passwordHash!), false);
  assert.equal(finalUser.email, updatedEmail);
  assert.deepEqual((await customer()).billingAddress, beforeInvalid.billingAddress);
  console.log("PASS password: invalid attempts rejected, new hash verified, other account data preserved");

  const registration = await fetch(`${origin}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ firstName: "Initial", lastName: "Registration", email: registeredEmail, phone: "+31 20 1234567", companyName: "Synthetic Signup BV", password, confirmPassword: password, marketingAccepted: true }),
  });
  assert.equal(registration.status, 200);
  const registered = await prisma.user.findUniqueOrThrow({ where: { email: registeredEmail }, include: { customer: true } });
  assert.equal(registered.name, "Initial Registration");
  assert.equal(registered.customer?.firstName, "Initial");
  assert.equal(registered.customer?.lastName, "Registration");
  assert.equal(registered.customer?.email, registeredEmail);
  assert.equal(registered.customer?.companyName, "Synthetic Signup BV");
  assert.equal(registered.customer?.phone, "+31 20 1234567");
  assert.equal(registered.customer?.marketingAccepted, true);
  assert.equal(registered.customer?.approvedAt, null);
  assert.ok(await bcrypt.compare(password, registered.passwordHash!));
  console.log("PASS registration: names, company, phone, email, consent and password persisted; approval remains pending");
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (created) {
    await prisma.customer.deleteMany({ where: { userId: id } });
    await prisma.user.delete({ where: { id } });
  }
  if (collisionId) await prisma.customer.delete({ where: { id: collisionId } });
  await prisma.customer.deleteMany({ where: { email: registeredEmail } });
  await prisma.user.deleteMany({ where: { email: registeredEmail } });
  await prisma.$disconnect();
  console.log("Removed synthetic test records.");
});
