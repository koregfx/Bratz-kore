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

export type MergeMode =
  | "images"
  | "variant"
  | "variant-grouped"
  | "variant-separate";

export type VariantDisplayMode = "grouped" | "separated";

export type VariantDisplayBehavior = "auto" | "grouped" | "separated";

export interface CollectionDefinition {
  id: string;
  name: string;
  shortLabel?: string;
  accentColor?: string;
  description?: string;
  coreCharacters?: string[];
  generationOrder?: string[];
  collectorTerms?: string[];
  collabTerms?: string[];
  source?: string;
  updatedAt?: string;
  isBuiltIn?: boolean;
}

export interface CollectionPack {
  schemaVersion: 1;
  collection: CollectionDefinition;
  items: DollItem[];
}

export interface StoredCollectionPack {
  id: string;
  pack: CollectionPack;
  enabled: boolean;
  importedAt: string;
  updatedAt: string;
}

export interface SiblingVariantLink {
  id: string;
  label: string;
  cover?: string;
  year?: number | null;
  isCurrent?: boolean;
  isParent?: boolean;
}

export interface CustomVariantInput {
  id: string;
  label: string;
  year?: number | null;
  provider?: string;
  notes?: string;
  displayBehavior?: VariantDisplayBehavior;
  images: { src: string; thumb?: string; name: string; provider?: string }[];
}

export interface CatalogOverrideRecord {
  releaseDate?: string | null;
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
  mergeMode?: MergeMode | null;
  variantLabel?: string | null;
  coverOverride?: string | null;
  extraImages: { src: string; thumb?: string; name: string; provider?: string }[];
  hiddenImageSrcs: string[];
  customVariants: CustomVariantInput[];
  adminNotes?: string;
  updatedAt?: string;
}

