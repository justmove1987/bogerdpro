"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { updateFilterQuery } from "@/lib/catalog/filter-query";
import { CatalogFilters } from "@/components/catalog/catalog-filters";
import type { CatalogFiltersData } from "@/components/catalog/catalog-filters";
import { VisualSearch } from "@/components/catalog/visual-search";
import type { CatalogSearchParams } from "@/lib/catalog/queries";
import type { Dictionary } from "@/lib/i18n/dictionary";

type ProductBrowserFrameProps = {
  filters: CatalogFiltersData;
  selected: CatalogSearchParams;
  searchParams: Record<string, string | string[] | undefined>;
  actionPath: string;
  resultLabel: string;
  showPriceControls?: boolean;
  labels: {
    catalog: Dictionary["catalog"];
    search: Dictionary["search"];
  };
  children: ReactNode;
};

export function ProductBrowserFrame({ filters, selected, searchParams, actionPath, resultLabel, showPriceControls = true, labels, children }: ProductBrowserFrameProps) {
  const router = useRouter();
  const currentParams = useSearchParams();
  const queryFromUrl = currentParams.toString();
  const pendingQuery = useRef(queryFromUrl);
  const [isUpdating, startTransition] = useTransition();
  useEffect(() => { pendingQuery.current = queryFromUrl; }, [queryFromUrl]);
  function changeFilter(name: string, value: string, checked?: boolean) {
    const query = updateFilterQuery(pendingQuery.current, name, value, checked);
    pendingQuery.current = query;
    startTransition(() => router.replace(query ? `${actionPath}?${query}#products` : `${actionPath}#products`, { scroll: false }));
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[300px_1fr]">
      <CatalogFilters key={JSON.stringify(selected)} filters={filters} selected={selected} actionPath={actionPath} labels={labels.catalog} showPriceFilter={showPriceControls} onFilterChange={changeFilter} isPending={isUpdating} />
      <section id="products" className="scroll-mt-24">
        <VisualSearch defaultValue={selected.q} actionPath={actionPath} labels={labels.search} onFilterChange={changeFilter} isPending={isUpdating} />
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm text-[#62615d]">
          <p className="text-sm text-[#62615d]">{resultLabel}</p>
          <form action={actionPath} className="flex items-center gap-2">
            {Object.entries(searchParams).flatMap(([key, value]) => {
              if (key === "sort" || key === "page" || typeof value === "undefined") return [];
              if (!showPriceControls && (key === "minPrice" || key === "maxPrice")) return [];
              const values = Array.isArray(value) ? value : [value];
              return values.map((item) => <input key={`${key}-${item}`} type="hidden" name={key} value={item} />);
            })}
            <select disabled={isUpdating} className="premium-focus h-10 rounded-[var(--radius-sm)] border border-[#d8d1c5] bg-white px-3 text-sm" name="sort" defaultValue={selected.sort} aria-label={labels.catalog.sortLabel}>
              <option value="relevance">{labels.catalog.relevance}</option>
              {showPriceControls ? <option value="price-asc">{labels.catalog.priceAsc}</option> : null}
              {showPriceControls ? <option value="price-desc">{labels.catalog.priceDesc}</option> : null}
              <option value="newest">{labels.catalog.newest}</option>
            </select>
            <button disabled={isUpdating} className="premium-focus h-10 rounded-[var(--radius-sm)] bg-[#151515] px-3 text-sm font-semibold text-white transition hover:bg-black" type="submit">
              {labels.catalog.apply}
            </button>
          </form>
        </div>
        <div className="relative">
          {isUpdating ? (
            <div className="absolute inset-0 z-10 grid min-h-80 place-items-center rounded-[var(--radius-md)] bg-white/85 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-3 rounded-[var(--radius-md)] border border-[#e7e2d8] bg-white px-6 py-5 shadow-[var(--shadow-soft)]">
                <div className="relative h-10 w-10">
                  <div className="absolute inset-0 rounded-full border-4 border-[var(--accent-soft)]" />
                  <div className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-[var(--accent)]" />
                </div>
                <p className="text-sm font-semibold text-[#151515]">{labels.catalog.loadingProducts}</p>
              </div>
            </div>
          ) : null}
          {children}
        </div>
      </section>
    </div>
  );
}
