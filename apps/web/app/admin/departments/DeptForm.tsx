"use client";

import { createDepartmentAction } from "./actions";
import { useCreateActionState } from "../_components/useCreateActionState";

interface CreateFormProps {
  organizationId: string;
}

export function CreateDeptForm({ organizationId }: CreateFormProps) {
  const { formRef, state, formAction, isPending } = useCreateActionState(
    async (_previous, formData) =>
      createDepartmentAction(organizationId, formData),
  );

  return (
    <form ref={formRef} action={formAction}>
      <h3>Create department</h3>

      {state.error && <p role="alert">{state.error}</p>}

      <div>
        <label htmlFor="create-dept-name">Name</label>
        <input
          id="create-dept-name"
          name="name"
          type="text"
          required
          placeholder="e.g. Engineering"
          disabled={isPending}
        />
      </div>

      <button type="submit" disabled={isPending}>
        {isPending ? "Creating…" : "Create"}
      </button>
    </form>
  );
}
