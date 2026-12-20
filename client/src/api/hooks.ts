import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { api } from './endpoints';
import { withOfflineFallback } from '@/lib/offlineCache';
import type {
  AdminAdviceRecord,
  AdminAuditEntry,
  AdminCommunityPost,
  AdminFarmDetail,
  AdminFarmListItem,
  AdminMarketOverview,
  AdminMessageThread,
  AdminMessageThreadSummary,
  AdminStats,
  AdminSupportReport,
  AdminSystemHealth,
  AiStatus,
  AdminUser,
  AdminUserOverview,
  AdviceRecord,
  AreaRiskOverview,
  CreateFarmInput,
  DistrictList,
  Farm,
  FarmNdvi,
  FarmRisk,
  FarmWeather,
  FarmerNote,
  CommunityComment,
  CommunityFeedScope,
  CommunityPost,
  CoopGroup,
  CreateCommunityPostInput,
  OfficerContact,
  OfficerMessage,
  OfficerMessageThread,
  OfficerNote,
  OfficerFarmSummary,
  OfficerAnalytics,
  AdvisorAskInput,
  CropCatalogEntry,
  MarketCropDetail,
  CropCareLog,
  CropCareLogInput,
  CropMarketInfo,
  FarmLedger,
  CreditReadiness,
  SustainabilityPractice,
  SustainabilityScore,
  LedgerEntryInput,
  CropPestRisks,
  FertilizerCompatibilityInput,
  FertilizerDoseResponse,
  FertilizerDoseSeason,
  FertilizerProductsResponse,
  FertilizerSoilLevel,
  ImpactLedger,
  KnowledgeList,
  KnowledgeRecord,
  OfficerFarmer,
  Paginated,
  RiskSnapshot,
  RotationEvaluation,
  RotationPlan,
  RotationScenarioInput,
  SuggestRotationInput,
    SupportReportInput,
  SupportedLanguage,
  CropYieldInfo,
  CreateRotationPlanInput,
  LccReadingInput,
} from './types';
import { shouldRetry } from '@/lib/api';

