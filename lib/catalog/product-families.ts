import type { Locale } from "@/config/i18n";

// Public shopping families. Supplier categories remain editable in the admin.
export const productFamilies = [
  { slug: "family-tshirts-polos", labels: ["Camisetas y polos", "Samarretes i polos", "T-shirts and polos", "T-shirts en polo’s"], terms: ["camiseta", "polo", "pique", "t shirt", "t shirts", "tee", "tees", "top", "jerseys and tees", "petos deportivos"] },
  { slug: "family-shirts-blouses", labels: ["Camisas y blusas", "Camises i bruses", "Shirts and blouses", "Overhemden en blouses"], terms: ["camisa", "blusa", "shirt", "overshirt", "blouse", "guayabera"] },
  { slug: "family-knit-sweatshirts", labels: ["Sudaderas, jerséis y polares", "Dessuadores, jerseis i polars", "Sweatshirts, knitwear and fleece", "Sweaters, truien en fleece"], terms: ["sudadera", "jersey", "jerseys", "polar", "forros", "punto", "sweat", "sweater", "sweatshirt", "hoodie", "hoodies", "knitwear", "cardigan", "rebeca", "fleece", "midlayer"] },
  { slug: "family-jackets-vests", labels: ["Chaquetas, abrigos y chalecos", "Jaquetes, abrics i armilles", "Jackets, coats and vests", "Jassen en vesten"], terms: ["chaqueta", "cazadora", "abrigo", "chaleco", "parka", "chubasquero", "cortavientos", "impermeable", "jacket", "coat", "vest", "blazer", "softshell", "soft shell", "workshell", "piloto", "trajes de lluvia"] },
  { slug: "family-pants-shorts", labels: ["Pantalones, bermudas y leggings", "Pantalons, bermudes i leggings", "Trousers, shorts and leggings", "Broeken, shorts en leggings"], terms: ["pantalon", "pantalones", "bermuda", "legging", "pant", "pants", "trouser", "short", "tights", "jeans", "denim"] },
  { slug: "family-tunics-scrubs", labels: ["Casacas, batas y conjuntos", "Casaques, bates i conjunts", "Tunics, lab coats and sets", "Tunieken, zorgjassen en sets"], terms: ["casaca", "bata", "casulla", "camisola", "pijama", "conjunto", "chandal", "scrub", "tunic", "lab coat", "training set", "tracksuit", "babi"] },
  { slug: "family-coveralls", labels: ["Monos, buzos y petos", "Granotes i petos", "Coveralls and bib trousers", "Overalls en tuinbroeken"], terms: ["mono", "buzo", "peto", "coverall", "overall", "dungaree"] },
  { slug: "family-aprons", labels: ["Delantales", "Davantals", "Aprons", "Schorten"], terms: ["delantal", "mandil", "apron"] },
  { slug: "family-skirts-dresses", labels: ["Faldas y vestidos", "Faldilles i vestits", "Skirts and dresses", "Rokken en jurken"], terms: ["falda", "vestido", "pichi", "skirt", "dress", "pinafore"] },
  { slug: "family-footwear", labels: ["Calzado", "Calçat", "Footwear", "Schoenen"], terms: ["calzado", "zapato", "zapatilla", "zueco", "bota", "shoe", "boot", "footwear", "clog", "road running", "trail running", "road to trail"] },
  { slug: "family-gloves", labels: ["Guantes", "Guants", "Gloves", "Handschoenen"], terms: ["guante", "glove", "proteccion contra el corte", "proteccion mecanica", "proteccion termica", "proteccion quimica"] },
  { slug: "family-ppe", labels: ["Equipos de protección", "Equips de protecció", "Protective equipment", "Beschermingsmiddelen"], terms: ["proteccion", "casco", "gafa", "mascarilla", "arnes", "anticaidas", "salvamento", "sujecion", "anclaje", "suspension", "sistemas de conexion", "helmet", "respirator", "safety glasses", "kneepad", "rodillera", "desechable"] },
  { slug: "family-headwear", labels: ["Gorras, gorros y pañuelos", "Gorres, gorros i mocadors", "Caps, hats and scarves", "Petten, mutsen en sjaals"], terms: ["gorra", "gorro", "boina", "bandana", "panoleta", "panuelo", "fulard", "fular", "bufanda", "pasamontanas", "bragas para el cuello", "cap", "hat", "headwear", "scarf"] },
  { slug: "family-bags-accessories", labels: ["Bolsas y complementos", "Bosses i complements", "Bags and accessories", "Tassen en accessoires"], terms: ["bolsa", "mochila", "complemento", "cinturon", "corbata", "calcetin", "calceta", "ropa interior", "bodies", "body", "banador", "toalla", "mantel", "faja", "gel", "bag", "accessories", "accessory", "belt", "tie", "sock", "underwear", "bra", "bottle", "warmers", "coolers"] },
  { slug: "family-other", labels: ["Otros artículos", "Altres articles", "Other items", "Overige artikelen"], terms: [] },
] as const;

export type ProductFamily = (typeof productFamilies)[number]["slug"];
function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function match(value: string): ProductFamily | undefined {
  const text = normalize(value);
  // Specific garment types precede broad overlapping words such as jacket, shirt and peto.
  const order = ["family-aprons", "family-tunics-scrubs", "family-footwear", "family-gloves", "family-headwear", "family-knit-sweatshirts", "family-tshirts-polos", "family-shirts-blouses", "family-jackets-vests", "family-pants-shorts", "family-coveralls", "family-skirts-dresses", "family-ppe", "family-bags-accessories"];
  return order.map((slug) => productFamilies.find((family) => family.slug === slug)!).find((family) => family.terms.some((term) => new RegExp(`(?:^| )${normalize(term)}(?:s|es)?(?: |$)`).test(text)))?.slug;
}

export function productFamily(product: { name: string; description?: string | null; specifications?: unknown; category?: { name: string } | null; manualCategory?: boolean }): ProductFamily {
  if (product.manualCategory && product.category) {
    const family = match(product.category.name);
    if (family) return family;
  }
  if (Array.isArray(product.specifications)) {
    for (const item of product.specifications) {
      if (item && typeof item.label === "string" && typeof item.value === "string" && ["familia", "family", "articulo"].includes(normalize(item.label))) {
        const family = match(item.value);
        if (family) return family;
      }
    }
  }
  // Supplier categories containing several product types need the individual garment's name.
  const mixed = product.category?.name.includes(",");
  const values = mixed ? [product.name, product.category?.name] : [product.category?.name, product.name];
  for (const value of values) { const family = value && match(value); if (family) return family; }
  return match(product.description?.slice(0, 220) ?? "") ?? "family-other";
}

export function productFamilyLabel(slug: ProductFamily, locale: Locale) {
  return productFamilies.find((family) => family.slug === slug)!.labels[{ es: 0, ca: 1, en: 2, nl: 3 }[locale]];
}
