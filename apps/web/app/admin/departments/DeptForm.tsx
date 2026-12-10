"use client";

import { useActionState, useRef } from "react";
import { createDepartmentAction } from "./actions";

interface CreateFormProps {
  organizationId: string;
}

type FormState = { error?: string };

const initialState: FormState = {};

export function CreateDeptForm({ organizationId }: CreateFormProps) {
  const formRef = useRef<HTMLFormElement>(null);

  const boundAction = async (
    _prev: FormState,
    formData: FormData,
  ): Promise<FormState> => {
    const result = await createDepartmentAction(organizationId, formData);
    if (!result.error) {
      formRef.current?.reset();
    }
    return result;
  };

  const [state, formAction, isPending] = useActionState(
    boundAction,
    initialState,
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
