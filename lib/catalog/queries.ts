import { productFamilies, productFamily, productFamilyLabel } from "@/lib/catalog/product-families";
import { categoryCatalogGroup, categoryDescendants } from "@/lib/catalog/category-tree";
import { customerPriceCents, doubledPriceBrandSlugs, withCustomerPrices } from "@/lib/pricing/brand-prices";
import { prisma } from "@/lib/db/prisma";
import { unstable_cache } from "next/cache";
import { defaultLocale, type Locale } from "@/config/i18n";
import { catalogGroupKeys } from "@/lib/catalog/catalog-groups";
import { colorGroupKeys, materialGroupKeys, normalizeMaterialGroup, sizeGroupKeys } from "@/lib/catalog/filter-groups";
import { formatDisplayTitle } from "@/lib/catalog/format";
import type { Prisma } from "@/generated/prisma/client";

export const PRODUCTS_PER_PAGE = 12;
const CATALOG_CACHE_SECONDS = 300;
const pendingImagePath = "/images/products/product-image-pending.svg";
const visibleProductImageWhere = {
  images: {
    some: {
      url: { not: pendingImagePath },
    },
  },
} as const;

export type CatalogSearchParams = {
  q?: string;
  catalog?: string[];
  category?: string[];
  categoryProductIds?: string[];
  brand?: string[];
  color?: string[];
  size?: string[];
  gender?: string[];
  material?: string[];
  attribute?: string[];
  minPrice?: number;
  maxPrice?: number;
  page: number;
  sort: "relevance" | "price-asc" | "price-desc" | "newest";
};

type SearchParamsInput = Record<string, string | string[] | undefined>;
type CatalogFacetKey = "catalog" | "category" | "brand" | "color" | "size" | "gender" | "material" | "attribute" | "price";

const materialGroupTerms: Record<(typeof materialGroupKeys)[number], string[]> = {
  cotton: ["algodón", "algodon", "cotton"],
  polyester: ["poliéster", "poliester", "polyester", "reciclado", "recycled"],
  polyamide: ["poliamida", "polyamide", "nylon"],
  stretch: ["elastano", "elastane", "spandex", "stretch"],
  softshell: ["softshell"],
  fleece: ["polar", "fleece"],
  leather: ["piel", "cuero", "leather", "serraje", "nobuck", "nubuck"],
  "technical-coating": ["poliuretano", "polyurethane", "pvc", "nitrilo", "nitrile", "látex", "latex", "neopreno", "neoprene", "vinilo", "vinyl", "acrílica", "acrilica", "acrylic"],
  rubber: ["caucho", "rubber", "goma", "eva", "tpr"],
  metal: ["metal", "acero", "steel", "aluminio", "aluminium", "zamak"],
  wood: ["madera", "wood"],
  "paper-cardboard": ["papel", "paper", "cartón", "carton", "cardboard"],
};

function arrayParam(value: string | string[] | undefined) {
  if (!value) return [];
  const values = Array.isArray(value) ? value : [value];
  return values.map((item) => item.trim()).filter(Boolean);
}