export const queryKeys = {
  me: ['me'] as const,
  farms: (page = 1, district?: string) => ['farms', page, district ?? 'all'] as const,
  farm: (id: string) => ['farm', id] as const,
  risk: (id: string) => ['risk', id] as const,
  ndvi: (id: string) => ['ndvi', id] as const,
  weather: (id: string, start?: string, end?: string) =>
    ['weather', id, start ?? 'default', end ?? 'default'] as const,
  advice: (id: string) => ['advice', id] as const,
  officerNotes: (id: string) => ['notes', 'officer', id] as const,
  farmerNotes: (id: string) => ['notes', 'farmer', id] as const,
  impact: (id: string) => ['impact', id] as const,
  rotationPlans: (id: string) => ['rotation', 'plans', id] as const,
  rotationPlan: (id: string, planId: string) => ['rotation', 'plan', id, planId] as const,
  rotationEvaluation: (id: string, planId: string) =>
    ['rotation', 'evaluation', id, planId] as const,
  fertilizerProducts: (id: string) => ['fertilizer', 'products', id] as const,
  fertilizerDosage: (id: string, soilLevel?: FertilizerSoilLevel, season?: FertilizerDoseSeason) =>
    ['fertilizer', 'dosage', id, soilLevel ?? 'none', season ?? 'none'] as const,
  cropCatalog: ['geo', 'crops'] as const,
  districts: ['geo', 'districts'] as const,
  marketCrops: ['market', 'crops'] as const,
  weatherForecast: (district: string) => ['weather', 'forecast', district] as const,
  marketCrop: (key: string) => ['market', 'crops', key] as const,
  cropMarket: (key: string) => ['market', 'crop', key] as const,
  cropPests: (key: string) => ['pests', key] as const,
  cropYield: (key: string) => ['yield', key] as const,
  officerFarmers: (page = 1, district?: string) => ['officer', 'farmers', page, district ?? ''] as const,
  areaRisk: (district?: string, upazila?: string) => ['officer', 'area-risk', district ?? '', upazila ?? ''] as const,
  farmRisks: (district?: string, upazila?: string) => ['officer', 'farm-risks', district ?? '', upazila ?? ''] as const,
  careLog: (farmId: string, cropId: string) => ['care-log', farmId, cropId] as const,
  ledger: (farmId: string) => ['ledger', farmId] as const,
  creditReadiness: (farmId: string) => ['credit-readiness', farmId] as const,
  sustainability: (farmId: string) => ['sustainability', farmId] as const,
  officerFarmSummary: (farmId: string) => ['officer', 'farm-summary', farmId] as const,
  knowledge: ['admin', 'knowledge'] as const,
  users: (page = 1, role?: string) => ['admin', 'users', page, role ?? 'all'] as const,
  adminStats: ['admin', 'stats'] as const,
  adminHealth: ['admin', 'system-health'] as const,
  aiStatus: ['system', 'ai-status'] as const,
  capabilities: ['system', 'capabilities'] as const,
  adminAuditLog: (page = 1, action?: string) =>
    ['admin', 'audit-log', page, action ?? 'all'] as const,
  adminFarms: (page = 1, search = '', district = '') =>
    ['admin', 'farms', page, search, district] as const,
  adminFarm: (id: string) => ['admin', 'farms', 'detail', id] as const,
  adminUserOverview: (id: string) => ['admin', 'users', 'overview', id] as const,
  adminAdvice: (page = 1, escalatedOnly = false, district = '') =>
    ['admin', 'advice', page, escalatedOnly ? 'escalated' : 'all', district] as const,
  adminThreads: (page = 1) => ['admin', 'messages', 'threads', page] as const,
  adminThread: (farmId: string) => ['admin', 'messages', 'thread', farmId] as const,
  adminSupport: (page = 1, status = '', category = '') =>
    ['admin', 'support', page, status, category] as const,
  adminCommunity: (page = 1, disasterOnly = false, reportedOnly = false) =>
    ['admin', 'community', page, disasterOnly ? 'disaster' : 'all', reportedOnly ? 'reported' : 'all'] as const,
  savedItems: ['saved-items'] as const,
  marketWatchlist: ['market', 'watchlist'] as const,
  adminMarket: ['admin', 'market-overview'] as const,
  communityPosts: (scope: string, q = '') => ['community', 'posts', scope, q] as const,
  communityComments: (postId: string) => ['community', 'comments', postId] as const,
};

const queryDefaults = {
  retry: shouldRetry,
  refetchOnWindowFocus: false,
  staleTime: 60_000,
};

export function useMe(enabled = true) {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: api.auth.me,
    enabled,
    retry: false,
    // Short stale window + focus refetch: role / officerApproved can change
    // server-side at any moment (admin approval, role change). The old
    // 5-minute stale time with no focus refetch left a newly approved
    // officer looking unapproved until a hard reload (issue 27).
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    // While an officer is waiting for approval, poll so the account becomes
    // active by itself the moment an admin approves — no re-login needed.
    refetchInterval: (query) =>
      query.state.data?.role === 'officer' && !query.state.data?.officerApproved
        ? 15_000
        : false,
  });
}

/**
 * Reflect an officer approve/revoke in every cached admin user list right
 * away, using the mutation response. Invalidation alone left the old
 * "pending" row on screen whenever the refetch was slow or failed, which
 * read as "approval did not work" (issue 27).
 */
export function applyOfficerApprovalToCache(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
  officerApproved: boolean,
): void {
  queryClient.setQueriesData<Paginated<AdminUser>>(
    { queryKey: ['admin', 'users'] },
    (previous) => {
      if (!previous || !Array.isArray(previous.data)) return previous;
      return {
        ...previous,
        data: previous.data.map((row) =>
          row.id === userId ? { ...row, officerApproved } : row,
        ),
      };
    },
  );
}

export function useFarms(page = 1, limit = 50, district?: string) {
  return useQuery<Paginated<Farm>>({
    queryKey: queryKeys.farms(page, district),
    queryFn: () =>
      withOfflineFallback(`farms:${page}:${district ?? 'all'}`, () =>
        api.farms.list({ page, limit, district }),
                          ),
    ...queryDefaults,
    placeholderData: (previous) => previous,
  });
}

