type SendEmailInput = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
};

type ResendResponse = {
  id?: string;
  message?: string;
};

function recipients(value: string | string[]) {
  return Array.isArray(value) ? value : [value];
}

export async function sendTransactionalEmail(input: SendEmailInput, options: { requireDelivery?: boolean } = {}) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "BogerdPro <info@bogerdpro.com>";

  if (!apiKey) {
    if (options.requireDelivery) throw new Error("RESEND_API_KEY no está configurada; no se ha enviado el aviso del pedido.");
    console.log("[email:dry-run]", {
      to: recipients(input.to),
      subject: input.subject,
    });
    return { id: "dry-run" };
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: recipients(input.to),
      subject: input.subject,
      html: input.html,
      text: input.text,
      reply_to: input.replyTo,
    }),
  });
  const payload = (await response.json()) as ResendResponse;

  if (!response.ok) {
    throw new Error(payload.message ?? "No se ha podido enviar el email transaccional.");
  }

  if (options.requireDelivery && !payload.id) throw new Error("El proveedor no ha confirmado el envío del aviso del pedido.");

  return payload;
}