function numberParam(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseCatalogSearchParams(params: SearchParamsInput): CatalogSearchParams {
  const page = Math.max(1, Math.floor(numberParam(params.page) ?? 1));
  const sort = Array.isArray(params.sort) ? params.sort[0] : params.sort;

  return {
    q: (Array.isArray(params.q) ? params.q[0] : params.q)?.trim() || undefined,
    catalog: arrayParam(params.catalog),
    category: arrayParam(params.category),
    brand: arrayParam(params.brand),
    color: arrayParam(params.color),
    size: arrayParam(params.size),
    gender: arrayParam(params.gender),
    material: arrayParam(params.material),
    attribute: arrayParam(params.attribute),
    minPrice: numberParam(params.minPrice),
    maxPrice: numberParam(params.maxPrice),
    page,
    sort: sort === "price-asc" || sort === "price-desc" || sort === "newest" ? sort : "relevance",
  };
}

function localizedText<T extends { translations?: { name?: string; description?: string | null; value?: string }[] }>(item: T, field: "name" | "description" | "value") {
  return item.translations?.[0]?.[field] ?? item[field as keyof T];
}

function localizeCategory<T extends { name: string; description?: string | null; translations?: { name: string; description?: string | null }[] } | null>(category: T) {
  if (!category) return category;
  return {
    ...category,
    name: formatDisplayTitle(localizedText(category, "name") as string) as string,
    description: localizedText(category, "description") as string | null | undefined,
  };
}

function localizeBrand<T extends { name: string; translations?: { name: string }[] } | null>(brand: T) {
  if (!brand) return brand;
  return {
    ...brand,
    name: formatDisplayTitle(localizedText(brand, "name") as string) as string,
  };
}

function localizeProduct<T extends { name: string; description: string | null; translations?: { name: string; description?: string | null; metaTitle?: string | null; metaDescription?: string | null }[]; category?: any; brand?: any; minPriceCents?: number | null; maxPriceCents?: number | null; variants?: { priceCents: number }[] }>(product: T) {
  const translation = product.translations?.[0];

  return {
    ...withCustomerPrices(product),
    name: formatDisplayTitle(translation?.name ?? product.name) as string,
    description: translation?.description ?? product.description,
    metaTitle: translation?.metaTitle ?? ("metaTitle" in product ? product.metaTitle : undefined),
    metaDescription: translation?.metaDescription ?? ("metaDescription" in product ? product.metaDescription : undefined),
    category: localizeCategory(product.category),
    brand: localizeBrand(product.brand),
  };
}

function buildMaterialGroupWhere(groups?: string[]): Prisma.ProductWhereInput {
  const terms = groups?.flatMap((group) => materialGroupTerms[group as keyof typeof materialGroupTerms] ?? []) ?? [];
  if (!terms.length) return {};

  return {
    OR: terms.map((term) => ({
      material: { contains: term, mode: "insensitive" as const },
    })),
  };
}

function buildCatalogGroupWhere(groups?: string[]): Prisma.ProductWhereInput {
  const validGroups = groups?.filter((group) => catalogGroupKeys.includes(group as (typeof catalogGroupKeys)[number])) ?? [];
  if (!validGroups.length) return {};

  return {
    catalogGroups: {
      some: {
        group: { in: validGroups },
      },
    },
  };
}

function buildSearchWhere(query: string | undefined, locale: Locale): Prisma.ProductWhereInput {
  if (!query) return {};

  return {
    OR: [
      { name: { contains: query, mode: "insensitive" as const } },
      { sku: { contains: query, mode: "insensitive" as const } },
      { description: { contains: query, mode: "insensitive" as const } },
      ...(locale === defaultLocale
        ? []
        : [
            {
              translations: {
                some: {
                  locale,
                  OR: [
                    { name: { contains: query, mode: "insensitive" as const } },
                    { description: { contains: query, mode: "insensitive" as const } },
                  ],
                },
              },
            },
          ]),
      {
        variants: {
          some: {
            sku: { contains: query, mode: "insensitive" as const },
          },
        },
      },
    ],
  };
}

function buildProductWhere(filters: CatalogSearchParams, locale: Locale = defaultLocale): Prisma.ProductWhereInput {
  if (typeof filters.minPrice === "number" || typeof filters.maxPrice === "number") {
    const withoutPrice = { ...filters, minPrice: undefined, maxPrice: undefined };
    return {
      AND: [
        buildProductWhere(withoutPrice, locale),
        { OR: [1, 2].map((multiplier) => ({
          ...(multiplier === 2
            ? { brand: { slug: { in: doubledPriceBrandSlugs } } }
            : { OR: [{ brandId: null }, { brand: { slug: { notIn: doubledPriceBrandSlugs } } }] }),
          variants: { some: {
            isActive: true,
            ...(filters.color?.length ? { colorGroup: { in: filters.color } } : {}),
            ...(filters.size?.length ? { sizeGroup: { in: filters.size } } : {}),
            priceCents: {
              ...(typeof filters.minPrice === "number" ? { gte: Math.ceil(filters.minPrice * 100 / multiplier) } : {}),
              ...(typeof filters.maxPrice === "number" ? { lte: Math.floor(filters.maxPrice * 100 / multiplier) } : {}),
            },
          } },
        })) },
      ],
    };
  }
  const variantFilters = {
    isActive: true,
    ...(filters.color?.length ? { colorGroup: { in: filters.color } } : {}),
    ...(filters.size?.length ? { sizeGroup: { in: filters.size } } : {}),

  };

  const andFilters = [
    buildCatalogGroupWhere(filters.catalog),
    buildMaterialGroupWhere(filters.material),
    buildSearchWhere(filters.q, locale),
  ].filter((filter) => Object.keys(filter).length > 0);

  return {
    isActive: true,
    status: "ACTIVE" as const,
    ...visibleProductImageWhere,
    ...(andFilters.length ? { AND: andFilters } : {}),
    ...(filters.categoryProductIds ? { id: { in: filters.categoryProductIds } } : {}),
    ...(filters.category?.length ? { category: { slug: { in: filters.category } } } : {}),
    ...(filters.brand?.length ? { brand: { slug: { in: filters.brand } } } : {}),
    ...(filters.gender?.length ? { gender: { in: filters.gender } } : {}),
    ...(filters.attribute?.length
      ? {
          attributeValues: {
            some: {
              attributeValue: {
                slug: { in: filters.attribute },
              },
            },
          },
        }
      : {}),
    ...(Object.keys(variantFilters).length > 1 ? { variants: { some: variantFilters } } : {}),
  };
}

function buildFacetWhere(filters: CatalogSearchParams, omittedFilter: CatalogFacetKey, locale: Locale = defaultLocale) {
  return buildProductWhere(
    {
      ...filters,
      catalog: omittedFilter === "catalog" ? [] : filters.catalog,
      category: omittedFilter === "category" ? [] : filters.category,
      categoryProductIds: omittedFilter === "category" ? undefined : filters.categoryProductIds,
      brand: omittedFilter === "brand" ? [] : filters.brand,
      color: omittedFilter === "color" ? [] : filters.color,
      size: omittedFilter === "size" ? [] : filters.size,
      gender: omittedFilter === "gender" ? [] : filters.gender,
      material: omittedFilter === "material" ? [] : filters.material,
      attribute: omittedFilter === "attribute" ? [] : filters.attribute,
      minPrice: omittedFilter === "price" ? undefined : filters.minPrice,
      maxPrice: omittedFilter === "price" ? undefined : filters.maxPrice,
      page: 1,
      sort: "relevance",
    },
    locale,
  );
}

function productOrderBy(sort: CatalogSearchParams["sort"]) {
  if (sort === "newest") return [{ createdAt: "desc" as const }];
  if (sort === "price-asc") return [{ minPriceCents: "asc" as const }, { name: "asc" as const }];
  if (sort === "price-desc") return [{ minPriceCents: "desc" as const }, { name: "asc" as const }];
  return [{ isFeatured: "desc" as const }, { createdAt: "desc" as const }];
}

const getProductFamilyIndex = unstable_cache(async () => {
  const products = await prisma.product.findMany({ select: {
    id: true, categoryId: true, name: true, description: true, specifications: true, category: { select: { name: true } },
  } });
  const categories = await prisma.category.findMany();
  return products.map((product) => ({ id: product.id, categoryId: product.categoryId, family: productFamily({ ...product, manualCategory: Boolean(categoryCatalogGroup(categories, product.categoryId)) }) }));
}, ["product-family-index-v1"], { revalidate: CATALOG_CACHE_SECONDS, tags: ["catalog"] });

async function expandCategoryFilters(filters: CatalogSearchParams): Promise<CatalogSearchParams> {
  if (!filters.category?.length) return filters;
  const [categories, products] = await Promise.all([prisma.category.findMany(), getProductFamilyIndex()]);
  const ids = new Set(categories.filter((category) => filters.category?.includes(category.slug)).flatMap((category) => [...categoryDescendants(categories, category.id)]));
  return { ...filters, category: undefined, categoryProductIds: products.filter((product) =>
    (product.categoryId && ids.has(product.categoryId)) || filters.category?.includes(product.family)
  ).map((product) => product.id) };
}

async function getCatalogProductsUncached(filters: CatalogSearchParams, locale: Locale = defaultLocale) {
  const where = buildProductWhere(await expandCategoryFilters(filters), locale);
  const skip = (filters.page - 1) * PRODUCTS_PER_PAGE;

  const priceSortedIds = filters.sort === "price-asc" || filters.sort === "price-desc"
    ? (await prisma.product.findMany({ where, select: { id: true, name: true, minPriceCents: true, brand: { select: { slug: true } } } }))
      .sort((a, b) => {
        const aPrice = typeof a.minPriceCents === "number" ? customerPriceCents(a.minPriceCents, a.brand) : Infinity;
        const bPrice = typeof b.minPriceCents === "number" ? customerPriceCents(b.minPriceCents, b.brand) : Infinity;
        return (filters.sort === "price-desc" ? bPrice - aPrice : aPrice - bPrice) || a.name.localeCompare(b.name);
      }).slice(skip, skip + PRODUCTS_PER_PAGE).map((product) => product.id)
    : null;
  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where: priceSortedIds ? { AND: [where, { id: { in: priceSortedIds } }] } : where,
      orderBy: productOrderBy(filters.sort),
      skip: priceSortedIds ? 0 : skip,
      take: PRODUCTS_PER_PAGE,
      select: {
        id: true,
        name: true,
        slug: true,
        sku: true,
        description: true,
        isFeatured: true,
        minPriceCents: true,
        maxPriceCents: true,
        translations: { where: { locale }, take: 1, select: { name: true, description: true, metaTitle: true, metaDescription: true } },
        category: { select: { id: true, name: true, slug: true, translations: { where: { locale }, take: 1, select: { name: true, description: true } } } },
        brand: { select: { id: true, name: true, slug: true, translations: { where: { locale }, take: 1, select: { name: true } } } },
        images: {
          orderBy: { position: "asc" },
          take: 1,
          select: { url: true, alt: true },
        },
        variants: {
          where: {
            isActive: true,
            ...(filters.color?.length ? { colorGroup: { in: filters.color } } : {}),
            ...(filters.size?.length ? { sizeGroup: { in: filters.size } } : {}),
          },
          orderBy: { priceCents: filters.sort === "price-desc" ? "desc" : "asc" },
          take: 6,
          select: {
            sku: true,
            color: true,
            size: true,
            priceCents: true,
            currency: true,
            stock: true,
          },
        },
      },
    }),
  ]);

  return {
    products: (priceSortedIds ? products.sort((a, b) => priceSortedIds.indexOf(a.id) - priceSortedIds.indexOf(b.id)) : products).map(localizeProduct),
    total,
    page: filters.page,
    pageCount: Math.max(1, Math.ceil(total / PRODUCTS_PER_PAGE)),
    perPage: PRODUCTS_PER_PAGE,
  };
}

