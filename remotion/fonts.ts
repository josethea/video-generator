import { loadFont as inter } from "@remotion/google-fonts/Inter";
import { loadFont as montserrat } from "@remotion/google-fonts/Montserrat";
import { loadFont as poppins } from "@remotion/google-fonts/Poppins";
import { loadFont as anton } from "@remotion/google-fonts/Anton";
import { loadFont as bebas } from "@remotion/google-fonts/BebasNeue";
import { loadFont as oswald } from "@remotion/google-fonts/Oswald";
import { loadFont as robotoSlab } from "@remotion/google-fonts/RobotoSlab";
import type { FontName } from "../lib/types";

const opts = { subsets: ["latin", "latin-ext"] as ("latin" | "latin-ext")[] };
const bold = { ...opts, weights: ["700", "800"] as ("700" | "800")[] };
// Secondary lines of the rótulos use lighter Inter weights; elegante titles use regular Roboto Slab.
const interAll = { ...opts, weights: ["400", "500", "600", "700", "800"] as ("400" | "500" | "600" | "700" | "800")[] };
const slab = { ...opts, weights: ["400", "700", "800"] as ("400" | "700" | "800")[] };

const loaders: Record<FontName, () => { fontFamily: string }> = {
  Inter: () => inter("normal", interAll),
  Montserrat: () => montserrat("normal", bold),
  Poppins: () => poppins("normal", bold),
  Anton: () => anton("normal", { ...opts, weights: ["400"] as "400"[] }),
  "Bebas Neue": () => bebas("normal", { ...opts, weights: ["400"] as "400"[] }),
  Oswald: () => oswald("normal", { ...opts, weights: ["700"] as "700"[] }),
  "Roboto Slab": () => robotoSlab("normal", slab),
};

const loaded = new Map<FontName, string>();

/** Loads a Google font on demand (Remotion waits for it while rendering) and returns its CSS family. */
export function fontFamilyFor(name: FontName): string {
  let fam = loaded.get(name);
  if (!fam) {
    fam = (loaders[name] ?? loaders.Montserrat)().fontFamily;
    loaded.set(name, fam);
  }
  return fam;
}