export function useFarm(id: string | undefined) {
  return useQuery<Farm>({
    queryKey: queryKeys.farm(id ?? ''),
    queryFn: () => withOfflineFallback(`farm:${id}`, () => api.farms.get(id!)),
    enabled: Boolean(id),
    ...queryDefaults,
  });
}

export function useRisk(farmId: string | undefined, options?: Partial<UseQueryOptions<RiskSnapshot>>) {
  return useQuery<RiskSnapshot>({
    queryKey: queryKeys.risk(farmId ?? ''),
    queryFn: () => withOfflineFallback(`risk:${farmId}`, () => api.farms.risk(farmId!)),
    enabled: Boolean(farmId),
    ...queryDefaults,
    ...options,
  });
}

export function useWeather(farmId: string | undefined, start?: string, end?: string) {
  return useQuery<FarmWeather>({
    queryKey: queryKeys.weather(farmId ?? '', start, end),
    queryFn: () =>
      withOfflineFallback(`weather:${farmId}:${start ?? ''}:${end ?? ''}`, () =>
        api.farms.weather(farmId!, { start, end }),
                          ),
    enabled: Boolean(farmId),
    ...queryDefaults,
    staleTime: 5 * 60_000,
  });
}

/**
 * MODIS NDVI series for a farm. Composites arrive every 16 days, so the
 * data is cached for an hour; `enabled` lets the farm-detail card fetch
 * only once the farmer expands it.
 */
export function useFarmNdvi(farmId: string | undefined, enabled = true) {
  return useQuery<FarmNdvi>({
    queryKey: queryKeys.ndvi(farmId ?? ''),
    queryFn: () => api.farms.ndvi(farmId!),
    enabled: Boolean(farmId) && enabled,
    retry: shouldRetry,
    refetchOnWindowFocus: false,
    staleTime: 60 * 60_000,
  });
}

export function useAdvice(farmId: string | undefined) {
  return useQuery<AdviceRecord[]>({
    queryKey: queryKeys.advice(farmId ?? ''),
    queryFn: () => withOfflineFallback(`advice:${farmId}`, () => api.farms.advice(farmId!)),
    enabled: Boolean(farmId),
    ...queryDefaults,
  });
}

export function useDistricts() {
  return useQuery<DistrictList>({
    queryKey: queryKeys.districts,
    queryFn: api.geo.districts,
    staleTime: 24 * 60 * 60_000,
    retry: shouldRetry,
    refetchOnWindowFocus: false,
  });
}

export function useOfficerFarmers(page = 1, limit = 50, district?: string) {
  return useQuery<Paginated<OfficerFarmer>>({
    queryKey: queryKeys.officerFarmers(page, district),
    queryFn: () => api.officer.farmers({ page, limit, district }),
    ...queryDefaults,
    placeholderData: (previous) => previous,
  });
}

export function useAreaRisk(district?: string, upazila?: string) {
  return useQuery<AreaRiskOverview>({
    queryKey: queryKeys.areaRisk(district, upazila),
    queryFn: () => api.officer.areaRisk({ district, upazila }),
    ...queryDefaults,
  });
}

export function useFarmRisks(district?: string, upazila?: string) {
  return useQuery<FarmRisk[]>({
    queryKey: queryKeys.farmRisks(district, upazila),
    queryFn: () => api.officer.farmRisks({ district, upazila }),
    ...queryDefaults,
  });
}

export function useKnowledge() {
  return useQuery<KnowledgeList | KnowledgeRecord[]>({
    queryKey: queryKeys.knowledge,
    queryFn: api.admin.knowledge,
    ...queryDefaults,
  });
}

export function useAdminUsers(page = 1, limit = 50, role?: string) {
  return useQuery<Paginated<AdminUser>>({
    queryKey: queryKeys.users(page, role),
    queryFn: () => api.admin.users({ page, limit, role }),
    ...queryDefaults,
    placeholderData: (previous) => previous,
  });
}

export function useAdminStats() {
  return useQuery<AdminStats>({
    queryKey: queryKeys.adminStats,
    queryFn: api.admin.stats,
    ...queryDefaults,
    staleTime: 30_000,
  });
}

export function useAdminSystemHealth() {
  return useQuery<AdminSystemHealth>({
    queryKey: queryKeys.adminHealth,
    queryFn: api.admin.systemHealth,
    ...queryDefaults,
    staleTime: 30_000,
  });
}

