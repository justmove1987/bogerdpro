import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth/options";
import { prepareCartOrder } from "@/lib/checkout/cart-order";
import { prisma } from "@/lib/db/prisma";
import { sendQuoteRequestEmails } from "@/lib/email/order-emails";
import { createOrderNumber } from "@/lib/orders/number";

const quoteRequestSchema = z.object({
  email: z.string().email().optional(),
  items: z.array(
    z.object({
      variantId: z.string().min(1),
      quantity: z.number().int().positive().max(99),
    }),
  ).min(1),
});

export async function POST(request: Request) {
  const parsed = quoteRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "El carrito no es válido." }, { status: 400 });
  const body = parsed.data;
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Necesitas iniciar sesión para solicitar una compra." }, { status: 401 });
  }

  if (!session.user.accountApproved) {
    return NextResponse.json({ error: "Tu cuenta está pendiente de validación." }, { status: 403 });
  }

  const prepared = await prepareCartOrder(body.items, session.user.id);

  if ("error" in prepared) {
    return NextResponse.json({ error: prepared.error }, { status: 400 });
  }

  const customerEmail = session.user.email ?? body.email;

  if (!customerEmail) {
    return NextResponse.json({ error: "Inicia sesión o indica un email para enviar la solicitud." }, { status: 401 });
  }

  const customer = await prisma.customer.findUnique({ where: { userId: session.user.id } });
  const order = await prisma.order.create({
    data: {
      orderNumber: createOrderNumber(),
      userId: session.user.id,
      email: customerEmail,
      customerId: customer?.id,
      customerPhone: customer?.phone,
      customerCompany: customer?.companyName,
      customerTaxId: customer?.taxId,
      billingAddress: customer?.billingAddress ?? undefined,
      shippingAddress: customer?.shippingAddress ?? customer?.billingAddress ?? undefined,
      customerName: session.user.name ?? null,
      status: "PENDING",
      paymentStatus: "PENDING",
      currency: prepared.currency,
      subtotalCents: prepared.subtotalCents,
      shippingCents: 0,
      taxCents: 0,
      totalCents: prepared.subtotalCents,
      items: {
        create: prepared.items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          name: item.name,
          sku: item.sku,
          quantity: item.quantity,
          unitCents: item.unitCents,
          originalUnitCents: item.originalUnitCents,
          discountPercent: item.discountPercent,
          totalCents: item.totalCents,
        })),
      },
    },
    include: { items: true },
  });

  let notificationSent = false;
  try {
    const notification = await sendQuoteRequestEmails(order);
    notificationSent = Boolean(notification?.id && notification.id !== "dry-run");
  } catch (error) {
    // The order already exists. Do not lose it or invite duplicate resubmissions if email fails.
    console.error("[order-notification]", order.orderNumber, error instanceof Error ? error.message : "Email failed");
  }
  return NextResponse.json({
    orderId: order.id, orderNumber: order.orderNumber, notificationSent,
    url: `/checkout/solicitud?order=${encodeURIComponent(order.orderNumber)}`,
  });
}