const getCatalogProductsCached = unstable_cache(getCatalogProductsUncached, ["catalog-products-v7-product-families"], {
  revalidate: CATALOG_CACHE_SECONDS,
  tags: ["catalog"],
});

export async function getCatalogProducts(filters: CatalogSearchParams, locale: Locale = defaultLocale) {
  return getCatalogProductsCached(filters, locale);
}

export async function getCatalogFilters(locale: Locale = defaultLocale) {
  return getCatalogFiltersForSearch({
    page: 1,
    sort: "relevance",
  }, locale);
}

async function getCatalogFiltersForSearchUncached(filters: CatalogSearchParams, locale: Locale = defaultLocale) {
  filters = await expandCategoryFilters(filters);
  const categoryFacetWhere = buildFacetWhere(filters, "category", locale);
  const brandFacetWhere = buildFacetWhere(filters, "brand", locale);
  const colorFacetWhere = buildFacetWhere(filters, "color", locale);
  const sizeFacetWhere = buildFacetWhere(filters, "size", locale);
  const genderFacetWhere = buildFacetWhere(filters, "gender", locale);
  const materialFacetWhere = buildFacetWhere(filters, "material", locale);
  const attributeFacetWhere = buildFacetWhere(filters, "attribute", locale);

  const [
    familyProducts,
    brands,
    colors,
    sizes,
    genders,
    materialProducts,
    attributes,
    catalogGroupCounts,
  ] = await Promise.all([
    prisma.product.findMany({ where: categoryFacetWhere, select: { id: true } }),
    prisma.brand.findMany({
      orderBy: { name: "asc" },
      select: {
        name: true,
        slug: true,
        translations: { where: { locale }, take: 1, select: { name: true } },
        _count: { select: { products: { where: brandFacetWhere } } },
      },
    }),
    prisma.productVariant.findMany({
      where: { isActive: true, product: colorFacetWhere, colorGroup: { not: null } },
      distinct: ["colorGroup"],
      orderBy: { colorGroup: "asc" },
      select: { colorGroup: true },
    }),
    prisma.productVariant.findMany({
      where: { isActive: true, product: sizeFacetWhere, sizeGroup: { not: null } },
      distinct: ["sizeGroup"],
      orderBy: { sizeGroup: "asc" },
      select: { sizeGroup: true },
    }),
    prisma.product.findMany({
      where: { ...genderFacetWhere, gender: { not: null } },
      distinct: ["gender"],
      orderBy: { gender: "asc" },
      select: { gender: true },
    }),
    prisma.product.groupBy({
      by: ["material"],
      where: { ...materialFacetWhere, material: { not: null } },
      _count: { _all: true },
    }),
    prisma.attribute.findMany({
      orderBy: { name: "asc" },
      select: {
        name: true,
        slug: true,
        values: {
          where: {
            products: {
              some: {
                product: attributeFacetWhere,
              },
            },
          },
          orderBy: { value: "asc" },
          select: { value: true, slug: true },
        },
      },
    }),
    prisma.productCatalogGroup.groupBy({
      by: ["group"],
      where: {
        product: buildFacetWhere(filters, "catalog", locale),
      },
      _count: { _all: true },
    }),
  ]);

  const familyIndex = await getProductFamilyIndex();
  const visibleIds = new Set(familyProducts.map((product) => product.id));
  const familyCounts = new Map<string, number>();
  for (const product of familyIndex) { if (visibleIds.has(product.id)) familyCounts.set(product.family, (familyCounts.get(product.family) ?? 0) + 1); }
  return {
    catalogGroups: catalogGroupKeys
      .map((key) => ({
        slug: key,
        count: catalogGroupCounts.find((item) => item.group === key)?._count._all ?? 0,
      }))
      .filter((group) => group.count > 0),
    categories: productFamilies.map((family) => ({
      id: family.slug, slug: family.slug, name: productFamilyLabel(family.slug, locale), parentId: null,
      _count: { products: familyCounts.get(family.slug) ?? 0 },
    })).filter((family) => family._count.products > 0),
    brands: brands.filter((brand) => brand._count.products > 0).map(localizeBrand),
    colors: colorGroupKeys.filter((key) => colors.some((item) => item.colorGroup === key)),
    sizes: sizeGroupKeys.filter((key) => sizes.some((item) => item.sizeGroup === key)),
    genders: genders.flatMap((item) => (item.gender ? [item.gender] : [])),
    materials: materialGroupKeys
      .map((key) => ({
        slug: key,
        count: materialProducts.reduce((total, item) => (normalizeMaterialGroup(item.material) === key ? total + item._count._all : total), 0),
      }))
      .filter((item) => item.count > 0),
    attributes: attributes.filter((attribute) => attribute.values.length > 0),
  };
}