export function useAiStatus() {
  return useQuery<AiStatus>({
    queryKey: queryKeys.aiStatus,
    queryFn: api.system.aiStatus,
    ...queryDefaults,
    staleTime: 30_000,
  });
}

export function useCapabilities() {
  return useQuery({
    queryKey: queryKeys.capabilities,
    queryFn: api.system.capabilities,
    staleTime: 60_000,
  });
}

export function useAdminAuditLog(page = 1, limit = 20, action?: string) {
  return useQuery<Paginated<AdminAuditEntry>>({
    queryKey: queryKeys.adminAuditLog(page, action),
    queryFn: () => api.admin.auditLog({ page, limit, action }),
    ...queryDefaults,
    placeholderData: (previous) => previous,
  });
}

export function useAdminFarms(
  page = 1,
  limit = 20,
  params: { search?: string; district?: string } = {},
) {
  return useQuery<Paginated<AdminFarmListItem>>({
    queryKey: queryKeys.adminFarms(page, params.search ?? '', params.district ?? ''),
    queryFn: () => api.admin.farms({ page, limit, ...params }),
    ...queryDefaults,
    placeholderData: (previous) => previous,
  });
}

export function useAdminFarm(id: string) {
  return useQuery<AdminFarmDetail>({
    queryKey: queryKeys.adminFarm(id),
    queryFn: () => api.admin.farm(id),
    ...queryDefaults,
    enabled: Boolean(id),
  });
}

export function useAdminUserOverview(id: string) {
  return useQuery<AdminUserOverview>({
    queryKey: queryKeys.adminUserOverview(id),
    queryFn: () => api.admin.userOverview(id),
    ...queryDefaults,
    enabled: Boolean(id),
  });
}

export function useAdminAdvice(
  page = 1,
  limit = 20,
  params: { escalatedOnly?: boolean; district?: string } = {},
) {
  return useQuery<Paginated<AdminAdviceRecord>>({
    queryKey: queryKeys.adminAdvice(page, params.escalatedOnly ?? false, params.district ?? ''),
    queryFn: () => api.admin.advice({ page, limit, ...params }),
    ...queryDefaults,
    placeholderData: (previous) => previous,
  });
}

export function useAdminMessageThreads(page = 1, limit = 20) {
  return useQuery<Paginated<AdminMessageThreadSummary>>({
    queryKey: queryKeys.adminThreads(page),
    queryFn: () => api.admin.messageThreads({ page, limit }),
    ...queryDefaults,
    placeholderData: (previous) => previous,
  });
}

export function useAdminMessageThread(farmId: string | null) {
  return useQuery<AdminMessageThread>({
    queryKey: queryKeys.adminThread(farmId ?? ''),
    queryFn: () => api.admin.messageThread(farmId as string),
    ...queryDefaults,
    enabled: Boolean(farmId),
  });
}

export function useAdminSupportReports(
  page = 1,
  limit = 20,
  params: { status?: string; category?: string } = {},
) {
  return useQuery<Paginated<AdminSupportReport>>({
    queryKey: queryKeys.adminSupport(page, params.status ?? '', params.category ?? ''),
    queryFn: () => api.admin.supportReports({ page, limit, ...params }),
    ...queryDefaults,
    placeholderData: (previous) => previous,
  });
}

export function useAdminCommunityPosts(page = 1, limit = 20, disasterOnly = false, reportedOnly = false) {
  return useQuery<Paginated<AdminCommunityPost>>({
    queryKey: queryKeys.adminCommunity(page, disasterOnly, reportedOnly),
    queryFn: () => api.admin.communityPosts({ page, limit, disasterOnly, reportedOnly }),
    ...queryDefaults,
    placeholderData: (previous) => previous,
  });
}

export function useAdminMarketOverview() {
  return useQuery<AdminMarketOverview>({
    queryKey: queryKeys.adminMarket,
    queryFn: api.admin.marketOverview,
    ...queryDefaults,
    staleTime: 30_000,
  });
}

export function useCreateFarm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateFarmInput) => api.farms.create(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['farms'] });
    },
  });
}

