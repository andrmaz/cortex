"use client";

import { useActionState, useRef } from "react";
import type { Organization } from "./types";
import { createOrganizationAction, updateOrganizationAction } from "./actions";
import styles from "../admin.module.css";

interface CreateFormProps {
  onDone?: () => void;
}

interface EditFormProps {
  org: Organization;
  onDone?: () => void;
}

type FormState = { error?: string };

const initialState: FormState = {};

export function CreateOrgForm({ onDone }: CreateFormProps) {
  const formRef = useRef<HTMLFormElement>(null);

  const boundAction = async (
    _prev: FormState,
    formData: FormData,
  ): Promise<FormState> => {
    const result = await createOrganizationAction(formData);
    if (!result.error) {
      formRef.current?.reset();
      onDone?.();
    }
    return result;
  };

  const [state, formAction, isPending] = useActionState(
    boundAction,
    initialState,
  );

  return (
    <form ref={formRef} action={formAction}>
      <h3>Create organization</h3>

      {state.error && <p role="alert">{state.error}</p>}

      <div>
        <label htmlFor="create-name">Name</label>
        <input
          id="create-name"
          name="name"
          type="text"
          required
          placeholder="e.g. acme.com"
          disabled={isPending}
        />
      </div>

      <button type="submit" disabled={isPending}>
        {isPending ? "Creating…" : "Create"}
      </button>
    </form>
  );
}

export function EditOrgForm({ org, onDone }: EditFormProps) {
  const boundAction = async (
    _prev: FormState,
    formData: FormData,
  ): Promise<FormState> => {
    const result = await updateOrganizationAction(org.id, formData);
    if (!result.error) {
      onDone?.();
    }
    return result;
  };

  const [state, formAction, isPending] = useActionState(
    boundAction,
    initialState,
  );

  return (
    <form action={formAction}>
      <h3>Edit organization</h3>

      {state.error && <p role="alert">{state.error}</p>}

      <div>
        <label htmlFor="edit-name">Name</label>
        <input
          id="edit-name"
          name="name"
          type="text"
          required
          defaultValue={org.name}
          disabled={isPending}
        />
      </div>

      <div className={styles.formActions}>
        <button type="submit" disabled={isPending}>
          {isPending ? "Saving…" : "Save"}
        </button>
        {onDone && (
          <button type="button" onClick={onDone} data-variant="secondary">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
