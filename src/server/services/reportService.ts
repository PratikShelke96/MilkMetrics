import { getSupabaseClient, throwIfSupabaseError } from '../supabase.js';

export async function getDashboardOverviewMetrics() {
  const supabase = getSupabaseClient();
  const today = new Date().toISOString().split('T')[0];

  const { data, error } = await supabase.rpc('get_dashboard_overview_metrics', {
    p_today: today,
  });

  throwIfSupabaseError(error, 'Failed fetching dashboard overview metrics');
  return data;
}

export async function getFullTraceabilityReport(limit = 20) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('get_full_traceability_report', {
    p_limit: limit,
  });

  throwIfSupabaseError(error, 'Failed fetching traceability report');
  return data ?? [];
}
