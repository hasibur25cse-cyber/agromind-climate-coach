import { apiDownload, apiRequest } from '@/lib/api';
import type {
  AdminAdviceRecord,
  AdminAuditEntry,
  AdminCommunityPost,
  AdminFarmDetail,
  AdminFarmListItem,
  AdminMarketOverview,
  AdminPlan,
  AdminPlanInput,
  AdminMessageThread,
  AdminMessageThreadSummary,
  AdminSupportReport,
  AdminUserOverview,
  MarketCropDetail,
  MarketCropSummary,
  AdminClientError,
  AdminStats,
  AdminSystemHealth,
  AiStatus,
  CapabilityRegistry,
  AdminUser,
  AdviceFeedback,
  AdviceRecord,
  AreaRiskOverview,
  AuthPayload,
  BacktestRun,
  ChangePasswordInput,
  ChangePasswordResult,
  CreateFarmInput,
  CreateRotationPlanInput,
  DataExport,
  DeleteAccountResult,
  DistrictList,
  Farm,
  FarmNdvi,
  FarmRisk,
  FarmWeather,
  FarmerNote,
  FertilizerCompatibilityInput,
  FertilizerCompatibilityResult,
  FertilizerDoseResponse,
  FertilizerProductsResponse,
  FertilizerSoilLevel,
  FertilizerDoseSeason,
  AdvisorAskInput,
  AdvisorAskResult,
  DiagnoseInput,
  DiagnoseResult,
  OcrFertilizerInput,
  OcrFertilizerResult,
  CropCatalogEntry,
  CropRecommendationResult,
  CropCareLog,
  CropCareLogInput,
  CropPestRisks,
  DistrictForecast,
  FarmLedger,
  CreditReadiness,
  SustainabilityPractice,
  SustainabilityScore,
  LedgerEntry,
  LedgerEntryInput,
  MarketplaceListing,
  MarketplaceListingInput,
  MarketplaceRequest,
  MarketplaceStatus,
  MarketplaceType,
  CommunityComment,
  CommunityFeedScope,
  CommunityPost,
  CoopGroup,
  CreateCommunityPostInput,
  LccReadingInput,
  LccReadingResult,
  Health,
  ImpactLedger,
  KnowledgeList,
  KnowledgeRecord,
  LoginInput,
  OfficerFarmer,
  OfficerResponseStats,
  VectorReingestStatus,
  OfficerContact,
  OfficerMessage,
  OfficerMessageThread,
  OfficerNote,
  OfficerFarmSummary,
  Paginated,
  RegisterInput,
  ResetPasswordResult,
  RiskSnapshot,
  RotationEvaluation,
  RotationPlan,
  RotationScenarioInput,
  RotationScenarioResult,
  RotationSuggestResponse,
  SuggestRotationInput,
  SupportedLanguage,
  SupportReport,
  SupportReportInput,
  User,
  CropYieldInfo,
  FarmAnomalies,
  MarketPriceForecast,
  OfficerSegments,
  OfficerAnalytics,
  WeatherIndex,
  RiskTrajectory,
  YieldList,
  PushPublicKey,
  PushTestResult,
  AnnouncementInput,
  NotificationFeed,
  SavedItem,
  MarketWatchlist,
} from './types';