export function useUpdateFarm(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<CreateFarmInput>) => api.farms.update(farmId, input),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.farm(farmId), data);
      queryClient.invalidateQueries({ queryKey: ['farms'] });
    },
  });
}

export function useGenerateAdvice(farmId: string, language: SupportedLanguage) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.farms.generateAdvice(farmId, language),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.advice(farmId), (previous: AdviceRecord[] | undefined) => [
        data,
        ...(previous ?? []),
      ]);
    },
  });
}

export function useAdviceFeedback(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      adviceId,
      followed,
      note,
    }: {
      adviceId: string;
      followed: 'yes' | 'no' | 'partly';
      note?: string;
    }) => api.farms.feedback(adviceId, { followed, note }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.advice(farmId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.impact(farmId) });
    },
  });
}

export function useBacktest(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { periodStart: string; periodEnd: string }) => api.farms.backtest(farmId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.impact(farmId) });
    },
  });
}

export function useImpact(farmId: string | undefined) {
  return useQuery<ImpactLedger>({
    queryKey: queryKeys.impact(farmId ?? ''),
    queryFn: () => api.farms.impact(farmId!),
    enabled: Boolean(farmId),
    ...queryDefaults,
  });
}

export function useDeleteFarm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.farms.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['farms'] });
    },
  });
}

export function useRefreshRisk(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.farms.refreshRisk(farmId),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.risk(farmId), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.impact(farmId) });
    },
  });
}

export function useRotationPlans(farmId: string | undefined) {
  return useQuery<RotationPlan[]>({
    queryKey: queryKeys.rotationPlans(farmId ?? ''),
    queryFn: () => api.farms.rotationPlans(farmId!),
    enabled: Boolean(farmId),
    ...queryDefaults,
  });
}

export function useRotationPlan(farmId: string | undefined, planId: string | undefined) {
  return useQuery<{ plan: RotationPlan; evaluation: RotationEvaluation | null }>({
    queryKey: queryKeys.rotationPlan(farmId ?? '', planId ?? ''),
    queryFn: () => api.farms.rotationPlan(farmId!, planId!),
    enabled: Boolean(farmId && planId),
    ...queryDefaults,
  });
}

export function useRotationEvaluation(
  farmId: string | undefined,
  planId: string | undefined,
  enabled = true,
) {
  return useQuery<RotationEvaluation>({
    queryKey: queryKeys.rotationEvaluation(farmId ?? '', planId ?? ''),
    queryFn: () => api.farms.rotationEvaluation(farmId!, planId!),
    enabled: Boolean(farmId && planId && enabled),
    ...queryDefaults,
    retry: false,
  });
}

export function useSuggestRotation(farmId: string) {
  return useMutation({
    mutationFn: (input: SuggestRotationInput = {}) => api.farms.suggestRotation(farmId, input),
  });
}

export function useCreateRotationPlan(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRotationPlanInput) => api.farms.createRotationPlan(farmId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.rotationPlans(farmId) });
    },
  });
}

export function useEvaluateRotation(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) => api.farms.evaluateRotation(farmId, planId),
    onSuccess: (data, planId) => {
      queryClient.setQueryData(queryKeys.rotationEvaluation(farmId, planId), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.rotationPlans(farmId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.rotationPlan(farmId, planId) });
    },
  });
}

export function useRotationScenario(farmId: string) {
  return useMutation({
    mutationFn: ({ planId, input }: { planId: string; input: RotationScenarioInput }) =>
      api.farms.rotationScenario(farmId, planId, input),
  });
}

export function useRotationExport(farmId: string) {
  return useMutation({
    mutationFn: (planId: string) => api.farms.rotationExport(farmId, planId),
  });
}

export function useFertilizerProducts(farmId: string | undefined) {
  return useQuery<FertilizerProductsResponse>({
    queryKey: queryKeys.fertilizerProducts(farmId ?? ''),
    queryFn: () => api.farms.fertilizerProducts(farmId!),
    enabled: Boolean(farmId),
    ...queryDefaults,
    staleTime: 24 * 60 * 60_000,
  });
}

