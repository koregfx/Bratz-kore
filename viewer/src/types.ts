export interface CatalogImage {
  src: string;
  thumb?: string;
  name: string;
  isUserPhoto?: boolean;
  userPhotoId?: string;
  caption?: string;
  createdAt?: string;
}

export interface DollItem {
  id: string;
  title: string;
  brand?: string;
  character: string;
  line: string;
  type: string;
  year?: number | null;
  releaseDate?: string | null;
  generation?: string;
  source?: string;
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
  generation: string;
  year: string;
  character: string;
  line: string;
  status: StatusFilter;
  sort: SortMode;
  view: ViewMode;
}
