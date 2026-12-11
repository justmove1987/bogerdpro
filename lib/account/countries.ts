export const countryOptions = ["España", "Países Bajos", "Francia", "Portugal", "Andorra", "Bélgica", "Alemania", "Italia"] as const;

export function normalizeCountry(country?: string | null) {
  const value = (country ?? "").trim();
  const normalized = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!normalized || ["es", "espana", "spain", "spanje"].includes(normalized)) return "España";
  if (["nl", "holanda", "netherlands", "the netherlands", "nederland", "paises bajos", "paisos baixos"].includes(normalized)) return "Países Bajos";
  return countryOptions.find((item) => item.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() === normalized) ?? value;
}