export interface DollItem {
  releaseDate?: string | null;
  id: string;
  title: string;
  brand?: string;
  collectionId?: string;
  character: string;
  line: string;
  type: string;
  year?: number | null;
  generation?: string;
  source?: string;
  providers?: string[];
  variants?: DollVariant[];
  mergedChildIds?: string[];
  variantGroupId?: string;
  variantLabel?: string;
  isVariantCard?: boolean;
  isVirtualVariant?: boolean;
  siblingVariants?: SiblingVariantLink[];
  hasAdminOverride?: boolean;
  adminNotes?: string;
  attributes?: Record<string, string>;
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
  collections?: CollectionDefinition[];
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

export type DisplayStatus = "displayed" | "stored";

export type AppSection =
  | "catalog"
  | "collection"
  | "wishlist"
  | "purchases"
  | "shop"
  | "storage"
  | "favorites"
  | "displayed"
  | "stored"
  | "history"
  | "settings"
  | "appearance"
  | "backup"
  | "admin";

export type WishlistPriority = "grail" | "high" | "medium" | "low";

export interface WishlistItemMeta {
  priority: WishlistPriority;
  targetPrice?: number | null;
  link?: string;
  addedAt?: string;
}

export type PurchaseCondition =
  | "new_box"
  | "complete"
  | "loose"
  | "custom"
  | "other";

export interface MonthlyPurchaseRecord {
  id: string;
  dollId?: string;
  title: string;
  brand?: string;
  character?: string;
  line?: string;
  cover?: string;
  price: number;
  currency: string;
  purchaseDate: string; // Local YYYY-MM-DD
  store?: string;
  condition?: PurchaseCondition;
  note?: string;
  createdAt: string;
}

export type RfidCardStyle = "obsidian" | "crimson" | "champagne" | "pearl";

export type RfidPaymentMethod =
  | "nfc_uid"
  | "nfc_generic"
  | "usb_rfid"
  | "ios_tag"
  | "virtual_card";

export interface LinkedRfidCard {
  uid: string;
  label: string;
  style: RfidCardStyle;
  linkedAt: string;
  iosToken: string;
}

export interface ShopPurchaseItem {
  dollId: string;
  title: string;
  price: number;
  cover?: string;
}

export interface DollRotationStats {
  lastPurchasedAt?: string | null;
  lastReturnedAt?: string | null;
  purchaseCount: number;
  returnCount: number;
}

export interface ShopRotationEvent {
  id: string;
  type: "purchase" | "return";
  createdAt: string;
  items: ShopPurchaseItem[];
  note?: string;
}

export interface ShopTransaction {
  id: string;
  type: "purchase" | "return" | "daily_claim" | "adjustment";
  amount: number;
  balanceAfter: number;
  createdAt: string;
  note?: string;
  items?: ShopPurchaseItem[];
  paymentMethod?: RfidPaymentMethod;
  cardUid?: string;
  cardLabel?: string;
}

export interface OwnShopState {
  enabled: boolean;
  shopName: string;
  pointsBalance: number;
  dailyPoints: number;
  defaultDollPrice: number;
  lastDailyClaimDate: string | null;
  streakDays: number;
  linkedCard: LinkedRfidCard | null;
  requireLinkedCard: boolean;
  requirePhysicalRfid: boolean;
  acceptNonNdefTap: boolean;
  soundEnabled: boolean;
  transactions: ShopTransaction[];
  rotationLog: ShopRotationEvent[];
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
  displayStatus: Record<string, DisplayStatus>;
  shopPrices: Record<string, number>;
  dollRotation: Record<string, DollRotationStats>;
  shop: OwnShopState;
  wishlistMeta: Record<string, WishlistItemMeta>;
  purchases: MonthlyPurchaseRecord[];
  monthlyBudget: number | null;
}

export type ThemeAccent =
  | "orbit"
  | "orbit-night"
  | "crimson"
  | "y2k-pink"
  | "violet"
  | "teal"
  | "matcha"
  | "amber"
  | "slate"
  | "obsidian"
  | "monster-night"
  | "cyber-teal";

export interface ShelfPreferences {
  collection: "shelf" | "3d" | "list";
  wishlist: "shelf" | "3d" | "poster" | "mosaic";
  lit: boolean;
  angle: number;
}

export interface UserPreferences {
  shelves: ShelfPreferences;
  displayName: string;
  favoriteBrand: string;
  themeAccent: ThemeAccent;
  defaultView: ViewMode;
  defaultSort: SortMode;
  cardSize: number;
  defaultBackdrop: BackdropMode;
  variantDisplayMode: VariantDisplayMode;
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
  | "displayed"
  | "stored"
  | "wish"
  | "fav"
  | "with-photos"
  | "without-photos"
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

export type ImageSearchPlatformScope = "all" | "google" | "social" | "wikis" | "youloveit";

export type ImageSearchSourceId =
  | "google_cse"
  | "serper"
  | "serpapi"
  | "brave"
  | "searxng"
  | "fandom"
  | "reddit"
  | "bluesky"
  | "wikimedia"
  | "openverse"
  | "url_extract";

export type ImageSearchQueryPreset =
  | "default"
  | "nib"
  | "oob"
  | "stock"
  | "real"
  | "year";

export interface ImageSearchResult {
  id: string;
  imageUrl: string;
  thumbUrl: string;
  title: string;
  sourceName: string;
  sourceId: ImageSearchSourceId;
  platformCategory: "google" | "social" | "wikis" | "direct";
  pageUrl?: string;
  author?: string;
  width?: number;
  height?: number;
  domain?: string;
}

export interface ImageSearchProviderStatus {
  id: ImageSearchSourceId | "google_web";
  label: string;
  category: "google" | "social" | "wikis";
  status: "ok" | "empty" | "unconfigured" | "error" | "rate_limited";
  count: number;
  message?: string;
}

export interface ImageSearchResponse {
  query: string;
  scope: ImageSearchPlatformScope;
  results: ImageSearchResult[];
  providers: ImageSearchProviderStatus[];
  configuredWebEngines: string[];
  cached?: boolean;
}

export interface DollSearchContext {
  id?: string;
  title: string;
  brand?: string;
  character?: string;
  line?: string;
  year?: number | null;
  type?: string;
}

export interface ExternalSearchLauncher {
  id: string;
  label: string;
  category: "google" | "social" | "market";
  url: string;
  hint: string;
}