export const api = {
  auth: {
    me: () => apiRequest<{ user: User }>('/auth/me').then((r) => r.user),
    login: (input: LoginInput) => apiRequest<AuthPayload>('/auth/login', { method: 'POST', body: input }),
    register: (input: RegisterInput) =>
      apiRequest<AuthPayload>('/auth/register', { method: 'POST', body: input }),
    logout: () => apiRequest<undefined>('/auth/logout', { method: 'POST' }),
    changePassword: (input: ChangePasswordInput) =>
      apiRequest<ChangePasswordResult>('/auth/change-password', { method: 'POST', body: input }),
    // Public forgot-password request: same response whether or not the
    // account exists; an admin handles it from the support inbox.
    requestPasswordReset: (input: { email: string; phone?: string }) =>
      apiRequest<{ message: string }>('/auth/password-reset-request', {
        method: 'POST',
        body: input,
        unwrap: false,
      }),
  },
  farms: {
    list: (params: { page?: number; limit?: number; district?: string } = {}) => {
      const search = new URLSearchParams();
      if (params.page) search.set('page', String(params.page));
      if (params.limit) search.set('limit', String(params.limit));
      if (params.district) search.set('district', params.district);
      const qs = search.toString();
      return apiRequest<Paginated<Farm>>(`/farms${qs ? `?${qs}` : ''}`, { unwrap: false });
    },
    get: (id: string) => apiRequest<Farm>(`/farms/${id}`),
    create: (input: CreateFarmInput) => apiRequest<Farm>('/farms', { method: 'POST', body: input }),
    update: (id: string, input: Partial<CreateFarmInput>) =>
      apiRequest<Farm>(`/farms/${id}`, { method: 'PATCH', body: input }),
    remove: (id: string) => apiRequest<undefined>(`/farms/${id}`, { method: 'DELETE' }),
    risk: (id: string) => apiRequest<RiskSnapshot>(`/farms/${id}/risk`),
    ndvi: (id: string) => apiRequest<FarmNdvi>(`/farms/${id}/ndvi`, { timeoutMs: 60_000 }),
    anomalies: (id: string) =>
      apiRequest<FarmAnomalies>(`/farms/${id}/anomalies`, { timeoutMs: 120_000 }),
    weather: (id: string, params: { start?: string; end?: string } = {}) => {
      const search = new URLSearchParams();
      if (params.start) search.set('start', params.start);
      if (params.end) search.set('end', params.end);
      const qs = search.toString();
      return apiRequest<FarmWeather>(`/farms/${id}/weather${qs ? `?${qs}` : ''}`);
    },
    refreshRisk: (id: string) =>
      apiRequest<RiskSnapshot>(`/farms/${id}/risk/refresh`, { method: 'POST', timeoutMs: 90_000 }),
    advice: (id: string) => apiRequest<AdviceRecord[]>(`/farms/${id}/advice`),
    generateAdvice: (id: string, language: SupportedLanguage) =>
      apiRequest<AdviceRecord>(`/farms/${id}/advice`, {
        method: 'POST',
        body: { language },
        // Weather fetch (45s upstream) + one deadline-bounded LLM call (50s).
        timeoutMs: 120_000,
      }),
    feedback: (adviceId: string, input: { followed: 'yes' | 'no' | 'partly'; note?: string }) =>
      apiRequest<AdviceFeedback>(`/advice/${adviceId}/feedback`, { method: 'POST', body: input }),
    backtest: (
      id: string,
      input: { periodStart: string; periodEnd: string },
    ) =>
      apiRequest<BacktestRun>(`/farms/${id}/backtest`, {
        method: 'POST',
        body: input,
        // Up to ~5 sequential NASA POWER chunks (45s upstream timeout each);
        // the 30s default aborted healthy backtests (audit track E).
        timeoutMs: 180_000,
      }),
    getBacktest: (id: string, runId: string) =>
      apiRequest<BacktestRun>(`/farms/${id}/backtest/${runId}`),
    impact: (id: string) => apiRequest<ImpactLedger>(`/farms/${id}/impact`),
    suggestRotation: (id: string, input: SuggestRotationInput = {}) =>
      apiRequest<RotationSuggestResponse>(`/farms/${id}/rotation/suggest`, {
        method: 'POST',
        body: input,
      }),
    rotationPlans: (id: string) => apiRequest<RotationPlan[]>(`/farms/${id}/rotation`),
    rotationPlan: (id: string, planId: string) =>
      apiRequest<{ plan: RotationPlan; evaluation: RotationEvaluation | null }>(
        `/farms/${id}/rotation/${planId}`,
      ),
    createRotationPlan: (id: string, input: CreateRotationPlanInput) =>
      apiRequest<RotationPlan>(`/farms/${id}/rotation`, { method: 'POST', body: input }),
    evaluateRotation: (id: string, planId: string) =>
      apiRequest<RotationEvaluation>(`/farms/${id}/rotation/${planId}/evaluate`, {
        method: 'POST',
        timeoutMs: 180_000,
      }),
    rotationScenario: (id: string, planId: string, input: RotationScenarioInput) =>
      apiRequest<RotationScenarioResult>(`/farms/${id}/rotation/${planId}/scenario`, {
        method: 'POST',
        body: input,
        timeoutMs: 180_000,
      }),
    rotationEvaluation: (id: string, planId: string) =>
      apiRequest<RotationEvaluation>(`/farms/${id}/rotation/${planId}/evaluation`),
    rotationEvaluations: (id: string, planId: string) =>
      apiRequest<RotationEvaluation[]>(`/farms/${id}/rotation/${planId}/evaluations`),
    rotationExport: (id: string, planId: string) =>
      apiRequest<Record<string, unknown>>(`/farms/${id}/rotation/${planId}/export`, {
        unwrap: false,
        timeoutMs: 60_000,
      }),
    fertilizerProducts: (id: string) =>
      apiRequest<FertilizerProductsResponse>(`/farms/${id}/fertilizer/products`),
    checkFertilizerCompatibility: (id: string, input: FertilizerCompatibilityInput) =>
      apiRequest<FertilizerCompatibilityResult>(`/farms/${id}/fertilizer/compatibility`, {
        method: 'POST',
        body: input,
      }),
    checkLcc: (id: string, input: LccReadingInput) =>
      apiRequest<LccReadingResult>(`/farms/${id}/fertilizer/lcc`, {
        method: 'POST',
        body: input,
      }),
    fertilizerDosage: (
      id: string,
      params: { soilLevel?: FertilizerSoilLevel; season?: FertilizerDoseSeason } = {},
    ) => {
      const search = new URLSearchParams();
      if (params.soilLevel) search.set('soilLevel', params.soilLevel);
      if (params.season) search.set('season', params.season);
      const query = search.toString();
      return apiRequest<FertilizerDoseResponse>(
        `/farms/${id}/fertilizer/dosage${query ? `?${query}` : ''}`,
      );
    },
    officerContact: (id: string) => apiRequest<OfficerContact[]>(`/farms/${id}/officer-contact`),
    unreadMessageCount: () =>
      apiRequest<{ unreadCount: number }>('/farms/messages/unread-count').then(
        (r) => r.unreadCount,
      ),
    messages: (id: string) => apiRequest<OfficerMessage[]>(`/farms/${id}/messages`),
    sendMessage: (id: string, body: string) =>
      apiRequest<OfficerMessage>(`/farms/${id}/messages`, { method: 'POST', body: { body } }),
    officerNotes: (id: string) => apiRequest<OfficerNote[]>(`/farms/${id}/officer-notes`),
    addOfficerNote: (id: string, body: string) =>
      apiRequest<OfficerNote>(`/farms/${id}/officer-notes`, { method: 'POST', body: { body } }),
    notes: (id: string) => apiRequest<FarmerNote[]>(`/farms/${id}/notes`),
    addNote: (id: string, body: string) =>
      apiRequest<FarmerNote>(`/farms/${id}/notes`, { method: 'POST', body: { body } }),
    updateNote: (id: string, noteId: string, body: string) =>
      apiRequest<FarmerNote>(`/farms/${id}/notes/${noteId}`, { method: 'PATCH', body: { body } }),
    deleteNote: (id: string, noteId: string) =>
      apiRequest<undefined>(`/farms/${id}/notes/${noteId}`, { method: 'DELETE' }),
archiveCrop: (farmId: string, cropId: string) =>
    apiRequest<Farm>(`/farms/${farmId}/crops/${cropId}/archive`, { method: 'POST' }),
careLog: (farmId: string, cropId: string) =>
    apiRequest<CropCareLog[]>(`/farms/${farmId}/crops/${cropId}/care-log`),
addCareLog: (farmId: string, cropId: string, input: CropCareLogInput) =>
    apiRequest<CropCareLog>(`/farms/${farmId}/crops/${cropId}/care-log`, { method: 'POST', body: input }),
deleteCareLog: (farmId: string, cropId: string, logId: string) =>
    apiRequest<undefined>(`/farms/${farmId}/crops/${cropId}/care-log/${logId}`, { method: 'DELETE' }),
    ledger: (farmId: string) => apiRequest<FarmLedger>(`/farms/${farmId}/ledger`),
    addLedgerEntry: (farmId: string, input: LedgerEntryInput) =>
      apiRequest<LedgerEntry>(`/farms/${farmId}/ledger`, { method: 'POST', body: input }),
    deleteLedgerEntry: (farmId: string, entryId: string) =>
      apiRequest<undefined>(`/farms/${farmId}/ledger/${entryId}`, { method: 'DELETE' }),
    creditReadiness: (farmId: string) =>
      apiRequest<CreditReadiness>(`/farms/${farmId}/credit-readiness`),
    sustainability: (farmId: string) =>
      apiRequest<SustainabilityScore>(`/farms/${farmId}/sustainability`, { timeoutMs: 60_000 }),
    updateSustainabilityPractices: (farmId: string, practices: SustainabilityPractice[]) =>
      apiRequest<{ farmId: string; practices: SustainabilityPractice[] }>(
        `/farms/${farmId}/sustainability/practices`,
        { method: 'PUT', body: { practices } },
      ),
  },
    support: {
    report: (input: SupportReportInput) =>
      apiRequest<SupportReport>('/support/reports', { method: 'POST', body: input }),
    mine: () => apiRequest<SupportReport[]>('/support/reports/mine'),
  },
  marketplace: {
    listings: (params: { type?: MarketplaceType; district?: string; mine?: boolean; all?: boolean } = {}) => {
      const qs = new URLSearchParams();
      if (params.type) qs.set('type', params.type);
      if (params.district) qs.set('district', params.district);
      if (params.mine) qs.set('mine', '1');
      if (params.all) qs.set('all', '1');
      const suffix = qs.toString();
      return apiRequest<MarketplaceListing[]>(`/marketplace/listings${suffix ? `?${suffix}` : ''}`);
    },
    createListing: (input: MarketplaceListingInput) =>
      apiRequest<MarketplaceListing>('/marketplace/listings', { method: 'POST', body: input }),
    updateListing: (id: string, input: Partial<Omit<MarketplaceListingInput, 'type'>>) =>
      apiRequest<MarketplaceListing>(`/marketplace/listings/${id}`, {
        method: 'PATCH',
        body: input,
      }),
    deleteListing: (id: string) =>
      apiRequest<undefined>(`/marketplace/listings/${id}`, { method: 'DELETE' }),
    moderateListing: (id: string, status: Extract<MarketplaceStatus, 'approved' | 'hidden'>) =>
      apiRequest<MarketplaceListing>(`/marketplace/listings/${id}/moderation`, {
        method: 'PATCH',
        body: { status },
      }),
    createRequest: (listingId: string, input: { message: string; contactPhone?: string }) =>
      apiRequest<MarketplaceRequest>(`/marketplace/listings/${listingId}/requests`, {
        method: 'POST',
        body: input,
      }),
    requests: (box: 'inbox' | 'sent') =>
      apiRequest<MarketplaceRequest[]>(`/marketplace/requests?box=${box}`),
    updateRequest: (id: string, status: 'new' | 'done') =>
      apiRequest<MarketplaceRequest>(`/marketplace/requests/${id}`, {
        method: 'PATCH',
        body: { status },
      }),
  },
  community: {
    posts: (scope: CommunityFeedScope, q = '') => {
      const params = new URLSearchParams({ scope });
      if (q.trim()) params.set('q', q.trim());
      return apiRequest<CommunityPost[]>(`/community/posts?${params.toString()}`);
    },
    createPost: (input: CreateCommunityPostInput) =>
      apiRequest<CommunityPost>('/community/posts', { method: 'POST', body: input }),
    comments: (postId: string) =>
      apiRequest<CommunityComment[]>(`/community/posts/${postId}/comments`),
    addComment: (postId: string, text: string) =>
      apiRequest<CommunityComment>(`/community/posts/${postId}/comments`, {
        method: 'POST',
        body: { text },
      }),
    setIncentiveStatus: (postId: string, status: 'reviewing' | 'arranged') =>
      apiRequest<CommunityPost>(`/community/posts/${postId}/incentive`, {
        method: 'PATCH',
        body: { status },
      }),
    togglePin: (postId: string) =>
      apiRequest<CommunityPost>(`/community/posts/${postId}/pin`, { method: 'PATCH' }),
    reportPost: (postId: string, reason?: string) =>
      apiRequest<{ id: string; postId: string; reportCount: number }>(
        `/community/posts/${postId}/report`,
        { method: 'POST', body: reason ? { reason } : {} },
      ),
    deletePost: (postId: string) =>
      apiRequest<{ id: string; deletedComments: number }>(`/community/posts/${postId}`, {
        method: 'DELETE',
      }),
    groups: () => apiRequest<CoopGroup[]>('/community/groups'),
    createGroup: (input: { name: string; district?: string }) =>
      apiRequest<CoopGroup>('/community/groups', { method: 'POST', body: input }),
    joinGroup: (groupId: string) =>
      apiRequest<CoopGroup>(`/community/groups/${groupId}/join`, { method: 'POST' }),
    leaveGroup: (groupId: string) =>
      apiRequest<CoopGroup>(`/community/groups/${groupId}/leave`, { method: 'POST' }),
    updateGroupPlan: (groupId: string, planNote: string) =>
      apiRequest<CoopGroup>(`/community/groups/${groupId}/plan`, {
        method: 'PATCH',
        body: { planNote },
      }),
  },
  advisor: {
    ask: (input: AdvisorAskInput) =>
      apiRequest<AdvisorAskResult>('/advisor/ask', {
        method: 'POST',
        body: input,
        // Server LLM calls are deadline-bounded (50s each) but the advisor
        // may generate twice (grounding self-check retry); 60s aborted
        // answers the server was about to return (audit track E).
        timeoutMs: 180_000,
      }),
    feedback: (input: { rating: 'up' | 'down'; question: string; answerExcerpt: string }) =>
      apiRequest<{ id: string; rating: 'up' | 'down' }>('/advisor/feedback', {
        method: 'POST',
        body: input,
      }),
  },
  assistant: {
    diagnose: (input: DiagnoseInput) =>
      apiRequest<DiagnoseResult>('/assistant/diagnose', {
        method: 'POST',
        body: input,
        timeoutMs: 180_000,
      }),
    ocrFertilizer: (input: OcrFertilizerInput) =>
      apiRequest<OcrFertilizerResult>('/assistant/ocr-fertilizer', {
        method: 'POST',
        body: input,
        timeoutMs: 180_000,
      }),
  },
  officer: {
    messageThreads: () => apiRequest<OfficerMessageThread[]>('/officer/message-threads'),
    segments: () => apiRequest<OfficerSegments>('/officer/segments'),
    analytics: () => apiRequest<OfficerAnalytics>('/officer/analytics'),
    weatherIndex: () => apiRequest<WeatherIndex>('/officer/weather-index'),
    farmers: (params: { page?: number; limit?: number; district?: string } = {}) => {
      const search = new URLSearchParams();
      if (params.page) search.set('page', String(params.page));
      if (params.limit) search.set('limit', String(params.limit));
      if (params.district) search.set('district', params.district);
      const qs = search.toString();
      return apiRequest<Paginated<OfficerFarmer>>(`/officer/farmers${qs ? `?${qs}` : ''}`, {
        unwrap: false,
      });
    },
    areaRisk: (params: { district?: string; upazila?: string } = {}) => {
      const search = new URLSearchParams();
      if (params.district) search.set('district', params.district);
      if (params.upazila) search.set('upazila', params.upazila);
      const qs = search.toString();
      return apiRequest<AreaRiskOverview>(`/officer/area-risk${qs ? `?${qs}` : ''}`);
    },
    farmRisks: (params: { district?: string; upazila?: string } = {}) => {
      const search = new URLSearchParams();
      if (params.district) search.set('district', params.district);
      if (params.upazila) search.set('upazila', params.upazila);
      const qs = search.toString();
      return apiRequest<FarmRisk[]>(`/officer/farm-risks${qs ? `?${qs}` : ''}`);
    },
    farmSummary: (farmId: string) => apiRequest<OfficerFarmSummary>(`/officer/farms/${farmId}/summary`),
  },
  admin: {
    stats: () => apiRequest<AdminStats>('/admin/stats'),
    clientErrors: () => apiRequest<AdminClientError[]>('/admin/client-errors'),
    officerResponseStats: () =>
      apiRequest<OfficerResponseStats>('/admin/officer-response-stats'),
    systemHealth: () => apiRequest<AdminSystemHealth>('/admin/system-health'),
    vectorReingestStatus: () =>
      apiRequest<VectorReingestStatus>('/admin/vector-store/status'),
    startVectorReingest: () =>
      apiRequest<VectorReingestStatus>('/admin/vector-store/reingest', { method: 'POST' }),
    auditLog: (params: { page?: number; limit?: number; action?: string; entity?: string } = {}) => {
      const search = new URLSearchParams();
      if (params.page) search.set('page', String(params.page));
      if (params.limit) search.set('limit', String(params.limit));
      if (params.action) search.set('action', params.action);
      if (params.entity) search.set('entity', params.entity);
      const qs = search.toString();
      return apiRequest<Paginated<AdminAuditEntry>>(`/admin/audit-log${qs ? `?${qs}` : ''}`, {
        unwrap: false,
      });
    },
    knowledge: () => apiRequest<KnowledgeList | KnowledgeRecord[]>('/admin/knowledge'),
    createKnowledge: (input: Record<string, unknown>) =>
      apiRequest<KnowledgeRecord>('/admin/knowledge', { method: 'POST', body: input }),
    updateKnowledge: (id: string, input: Record<string, unknown>) =>
      apiRequest<KnowledgeRecord>(`/admin/knowledge/${id}`, { method: 'PATCH', body: input }),
    deleteKnowledge: (id: string) =>
      apiRequest<undefined>(`/admin/knowledge/${id}`, { method: 'DELETE' }),
    users: (params: { page?: number; limit?: number; role?: string } = {}) => {
      const search = new URLSearchParams();
      if (params.page) search.set('page', String(params.page));
      if (params.limit) search.set('limit', String(params.limit));
      if (params.role) search.set('role', params.role);
      const qs = search.toString();
      return apiRequest<Paginated<AdminUser>>(`/admin/users${qs ? `?${qs}` : ''}`, { unwrap: false });
    },
    approveOfficer: (id: string) =>
      apiRequest<{ user: AdminUser }>(`/admin/users/${id}/approve-officer`, { method: 'PATCH' }),
    revokeOfficer: (id: string) =>
      apiRequest<{ user: AdminUser }>(`/admin/users/${id}/revoke-officer`, { method: 'PATCH' }),
    changeUserRole: (id: string, role: string) =>
      apiRequest<{ user: AdminUser }>(`/admin/users/${id}/role`, {
        method: 'PATCH',
        body: { role },
      }),
    resetUserPassword: (id: string) =>
      apiRequest<ResetPasswordResult>(`/admin/users/${id}/reset-password`, { method: 'PATCH' }),
    userOverview: (id: string) => apiRequest<AdminUserOverview>(`/admin/users/${id}/overview`),
    farms: (params: { page?: number; limit?: number; search?: string; district?: string } = {}) => {
      const search = new URLSearchParams();
      if (params.page) search.set('page', String(params.page));
      if (params.limit) search.set('limit', String(params.limit));
      if (params.search) search.set('search', params.search);
      if (params.district) search.set('district', params.district);
      const qs = search.toString();
      return apiRequest<Paginated<AdminFarmListItem>>(`/admin/farms${qs ? `?${qs}` : ''}`, {
        unwrap: false,
      });
    },
    farm: (id: string) => apiRequest<AdminFarmDetail>(`/admin/farms/${id}`),
    advice: (
      params: { page?: number; limit?: number; escalatedOnly?: boolean; district?: string } = {},
    ) => {
      const search = new URLSearchParams();
      if (params.page) search.set('page', String(params.page));
      if (params.limit) search.set('limit', String(params.limit));
      if (params.escalatedOnly) search.set('escalatedOnly', 'true');
      if (params.district) search.set('district', params.district);
      const qs = search.toString();
      return apiRequest<Paginated<AdminAdviceRecord>>(`/admin/advice${qs ? `?${qs}` : ''}`, {
        unwrap: false,
      });
    },
    messageThreads: (params: { page?: number; limit?: number } = {}) => {
      const search = new URLSearchParams();
      if (params.page) search.set('page', String(params.page));
      if (params.limit) search.set('limit', String(params.limit));
      const qs = search.toString();
      return apiRequest<Paginated<AdminMessageThreadSummary>>(
        `/admin/messages/threads${qs ? `?${qs}` : ''}`,
        { unwrap: false },
      );
    },
    messageThread: (farmId: string) =>
      apiRequest<AdminMessageThread>(`/admin/messages/threads/${farmId}`),
    supportReports: (
      params: { page?: number; limit?: number; status?: string; category?: string } = {},
    ) => {
      const search = new URLSearchParams();
      if (params.page) search.set('page', String(params.page));
      if (params.limit) search.set('limit', String(params.limit));
      if (params.status) search.set('status', params.status);
      if (params.category) search.set('category', params.category);
      const qs = search.toString();
      return apiRequest<Paginated<AdminSupportReport>>(
        `/admin/support-reports${qs ? `?${qs}` : ''}`,
        { unwrap: false },
      );
    },
    updateSupportReport: (
      id: string,
      input: { status?: string; adminNote?: string },
    ) =>
      apiRequest<AdminSupportReport>(`/admin/support-reports/${id}`, {
        method: 'PATCH',
        body: input,
      }),
    communityPosts: (
      params: {
        page?: number;
        limit?: number;
        disasterOnly?: boolean;
        reportedOnly?: boolean;
        section?: string;
        scope?: string;
        district?: string;
        search?: string;
      } = {},
    ) => {
      const search = new URLSearchParams();
      if (params.page) search.set('page', String(params.page));
      if (params.limit) search.set('limit', String(params.limit));
      if (params.disasterOnly) search.set('disasterOnly', 'true');
      if (params.reportedOnly) search.set('reportedOnly', 'true');
      if (params.section) search.set('section', params.section);
      if (params.scope) search.set('scope', params.scope);
      if (params.district) search.set('district', params.district);
      if (params.search) search.set('search', params.search);
      const qs = search.toString();
      return apiRequest<Paginated<AdminCommunityPost>>(
        `/admin/community/posts${qs ? `?${qs}` : ''}`,
        { unwrap: false },
      );
    },
    deleteCommunityPost: (id: string) =>
      apiRequest<{ id: string; deletedComments: number }>(`/admin/community/posts/${id}`, {
        method: 'DELETE',
      }),
    marketOverview: () => apiRequest<AdminMarketOverview>('/admin/market/overview'),
    dismissReports: (postId: string) =>
      apiRequest<{ dismissed: number }>(`/admin/community/posts/${postId}/reports/dismiss`, {
        method: 'PATCH',
      }),
    hideCommunityPost: (postId: string, hidden: boolean) =>
      apiRequest<{ id: string; hidden: boolean }>(`/admin/community/posts/${postId}/hide`, {
        method: 'PATCH',
        body: { hidden },
      }),
    exportUsersCsv: () => apiDownload('/admin/export/users.csv', 'agromind-users.csv'),
    exportFarmsCsv: () => apiDownload('/admin/export/farms.csv', 'agromind-farms.csv'),
    notifyMarketWatchers: (cropKeys?: string[]) =>
      apiRequest<{ notified: number; skipped: number; retrievedAt: string }>(
        '/admin/market/notify-watchers',
        { method: 'POST', body: cropKeys ? { cropKeys } : {} },
      ),
    myPlans: (status?: string) =>
      apiRequest<AdminPlan[]>(`/admin/my-plans${status ? `?status=${status}` : ''}`),
    createMyPlan: (input: AdminPlanInput) =>
      apiRequest<AdminPlan>('/admin/my-plans', { method: 'POST', body: input }),
    updateMyPlan: (id: string, input: Partial<AdminPlanInput>) =>
      apiRequest<AdminPlan>(`/admin/my-plans/${id}`, { method: 'PATCH', body: input }),
    deleteMyPlan: (id: string) =>
      apiRequest<{ id: string }>(`/admin/my-plans/${id}`, { method: 'DELETE' }),
  },
  geo: {
    districts: () =>
      apiRequest<{ source: string; retrievedAt: string; data: DistrictList['districts'] }>(
        '/geo/districts',
        { unwrap: false },
      ).then((res) => ({
        source: res.source,
        retrievedAt: res.retrievedAt,
        districts: res.data,
      })),
    crops: () =>
      apiRequest<{
        source: { name: string; url: string; retrievedAt: string };
        data: { crops: CropCatalogEntry[] };
      }>('/geo/crops', { unwrap: false }).then((res) => res.data.crops),
    cropRecommendations: (district: string, season?: string) => {
      const search = new URLSearchParams({ district });
      if (season) search.set('season', season);
      return apiRequest<{ source: string; data: CropRecommendationResult }>(
        `/geo/crop-recommendations?${search.toString()}`,
        { unwrap: false },
      ).then((res) => res.data);
    },
  },
  market: {
    crops: () =>
      apiRequest<{
        source: string;
        retrievedAt: string;
        data: { crops: MarketCropSummary[] };
      }>('/market/crops', { unwrap: false }).then((res) => ({
        source: res.source,
        retrievedAt: res.retrievedAt,
        crops: res.data.crops,
      })),
    crop: (key: string) =>
      apiRequest<{ source: string; retrievedAt: string; data: MarketCropDetail }>(
        `/market/crops/${encodeURIComponent(key)}`,
        { unwrap: false },
      ).then((res) => res.data),
    watchlist: () => apiRequest<MarketWatchlist>('/market/watchlist'),
    watch: (cropKey: string) =>
      apiRequest<{ cropKeys: string[] }>('/market/watchlist', {
        method: 'POST',
        body: { cropKey },
      }),
    unwatch: (cropKey: string) =>
      apiRequest<{ cropKeys: string[] }>(`/market/watchlist/${encodeURIComponent(cropKey)}`, {
        method: 'DELETE',
      }),
    forecast: (key: string) =>
      apiRequest<{ source: string; retrievedAt: string; data: MarketPriceForecast }>(
        `/market/crops/${encodeURIComponent(key)}/forecast`,
        { unwrap: false },
      ).then((res) => res.data),
  },
  yield: {
    list: () =>
      apiRequest<{ source: string; data: YieldList }>('/yield', { unwrap: false }).then(
        (res) => res.data,
      ),
    crop: (key: string) =>
      apiRequest<{ source: string; data: CropYieldInfo }>(
        `/yield/${encodeURIComponent(key)}`,
        { unwrap: false },
      ).then((res) => res.data),
  },
  pests: {
    byCrop: (crop: string) =>
      apiRequest<CropPestRisks>(`/pests?crop=${encodeURIComponent(crop)}`),
  },
  weather: {
    forecast: (district: string) =>
      apiRequest<{
        source: string;
        retrievedAt: string;
        data: { district: string; districtBn: string; days: DistrictForecast['days'] };
      }>(`/weather/forecast?district=${encodeURIComponent(district)}`, {
        unwrap: false,
      }).then((res) => ({
        source: res.source,
        retrievedAt: res.retrievedAt,
        district: res.data.district,
        districtBn: res.data.districtBn,
        days: res.data.days,
      })),
    riskTrajectory: (district: string) =>
      apiRequest<{ source: string; retrievedAt: string; data: RiskTrajectory }>(
        `/weather/risk-trajectory?district=${encodeURIComponent(district)}`,
        { unwrap: false },
      ).then((res) => res.data),
  },
  push: {
    publicKey: () => apiRequest<PushPublicKey>('/push/public-key'),
    subscribe: (subscription: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
      apiRequest<{ subscribed: boolean }>('/push/subscribe', {
        method: 'POST',
        body: subscription,
      }),
    unsubscribe: (endpoint: string) =>
      apiRequest<{ unsubscribed: boolean }>('/push/subscribe', {
        method: 'DELETE',
        body: { endpoint },
      }),
    test: () => apiRequest<PushTestResult>('/push/test', { method: 'POST' }),
  },
  notifications: {
    list: () => apiRequest<NotificationFeed>('/notifications'),
    markRead: (id: string) =>
      apiRequest<{ read: boolean }>(`/notifications/${id}/read`, { method: 'POST' }),
    markAllRead: () =>
      apiRequest<{ updated: number }>('/notifications/read-all', { method: 'POST' }),
    announce: (input: AnnouncementInput) =>
      apiRequest<{ id: string }>('/notifications', { method: 'POST', body: input }),
  },
  saved: {
    list: () => apiRequest<SavedItem[]>('/saved'),
    save: (kind: 'advice' | 'post', refId: string) =>
      apiRequest<SavedItem>('/saved', { method: 'POST', body: { kind, refId } }),
    remove: (id: string) => apiRequest<{ id: string }>(`/saved/${id}`, { method: 'DELETE' }),
  },
  me: {
    updateProfile: (input: { name?: string; phone?: string; district?: string }) =>
      apiRequest<{ user: User }>('/me', { method: 'PATCH', body: input }).then((r) => r.user),
    exportData: () => apiRequest<DataExport>('/me/data-export', { unwrap: false }),
    deleteAccount: (password: string) =>
      apiRequest<DeleteAccountResult>('/me', { method: 'DELETE', body: { password }, unwrap: false }),
  },
  health: () => apiRequest<Health>('/health', { unwrap: false }),
  system: {
    aiStatus: () => apiRequest<AiStatus>('/system/ai-status', { unwrap: false }),
    capabilities: () => apiRequest<CapabilityRegistry>('/system/capabilities', { unwrap: false }),
  },
};
