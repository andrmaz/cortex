import { fetchOrganizations } from "../organizations/api";
import { OrgPicker } from "./OrgPicker";

export async function OrganizationPickerSection({
  selectedOrgId,
  basePath,
}: {
  selectedOrgId?: string;
  basePath: string;
}) {
  try {
    const organizations = await fetchOrganizations();
    return (
      <OrgPicker
        organizations={organizations}
        selectedOrgId={selectedOrgId}
        basePath={basePath}
      />
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load organizations";
    return <div role="alert">{message}</div>;
  }
}