export function useFertilizerDosage(
  farmId: string | undefined,
  soilLevel?: FertilizerSoilLevel,
  season?: FertilizerDoseSeason,
) {
  return useQuery<FertilizerDoseResponse>({
    queryKey: queryKeys.fertilizerDosage(farmId ?? '', soilLevel, season),
    queryFn: () => api.farms.fertilizerDosage(farmId!, { soilLevel, season }),
    enabled: Boolean(farmId && soilLevel),
    ...queryDefaults,
    staleTime: 24 * 60 * 60_000,
  });
}

export function useAskAdvisor() {
  return useMutation({
    mutationFn: (input: AdvisorAskInput) => api.advisor.ask(input),
  });
}

export function useMarketCrops() {
  return useQuery({
    queryKey: queryKeys.marketCrops,
    queryFn: api.market.crops,
    staleTime: 24 * 60 * 60_000,
    retry: shouldRetry,
    refetchOnWindowFocus: false,
  });
}

export function useWeatherForecast(district: string) {
  return useQuery({
    queryKey: queryKeys.weatherForecast(district),
    queryFn: () => api.weather.forecast(district),
    enabled: Boolean(district),
    staleTime: 60 * 60_000,
    // No query-level retry (fix 2026-12-13): the server already retries
    // Open-Meteo once, and on failure the dashboard immediately falls
    // back to fetching Open-Meteo from the browser. Retrying here only
    // multiplied the wait before that fallback could start.
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function useMarketCrop(key: string | null) {
  return useQuery<MarketCropDetail>({
    queryKey: queryKeys.marketCrop(key ?? ''),
    queryFn: () => api.market.crop(key!),
    enabled: Boolean(key),
    staleTime: 24 * 60 * 60_000,
    retry: shouldRetry,
    refetchOnWindowFocus: false,
  });
}

export function useCropCatalog() {
  return useQuery<CropCatalogEntry[]>({
    queryKey: queryKeys.cropCatalog,
    queryFn: api.geo.crops,
    staleTime: 24 * 60 * 60_000,
    retry: shouldRetry,
    refetchOnWindowFocus: false,
  });
}

/**
 * Round 2, Phase B (point 9): market outlook for the crop being planned.
 * Never retries and never surfaces an error state to the UI — the planning
 * panel simply stays hidden until market data exists for the crop.
 */
export function useCropMarket(cropKey: string | null) {
  return useQuery<CropMarketInfo>({
    queryKey: queryKeys.cropMarket(cropKey ?? ''),
    queryFn: () => api.market.crop(cropKey!),
    enabled: Boolean(cropKey),
    retry: false,
    staleTime: 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/** Round 2, Phase B2 (point 9): pest & weather risks for the planned crop. */
export function useCropPestRisks(cropKey: string | null) {
  return useQuery<CropPestRisks>({
    queryKey: queryKeys.cropPests(cropKey ?? ''),
    queryFn: () => api.pests.byCrop(cropKey!),
    enabled: Boolean(cropKey),
    retry: false,
    staleTime: 24 * 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/** Yield estimator: verified BBS average yield for the planned crop. */
export function useCropYield(cropKey: string | null) {
  return useQuery<CropYieldInfo>({
    queryKey: queryKeys.cropYield(cropKey ?? ''),
    queryFn: () => api.yield.crop(cropKey!),
    enabled: Boolean(cropKey),
    retry: false,
    staleTime: 24 * 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useCheckLcc(farmId: string) {
  return useMutation({
    mutationFn: (input: LccReadingInput) => api.farms.checkLcc(farmId, input),
  });
}

export function useCheckFertilizerCompatibility(farmId: string) {
  return useMutation({
    mutationFn: (input: FertilizerCompatibilityInput) =>
      api.farms.checkFertilizerCompatibility(farmId, input),
  });
}

export function useOfficerContact(farmId: string | undefined) {
  return useQuery<OfficerContact[]>({
    queryKey: ['officer-contact', farmId ?? ''],
    queryFn: () => api.farms.officerContact(farmId!),
    enabled: Boolean(farmId),
    ...queryDefaults,
  });
}

export function useFarmMessages(farmId: string | undefined) {
  return useQuery<OfficerMessage[]>({
    queryKey: ['farm-messages', farmId ?? ''],
    queryFn: () => api.farms.messages(farmId!),
    enabled: Boolean(farmId),
    ...queryDefaults,
  });
}

export function useSendFarmMessage(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.farms.sendMessage(farmId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['farm-messages', farmId] });
      queryClient.invalidateQueries({ queryKey: ['officer-threads'] });
    },
  });
}

export function useOfficerAnalytics() {
  return useQuery<OfficerAnalytics>({
    queryKey: ['officer-analytics'],
    queryFn: () => api.officer.analytics(),
    ...queryDefaults,
  });
}

export function useOfficerThreads() {
  return useQuery<OfficerMessageThread[]>({
    queryKey: ['officer-threads'],
    queryFn: () => api.officer.messageThreads(),
    ...queryDefaults,
  });
}

export function useOfficerNotes(farmId: string | undefined) {
  return useQuery<OfficerNote[]>({
    queryKey: queryKeys.officerNotes(farmId ?? ''),
    queryFn: () => api.farms.officerNotes(farmId!),
    enabled: Boolean(farmId),
    ...queryDefaults,
  });
}

export function useAddOfficerNote(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.farms.addOfficerNote(farmId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.officerNotes(farmId) });
    },
  });
}

export function useFarmerNotes(farmId: string | undefined) {
  return useQuery<FarmerNote[]>({
    queryKey: queryKeys.farmerNotes(farmId ?? ''),
    queryFn: () => api.farms.notes(farmId!),
    enabled: Boolean(farmId),
    ...queryDefaults,
  });
}

export function useAddFarmerNote(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.farms.addNote(farmId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.farmerNotes(farmId) });
    },
  });
}

