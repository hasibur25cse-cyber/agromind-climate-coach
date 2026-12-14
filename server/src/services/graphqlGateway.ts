// Read-only GraphQL gateway over verified public services (graphql package).
// No mutations: nothing can be written through GraphQL.
import { buildSchema, graphql } from 'graphql';
import { buildCapabilities } from './capabilities.js';
import { buildAiStatus } from './aiStatus.js';
import { buildDataQuality, buildFeatureFlags } from './observability.js';

const schema = buildSchema(`
  type Capability { id: String, name: String, category: String, visibleAt: String, honestNote: String }
  type Query {
    health: String
    capabilityCount: Int
    capabilities: [Capability]
    notClaimed: [String]
    aiStatusJson: String
    featureFlagsJson: String
    dataQualityJson: String
  }
`);

const root = {
  health: () => 'ok',
  capabilityCount: () => buildCapabilities().count,
  capabilities: () => buildCapabilities().capabilities,
  notClaimed: () => buildCapabilities().notClaimed,
  aiStatusJson: () => JSON.stringify(buildAiStatus()),
  featureFlagsJson: () => JSON.stringify(buildFeatureFlags()),
  dataQualityJson: () => JSON.stringify(buildDataQuality()),
};

export async function executeGraphql(
  query: string,
  variables?: Record<string, unknown>,
  operationName?: string,
) {
  return graphql({
    schema,
    source: query,
    rootValue: root,
    variableValues: variables,
    operationName,
  });
}
