import type { DiscoveryResult } from './actions';

export type PostAnswerFollowUp = { prompt: string; label: string };

/**
 * Reviewed, deterministic follow-ups for successful structured GIS results.
 * Only offers prompts handled by the existing read-only discovery routes.
 */
export function postAnswerFollowUps(result: DiscoveryResult, currentPrompt: string): PostAnswerFollowUp[] {
  const current = currentPrompt.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  const candidates: PostAnswerFollowUp[] = [];

  if (result.exchangeTransactions?.rows.length && !/\b(?:this|last|current)\s+month\b|\bmonthly\b/i.test(current)) {
    candidates.push({ prompt: 'exchange transactions this month', label: 'Show exchanges this month' });
  }

  if (result.salesReport?.data.length) {
    const reports: Record<string, PostAnswerFollowUp> = {
      sku: { prompt: 'sales metal', label: 'View sales by metal' },
      metal: { prompt: 'sales stone', label: 'View sales by stone' },
      'metal and stone': { prompt: 'sales sku', label: 'View sales by SKU' },
      stone: { prompt: 'sales collection', label: 'View sales by collection' },
      size: { prompt: 'sales style', label: 'View sales by style' },
      collection: { prompt: 'sales item', label: 'View sales by item' },
      style: { prompt: 'sales salesperson', label: 'View sales by salesperson' },
      salesperson: { prompt: 'sales size', label: 'View sales by size' },
      item: { prompt: 'stock aging report', label: 'View stock aging' },
      'stock aging': { prompt: 'sales sku', label: 'View sales by SKU' },
    };
    const reportType = result.salesReport.report_type.toLocaleLowerCase().replace(/[_-]+/g, ' ')
      .replace(/^sales\s+by\s+/, '').replace(/^sales\s+/, '').trim();
    const next = reports[reportType];
    if (next) candidates.push(next);
  }

  const deduplicated = new Set<string>();
  return candidates.filter(({ prompt }) => {
    const normalized = prompt.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
    if (!normalized || normalized === current || deduplicated.has(normalized)) return false;
    deduplicated.add(normalized);
    return true;
  }).slice(0, 3);
}
