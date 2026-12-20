/**
 * Officer first-response statistics from real OfficerMessage
 * timestamps. For each farm thread: the farmer's first message, then
 * the first officer reply after it — the gap is that thread's first
 * response time. Threads with no officer reply count as unanswered
 * and never contribute a fabricated average. Pure function: the route
 * supplies rows, tests supply fixtures.
 */

export interface OfficerMessageRow {
  farmId: string;
  district: string | null;
  senderRole: 'farmer' | 'officer';
  /** Officer user id on officer messages (may be null on old rows). */
  officerId: string | null;
  createdAt: Date;
}

export interface ResponseStatsBucket {
  threads: number;
  answered: number;
  unanswered: number;
  /** Mean first-response time in ms; null when nothing was answered. */
  avgFirstResponseMs: number | null;
}

export interface OfficerResponseStats {
  overall: ResponseStatsBucket;
  byOfficer: Array<ResponseStatsBucket & { officerId: string }>;
  byDistrict: Array<ResponseStatsBucket & { district: string }>;
}

interface Accumulator {
  threads: number;
  answered: number;
  totalMs: number;
}

function bucket(acc: Accumulator): ResponseStatsBucket {
  return {
    threads: acc.threads,
    answered: acc.answered,
    unanswered: acc.threads - acc.answered,
    avgFirstResponseMs: acc.answered > 0 ? Math.round(acc.totalMs / acc.answered) : null,
  };
}

export function computeOfficerResponseStats(rows: OfficerMessageRow[]): OfficerResponseStats {
  const byFarm = new Map<string, OfficerMessageRow[]>();
  for (const row of rows) {
    const list = byFarm.get(row.farmId) ?? [];
    list.push(row);
    byFarm.set(row.farmId, list);
  }

  const overall: Accumulator = { threads: 0, answered: 0, totalMs: 0 };
  const officers = new Map<string, Accumulator>();
  const districts = new Map<string, Accumulator>();
  const accFor = (map: Map<string, Accumulator>, key: string): Accumulator => {
    const existing = map.get(key) ?? { threads: 0, answered: 0, totalMs: 0 };
    map.set(key, existing);
    return existing;
  };

  for (const messages of byFarm.values()) {
    const sorted = [...messages].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const firstFarmer = sorted.find((message) => message.senderRole === 'farmer');
    if (!firstFarmer) continue; // officer-only thread: no farmer wait to measure
    const district = firstFarmer.district?.trim() || null;
    const firstReply = sorted.find(
      (message) =>
        message.senderRole === 'officer' &&
        message.createdAt.getTime() >= firstFarmer.createdAt.getTime(),
    );

    overall.threads += 1;
    const districtAcc = district ? accFor(districts, district) : null;
    if (districtAcc) districtAcc.threads += 1;

    if (firstReply) {
      const gapMs = firstReply.createdAt.getTime() - firstFarmer.createdAt.getTime();
      overall.answered += 1;
      overall.totalMs += gapMs;
      if (districtAcc) {
        districtAcc.answered += 1;
        districtAcc.totalMs += gapMs;
      }
      if (firstReply.officerId) {
        const officerAcc = accFor(officers, firstReply.officerId);
        officerAcc.threads += 1;
        officerAcc.answered += 1;
        officerAcc.totalMs += gapMs;
      }
    }
  }

  return {
    overall: bucket(overall),
    byOfficer: [...officers.entries()]
      .map(([officerId, acc]) => ({ officerId, ...bucket(acc) }))
      .sort((a, b) => b.answered - a.answered),
    byDistrict: [...districts.entries()]
      .map(([district, acc]) => ({ district, ...bucket(acc) }))
      .sort((a, b) => b.threads - a.threads),
  };
}
