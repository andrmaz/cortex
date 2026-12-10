"use client";

import { useActionState, useRef } from "react";

type CreateActionState = { error?: string };

type CreateAction = (
  previous: CreateActionState,
  formData: FormData,
) => Promise<CreateActionState>;

export function useCreateActionState(
  action: CreateAction,
  onSuccess?: () => void,
) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, isPending] = useActionState(
    async (previous: CreateActionState, formData: FormData) => {
      const result = await action(previous, formData);
      if (!result.error) {
        formRef.current?.reset();
        onSuccess?.();
      }
      return result;
    },
    {},
  );

  return { formRef, state, formAction, isPending };
}
