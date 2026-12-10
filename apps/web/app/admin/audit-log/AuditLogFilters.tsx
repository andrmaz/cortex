import type { Department } from "../departments/types";
import type { AdminUser } from "../users/types";
import type { AuditLogFilterValues } from "./types";

interface AuditLogFiltersProps {
  organizationId: string;
  users: AdminUser[];
  departments: Department[];
  values: AuditLogFilterValues;
}

/** Plain GET form: filters live in the URL, so the view stays read-only. */
export function AuditLogFilters({
  organizationId,
  users,
  departments,
  values,
}: AuditLogFiltersProps) {
  return (
    <form method="get" action="/admin/audit-log">
      <input type="hidden" name="orgId" value={organizationId} />
      <label>
        From (UTC)
        <input
          type="datetime-local"
          name="from"
          step="1"
          defaultValue={toLocalInput(values.from)}
        />
      </label>
      <label>
        To (UTC)
        <input
          type="datetime-local"
          name="to"
          step="1"
          defaultValue={toLocalInput(values.to)}
        />
      </label>
      <label>
        User
        <select name="userId" defaultValue={values.userId ?? ""}>
          <option value="">All users</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.email}
            </option>
          ))}
        </select>
      </label>
      <label>
        Department
        <select name="departmentId" defaultValue={values.departmentId ?? ""}>
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit">Apply filters</button>
    </form>
  );
}

/** datetime-local inputs take UTC "YYYY-MM-DDTHH:mm"; filters carry ISO strings, possibly with offsets. */
function toLocalInput(value?: string): string {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toISOString().slice(0, 19)
    : "";
}
