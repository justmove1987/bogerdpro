import { z } from "zod";

const shippingSchema = z.object({
  sameAsBilling: z.boolean(),
  contactName: z.string().trim().max(140, "El contacto es demasiado largo.").optional(),
  companyName: z.string().trim().max(160, "La empresa es demasiado larga.").optional(),
  phone: z.string().trim().max(40, "El teléfono es demasiado largo.").optional(),
  addressLine1: z.string().trim().max(180, "La dirección es demasiado larga.").optional(),
  addressLine2: z.string().trim().max(180, "La dirección adicional es demasiado larga.").optional(),
  postalCode: z.string().trim().max(20, "El código postal es demasiado largo.").optional(),
  city: z.string().trim().max(100, "La ciudad es demasiado larga.").optional(),
  province: z.string().trim().max(100, "La provincia es demasiado larga.").optional(),
  country: z.string().trim().max(80, "El país es demasiado largo.").optional(),
});

export function parseShippingForm(formData: FormData) {
  return shippingSchema.safeParse({
    sameAsBilling: formData.get("sameAsBilling") === "on",
    ...Object.fromEntries(["contactName", "companyName", "phone", "addressLine1", "addressLine2", "postalCode", "city", "province", "country"].map((field) => [field, formData.get(field) ?? undefined])),
  });
}
