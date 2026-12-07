export interface CatalogImage {
  src: string;
  thumb?: string;
  name: string;
  provider?: string;
  variantId?: string;
  variantLabel?: string;
  isUserPhoto?: boolean;
  userPhotoId?: string;
  caption?: string;
  createdAt?: string;
}

export interface DollVariant {
  id: string;
  label: string;
  sourceDollId?: string;
  year?: number | null;
  provider?: string;
  notes?: string;
  cover?: string;
  images: CatalogImage[];
}

export interface CustomVariantInput {
  id: string;
  label: string;
  year?: number | null;
  provider?: string;
  notes?: string;
  images: { src: string; thumb?: string; name: string; provider?: string }[];
}

export interface CatalogOverrideRecord {
  dollId: string;
  title?: string | null;
  brand?: string | null;
  character?: string | null;
  line?: string | null;
  type?: string | null;
  year?: number | null;
  generation?: string | null;
  source?: string | null;
  badges?: string[] | null;
  hidden?: boolean;
  mergedIntoId?: string | null;
  mergeMode?: "images" | "variant" | null;
  variantLabel?: string | null;
  coverOverride?: string | null;
  extraImages: { src: string; thumb?: string; name: string; provider?: string }[];
  hiddenImageSrcs: string[];
  customVariants: CustomVariantInput[];
  adminNotes?: string;
  updatedAt?: string;
}

export interface DollItem {
  id: string;
  title: string;
  brand?: string;
  character: string;
  line: string;
  type: string;
  year?: number | null;
  generation?: string;
  source?: string;
  providers?: string[];
  variants?: DollVariant[];
  mergedChildIds?: string[];
  hasAdminOverride?: boolean;
  adminNotes?: string;
  badges: string[];
  tags: string[];
  url: string;
  folder: string;
  cover: string;
  hover: string;
  count: number;
  images: CatalogImage[];
  isCustomDoll?: boolean;
}

export interface CatalogData {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  mode?: "local" | "remote";
  storageKey?: string;
  generatedAt: string;
  brands?: string[];
  coreCharacters: string[];
  totalDolls: number;
  totalImages: number;
  items: DollItem[];
}

export interface UserPhotoRecord {
  id: string;
  dollId: string;
  name: string;
  caption: string;
  createdAt: string;
  dataUrl: string;
  thumbUrl: string;
  storagePath?: string;
  width: number;
  height: number;
}

export interface CustomDollRecord {
  id: string;
  title: string;
  brand?: string;
  character: string;
  line: string;
  type: string;
  createdAt: string;
}

export type GoalType =
  | "all"
  | "characters"
  | "lines"
  | "collector"
  | "collabs"
  | "custom";

export interface CollectionGoal {
  id: string;
  name: string;
  type: GoalType;
  brand?: string;
  characters: string[];
  lines: string[];
  dollIds: string[];
}

export interface UserCollectionState {
  owned: Record<string, boolean>;
  wish: Record<string, boolean>;
  fav: Record<string, boolean>;
  notes: Record<string, string>;
  goals: CollectionGoal[];
  activeGoalId: string;
  customCovers: Record<string, string>;
  customDolls: CustomDollRecord[];
}

export type ThemeAccent = "bratz" | "monster" | "neon";

export interface UserPreferences {
  displayName: string;
  favoriteBrand: string;
  themeAccent: ThemeAccent;
  defaultView: ViewMode;
  defaultSort: SortMode;
  cardSize: number;
  defaultBackdrop: BackdropMode;
}

export interface AuthUserSummary {
  id: string;
  email: string;
  isAdmin?: boolean;
}

export type StatusFilter =
  | "all"
  | "goal-all"
  | "goal-missing"
  | "goal-owned"
  | "owned"
  | "wish"
  | "fav"
  | "with-photos"
  | "missing"
  | "collector";

export type SortMode =
  | "title-asc"
  | "title-desc"
  | "year-desc"
  | "year-asc"
  | "photos-desc"
  | "character"
  | "line";

export type ViewMode = "grid" | "character" | "line" | "year";

export type BackdropMode = "white" | "dark" | "check";

export interface FiltersState {
  query: string;
  brand: string;
  provider: string;
  generation: string;
  year: string;
  character: string;
  line: string;
  status: StatusFilter;
  sort: SortMode;
  view: ViewMode;
}