export function useUpdateFarmerNote(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ noteId, body }: { noteId: string; body: string }) =>
      api.farms.updateNote(farmId, noteId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.farmerNotes(farmId) });
    },
  });
}

export function useDeleteFarmerNote(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) => api.farms.deleteNote(farmId, noteId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.farmerNotes(farmId) });
    },
  });
}


export function useSubmitSupportReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SupportReportInput) => api.support.report(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['support', 'mine'] });
    },
  });
}

export function useMySupportReports() {
  return useQuery({
    queryKey: ['support', 'mine'] as const,
    queryFn: api.support.mine,
    ...queryDefaults,
  });
}

export function useArchiveCrop(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cropId: string) => api.farms.archiveCrop(farmId, cropId),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.farm(farmId), data);
      queryClient.invalidateQueries({ queryKey: ['farms'] });
    },
  });
}

export function useCropCareLog(farmId: string | undefined, cropId: string | undefined) {
  return useQuery<CropCareLog[]>({
    queryKey: queryKeys.careLog(farmId ?? '', cropId ?? ''),
    queryFn: () => api.farms.careLog(farmId!, cropId!),
    enabled: Boolean(farmId && cropId),
    ...queryDefaults,
  });
}

export function useAddCropCareLog(farmId: string, cropId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CropCareLogInput) => api.farms.addCareLog(farmId, cropId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.careLog(farmId, cropId) });
    },
  });
}

export function useDeleteCropCareLog(farmId: string, cropId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (logId: string) => api.farms.deleteCareLog(farmId, cropId, logId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.careLog(farmId, cropId) });
    },
  });
}

export function useFarmLedger(farmId: string | undefined, enabled = true) {
  return useQuery<FarmLedger>({
    queryKey: queryKeys.ledger(farmId ?? ''),
    queryFn: () => api.farms.ledger(farmId!),
    enabled: Boolean(farmId && enabled),
    ...queryDefaults,
  });
}

export function useAddLedgerEntry(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LedgerEntryInput) => api.farms.addLedgerEntry(farmId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.ledger(farmId) });
      // The credit-readiness estimate is computed from ledger records.
      queryClient.invalidateQueries({ queryKey: queryKeys.creditReadiness(farmId) });
    },
  });
}

export function useDeleteLedgerEntry(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) => api.farms.deleteLedgerEntry(farmId, entryId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.ledger(farmId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.creditReadiness(farmId) });
    },
  });
}

