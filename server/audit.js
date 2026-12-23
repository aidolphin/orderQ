import { now, uid } from './lib/util.js';
import { clientIp } from './lib/http.js';

export function audit(db, req, { action, entityType = null, entityId = null, details = {}, user = null }) {
  try {
    db.prepare(`INSERT INTO audit_logs (id, at, user_id, username, role, action, entity_type, entity_id, details, ip)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        uid('aud'),
        now(),
        user?.id || null,
        user?.username || null,
        user?.role || null,
        String(action),
        entityType,
        entityId == null ? null : String(entityId),
        JSON.stringify(details || {}),
        req ? clientIp(req) : null,
      );
  } catch (error) {
    console.error('[audit] failed', error.message);
  }
}