const getCatalogFiltersForSearchCached = unstable_cache(getCatalogFiltersForSearchUncached, ["catalog-filters-v5-product-families"], {
  revalidate: CATALOG_CACHE_SECONDS,
  tags: ["catalog"],
});

export async function getCatalogFiltersForSearch(filters: CatalogSearchParams, locale: Locale = defaultLocale) {
  return getCatalogFiltersForSearchCached(filters, locale);
}

export async function getFeaturedProducts(take = 3, locale: Locale = defaultLocale) {
  const products = await prisma.product.findMany({
    where: { isActive: true, status: "ACTIVE", isFeatured: true, ...visibleProductImageWhere },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      name: true,
      slug: true,
      sku: true,
      description: true,
      isFeatured: true,
      minPriceCents: true,
      maxPriceCents: true,
      translations: { where: { locale }, take: 1, select: { name: true, description: true, metaTitle: true, metaDescription: true } },
      category: { select: { id: true, name: true, slug: true, translations: { where: { locale }, take: 1, select: { name: true, description: true } } } },
      brand: { select: { id: true, name: true, slug: true, translations: { where: { locale }, take: 1, select: { name: true } } } },
      images: { orderBy: { position: "asc" }, take: 1, select: { url: true, alt: true } },
      variants: {
        where: { isActive: true },
        orderBy: { priceCents: "asc" },
        take: 3,
        select: { sku: true, color: true, size: true, priceCents: true, currency: true, stock: true },
      },
    },
  });

  return products.map(localizeProduct);
}