/** Credit-readiness estimate; fetched only once the card is expanded. */
export function useCreditReadiness(farmId: string | undefined, enabled = true) {
  return useQuery<CreditReadiness>({
    queryKey: queryKeys.creditReadiness(farmId ?? ''),
    queryFn: () => api.farms.creditReadiness(farmId!),
    enabled: Boolean(farmId && enabled),
    ...queryDefaults,
  });
}

/** Indicative sustainability score; fetched only once the card is expanded. */
export function useSustainability(farmId: string | undefined, enabled = true) {
  return useQuery<SustainabilityScore>({
    queryKey: queryKeys.sustainability(farmId ?? ''),
    queryFn: () => api.farms.sustainability(farmId!),
    enabled: Boolean(farmId && enabled),
    ...queryDefaults,
  });
}

export function useUpdateSustainabilityPractices(farmId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (practices: SustainabilityPractice[]) =>
      api.farms.updateSustainabilityPractices(farmId, practices),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sustainability(farmId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.farm(farmId) });
    },
  });
}

export function useOfficerFarmSummary(farmId: string | undefined, enabled = true) {
  return useQuery<OfficerFarmSummary>({
    queryKey: queryKeys.officerFarmSummary(farmId ?? ''),
    queryFn: () => api.officer.farmSummary(farmId!),
    enabled: Boolean(farmId && enabled),
    ...queryDefaults,
  });
}

export function useCommunityPosts(scope: CommunityFeedScope, q = '') {
  return useQuery<CommunityPost[]>({
    queryKey: queryKeys.communityPosts(scope, q),
    queryFn: () => api.community.posts(scope, q),
    ...queryDefaults,
  });
}

export function useCreateCommunityPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCommunityPostInput) => api.community.createPost(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['community', 'posts'] });
    },
  });
}

export function useCommunityComments(postId: string, enabled = true) {
  return useQuery<CommunityComment[]>({
    queryKey: queryKeys.communityComments(postId),
    queryFn: () => api.community.comments(postId),
    enabled: Boolean(postId) && enabled,
    ...queryDefaults,
  });
}

export function useAddCommunityComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => api.community.addComment(postId, text),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.communityComments(postId) });
      queryClient.invalidateQueries({ queryKey: ['community', 'posts'] });
    },
  });
}

export function useSetIncentiveStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, status }: { postId: string; status: 'reviewing' | 'arranged' }) =>
      api.community.setIncentiveStatus(postId, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['community', 'posts'] });
    },
  });
}

export function useCoopGroups() {
  return useQuery<CoopGroup[]>({
    queryKey: ['community', 'groups'],
    queryFn: () => api.community.groups(),
    ...queryDefaults,
  });
}

export function useCreateCoopGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; district?: string }) => api.community.createGroup(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['community', 'groups'] });
    },
  });
}

export function useJoinLeaveCoopGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ groupId, join }: { groupId: string; join: boolean }) =>
      join ? api.community.joinGroup(groupId) : api.community.leaveGroup(groupId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['community', 'groups'] });
    },
  });
}

export function useUpdateCoopGroupPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ groupId, planNote }: { groupId: string; planNote: string }) =>
      api.community.updateGroupPlan(groupId, planNote),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['community', 'groups'] });
    },
  });
}

export function useDeleteCommunityPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => api.community.deletePost(postId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['community', 'posts'] });
    },
  });
}

export function useTogglePinPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => api.community.togglePin(postId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['community', 'posts'] });
    },
  });
}

export function useSavedItems(enabled = true) {
  return useQuery({
    queryKey: queryKeys.savedItems,
    queryFn: api.saved.list,
    enabled,
    ...queryDefaults,
  });
}

export function useToggleSaved() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { kind: 'advice' | 'post'; refId: string; savedId?: string }) => {
      if (input.savedId) {
        await api.saved.remove(input.savedId);
        return null;
      }
      return api.saved.save(input.kind, input.refId);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.savedItems }),
  });
}

export function useMarketWatchlist(enabled = true) {
  return useQuery({
    queryKey: queryKeys.marketWatchlist,
    queryFn: api.market.watchlist,
    enabled,
    ...queryDefaults,
  });
}

export function useToggleWatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { cropKey: string; watching: boolean }) =>
      input.watching ? api.market.unwatch(input.cropKey) : api.market.watch(input.cropKey),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.marketWatchlist }),
  });
}
