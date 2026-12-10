export type PlanTier = 'free' | 'premium';

export interface PlanLimits {
  max_books: number;
  max_bookcases: number;
  max_shelves: number;
  max_furniture_items: number;
  max_themes: number;
  allowed_themes: string[];
}

export type EloTierKey =
  | 'iron'
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'master';

export interface EloOut {
  key: EloTierKey;
  label: string;
  min_level: number;
  max_level: number | null;
  color: string;
}

export interface AchievementDTO {
  key: string;
  title: string;
  description: string;
  xp_reward: number;
  icon: string;
  category: string;
  unlocked: boolean;
  unlocked_at: string | null;
  progress: number;
  target: number;
}

export interface ProfileStatsDTO {
  xp: number;
  level: number;
  current_level_xp: number;
  next_level_xp: number;
  elo: EloOut;
  current_streak_days: number;
  longest_streak_days: number;
  last_activity_date: string | null;
  total_books_created: number;
  total_pomodoros_completed: number;
  total_reviews_completed: number;
}

export interface ProfileResponse {
  id: string;
  email: string;
  name: string;
  bio: string | null;
  avatar_url: string | null;
  plan_tier: PlanTier;
  created_at: string;
  stats: ProfileStatsDTO;
  achievements: AchievementDTO[];
}

export interface ProfileUpdatePayload {
  name?: string;
  bio?: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatar_url?: string | null;
  level?: number;
  elo?: EloOut | null;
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

export interface StudyCardDTO {
  id: string;
  book_id: string | null;
  heading_context: string | null;
  prompt: string;
  answer: string;
  card_type: 'flashcard' | 'open_question' | string;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string;
  last_reviewed_at: string | null;
  created_at: string;
}

export interface GamificationEventResult {
  xp_gained: number;
  total_xp: number;
  level: number;
  leveled_up: boolean;
  elo: EloOut;
  elo_changed: boolean;
  current_streak_days: number;
  newly_unlocked: AchievementDTO[];
}

export interface PomodoroSessionDTO {
  id: string;
  book_id: string | null;
  duration_minutes: number;
  completed_at: string;
  notes: string | null;
  gamification: GamificationEventResult;
}

export interface PomodoroSummaryDTO {
  total_sessions: number;
  total_minutes: number;
  week_sessions: number;
  week_minutes: number;
}

export interface StudyReviewResponseDTO {
  card: StudyCardDTO;
  gamification: GamificationEventResult;
}

export interface StudyPreferencesDTO {
  pomodoro_focus_min: number;
  pomodoro_short_break_min: number;
  pomodoro_long_break_min: number;
  email_reminders_enabled: boolean;
  reminder_hour_utc: number;
}

export interface AssistantCitationDTO {
  book_id: string;
  title: string;
  heading_context: string | null;
  highlight: string;
  score: number;
}

export interface AssistantToolResultDTO {
  tool: string;
  ok: boolean;
  message: string;
  data?: Record<string, unknown>;
}

export interface AssistantClientActionDTO {
  type: 'START_POMODORO';
  minutes: number;
  book_id: string | null;
}

export interface AssistantChatResponseDTO {
  reply: string;
  citations: AssistantCitationDTO[];
  tool_results: AssistantToolResultDTO[];
  client_action: AssistantClientActionDTO | null;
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