export async function getProductBySlug(slug: string, locale: Locale = defaultLocale) {
  const product = await prisma.product.findFirst({
    where: { slug, isActive: true, status: "ACTIVE", ...visibleProductImageWhere },
    include: {
      translations: { where: { locale }, take: 1 },
      category: { include: { translations: { where: { locale }, take: 1 } } },
      brand: { include: { translations: { where: { locale }, take: 1 } } },
      images: { orderBy: { position: "asc" } },
      documents: { orderBy: { position: "asc" } },
      variants: { where: { isActive: true }, orderBy: [{ priceCents: "asc" }, { size: "asc" }] },
      attributeValues: {
        include: {
          attributeValue: {
            include: {
              translations: { where: { locale }, take: 1 },
              attribute: { include: { translations: { where: { locale }, take: 1 } } },
            },
          },
        },
      },
    },
  });

  if (!product) return null;

  const categoryTree = product.category ? await prisma.category.findMany({ include: { translations: { where: { locale }, take: 1 } } }) : [];
  const categoryAncestors = [];
  let parentId = product.category?.parentId;
  const seen = new Set<string>();
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = categoryTree.find((category) => category.id === parentId);
    if (!parent) break;
    categoryAncestors.unshift(localizeCategory(parent));
    parentId = parent.parentId;
  }
  return {
    ...localizeProduct(product),
    categoryAncestors,
    attributeValues: product.attributeValues.map((item) => ({
      ...item,
      attributeValue: {
        ...item.attributeValue,
        value: localizedText(item.attributeValue, "value") as string,
        attribute: {
          ...item.attributeValue.attribute,
          name: localizedText(item.attributeValue.attribute, "name") as string,
        },
      },
    })),
  };
}

