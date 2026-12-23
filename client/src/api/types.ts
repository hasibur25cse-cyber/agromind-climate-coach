export type UserRole = 'farmer' | 'officer' | 'admin';
export type SupportedLanguage = 'bn' | 'en';
export type RiskLevel = 'low' | 'moderate' | 'high' | 'unknown';
export type RiskType = 'heat' | 'heavy_rain' | 'drought' | 'cold_wave';
export type CropStage = 'sowing' | 'vegetative' | 'flowering' | 'ripening' | 'harvest';
export type VerificationStatus = 'verified' | 'needs_verification';
export type FeedbackChoice = 'yes' | 'no' | 'partly';

export interface ErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: ErrorDetail[];
  requestId?: string;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  message?: string;
}

export interface Pagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export interface Paginated<T> {
  success: true;
  data: T[];
  pagination: Pagination;
}

export interface UserConsent {
  dataProcessing: boolean;
  acceptedAt: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  language: SupportedLanguage;
  phone: string | null;
  district: string | null;
  consent: UserConsent;
  officerApproved?: boolean;
  /** True after an admin reset: the user must set a new password before using the app. */
  mustChangePassword?: boolean;
  createdAt: string;
}

export interface AuthPayload {
  user: User;
  token?: string;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role: 'farmer' | 'officer' | 'admin';
  language: SupportedLanguage;
  phone?: string;
  district?: string;
  consent: { dataProcessing: boolean };
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

/** The server may echo the updated user; the flag is cleared either way. */
export interface ChangePasswordResult {
  user?: User;
}

/** Shown to the admin exactly once — never stored or re-fetched. */
export interface ResetPasswordResult {
  temporaryPassword: string;
}

export interface GeoPoint {
  type: 'Point';
  coordinates: [number, number];
}

export interface Crop {
  name: string;
  variety: string | null;
  plantingDate: string | null;
  stage: CropStage | null;
}

export interface SoilTest {
  ph?: number;
  organicMatterPercent?: number;
  nitrogenPpm?: number;
  phosphorusPpm?: number;
  potassiumPpm?: number;
  testedAt?: string;
  /** Lab / source note exactly as the farmer recorded it. */
  sourceNote?: string;
}

/** Self-reported sustainable practices ticked on the sustainability card. */
export type SustainabilityPractice =
  | 'organic_manure'
  | 'crop_rotation'
  | 'reduced_tillage'
  | 'tree_planting'
  | 'cover_crops'
  | 'integrated_pest_management';

export interface Farm {
  id: string;
  owner: string;
  ownerName?: string;
  ownerPhone?: string;
  name: string;
  location: GeoPoint;
  locationSource?: 'gps' | 'map' | 'district';
  district: string;
  upazila: string;
  sizeInDecimal?: number | null;
  crop: Crop;
  crops?: FarmCropEntry[];
  cropHistory?: ArchivedCrop[];
  soilType: string | null;
  soilTest?: SoilTest | null;
  sustainabilityPractices?: SustainabilityPractice[];
  waterSource: string | null;
  notes: string | null;
  assignedOfficer: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateFarmInput {
  name: string;
  location: GeoPoint;
  locationSource?: 'gps' | 'map' | 'district';
  district: string;
  upazila: string;
  sizeInDecimal?: number;
  crop: {
    name: string;
    variety?: string;
    plantingDate?: string;
    stage?: CropStage;
  };
  crops?: FarmCropInput[];
  ownerName?: string;
  ownerPhone?: string;
  soilType?: string;
  soilTest?: SoilTest;
  waterSource?: string;
  notes?: string;
}

export interface RiskDataSource {
  name: string;
  retrievedAt: string;
  locationKey?: string;
  url?: string;
  type?: 'weather' | 'rule';
}

export interface RiskInputs {
  status?: 'assessed' | 'unknown';
  reason?: string | null;
  dataThrough?: string | null;
  stage?: CropStage | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  observedValue?: number | null;
  threshold?: number | null;
  unit?: string | null;
  tmax?: number | null;
  tmin?: number | null;
  precipitation?: number | null;
  rainfall7dMm?: number | null;
  consecutiveDryDays?: number | null;
  dataCompletenessPct?: number | null;
  [key: string]: unknown;
}

export interface RiskItem {
  id?: string;
  riskType: RiskType;
  level: RiskLevel;
  score: number | null;
  explanation: string;
  inputs: RiskInputs;
  ruleVersion: string;
  ruleId?: string;
  confidence: RiskLevel;
  dataSources: RiskDataSource[];
}

export interface RiskSnapshot {
  farmId: string;
  computedAt: string | null;
  risks: RiskItem[];
  missingRiskTypes?: RiskType[];
}

export interface AdviceAction {
  text: string;
  sourceChunk: string;
  sourceUrl: string;
}

export interface AdviceRecord {
  id: string;
  farmId: string;
  riskSnapshotId: string;
  language: SupportedLanguage;
  actions: AdviceAction[];
  whyThisAdvice: string;
  confidence: RiskLevel;
  escalatedToOfficer: boolean;
  createdAt: string;
  feedback?: { followed: FeedbackChoice } | null;
}

export interface AdviceFeedback {
  id: string;
  adviceRecord: string;
  farmer: string;
  followed: FeedbackChoice;
  note: string | null;
  createdAt: string;
}

export interface OfficerNote {
  id: string;
  farm: string;
  author: string;
  authorName: string;
  authorDistrict: string | null;
  body: string;
  createdAt: string;
}

export interface FarmerNote {
  id: string;
  farm: string;
  author: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export type SupportReportCategory = 'app' | 'advice' | 'weather' | 'other' | 'password_reset';

export interface SupportReportInput {
  category: SupportReportCategory;
  message: string;
}

export interface SupportReport {
  id: string;
  user: string;
  category: SupportReportCategory;
  /** Account email, set on password-reset requests. */
  email?: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminNote?: string;
  handledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OfficerContact {
  id: string;
  name: string;
  phone?: string;
  district?: string;
  assigned: boolean;
}

export interface OfficerMessage {
  id: string;
  farm: string;
  farmer: string;
  officer?: string | null;
  senderRole: 'farmer' | 'officer';
  body: string;
  /** When the recipient opened the thread; null while unread. */
  readAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OfficerMessageThread {
  farmId: string;
  farmName: string;
  district: string;
  messageCount: number;
  lastMessage: OfficerMessage | null;
}

export type CommunitySection = 'general' | 'officer-advice';
export type CommunityScope = 'all' | 'region';
export type CommunityFeedScope = CommunityScope | 'advice';
export type IncentiveStatus = 'none' | 'requested' | 'reviewing' | 'arranged';

export interface CommunityAuthor {
  id: string;
  name: string;
  role: UserRole;
  district?: string;
  /** Live approval flag — verified-officer badge only when true + officer. */
  officerApproved?: boolean;
}

export interface CommunityMedia {
  type: 'photo' | 'video';
  dataUrl?: string;
  url?: string;
}

export interface CommunityPost {
  id: string;
  author: CommunityAuthor;
  authorRole: UserRole;
  authorDistrict?: string;
  section: CommunitySection;
  scope: CommunityScope;
  district?: string;
  text: string;
  media?: CommunityMedia | null;
  isDisasterReport: boolean;
  incentiveStatus: IncentiveStatus;
  pinned: boolean;
  pinnedAt?: string | null;
  commentCount: number;
  hidden?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityComment {
  id: string;
  post: string;
  author: CommunityAuthor;
  authorRole: UserRole;
  text: string;
  createdAt: string;
  updatedAt: string;
}

/** Cooperative group (Round 4 Track D) — minimal: name, district, members, shared plan note. */
export interface CoopGroup {
  id: string;
  name: string;
  district: string;
  creatorId: string;
  memberCount: number;
  isMember: boolean;
  isCreator: boolean;
  planNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCommunityPostInput {
  text?: string;
  section?: CommunitySection;
  scope?: CommunityScope;
  isDisasterReport?: boolean;
  media?: CommunityMedia | null;
}


export interface BacktestAlert {
  date: string;
  riskType: RiskType;
  level: 'moderate' | 'high';
  ruleId: string;
}

export interface BacktestRun {
  /** 'no_data' = honest empty state: no real weather for the period. */
  status?: 'ok' | 'no_data';
  runId: string | null;
  farmId: string;
  periodStart: string;
  periodEnd: string;
  alertsCount: number;
  alerts: BacktestAlert[];
  dataSource: string;
  dataSourceUrl?: string;
  ruleVersion: string;
  retrospective?: boolean;
  daysEvaluated?: number;
  daysMissing?: number;
  createdAt: string;
}

export interface ImpactLedger {
  farmId: string;
  totalAlertsSent: number;
  adviceGivenCount: number;
  feedbackRecordedCount: number;
  actionsFollowedSummary: { yes: number; partly: number; no: number };
  recentAuditEvents: { action: string; at: string; meta?: Record<string, unknown> | null }[];
  /** Records behind each stat count, for the clickable list views. */
  lists?: {
    alerts: { at: string; meta?: Record<string, unknown> | null }[];
    advice: {
      id: string;
      at: string;
      confidence: string;
      actions: string[];
      whyThisAdvice: string;
    }[];
    feedback: { id: string; at: string; followed: 'yes' | 'partly' | 'no'; note?: string | null }[];
  };
  evaluatedAt?: string;
}

export interface OfficerFarmer {
  farmer: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    district: string | null;
    language: SupportedLanguage;
  };
  farmCount: number;
  districts: string[];
  upazilas: string[];
  farmsWithActiveAlerts: number;
  highestRiskLevel: RiskLevel;
}

export interface AreaRiskOverview {
  district: string | null;
  upazila: string | null;
  totalFarms: number;
  farmsWithoutRiskData: number;
  evaluatedAt: string;
  farmsAtRisk: { high: number; moderate: number; low: number; unknown: number };
  dominantRisks: { riskType: RiskType; count: number }[];
}

export interface WeatherDay {
  date: string;
  tmax: number | null;
  tmin: number | null;
  precipitation: number | null;
  humidity: number | null;
  complete: boolean;
}

export interface FarmWeather {
  farmId: string;
  startDate: string;
  endDate: string;
  locationKey: string;
  coordinates: { latitude: number; longitude: number };
  days: WeatherDay[];
  units: { temperature: string; precipitation: string; humidity: string };
  source: 'NASA POWER';
  sourceUrl: string;
  retrievedAt: string;
  cacheStatus: 'fresh' | 'stale' | 'miss';
  completeness: number;
  missingDays: string[];
  firstValidDate: string | null;
  lastValidDate: string | null;
}

export interface NdviObservation {
  date: string;
  ndvi: number;
}

/**
 * MODIS NDVI series for a farm (GET /farms/:id/ndvi). `available: false`
 * with a `reason` is an honest empty state — observations are never
 * fabricated, and cloud gaps stay gaps in the series.
 */
export interface FarmNdvi {
  farmId: string;
  available: boolean;
  reason: 'no_coordinates' | 'upstream_unavailable' | null;
  locationSource: 'gps' | 'map' | 'district';
  coordinates: { latitude: number; longitude: number } | null;
  observations: NdviObservation[];
  composites: number;
  meanNdvi: number | null;
  trend: number | null;
  startDate: string | null;
  endDate: string | null;
  sourceName: string;
  sourceUrl: string | null;
  retrievedAt: string;
}

export interface FarmRiskLevel {
  level: RiskLevel;
  score: number | null;
  computedAt: string | null;
  ruleId?: string;
}

export interface FarmRisk {
  farmId: string;
  name: string;
  district: string;
  upazila: string;
  coordinates: { latitude: number; longitude: number };
  crop: Crop;
  highestRiskLevel: RiskLevel;
  levels: Record<RiskType, FarmRiskLevel>;
}

export interface KnowledgeSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  retrievedAt: string;
  license?: string;
  language: SupportedLanguage;
  status: VerificationStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface KnowledgeChunk {
  id: string;
  source:
    | string
    | {
        id?: string;
        _id?: string;
        title?: string;
        publisher?: string;
        url?: string;
      };
  text: string;
  language: SupportedLanguage;
  crop: string;
  topic: string;
  riskTypes: RiskType[];
  cropStage?: CropStage | null;
  status: VerificationStatus;
  tags: string[];
  createdAt?: string;
  updatedAt?: string;
}

export type KnowledgeRecord = KnowledgeSource | KnowledgeChunk;

export interface KnowledgeList {
  sources: KnowledgeSource[];
  chunks: KnowledgeChunk[];
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  language: SupportedLanguage;
  phone: string | null;
  district: string | null;
  officerApproved?: boolean;
  mustChangePassword?: boolean;
  createdAt: string;
}

export interface UpazilaRef {
  name: string;
  nameBn: string;
}

export interface DistrictRef {
  division: string;
  district: string;
  districtBn: string;
  coordinates: { latitude: number; longitude: number };
  upazilas: UpazilaRef[];
}

export interface DistrictList {
  source: string;
  retrievedAt: string;
  districts: DistrictRef[];
}

export interface DataExport {
  success: true;
  exportTimestamp: string;
  user: User;
  farms: Farm[];
  riskSnapshots: unknown[];
  adviceRecords: unknown[];
  feedback: unknown[];
  backtests: unknown[];
  ledgerEntries: unknown[];
  cropCareLogs: unknown[];
  farmerNotes: unknown[];
  officerNotes: unknown[];
  officerMessages: unknown[];
  communityPosts: unknown[];
  communityComments: unknown[];
  marketplaceListings: unknown[];
  marketplaceRequests: unknown[];
  coopGroups: unknown[];
  rotationPlans: unknown[];
  rotationEvaluations: unknown[];
  supportReports: unknown[];
  /** Endpoint only — push keys are never exported. */
  pushSubscriptions: unknown[];
  /** Webhook secrets are never exported. */
  webhooks: unknown[];
}

export interface DeleteAccountResult {
  success: true;
  message: string;
  deletedCounts: {
    user: number;
    farms: number;
    risks: number;
    advice: number;
    feedback: number;
    backtests: number;
    ledgerEntries: number;
    cropCareLogs: number;
    farmerNotes: number;
    officerNotes: number;
    officerMessages: number;
    communityPosts: number;
    communityComments: number;
    marketplaceListings: number;
    marketplaceRequests: number;
    pushSubscriptions: number;
    rotationPlans: number;
    rotationEvaluations: number;
    supportReports: number;
    webhooks: number;
    webhookDeliveries: number;
    coopGroups: number;
  };
}

export interface Health {
  status: 'ok' | 'degraded' | 'error';
  timestamp: string;
  database: { status: string; ready: boolean };
  uptimeSeconds: number;
  version: string;
}

export interface AdminStats {
  generatedAt: string;
  users: {
    total: number;
    farmers: number;
    officers: number;
    admins: number;
    pendingOfficers: number;
    newLast7Days: number;
  };
  farms: {
    total: number;
    districtsCovered: number;
    withRiskData: number;
    withoutRiskData: number;
  };
  risks: {
    latestByLevel: { high: number; moderate: number; low: number; unknown: number };
    farmsWithActiveAlerts: number;
  };
  advice: { total: number; last7Days: number; escalated: number };
  feedback: {
    total: number;
    followed: { yes: number; partly: number; no: number };
    positiveRatePercent: number | null;
  };
  knowledge: {
    sources: number;
    verifiedSources: number;
    chunks: number;
    verifiedChunks: number;
    chunkVerificationPercent: number | null;
  };
  backtests: { total: number };
  support: { open: number; inProgress: number; total: number };
  weatherCache: {
    entries: number;
    staleEntries: number;
    newestFetchedAt: string | null;
  };
}

export interface AdminAuditEntry {
  id: string;
  actor: string;
  actorName?: string | null;
  actorRole?: UserRole | null;
  action: string;
  entity: string;
  entityId?: string;
  meta?: Record<string, unknown> | null;
  at: string;
}

// Track 8: visible AI system status (GET /api/system/ai-status, public).
export interface AiAgentStatus {
  id: 'langgraph' | 'mastra' | 'google-adk';
  label: string;
  available: boolean;
  active: boolean;
  source: 'env' | 'dependency' | 'advisor-engine' | 'registered' | 'none';
  envVar: string;
}

export interface AiStatus {
  llmProvider: string;
  llmModel: string;
  llmConfigured: boolean;
  advisorEngine: 'legacy' | 'langgraph' | 'mastra' | 'google-adk';
  mcp: {
    enabled: boolean;
    httpPath: string;
    transports: string[];
    tools: string[];
  };
  agents: AiAgentStatus[];
  ragMode: 'vector(pgvector)' | 'keyword';
  /** Mirrors server AiStatus (services/aiStatus.ts) — keep in sync. */
  tokenOptimization: {
    geminiContextCache: boolean;
    cheapModelRouting: boolean;
    cheapModel: string;
    historyWindowTurns: number;
  };
  ragUpgrades: {
    hybridSearch: boolean;
    hyde: boolean;
    rerank: 'off' | 'lexical-embedding' | 'bge-attempted-lexical-fallback';
    semanticDedupThreshold: number;
    semanticChunking: boolean;
  };
  cacheMode: 'redis' | 'memory';
  objectStorage: 'b2' | 'mongodb-base64';
  localLlm: { ollamaConfigured: boolean; benchmarkDoc: string };
  integrations: {
    externalMcp: { enabled: boolean; server: string; transport: 'stdio' };
    webhooks: { dispatchEnabled: boolean };
    embeddings: { configured: boolean; endpoint: string };
    sse: { enabled: boolean; path: string };
  };
  version: string;
  commit: string | null;
  generatedAt: string;
}

export interface AdminSystemHealth {
  status: 'ok' | 'degraded';
  generatedAt: string;
  database: { status: string; ready: boolean };
  uptimeSeconds: number;
  version: string;
  llm: { configured: boolean; provider: string; model: string };
  knowledge: {
    sources: number;
    verifiedSources: number;
    chunks: number;
    verifiedChunks: number;
  };
  weatherCache: {
    entries: number;
    staleEntries: number;
    newestFetchedAt: string | null;
  };
}

// Phase E (Round 2, point 14): super-admin expansion types.

export interface AdminRefUser {
  id: string;
  name: string;
  email?: string;
  role?: UserRole;
  phone?: string | null;
  district?: string | null;
}

export interface AdminFarmListItem {
  id: string;
  name: string;
  district: string;
  upazila: string;
  sizeInDecimal?: number | null;
  crop: Crop;
  crops?: FarmCropEntry[];
  ownerName?: string;
  ownerPhone?: string;
  locationSource?: 'gps' | 'map' | 'district';
  owner: AdminRefUser | null;
  assignedOfficer: AdminRefUser | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminFarmDetail {
  farm: Omit<Farm, 'owner' | 'assignedOfficer'> & {
    owner: AdminRefUser | null;
    assignedOfficer: AdminRefUser | null;
  };
  careSummary: {
    total: number;
    byType: Record<string, number>;
    recent: {
      id: string;
      cropName: string;
      type: string;
      date: string;
      note: string | null;
    }[];
  };
  adviceCount: number;
  latestRisks: {
    riskType: string;
    level: string;
    score: number | null;
    computedAt: string;
  }[];
}

export interface AdminUserOverview {
  user: AdminUser;
  farms: {
    id: string;
    name: string;
    district: string;
    upazila: string;
    sizeInDecimal?: number | null;
    crop: Crop;
    crops?: FarmCropEntry[];
    createdAt: string;
  }[];
  counts: {
    farms: number;
    advice: number;
    messages: number;
    supportReports: number;
  };
}

export interface AdminAdviceRecord {
  id: string;
  farm: {
    id: string;
    name: string;
    district: string;
    upazila: string;
    ownerName?: string;
    owner: AdminRefUser | null;
  } | null;
  riskSnapshot: {
    id: string;
    riskType: string;
    level: string;
    score: number | null;
    computedAt: string;
  } | null;
  language: string;
  actions: { text: string; sourceUrl?: string }[];
  whyThisAdvice: string;
  confidence: string;
  escalatedToOfficer: boolean;
  createdAt: string;
}

export interface AdminMessageThreadSummary {
  farm: { id: string; name: string | null; district: string | null; upazila: string | null };
  farmer: { id: string; name: string; role: UserRole } | null;
  officer: { id: string; name: string; role: UserRole } | null;
  messageCount: number;
  lastMessage: { body: string; senderRole: string; createdAt: string };
}

export interface AdminMessageThread {
  farm: {
    id: string;
    name: string;
    district: string;
    upazila: string;
    farmer: AdminRefUser | null;
  };
  messages: {
    id: string;
    senderRole: string;
    senderName: string | null;
    body: string;
    createdAt: string;
  }[];
}

export type SupportReportStatus = 'open' | 'in_progress' | 'resolved';

export interface AdminSupportReport {
  id: string;
  user: AdminRefUser | null;
  category: SupportReportCategory;
  /** Account email on password-reset requests. */
  email?: string;
  message: string;
  status: SupportReportStatus;
  adminNote?: string;
  handledBy?: string;
  handledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCommunityPost {
  id: string;
  author: AdminRefUser | null;
  authorRole: string;
  authorDistrict?: string;
  section: 'general' | 'officer-advice';
  scope: 'all' | 'region';
  district?: string;
  text: string;
  media: { type: 'photo' | 'video'; url: string | null } | null;
  isDisasterReport: boolean;
  incentiveStatus: 'none' | 'requested' | 'reviewing' | 'arranged';
  commentCount: number;
  hidden?: boolean;
  reportCount?: number;
  reports?: {
    id: string;
    reporter: { id: string; name: string; email: string } | null;
    reason: string | null;
    status: 'open' | 'dismissed' | 'actioned';
    createdAt: string;
  }[];
  createdAt: string;
}

export interface SavedItem {
  id: string;
  kind: 'advice' | 'post';
  refId: string;
  title: string;
  body: string;
  link?: string;
  createdAt: string;
}

export interface MarketWatchlist {
  cropKeys: string[];
  retrievedAt?: string;
  source?: string;
}

export interface AdminMarketOverview {
  retrievedAt: string;
  source: string;
  items: number;
  pricedItems: number;
  unpricedItems: number;
  sources: { name: string; url: string }[];
  priceDates: { earliest: string | null; latest: string | null };
  crops: { key: string; nameEn: string; nameBn: string; priced: boolean; entries: number }[];
}

export type RotationPriority = 'max_yield' | 'save_water' | 'improve_soil' | 'reduce_cost';
export type IrrigationAccess = 'full' | 'limited' | 'rainfed';
export type MachineryAccess = 'available' | 'not_available';
export type RotationOutcome = 'held' | 'at_risk' | 'failed';
export type ReliabilityLabel = 'high' | 'medium' | 'low';
export type EvidenceLabel =
  | 'NASA observation'
  | 'NASA-derived model'
  | 'research/extension source'
  | 'farmer-provided'
  | 'assumption';

export interface RotationSequenceItem {
  cropName: string;
  cropKey?: string;
  variety?: string;
  startMonth: number;
  endMonth: number;
  waterNeedSource?: string;
}

export interface RotationEvaluationSummary {
  id: string;
  evaluatedAt: string;
  reliability: ReliabilityLabel;
  reliabilityScore: number;
  confidence: ReliabilityLabel;
  yearsEvaluated: number;
  yearsHeld: number;
  yearsAtRisk: number;
  yearsFailed: number;
}

export interface RotationPlan {
  id: string;
  farm: string;
  name: string;
  sequence: RotationSequenceItem[];
  priority?: RotationPriority;
  constraints?: {
    irrigationAccess?: IrrigationAccess;
    machinery?: MachineryAccess;
  };
  origin: 'farmer' | 'suggested';
  knowledgeChunk?: string;
  createdAt: string;
  updatedAt: string;
  latestEvaluation?: RotationEvaluationSummary | null;
}

export interface RotationEvidenceCard {
  id: string;
  label: EvidenceLabel;
  title: string;
  detail: string;
  sourceName?: string;
  sourceUrl?: string;
  retrievedAt?: string;
  localVerificationRisk?: string;
}

export interface RotationNdviObservation {
  date: string;
  ndvi: number;
}

export type RotationScorecardAxisId =
  | 'water_resilience'
  | 'yield_stability'
  | 'soil_fertility'
  | 'cost_labor';
export type RotationScorecardAxisStatus =
  | 'derived'
  | 'source_backed'
  | 'insufficient'
  | 'assumption';

export interface RotationScorecardAxis {
  id: RotationScorecardAxisId;
  status: RotationScorecardAxisStatus;
  value: number | null;
  displayEn: string;
  displayBn: string;
  detailEn: string;
  detailBn: string;
  sourceName?: string;
  sourceUrl?: string;
}

export interface RotationScorecard {
  axes: RotationScorecardAxis[];
}

export interface RotationScenarioInput {
  rainfallChangePercent: number;
  temperatureChangeC: number;
}

export interface RotationScenarioResult {
  hypothetical: true;
  labelEn: string;
  labelBn: string;
  scenario: RotationScenarioInput;
  evaluation: RotationEvaluation;
}

export interface RotationStressYear {
  year: number;
  outcome: RotationOutcome;
  evaluated: boolean;
  alertCount: number;
  alerts: BacktestAlert[];
  reason?: string;
}

export interface RotationCropStress {
  cropKey: string;
  cropName: string;
  yearsEvaluated: number;
  yearsHeld: number;
  yearsAtRisk: number;
  yearsFailed: number;
  heldRatio: number;
  years: RotationStressYear[];
}

export interface RotationWaterBudget {
  cropKey: string;
  cropName: string;
  startMonth: number;
  endMonth: number;
  growingMonths: number[];
  kcInitial: number;
  kcMid: number;
  kcEnd: number;
  rainfallMm: number;
  etoMm: number;
  waterNeedMm: number;
  gapMm: number;
  coverageRatio: number;
  monthlyBreakdown: Array<{
    month: number;
    kc: number;
    etoMm: number;
    rainfallMm: number;
  }>;
  sourceName: string;
  sourceUrl: string;
}

export interface RotationEvaluation {
  id: string;
  farm: string;
  rotationPlan: string;
  evaluatedAt: string;
  reliability: ReliabilityLabel;
  reliabilityScore: number;
  confidence: ReliabilityLabel;
  confidenceReason: string;
  yearsEvaluated: number;
  yearsHeld: number;
  yearsAtRisk: number;
  yearsFailed: number;
  cropStress: RotationCropStress[];
  waterBudget: RotationWaterBudget[];
  waterCoverage: number;
  gapPeriods: Array<{
    cropKey: string;
    cropName: string;
    months: number[];
    gapMm: number;
  }>;
  ndvi?: {
    available: boolean;
    composites: number;
    meanNdvi: number | null;
    trend: number | null;
    startDate?: string;
    endDate?: string;
    observations?: RotationNdviObservation[];
  };
  scorecard?: RotationScorecard;
  evidenceCards: RotationEvidenceCard[];
  dataGaps: string[];
  sensitivityNote: {
    code: string;
    params: Record<string, number | string>;
    textEn: string;
    textBn: string;
  };
  dataSources: RiskDataSource[];
  ruleVersion: string;
  retrospective: boolean;
  createdAt: string;
}

export interface RotationSuggestion {
  id: string;
  name: string;
  nameBn?: string;
  sequence: RotationSequenceItem[];
  baseline: boolean;
  cropsPerYear: number;
  waterDemandScore: number;
  soilBenefit: number;
  irrigationDependence: number;
  rationaleEn: string;
  rationaleBn: string;
  evidence: RotationEvidenceCard[];
  dataGaps: string[];
}

export interface RotationSuggestResponse {
  baseline: RotationSuggestion;
  alternatives: RotationSuggestion[];
  needsVerification: Array<{ cropKey: string; cropName: string; reason: string }>;
  rankingBasis: RotationPriority;
  constraints: {
    irrigationAccess?: IrrigationAccess;
    machinery?: MachineryAccess;
  };
  noteEn: string;
  noteBn: string;
}

export interface CreateRotationPlanInput {
  name: string;
  sequence: RotationSequenceItem[];
  priority?: RotationPriority;
  constraints?: {
    irrigationAccess?: IrrigationAccess;
    machinery?: MachineryAccess;
  };
  origin?: 'farmer' | 'suggested';
  knowledgeChunk?: string;
}

export interface SuggestRotationInput {
  priority?: RotationPriority;
  irrigationAccess?: IrrigationAccess;
  machinery?: MachineryAccess;
}

export type FertilizerCompatibilityStatus =
  | 'compatible'
  | 'caution'
  | 'incompatible'
  | 'unknown';
export type FertilizerFieldCondition = 'dry' | 'standing_water' | 'rain_expected';
export type FertilizerApplicationMethod = 'broadcast' | 'banded' | 'starter';
export type FertilizerCategory =
  | 'nitrogen'
  | 'phosphorus'
  | 'potassium'
  | 'calcium'
  | 'sulfur'
  | 'micronutrient';

export interface FertilizerProduct {
  id: string;
  name: string;
  nameBn: string;
  formula: string;
  category: FertilizerCategory;
  selectable: boolean;
  availabilityNote?: string;
}

export interface FertilizerSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  retrievedAt: string;
  status: VerificationStatus;
}

export interface FertilizerPairResult {
  productIds: [string, string];
  productNames: [string, string];
  productNamesBn: [string, string];
  status: FertilizerCompatibilityStatus;
  ruleId?: string;
  titleEn?: string;
  titleBn?: string;
  explanationEn: string;
  explanationBn: string;
  quote?: string;
  source?: FertilizerSource;
  localVerificationRisk?: string;
}

export interface FertilizerApplicationCaution {
  productId: string;
  productName: string;
  productNameBn: string;
  status: Exclude<FertilizerCompatibilityStatus, 'unknown'>;
  ruleId: string;
  titleEn: string;
  titleBn: string;
  explanationEn: string;
  explanationBn: string;
  quote?: string;
  source: FertilizerSource;
  localVerificationRisk?: string;
}

export interface FertilizerCropGuidance {
  cropKey: string;
  cropName: string;
  cropNameBn: string;
  status: Exclude<FertilizerCompatibilityStatus, 'unknown'>;
  ruleId: string;
  titleEn: string;
  titleBn: string;
  explanationEn: string;
  explanationBn: string;
  quote?: string;
  source: FertilizerSource;
  localVerificationRisk?: string;
}

export type LccEstablishment = 'transplanted' | 'direct_seeded';
export type LccStatus = 'below_critical' | 'within_critical' | 'above_critical' | 'not_applicable';

export interface LccReadingInput {
  averageReading: number;
  establishment: LccEstablishment;
  growthStage: string;
}

export interface LccReadingResult {
  status: LccStatus;
  averageReading: number;
  criticalRange: { min: number; max: number };
  titleEn: string;
  titleBn: string;
  guidanceEn: string;
  guidanceBn: string;
  sourceName: string;
  sourceUrl: string;
  retrievedAt: string;
  disclaimerEn: string;
  disclaimerBn: string;
  notDoseRecommendation: true;
}

export interface FertilizerCompatibilityResult {
  status: FertilizerCompatibilityStatus;
  pairs: FertilizerPairResult[];
  applicationCautions: FertilizerApplicationCaution[];
  cropGuidance: FertilizerCropGuidance[];
  unknownPairs: number;
  sources: FertilizerSource[];
  disclaimer: { en: string; bn: string };
  ruleVersion: string;
  evaluatedAt: string;
  input: {
    productIds: string[];
    customProductNames?: string[];
    fieldCondition?: FertilizerFieldCondition;
    applicationMethod?: FertilizerApplicationMethod;
  };
}

export interface FertilizerProductsResponse {
  products: FertilizerProduct[];
  cropGuidance: FertilizerCropGuidance[];
  disclaimer: { en: string; bn: string };
  ruleVersion: string;
}

export interface FertilizerCompatibilityInput {
  productIds: string[];
  customProductNames?: string[];
  fieldCondition?: FertilizerFieldCondition;
  applicationMethod?: FertilizerApplicationMethod;
}

export type FertilizerSoilLevel = 'optimum' | 'medium' | 'low' | 'very_low';
export type FertilizerDoseSeason = 'boro' | 'aus' | 'aman';
export type FertilizerNutrientSymbol = 'N' | 'P' | 'K' | 'S' | 'Mg' | 'Zn' | 'B' | 'Mo';

export interface FertilizerDoseRow {
  soilLevel: FertilizerSoilLevel;
  nutrients: Partial<Record<FertilizerNutrientSymbol, { min: number; max: number }>>;
}

export interface FertilizerDoseStage {
  stageEn: string;
  stageBn: string;
  timingEn: string;
  timingBn: string;
  nutrients: FertilizerNutrientSymbol[];
}

export interface FertilizerDoseProductEquivalent {
  productId: 'urea' | 'tsp' | 'mop';
  productName: string;
  productNameBn: string;
  nutrient: 'N' | 'P' | 'K';
  fraction: number;
  minKgPerHa: number;
  maxKgPerHa: number;
}

export interface FertilizerDoseWarning {
  textEn: string;
  textBn: string;
  page: number;
  sourceId: string;
}

export interface FertilizerDoseResponse {
  available: boolean;
  reason?: 'CROP_DOSE_NOT_AVAILABLE' | 'SEASON_REQUIRED' | 'SOIL_LEVEL_REQUIRED' | 'CROP_KEY_UNRESOLVED';
  cropKey?: string;
  cropNameEn?: string;
  cropNameBn?: string;
  season?: FertilizerDoseSeason;
  soilLevel?: FertilizerSoilLevel;
  yieldGoalEn?: string;
  yieldGoalBn?: string;
  nutrientTargets?: FertilizerDoseRow;
  productEquivalents?: FertilizerDoseProductEquivalent[];
  stages?: FertilizerDoseStage[];
  warnings?: FertilizerDoseWarning[];
  source?: FertilizerSource;
  disclaimer: { en: string; bn: string };
  ruleVersion: string;
}

export interface AdvisorSource {
  chunkId: string;
  title: string;
  publisher: string;
  url: string;
  retrievedAt: string;
  quote: string;
}

export interface CropRecommendationEntry {
  crop: string;
  transplant: string;
  harvest: string;
}

export interface CropRecommendationResult {
  matched: boolean;
  district: string | null;
  season: 'kharif1' | 'kharif2' | 'rabi';
  crops: CropRecommendationEntry[];
}

export interface AdvisorAskInput {
  question: string;
  language: SupportedLanguage;
  cropKey?: string;
  /** Selected farm; lets the assistant answer from the farm's own data. */
  farmId?: string;
  /**
   * How the question text was produced. Voice questions are browser
   * speech-recognition transcripts (bn-BD); no audio is uploaded/stored.
   */
  inputSource?: 'typed' | 'voice_transcript';
  /** Recent conversation turns; server keeps a sliding window of them. */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface OcrFertilizerInput {
  /** Base64 data URL (jpeg/png/webp, decoded ≤ 2 MB). */
  imageDataUrl: string;
  language: SupportedLanguage;
}

export interface OcrFertilizerResult {
  unclear: boolean;
  unclearReasonBn: string | null;
  unclearReasonEn: string | null;
  /** Verified-list product the label matched, or null (honest unclear). */
  product: {
    id: string;
    name: string;
    nameBn: string;
    formula: string;
    category: string;
    selectable: boolean;
    composition: Record<string, number> | null;
  } | null;
  /** Text as printed on the label (unverified OCR reading). */
  extracted: {
    name: string | null;
    nameBn: string | null;
    npk: string | null;
    weight: string | null;
    manufacturer: string | null;
  };
  constrainedToVerifiedList: true;
  disclaimer: { en: string; bn: string };
}

export interface DiagnoseInput {
  /** Base64 data URL (jpeg/png/webp, decoded ≤ 2 MB). */
  imageDataUrl: string;
  /** Catalog key or Bangla/English crop name; optional. */
  cropKey?: string;
  language: SupportedLanguage;
}

export type DiagnosisLikelihood = 'high' | 'medium' | 'low';

export interface DiagnosisCause {
  nameBn: string;
  nameEn: string;
  likelihood: DiagnosisLikelihood;
  signsBn: string;
  signsEn: string;
}

export interface DiagnoseResult {
  possibleCauses: DiagnosisCause[];
  actionsBn: string[];
  actionsEn: string[];
  seeOfficer: boolean;
  unclear: boolean;
  unclearReasonBn: string | null;
  unclearReasonEn: string | null;
  cropKey: string | null;
  constrainedToVerifiedList: boolean;
  disclaimer: { en: string; bn: string };
}

export interface AdvisorAskResult {
  answer: string;
  language: SupportedLanguage;
  grounded: boolean;
  escalated: boolean;
  escalationReason?: string;
  /** Agentic routing: the intent the server classified the question as. */
  intent?: string;
  sources: AdvisorSource[];
  dataGaps: string[];
  disclaimer: { en: string; bn: string };
  /** Token-optimization / RAG audit metadata (model, routing, cache...). */
  meta?: {
    modelUsed?: string;
    routingTier?: 'cheap' | 'standard';
    routingReason?: string;
    contextCache?: string;
    retrievalMode?: string;
    rerankMode?: string;
    hydeUsed?: boolean;
    historyTurnsKept?: number;
    historyTurnsOmitted?: number;
  };
}

export interface CropCatalogEntry {
  key: string;
  nameEn: string;
  nameBn: string;
  aliases: string[];
  kcInitial?: number;
  kcMid?: number;
  kcEnd?: number;
  rotationAvailable: boolean;
  fertilizerDoseAvailable: boolean;
}

/** Round 2, Phase B (point 9): market outlook for one crop, served by
 *  GET /api/market/crops/:key (built by the B1 market track — real contract). */
export interface BilingualNote {
  en: string;
  bn: string;
}







/** Round 2, Phase B2 (point 9): pest & weather-risk awareness, served by
 *  GET /api/pests?crop=<key>. */
export interface PestRiskInfo {
  name: string;
  nameBn: string;
  window: string;
  windowBn: string;
  note: string;
  noteBn: string;
}

export interface CropWeatherRiskInfo {
  type: RiskType;
  note: string;
  noteBn: string;
}

export interface CropPestRisks {
  crop: string;
  cropName: string;
  cropNameBn: string;
  pests: PestRiskInfo[];
  weatherRisks: CropWeatherRiskInfo[];
}

export type CropAreaUnit = 'decimal' | 'bigha';

export type CropTaskType = 'irrigation' | 'fertilizer' | 'pesticide' | 'observation' | 'other';

export type CropSeason = 'kharif1' | 'kharif2' | 'rabi';

export type CareLogType = 'fertilizer' | 'irrigation' | 'pesticide' | 'observation' | 'other';

export interface CropNextTask {
  type: CropTaskType;
  date: string;
  note?: string;
}

export interface FarmCropEntry {
  id?: string;
  _id?: string;
  name: string;
  variety?: string;
  areaValue?: number;
  areaUnit?: CropAreaUnit;
  plantingDate?: string;
  stage?: CropStage;
  expectedHarvestDate?: string;
  nextTask?: CropNextTask;
}

export interface ArchivedCrop {
  name: string;
  variety?: string;
  areaValue?: number;
  areaUnit?: CropAreaUnit;
  plantingDate?: string;
  harvestDate: string;
  season: CropSeason;
  year: number;
}

export interface CropCareLog {
  id?: string;
  _id?: string;
  farm: string;
  cropId: string;
  cropName: string;
  author: string;
  type: CareLogType;
  date: string;
  note?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CropCareLogInput {
  type: CareLogType;
  date?: string;
  note?: string;
}

/** Farm expense–income ledger (খরচ-আয় হিসাব) — farmer-entered amounts only. */
export type LedgerEntryType = 'expense' | 'income';
export type LedgerExpenseCategory =
  | 'land_preparation'
  | 'ploughing'
  | 'seed'
  | 'fertilizer'
  | 'pesticide'
  | 'irrigation'
  | 'labour'
  | 'transport'
  | 'land_rent'
  | 'other';
/** 'sale' = crop sale (kept for existing entries); 'straw_sale' = straw sale. */
export type LedgerIncomeCategory = 'sale' | 'straw_sale' | 'other';
export type LedgerCategory = LedgerExpenseCategory | LedgerIncomeCategory;

export interface LedgerEntry {
  id: string;
  farm: string;
  cropKey?: string;
  type: LedgerEntryType;
  category: LedgerCategory;
  amountTk: number;
  date: string;
  note?: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LedgerCropTotals {
  cropKey: string;
  totalExpense: number;
  totalIncome: number;
  net: number;
  entryCount: number;
}

export interface LedgerSummary {
  totalExpense: number;
  totalIncome: number;
  net: number;
  expenseByCategory: Partial<Record<LedgerExpenseCategory, number>>;
  incomeByCategory: Partial<Record<LedgerIncomeCategory, number>>;
  byCrop?: LedgerCropTotals[];
  entryCount: number;
}

export interface FarmLedger {
  entries: LedgerEntry[];
  summary: LedgerSummary;
}

export interface LedgerEntryInput {
  type: LedgerEntryType;
  category: LedgerCategory;
  amountTk: number;
  date?: string;
  cropKey?: string;
  note?: string;
}

/** One transparent component of an indicative farm-card score. */
export interface ScoreComponent {
  key: string;
  points: number;
  maxPoints: number;
  detail: Record<string, number>;
}

/**
 * Credit-readiness estimate (GET /farms/:id/credit-readiness) — computed
 * only from the farmer's own records; not a loan decision.
 */
export interface CreditReadiness {
  farmId: string;
  score: number;
  maxScore: number;
  band: 'building' | 'developing' | 'strong';
  components: ScoreComponent[];
  computedAt: string;
}

/**
 * Indicative sustainability score (GET /farms/:id/sustainability) from
 * self-reported practices + MODIS NDVI. `maxScore` is below 100 when NDVI
 * data is unavailable — missing data is omitted, never scored as zero.
 * Not a carbon measurement and not carbon credits.
 */
export interface SustainabilityScore {
  farmId: string;
  score: number;
  maxScore: number;
  band: 'starting' | 'growing' | 'strong';
  components: ScoreComponent[];
  practices: SustainabilityPractice[];
  ndvi: {
    available: boolean;
    meanNdvi: number | null;
    trend: number | null;
    observations: number;
    sourceName: string;
    retrievedAt: string;
  };
  computedAt: string;
}

export type FarmCropInput = FarmCropEntry;

export interface OfficerFarmSummary {
  farm: Farm;
  owner: {
    name?: string;
    email?: string;
    phone?: string;
    district?: string;
    language?: string;
  };
  contactName?: string;
  contactPhone?: string;
  highestRiskLevel?: string | null;
  levels?: Record<string, string>;
  evaluatedAt?: string | null;
}

/** Crop Market (Round 2, Phase B1) — mirrors server/src/data/marketData.ts. */
export interface MarketBilingualText {
  en: string;
  bn: string;
}

export interface MarketLatestPrice {
  item: string;
  itemBn: string;
  low: number;
  high: number;
  currency: 'BDT';
  unit: string;
  market: string;
  marketLevel: 'retail' | 'wholesale';
  priceDate: string;
  source: string;
  sourceUrl: string;
}

export interface MarketCropSummary {
  key: string;
  nameEn: string;
  nameBn: string;
  imageSlug: string | null;
  catalogKey: string | null;
  latestPrice: MarketLatestPrice | null;
  /** Same headline item at each level; null = board publishes none. */
  retailPrice: MarketLatestPrice | null;
  wholesalePrice: MarketLatestPrice | null;
  priceFormNote: MarketBilingualText | null;
  demandNow: { level: 'high' | 'moderate' | 'low' | 'seasonal'; note: MarketBilingualText };
  hasEstimate: boolean;
}

/**
 * One dated headline-price history point (mirrors
 * server/src/data/marketHistory.ts). Every point is a published board
 * price with its own stamps; the list grows by one point per approved
 * weekly refresh. Empty for crops with no published board price.
 */
export interface MarketPriceHistoryPoint {
  item: string;
  itemBn: string;
  low: number;
  high: number;
  currency: 'BDT';
  unit: string;
  market: string;
  marketLevel: 'retail' | 'wholesale';
  source: string;
  sourceUrl: string;
  priceDate: string;
  retrievedAt: string;
}

/** Raw board entry as served in detail.priceEntries — uses priceLow/priceHigh. */
export interface MarketPriceEntry {
  item: string;
  itemBn: string;
  group: string;
  priceLow: number;
  priceHigh: number;
  currency: 'BDT';
  unit: string;
  market: string;
  marketLevel: 'retail' | 'wholesale';
  source: string;
  sourceUrl: string;
  priceDate: string;
  retrievedAt: string;
  note?: string;
  headline?: boolean;
}

export interface MarketEstimate {
  isEstimate: true;
  basePrice: {
    low: number;
    high: number;
    unit: string;
    marketLevel: 'retail' | 'wholesale';
    market: string;
    priceDate: string;
    source: string;
  };
  horizons: Array<{
    monthsAhead: 2 | 3;
    direction: 'up' | 'down' | 'flat' | 'mixed';
    low: number;
    high: number;
    unit: string;
  }>;
  appliedBands: { band2m: [number, number]; band3m: [number, number] };
  methodNote: string;
  confidence: 'low' | 'medium';
  seasonalBasis: string;
}

export interface MarketCostAnchor {
  item: string;
  figure: string;
  source: string;
  yearLabel: string | null;
  caution: string;
}

export interface MarketCropDetail {
  key: string;
  nameEn: string;
  nameBn: string;
  imageSlug: string | null;
  catalogKey: string | null;
  priceFormNote: MarketBilingualText | null;
  latestPrice: MarketLatestPrice | null;
  retailPrice: MarketLatestPrice | null;
  wholesalePrice: MarketLatestPrice | null;
  priceHistory: MarketPriceHistoryPoint[];
  priceEntries: MarketPriceEntry[];
  relatedEntries: MarketPriceEntry[];
  excludedEntriesNote: MarketBilingualText | null;
  estimate: MarketEstimate | null;
  seasonality: {
    direction: MarketBilingualText;
    verifiedSeries: string | null;
    basis: string;
    generalPattern: MarketBilingualText;
  };
  availabilityNote: MarketBilingualText;
  demandNow: { level: 'high' | 'moderate' | 'low' | 'seasonal'; note: MarketBilingualText };
  regionalDemand: MarketBilingualText;
  nationalDemand: MarketBilingualText;
  exportInfo: {
    group: string | null;
    groupValueUSD: number | null;
    groupNote: string | null;
    fiscalYear: string;
    totalAgriculturalUSD: number;
    topDestinations: Array<{ country: string; valueUSD: number | null }>;
    source: string;
    generalNote: MarketBilingualText;
  };
  importInfo: { level: 'high' | 'partial' | 'low' | 'none'; note: MarketBilingualText; source: string };
  costAnchor: {
    available: boolean;
    anchors: MarketCostAnchor[];
    indicativeMargin: {
      figure: string;
      source: string;
      yearLabel: string;
      caution: string;
    } | null;
  };
  dataNotes: MarketBilingualText[];
}

// Round 2 integration: the planning panel consumes the market track's
// canonical detail type — these aliases keep the B2 names working.
export type CropMarketPrice = MarketLatestPrice;
export type CropMarketEstimateHorizon = MarketEstimate['horizons'][number];
export type CropMarketEstimate = MarketEstimate;
export type CropMarketExportInfo = MarketCropDetail['exportInfo'];
export type CropMarketDemand = MarketCropDetail['demandNow'];
export type CropMarketInfo = MarketCropDetail;

// 7-day weather forecast (Open-Meteo) — a labelled forecast of the coming
// days for the district centroid, separate from NASA POWER observed data.
// Null values mean the source provided no value; they are never filled in.
export interface ForecastDay {
  date: string;
  precipMm: number | null;
  precipProb: number | null;
  tempMax: number | null;
  tempMin: number | null;
  windMax: number | null;
  /** Maximum wind gust at 10 m, km/h (null/absent when not provided). */
  windGustMax?: number | null;
}

export interface DistrictForecast {
  source: string;
  retrievedAt: string;
  district: string;
  districtBn: string;
  days: ForecastDay[];
}

// Yield estimator (plan 2): verified BBS average yield per acre.
export interface CropYieldInfo {
  cropKey: string;
  available: boolean;
  sourceYear: string;
  bandPercent: number;
  methodNote: string;
  variants: Array<{
    variantKey: string | null;
    nameEn: string;
    nameBn: string;
    kgPerAcre: number;
  }>;
  formNote: { bn: string; en: string } | null;
  incomePrice: {
    low: number;
    high: number;
    currency: 'BDT';
    unit: string;
    priceDate: string;
    marketLevel: string;
    source: string;
  } | null;
}

// Web Push notifications. configured:false until VAPID keys are set on the
// server — the settings toggle then shows an honest unavailable state.
export interface PushPublicKey {
  configured: boolean;
  publicKey?: string;
}

export interface PushTestResult {
  configured: boolean;
  subscriptions: number;
  sent: number;
}

/* Round-3 track E — insights (forecasting, anomaly, clustering) + viz. */
export interface MarketPriceForecast {
  cropKey: string;
  isEstimate: true;
  unit: string | null;
  currency: string | null;
  market: string | null;
  marketLevel: string | null;
  history: Array<{ date: string; low: number; high: number; mid: number; source: string }>;
  forecast:
    | {
        status: 'insufficient_history';
        isEstimate: true;
        method: 'holt_linear_trend';
        dataPoints: number;
        spanDays: number;
        minDataPoints: number;
        minSpanDays: number;
        points: [];
      }
    | {
        status: 'ok';
        isEstimate: true;
        method: 'holt_linear_trend';
        dataPoints: number;
        spanDays: number;
        residualStdDev: number;
        confidence: 'low' | 'medium';
        points: Array<{
          date: string;
          horizonDays: number;
          estimate: number;
          lower: number;
          upper: number;
        }>;
      };
}

export interface YieldList {
  sourceYear: string;
  bandPercent: number;
  crops: Array<{
    cropKey: string;
    variants: Array<{
      variantKey: string | null;
      nameEn: string;
      nameBn: string;
      kgPerAcre: number;
    }>;
  }>;
}

export interface FarmAnomalies {
  farmId: string;
  available: boolean;
  reason: string | null;
  ndvi: {
    status: 'ok' | 'insufficient_observations';
    method: 'median_mad_modified_z';
    observations: number;
    minObservations?: number;
    median?: number;
    mad?: number;
    anomalies: Array<{
      date: string;
      ndvi: number;
      direction: 'below_typical' | 'above_typical';
      modifiedZ: number | null;
    }>;
    sourceName: string;
    sourceUrl: string;
  } | null;
  weather: {
    status: 'ok' | 'unavailable';
    source: string;
    recentWindow: { startDate: string; endDate: string };
    baselineYears: number;
    deviations: Array<{
      variable: 'tempMax' | 'precip';
      recentMean: number;
      baselineMean: number;
      baselineStdDev: number;
      zScore: number;
      flagged: boolean;
      recentDays: number;
      baselineDays: number;
    }>;
  } | null;
}

export interface OfficerSegments {
  status: 'ok' | 'insufficient_farms';
  method: 'k_means';
  farmCount: number;
  minFarms?: number;
  k?: number;
  features?: string[];
  iterations?: number;
  segments: Array<{
    cluster: number;
    farmCount: number;
    avgRiskRank: number;
    avgSizeInDecimal: number | null;
    avgCropCount: number;
    topDistricts: Array<{ district: string; count: number }>;
    topCrops: Array<{ crop: string; count: number }>;
    riskLevels: { unknown: number; low: number; moderate: number; high: number };
  }>;
  byDistrict: Array<{ district: string; count: number }>;
  byCrop: Array<{ crop: string; count: number }>;
  byRiskLevel: { unknown: number; low: number; moderate: number; high: number };
}

export interface RiskTrajectory {
  district: string;
  districtBn: string;
  isEstimate: true;
  method: 'heuristic_thresholds_on_open_meteo_forecast';
  days: Array<{
    date: string;
    heat: 'low' | 'moderate' | 'high' | 'unknown';
    heavyRain: 'low' | 'moderate' | 'high' | 'unknown';
    coldWave: 'low' | 'moderate' | 'high' | 'unknown';
    overall: 'low' | 'moderate' | 'high' | 'unknown';
  }>;
}

/** Round-4 Track B: officer/admin analytics (GET /api/officer/analytics). */
export interface OfficerAnalytics {
  generatedAt: string;
  cached: boolean;
  scopeDistrict: string | null;
  totals: {
    farms: number;
    farmers: number;
    districts: number;
    crops: number;
    highRiskFarms: number;
    farmsWithRiskData: number;
  };
  districts: Array<{
    district: string;
    farms: number;
    farmers: number;
    crops: number;
    topCrops: Array<{ crop: string; farms: number }>;
    highRiskFarms: number;
    farmsWithRiskData: number;
  }>;
  program: {
    adviceGiven: number;
    adviceEscalated: number;
    communityPosts: number;
    officerAdvicePosts: number;
    communityComments: number;
    officerReplies: number;
    farmerMessages: number;
  };
  source: string;
}

/** Round-4 Track B: weather-index illustration (GET /api/officer/weather-index). */
export interface WeatherIndex {
  generatedAt: string;
  cached: boolean;
  scopeDistrict: string | null;
  farmCount: number;
  snapshotCount: number;
  truncated: boolean;
  districts: Array<{
    district: string;
    farmCount: number;
    observations: number;
    periodStart: string | null;
    periodEnd: string | null;
    perils: Record<
      'heat' | 'heavy_rain' | 'drought' | 'cold_wave',
      { assessed: number; triggers: number; triggerRatePct: number | null }
    >;
    indexScore: number | null;
    avgRainfall7dMm: number | null;
    maxRainfall7dMm: number | null;
    avgTmaxC: number | null;
    maxConsecutiveDryDays: number | null;
  }>;
  thresholds: {
    heavyRainMmPerDay: number;
    heatC: number;
    drySpellDays: number;
    coldWaveC: number;
  };
  formula: string;
  source: string;
  disclaimer: string;
}

/* Marketplace (Round 4, track C) — dealer / crop-sale / equipment-rental
 * listings. All listings and prices are user-entered; nothing is seeded. */
export type MarketplaceType = 'dealer' | 'sale' | 'equipment';
export type MarketplaceStatus = 'pending' | 'approved' | 'hidden';
export type MarketplaceRequestKind = 'order' | 'interest' | 'booking';

export interface MarketplaceProduct {
  name: string;
  priceTk?: number;
  unit?: string;
}

export interface MarketplaceListing {
  id: string;
  type: MarketplaceType;
  owner: string | { id: string; name: string; role: UserRole; district?: string };
  title: string;
  district: string;
  phone?: string;
  description?: string;
  products: MarketplaceProduct[];
  crop?: string;
  quantity?: number;
  quantityUnit?: string;
  expectedPriceTk?: number;
  dailyRateTk?: number;
  media?: { type: 'photo'; dataUrl?: string; url?: string } | null;
  status: MarketplaceStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceListingInput {
  type: MarketplaceType;
  title: string;
  district: string;
  phone?: string;
  description?: string;
  products?: MarketplaceProduct[];
  crop?: string;
  quantity?: number;
  quantityUnit?: string;
  expectedPriceTk?: number;
  dailyRateTk?: number;
  media?: { type: 'photo'; dataUrl: string } | null;
}

export interface MarketplaceRequest {
  id: string;
  listing: string | { id: string; title?: string; type?: MarketplaceType; district?: string };
  toUser: string | { id: string; name?: string; district?: string };
  fromUser: string | { id: string; name?: string; district?: string };
  kind: MarketplaceRequestKind;
  message: string;
  contactPhone?: string;
  status: 'new' | 'done';
  createdAt: string;
  updatedAt: string;
}

// Live capability registry (GET /api/system/capabilities, public).
export interface Capability {
  id: string;
  name: string;
  category: string;
  visibleAt: string;
  honestNote: string;
}

export interface CapabilityRegistry {
  generatedAt: string;
  count: number;
  capabilities: Capability[];
  notClaimed: string[];
}

/** আমার পরিকল্পনা — admin-only private plan gallery entry. */
export type AdminPlanStatus = 'planned' | 'in_progress' | 'completed';
export interface AdminPlan {
  id: string;
  owner: string;
  title: string;
  body: string;
  status: AdminPlanStatus;
  photo: { type: 'photo'; dataUrl?: string; url?: string } | null;
  pdfUrl: string | null;
  videoUrl: string | null;
  progressPercent: number;
  deadline: string | null;
  assignee: string | null;
  tags: string[];
  costAmount: number | null;
  researchLinks: { label: string; url: string }[];
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface AdminPlanInput {
  title: string;
  body?: string;
  status?: AdminPlanStatus;
  photoDataUrl?: string | null;
  pdfUrl?: string | null;
  videoUrl?: string | null;
  progressPercent?: number;
  deadline?: string | null;
  assignee?: string | null;
  tags?: string[];
  costAmount?: number | null;
  researchLinks?: { label: string; url: string }[];
}

/* In-app notifications (navbar bell). */
export type NotificationType =
  | 'announcement'
  | 'officer_reply'
  | 'officer_advice'
  | 'risk_alert'
  | 'crop_task'
  | 'market_update'
  | 'system';

export interface AppNotification {
  id: string;
  audience: 'user' | 'all' | 'district';
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  district?: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationFeed {
  items: AppNotification[];
  unreadCount: number;
}

export interface AnnouncementInput {
  audience: 'all' | 'district';
  district?: string;
  title: string;
  body: string;
  link?: string;
}

/** Browser error report shown to admins (message/stack/url only). */
export interface AdminClientError {
  id: string;
  kind: 'error' | 'unhandledrejection';
  message: string;
  stack: string | null;
  url: string;
  createdAt: string;
}

export interface OfficerResponseBucket {
  threads: number;
  answered: number;
  unanswered: number;
  /** Null when no thread was answered yet — never a fabricated average. */
  avgFirstResponseMs: number | null;
}

export interface VectorReingestStatus {
  state: 'idle' | 'running' | 'done' | 'partial' | 'failed';
  configured: boolean;
  total: number;
  embedded: number;
  skipped: number;
  duplicatesSkipped: number;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
}

export interface OfficerResponseStats {
  overall: OfficerResponseBucket;
  byDistrict: Array<OfficerResponseBucket & { district: string }>;
  byOfficer: Array<
    OfficerResponseBucket & { officerId: string; name: string | null; district: string | null }
  >;
}
