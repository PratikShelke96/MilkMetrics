import { getSupabaseClient } from '../supabase.js';

export async function recordAuditLog(params: {
  action: string;
  actorUsername: string;
  actorRole: string;
  targetType: string;
  targetId: string;
  details: string | Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const detailsStr = typeof params.details === 'string' ? params.details : JSON.stringify(params.details);
    const now = new Date().toISOString();

    const { error } = await supabase.from('audit_logs').insert({
      action: params.action,
      actor_username: params.actorUsername,
      actor_role: params.actorRole,
      target_type: params.targetType,
      target_id: params.targetId,
      details: detailsStr,
      ip_address: params.ipAddress || null,
      created_at: now,
    });

    if (error) {
      console.error('Audit logging error:', error.message);
    }
  } catch (err) {
    console.error('Audit logging error:', err);
  }
}