export async function getRelatedProducts(product: { id: string; categoryId: string | null; brandId: string | null }, take = 3, locale: Locale = defaultLocale) {
  const relatedConditions = [
    ...(product.categoryId ? [{ categoryId: product.categoryId }] : []),
    ...(product.brandId ? [{ brandId: product.brandId }] : []),
  ];

  if (!relatedConditions.length) {
    return [];
  }

  const products = await prisma.product.findMany({
    where: {
      id: { not: product.id },
      isActive: true,
      status: "ACTIVE",
      ...visibleProductImageWhere,
      OR: relatedConditions,
    },
    orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
    take,
    select: {
      id: true,
      name: true,
      slug: true,
      sku: true,
      description: true,
      isFeatured: true,
      minPriceCents: true,
      maxPriceCents: true,
      translations: { where: { locale }, take: 1, select: { name: true, description: true, metaTitle: true, metaDescription: true } },
      category: { select: { id: true, name: true, slug: true, translations: { where: { locale }, take: 1, select: { name: true, description: true } } } },
      brand: { select: { id: true, name: true, slug: true, translations: { where: { locale }, take: 1, select: { name: true } } } },
      images: { orderBy: { position: "asc" }, take: 1, select: { url: true, alt: true } },
      variants: {
        where: { isActive: true },
        orderBy: { priceCents: "asc" },
        take: 3,
        select: { sku: true, color: true, size: true, priceCents: true, currency: true, stock: true },
      },
    },
  });

  return products.map(localizeProduct);
}
