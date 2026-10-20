import { getDatabase } from '../db.js';

export function recordAuditLog(params: {
  action: string;
  actorUsername: string;
  actorRole: string;
  targetType: string;
  targetId: string;
  details: string | Record<string, unknown>;
  ipAddress?: string | null;
}): void {
  try {
    const db = getDatabase();
    const detailsStr = typeof params.details === 'string' ? params.details : JSON.stringify(params.details);
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO audit_logs (action, actor_username, actor_role, target_type, target_id, details, ip_address, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      params.action,
      params.actorUsername,
      params.actorRole,
      params.targetType,
      params.targetId,
      detailsStr,
      params.ipAddress || null,
      now
    );
  } catch (err) {
    console.error('Audit logging error:', err);
  }
}
