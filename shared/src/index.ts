// Shared domain definitions for AgroMind Climate Coach

/** Hard cap for an uploaded photo: ~2 MB of decoded image data.
 *  Single source of truth for client downscaling and every server
 *  route that accepts a photo (community, marketplace, admin plans,
 *  diagnosis/OCR). */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

export type UserRole = 'farmer' | 'officer' | 'admin';
export type SupportedLanguage = 'bn' | 'en';
export type RiskLevel = 'low' | 'moderate' | 'high' | 'unknown';
export type AssessedRiskLevel = 'low' | 'moderate' | 'high';
export type RiskType = 'heat' | 'heavy_rain' | 'drought' | 'cold_wave';
export type CropStage = 'sowing' | 'vegetative' | 'flowering' | 'ripening' | 'harvest';
export type VerificationStatus = 'verified' | 'needs_verification';
export type AdviceFeedbackChoice = 'yes' | 'no' | 'partly';

export interface GeoLocation {
  type: 'Point';
  coordinates: [number, number]; // [longitude, latitude]
}

export interface UserConsent {
  dataProcessing: boolean;
  acceptedAt: Date | string;
}

export interface IUser {
  id?: string;
  _id?: string;
  name: string;
  email: string;
  passwordHash?: string;
  role: UserRole;
  language: SupportedLanguage;
  phone?: string;
  district?: string;
  consent: UserConsent;
  officerApproved?: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface ICrop {
  name: string;
  variety?: string;
  plantingDate?: Date | string;
  stage?: CropStage;
}

export interface ISoilTest {
  ph?: number;
  organicMatterPercent?: number;
  nitrogenPpm?: number;
  phosphorusPpm?: number;
  potassiumPpm?: number;
  testedAt?: Date | string;
  /** Lab / source note exactly as the farmer recorded it (e.g. lab name). */
  sourceNote?: string;
}

/** Self-reported sustainable practices the farmer can tick for a farm. */
export type SustainabilityPractice =
  | 'organic_manure'
  | 'crop_rotation'
  | 'reduced_tillage'
  | 'tree_planting'
  | 'cover_crops'
  | 'integrated_pest_management';

export interface IFarm {
  id?: string;
  _id?: string;
  owner: string; // User ID
  ownerName?: string;
  ownerPhone?: string;
  name: string;
  location: GeoLocation;
  /** How the stored coordinates were chosen: GPS pinpoint, map pin, or district centroid. */
  locationSource?: 'gps' | 'map' | 'district';
  district: string;
  upazila: string;
  sizeInDecimal?: number;
  crop: ICrop;
  crops?: IFarmCropEntry[];
  cropHistory?: IArchivedCrop[];
  soilType?: string;
  soilTest?: ISoilTest;
  sustainabilityPractices?: SustainabilityPractice[];
  waterSource?: string;
  notes?: string;
  assignedOfficer?: string; // User ID
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface IKnowledgeSource {
  id?: string;
  _id?: string;
  title: string;
  publisher: string;
  url: string;
  retrievedAt: Date | string;
  license?: string;
  language: SupportedLanguage;
  status: VerificationStatus;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface IKnowledgeChunk {
  id?: string;
  _id?: string;
  source: string; // KnowledgeSource ID
  text: string;
  language: SupportedLanguage;
  crop: string;
  topic: string;
  riskTypes: RiskType[];
  cropStage?: CropStage;
  status: VerificationStatus;
  tags: string[];
  metadata?: Record<string, unknown>;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface IWeatherCache {
  id?: string;
  _id?: string;
  locationKey: string; // formatted "lat,lng" e.g. "23.81,90.41"
  parameters: string[];
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  data: Record<string, unknown>;
  fetchedAt: Date | string;
  source: 'NASA POWER';
}

export interface IRiskDataSource {
  name: string;
  retrievedAt: Date | string;
  locationKey?: string;
  url?: string;
  type?: 'weather' | 'rule';
}

export interface IRiskSnapshot {
  id?: string;
  _id?: string;
  farm: string; // Farm ID
  computedAt: Date | string;
  riskType: RiskType;
  level: RiskLevel;
  score: number | null; // 0 - 100, null when level is unknown
  explanation: string;
  inputs: Record<string, unknown>;
  ruleVersion: string;
  ruleId?: string;
  confidence: RiskLevel;
  dataSources: IRiskDataSource[];
  createdAt?: Date | string;
}

export interface IAdviceAction {
  text: string;
  sourceChunk?: string;
  sourceUrl?: string;
}

export interface IAdviceRecord {
  id?: string;
  _id?: string;
  farm: string; // Farm ID
  riskSnapshot: string; // RiskSnapshot ID
  language: SupportedLanguage;
  actions: IAdviceAction[];
  whyThisAdvice: string;
  confidence: RiskLevel;
  escalatedToOfficer: boolean;
  createdAt?: Date | string;
}

export interface IAdviceFeedback {
  id?: string;
  _id?: string;
  adviceRecord: string; // AdviceRecord ID
  farmer: string; // User ID
  followed: AdviceFeedbackChoice;
  note?: string;
  createdAt?: Date | string;
}

export interface IOfficerNote {
  id?: string;
  _id?: string;
  farm: string; // Farm ID
  author: string; // Officer User ID
  authorName?: string;
  authorDistrict?: string | null;
  body: string;
  createdAt?: Date | string;
}

export interface IFarmerNote {
  id?: string;
  _id?: string;
  farm: string; // Farm ID
  author: string; // Farmer User ID
  body: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export type CropAreaUnit = 'decimal' | 'bigha';
export type CropTaskType = 'irrigation' | 'fertilizer' | 'pesticide' | 'observation' | 'other';
export type CropSeason = 'kharif1' | 'kharif2' | 'rabi';
export type CareLogType = 'fertilizer' | 'irrigation' | 'pesticide' | 'observation' | 'other';
export interface ICropNextTask { type: CropTaskType; date: string | Date; note?: string; }
export interface IFarmCropEntry { id?: string; _id?: string; name: string; variety?: string; areaValue?: number; areaUnit?: CropAreaUnit; plantingDate?: string | Date; stage?: CropStage; expectedHarvestDate?: string | Date; nextTask?: ICropNextTask; }
export interface IArchivedCrop { name: string; variety?: string; areaValue?: number; areaUnit?: CropAreaUnit; plantingDate?: string | Date; harvestDate: string | Date; season: CropSeason; year: number; }
export interface ICropCareLog { id?: string; _id?: string; farm: string; cropId: string; cropName: string; author: string; type: CareLogType; date: string | Date; note?: string; createdAt?: Date | string; updatedAt?: Date | string; }

export type SupportReportCategory = 'app' | 'advice' | 'weather' | 'other' | 'password_reset';

export type SupportReportStatus = 'open' | 'in_progress' | 'resolved';

export interface ISupportReport {
  id?: string;
  _id?: string;
  user: string;
  category: SupportReportCategory;
  /** Account email, set on password-reset requests from the login page. */
  email?: string;
  message: string;
  status: SupportReportStatus;
  adminNote?: string;
  handledBy?: string;
  handledAt?: Date | string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export type OfficerMessageSender = 'farmer' | 'officer';

export interface IOfficerMessage {
  id?: string;
  _id?: string;
  farm: string;
  farmer: string;
  officer?: string | null;
  senderRole: OfficerMessageSender;
  body: string;
  /** When the recipient opened the thread; null while unread. */
  readAt?: Date | string | null;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface IOfficerContact {
  id: string;
  name: string;
  phone?: string;
  district?: string;
  assigned: boolean;
}

export interface IOfficerMessageThread {
  farmId: string;
  farmName: string;
  district: string;
  messageCount: number;
  lastMessage: IOfficerMessage | null;
}

export type CommunitySection = 'general' | 'officer-advice';
export type CommunityScope = 'all' | 'region';
export type CommunityMediaType = 'photo' | 'video';
export type IncentiveStatus = 'none' | 'requested' | 'reviewing' | 'arranged';

export interface ICommunityMedia {
  type: CommunityMediaType;
  /** Photos: base64 data URL (validated server-side, ~2 MB cap) when
   *  object storage is not configured. */
  dataUrl?: string;
  /** Videos: external link only. Photos: display URL. For B2-stored
   *  photos this is a fresh presigned GET URL generated per read
   *  (private bucket) or the public URL when B2_PUBLIC_URL is set —
   *  it is never persisted for key-backed photos. */
  url?: string;
  /** Photos stored in Backblaze B2: the object key persisted in
   *  MongoDB. Server-side only; stripped from API responses, which
   *  carry a fresh `url` instead. */
  key?: string;
}

export interface ICommunityAuthor {
  id: string;
  name: string;
  role: UserRole;
  district?: string;
  /**
   * Live approval flag from the author account. The "verified officer"
   * badge may only be shown when role is 'officer' AND this is true —
   * an unapproved officer-role account must never be badged.
   */
  officerApproved?: boolean;
}

export interface ICommunityPost {
  id?: string;
  _id?: string;
  author: string | ICommunityAuthor;
  authorRole: UserRole;
  authorDistrict?: string;
  section: CommunitySection;
  scope: CommunityScope;
  /** Canonical district for region-scoped posts (= author's district). */
  district?: string;
  text: string;
  media?: ICommunityMedia | null;
  isDisasterReport: boolean;
  incentiveStatus: IncentiveStatus;
  /** Pinned by an approved officer or admin; pinned posts sort first. */
  pinned?: boolean;
  pinnedBy?: string | ICommunityAuthor | null;
  pinnedAt?: Date | string | null;
  commentCount?: number;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface ICommunityComment {
  id?: string;
  _id?: string;
  post: string;
  author: string | ICommunityAuthor;
  authorRole: UserRole;
  text: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface IBacktestAlert {
  date: string;
  riskType: RiskType;
  level: RiskLevel;
  ruleId: string;
}

export interface IBacktestRun {
  id?: string;
  _id?: string;
  farm: string; // Farm ID
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  alerts: IBacktestAlert[];
  dataSource: string;
  dataSourceUrl?: string;
  ruleVersion: string;
  retrospective: boolean;
  daysEvaluated: number;
  daysMissing: number;
  createdAt?: Date | string;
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

export interface IRotationSequenceItem {
  cropName: string;
  cropKey?: string;
  variety?: string;
  startMonth: number; // 1-12
  endMonth: number; // 1-12
  waterNeedSource?: string;
}

export interface IRotationPlan {
  id?: string;
  _id?: string;
  farm: string; // Farm ID
  name: string;
  sequence: IRotationSequenceItem[];
  priority?: RotationPriority;
  constraints?: {
    irrigationAccess?: IrrigationAccess;
    machinery?: MachineryAccess;
  };
  origin: 'farmer' | 'suggested';
  knowledgeChunk?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface IRotationEvidenceCard {
  id: string;
  label: EvidenceLabel;
  title: string;
  detail: string;
  sourceName?: string;
  sourceUrl?: string;
  retrievedAt?: Date | string;
  localVerificationRisk?: string;
}

export interface IRotationNdviObservation {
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

export interface IRotationScorecardAxis {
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

export interface IRotationScorecard {
  axes: IRotationScorecardAxis[];
}

export interface IRotationScenarioInput {
  rainfallChangePercent: number;
  temperatureChangeC: number;
}

export interface IRotationScenarioResult {
  hypothetical: true;
  labelEn: string;
  labelBn: string;
  scenario: IRotationScenarioInput;
  evaluation: IRotationEvaluation;
}

export interface IRotationStressYear {
  year: number;
  outcome: RotationOutcome;
  evaluated: boolean;
  alertCount: number;
  alerts: IBacktestAlert[];
  reason?: string;
}

export interface IRotationCropStress {
  cropKey: string;
  cropName: string;
  yearsEvaluated: number;
  yearsHeld: number;
  yearsAtRisk: number;
  yearsFailed: number;
  heldRatio: number;
  years: IRotationStressYear[];
}

export interface IRotationWaterBudget {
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

export interface IRotationEvaluation {
  id?: string;
  _id?: string;
  farm: string; // Farm ID
  rotationPlan: string; // RotationPlan ID
  evaluatedAt: Date | string;
  reliability: ReliabilityLabel;
  reliabilityScore: number;
  confidence: ReliabilityLabel;
  confidenceReason: string;
  yearsEvaluated: number;
  yearsHeld: number;
  yearsAtRisk: number;
  yearsFailed: number;
  cropStress: IRotationCropStress[];
  waterBudget: IRotationWaterBudget[];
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
    observations?: IRotationNdviObservation[];
  };
  scorecard?: IRotationScorecard;
  evidenceCards: IRotationEvidenceCard[];
  dataGaps: string[];
  sensitivityNote: {
    code: string;
    params: Record<string, number | string>;
    textEn: string;
    textBn: string;
  };
  dataSources: IRiskDataSource[];
  ruleVersion: string;
  retrospective: boolean;
  createdAt?: Date | string;
}

export interface IRotationSuggestion {
  id: string;
  name: string;
  nameBn?: string;
  sequence: IRotationSequenceItem[];
  baseline: boolean;
  cropsPerYear: number;
  waterDemandScore: number;
  soilBenefit: number;
  irrigationDependence: number;
  rationaleEn: string;
  rationaleBn: string;
  evidence: IRotationEvidenceCard[];
  dataGaps: string[];
}

export interface IRotationSuggestResponse {
  baseline: IRotationSuggestion;
  alternatives: IRotationSuggestion[];
  needsVerification: Array<{ cropKey: string; cropName: string; reason: string }>;
  rankingBasis: RotationPriority;
  constraints: {
    irrigationAccess?: IrrigationAccess;
    machinery?: MachineryAccess;
  };
  noteEn: string;
  noteBn: string;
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

export interface IFertilizerNutrientComposition {
  N?: number;
  P?: number;
  K?: number;
  S?: number;
  Ca?: number;
  Mg?: number;
  Zn?: number;
  B?: number;
  Mn?: number;
  Mo?: number;
}

export interface IFertilizerProduct {
  id: string;
  name: string;
  nameBn: string;
  formula: string;
  category: FertilizerCategory;
  selectable: boolean;
  availabilityNote?: string;
  composition?: IFertilizerNutrientComposition;
  compositionSourceId?: string;
}

export interface IFertilizerSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  retrievedAt: string;
  status: VerificationStatus;
}

export interface IFertilizerRule {
  id: string;
  kind: 'pair' | 'application' | 'crop';
  productIds?: string[];
  productGroups?: [string[], string[]];
  fieldCondition?: FertilizerFieldCondition;
  cropKeys?: string[];
  status: Exclude<FertilizerCompatibilityStatus, 'unknown'>;
  titleEn: string;
  titleBn: string;
  explanationEn: string;
  explanationBn: string;
  quote?: string;
  sourceId: string;
}

export interface IFertilizerPairResult {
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
  source?: IFertilizerSource;
  localVerificationRisk?: string;
}

export interface IFertilizerApplicationCaution {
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
  source: IFertilizerSource;
  localVerificationRisk?: string;
}

export interface IFertilizerCropGuidance {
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
  source: IFertilizerSource;
  localVerificationRisk?: string;
}

export interface IFertilizerCompatibilityResult {
  status: FertilizerCompatibilityStatus;
  pairs: IFertilizerPairResult[];
  applicationCautions: IFertilizerApplicationCaution[];
  cropGuidance: IFertilizerCropGuidance[];
  unknownPairs: number;
  sources: IFertilizerSource[];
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

export interface IFertilizerProductsResponse {
  products: IFertilizerProduct[];
  cropGuidance: IFertilizerCropGuidance[];
  disclaimer: { en: string; bn: string };
  ruleVersion: string;
}

export type LccEstablishment = 'transplanted' | 'direct_seeded';
export type LccStatus = 'below_critical' | 'within_critical' | 'above_critical' | 'not_applicable';

export interface ILccReadingInput {
  averageReading: number;
  establishment: LccEstablishment;
  growthStage: string;
}

export interface ILccReadingResult {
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

export type FertilizerSoilLevel = 'optimum' | 'medium' | 'low' | 'very_low';
export type FertilizerDoseSeason = 'boro' | 'aus' | 'aman';
export type FertilizerNutrientSymbol = 'N' | 'P' | 'K' | 'S' | 'Mg' | 'Zn' | 'B' | 'Mo';

export interface IFertilizerNutrientRange {
  min: number;
  max: number;
}

export interface IFertilizerDoseRow {
  soilLevel: FertilizerSoilLevel;
  nutrients: Partial<Record<FertilizerNutrientSymbol, IFertilizerNutrientRange>>;
}

export interface IFertilizerDoseStage {
  stageEn: string;
  stageBn: string;
  timingEn: string;
  timingBn: string;
  nutrients: FertilizerNutrientSymbol[];
}

export interface IFertilizerDoseWarning {
  textEn: string;
  textBn: string;
  /** FRG 2024 page the warning is taken from (source label). */
  page: number;
  sourceId: string;
}

export interface IFertilizerDoseTable {
  cropKey: string;
  cropNameEn: string;
  cropNameBn: string;
  season?: FertilizerDoseSeason;
  yieldGoalEn: string;
  yieldGoalBn: string;
  soilLevels: IFertilizerDoseRow[];
  stages: IFertilizerDoseStage[];
  /** Verified do-not-use warnings only; absent when FRG gives none. */
  warnings?: IFertilizerDoseWarning[];
  sourceId: string;
  page: number;
}

export interface IFertilizerDoseProductEquivalent {
  productId: 'urea' | 'tsp' | 'mop';
  productName: string;
  productNameBn: string;
  nutrient: 'N' | 'P' | 'K';
  fraction: number;
  minKgPerHa: number;
  maxKgPerHa: number;
}

export interface IFertilizerDoseResponse {
  available: boolean;
  reason?: 'CROP_DOSE_NOT_AVAILABLE' | 'SEASON_REQUIRED' | 'SOIL_LEVEL_REQUIRED' | 'CROP_KEY_UNRESOLVED';
  cropKey?: string;
  cropNameEn?: string;
  cropNameBn?: string;
  season?: FertilizerDoseSeason;
  soilLevel?: FertilizerSoilLevel;
  yieldGoalEn?: string;
  yieldGoalBn?: string;
  nutrientTargets?: IFertilizerDoseRow;
  productEquivalents?: IFertilizerDoseProductEquivalent[];
  stages?: IFertilizerDoseStage[];
  warnings?: IFertilizerDoseWarning[];
  source?: IFertilizerSource;
  disclaimer: { en: string; bn: string };
  ruleVersion: string;
}

export interface IAdvisorSource {
  chunkId: string;
  title: string;
  publisher: string;
  url: string;
  retrievedAt: string;
  quote: string;
}

/**
 * Phase C (Round 2): the assistant classifies every question into one of
 * these intents (Agentic routing) and answers from the matching data source
 * directly in the chat.
 */
export type AdvisorIntent =
  | 'crop_advice'
  | 'fertilizer'
  | 'disease'
  | 'weather_risk'
  | 'care_schedule'
  | 'general';

export interface IAdvisorAskInput {
  question: string;
  language: SupportedLanguage;
  cropKey?: string;
  /** Selected farm on the assistant page; enables farm-data routing. */
  farmId?: string;
  /** Recent conversation turns; server keeps a sliding window of them. */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

/** Token-optimization / RAG audit metadata (Round 3 Track A, additive). */
export interface IAdvisorAskMeta {
  modelUsed?: string;
  routingTier?: 'cheap' | 'standard';
  routingReason?: string;
  contextCache?: 'hit' | 'created' | 'disabled' | 'below_min_tokens' | 'error_fallback';
  retrievalMode?: 'keyword' | 'vector' | 'hybrid-rrf';
  rerankMode?: 'lexical-embedding' | 'lexical-only' | 'bge-cross-encoder';
  hydeUsed?: boolean;
  historyTurnsKept?: number;
  historyTurnsOmitted?: number;
}

export interface IAdvisorAskResult {
  answer: string;
  language: SupportedLanguage;
  grounded: boolean;
  escalated: boolean;
  escalationReason?: string;
  /** Agentic routing: which intent the question was classified as. */
  intent?: AdvisorIntent;
  sources: IAdvisorSource[];
  dataGaps: string[];
  disclaimer: { en: string; bn: string };
  /** How the answer was produced (model/routing/cache/retrieval audit). */
  meta?: IAdvisorAskMeta;
}

export interface IAuditLog {
  id?: string;
  _id?: string;
  actor: string; // User ID or 'system'
  action: string;
  entity: string;
  entityId?: string;
  meta?: Record<string, unknown>;
  at: Date | string;
}

export interface IUpazila {
  name: string;
  nameBn: string;
}

export interface IDistrict {
  division: string;
  district: string;
  districtBn: string;
  coordinates: {
    latitude: number;
    longitude: number;
  };
  upazilas: IUpazila[];
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: {
    code: string;
    message: string;
    details?: Array<{ field?: string; message: string }>;
    requestId?: string;
  };
  pagination?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasMore: boolean;
  };
}
