/** Automatic image/video providers (pure module: usable from client components). */
export type StockProvider = "pexels" | "pixabay" | "openverse" | "wikimedia" | "brave";
export const STOCK_PROVIDERS: StockProvider[] = ["pexels", "pixabay", "openverse", "wikimedia", "brave"];
export const PROVIDER_NAMES: Record<StockProvider, string> = {
  pexels: "Pexels",
  pixabay: "Pixabay",
  openverse: "Openverse",
  wikimedia: "Wikimedia Commons",
  brave: "Brave",
};
