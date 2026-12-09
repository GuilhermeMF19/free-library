export type PlanTier = 'free' | 'premium';

export interface PlanLimits {
  max_books: number;
  max_bookcases: number;
  max_shelves: number;
  max_furniture_items: number;
  max_themes: number;
  allowed_themes: string[];
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  plan_tier: PlanTier;
  created_at: string;
  limits: PlanLimits;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: UserProfile;
}

export interface RegisterPayload {
  email: string;
  password: string;
  password_confirm?: string;
  name: string;
  library_name?: string | null;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RoomItemDTO {
  id: string;
  slot_key: string;
  item_type: string;
  style_variant: string;
  finish_variant: string;
}

export interface ShelfDTO {
  id: string;
  room_item_id: string;
  name: string;
  position_index: number;
  capacity: number;
  book_count: number;
}

export interface BookSummaryDTO {
  id: string;
  shelf_id: string;
  position_on_shelf: number;
  title: string;
  spine_color: string;
  spine_style: string;
  source_type: string;
  visibility: string;
  embedding_status: string;
  created_at: string;
  updated_at: string;
}

export interface BookDetailDTO extends BookSummaryDTO {
  library_id: string;
  content_md: string;
}

export type LibraryVisibility = 'private' | 'unlisted' | 'public';

export interface LibraryPayload {
  id: string;
  user_id: string;
  name: string;
  room_theme: string;
  lighting_preset: string;
  visibility: LibraryVisibility;
  public_slug?: string | null;
  share_token?: string | null;
  room_items: RoomItemDTO[];
  shelves: ShelfDTO[];
  books: BookSummaryDTO[];
}

export interface LibraryThemeUpdatePayload {
  room_theme?: string;
  lighting_preset?: string;
}

export interface LibraryVisibilityUpdatePayload {
  visibility: LibraryVisibility;
  public_slug?: string;
  regenerate_share_token?: boolean;
}

export interface RoomSlotUpsertPayload {
  item_type: string;
  style_variant: string;
  finish_variant: string;
}

export interface BookCreatePayload {
  title: string;
  content_md?: string;
  shelf_id?: string | null;
  position_on_shelf?: number | null;
  spine_color?: string;
  spine_style?: string;
  visibility?: 'inherit' | 'private' | 'public';
}

export interface BookUpdatePayload {
  title?: string;
  content_md?: string;
  shelf_id?: string;
  position_on_shelf?: number;
  spine_color?: string;
  spine_style?: string;
  visibility?: 'inherit' | 'private' | 'public';
}

export interface SearchHitDTO {
  book_id: string;
  title: string;
  shelf_id: string;
  chunk_index: number | null;
  heading_context: string | null;
  highlight: string;
  score: number;
  match_type: 'hybrid' | 'fts' | 'vector';
  embedding_status: string;
}

export interface SearchResponseDTO {
  query: string;
  total: number;
  hits: SearchHitDTO[];
}

export interface ThemePalette {
  wall: string;
  floor: string;
  trim: string;
  accent: string;
}

export interface ThemeCatalogEntry {
  key: string;
  name: string;
  description: string;
  plan_tier: PlanTier;
  default_lighting: string;
  palette: ThemePalette;
}

export interface LightingPresetEntry {
  key: string;
  name: string;
}

export interface RoomSlotDefinition {
  key: string;
  name: string;
  category: 'wall' | 'floor' | string;
  allowed_item_types: string[];
}

export interface ItemVariantOption {
  key: string;
  name: string;
}

export interface ItemCatalogEntry {
  key: string;
  name: string;
  category: 'bookcase' | 'furniture' | string;
  shelves_per_unit?: number;
  styles: ItemVariantOption[];
  finishes: ItemVariantOption[];
}

export interface CatalogPayload {
  themes: Record<string, ThemeCatalogEntry>;
  slots: Record<string, RoomSlotDefinition>;
  items: Record<string, ItemCatalogEntry>;
  lighting_presets: Record<string, LightingPresetEntry>;
}

export interface PlanLimitError {
  code: 'PLAN_LIMIT_REACHED';
  resource: string;
  limit: number;
  current_plan: PlanTier | string;
}

export interface ShelfNotEmptyError {
  code: 'SHELF_NOT_EMPTY';
  slot_key: string;
  book_count: number;
  detail: string;
}
