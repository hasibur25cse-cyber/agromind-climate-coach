// Read-only GraphQL gateway over verified public services (graphql package).
// No mutations: nothing can be written through GraphQL.
import { buildSchema, graphql, parse, visit, Kind, GraphQLError, type ExecutionResult } from 'graphql';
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

/**
 * Alias-amplification cap: the schema is shallow, but a 10k-char query
 * can alias an expensive resolver (dataQualityJson recomputes checks
 * over the shipped datasets) hundreds of times in one request. Bound
 * the total field count; legitimate dashboard queries use a handful.
 */
export const GRAPHQL_MAX_FIELDS = 100;

export function countGraphqlFields(query: string): number | null {
  try {
    let count = 0;
    visit(parse(query), {
      [Kind.FIELD]: () => {
        count += 1;
      },
    });
    return count;
  } catch {
    return null; // syntax errors are reported by graphql() itself
  }
}

export async function executeGraphql(
  query: string,
  variables?: Record<string, unknown>,
  operationName?: string,
): Promise<ExecutionResult> {
  const fieldCount = countGraphqlFields(query);
  if (fieldCount !== null && fieldCount > GRAPHQL_MAX_FIELDS) {
    return {
      errors: [new GraphQLError(`Query too complex: at most ${GRAPHQL_MAX_FIELDS} fields allowed`)],
    };
  }
  return graphql({
    schema,
    source: query,
    rootValue: root,
    variableValues: variables,
    operationName,
  });
}
