"use client";

import { useActionState, useState } from "react";
import type { Department } from "../departments/types";
import type { UserDepartmentAssignment } from "./types";
import { assignDepartmentsAction } from "./actions";
import styles from "../admin.module.css";

interface AssignDepartmentsFormProps {
  userId: string;
  departments: Department[];
  currentAssignments: UserDepartmentAssignment[];
}

type FormState = { error?: string };

const initialState: FormState = {};

export function AssignDepartmentsForm({
  userId,
  departments,
  currentAssignments,
}: AssignDepartmentsFormProps) {
  const currentIds = new Set(currentAssignments.map((a) => a.departmentId));
  const currentPrimary =
    currentAssignments.find((a) => a.isPrimary)?.departmentId ?? null;

  const [checked, setChecked] = useState<Set<string>>(currentIds);
  const [primary, setPrimary] = useState<string | null>(currentPrimary);

  const boundAction = async (
    _prev: FormState,
    formData: FormData,
  ): Promise<FormState> => assignDepartmentsAction(userId, formData);

  const [state, formAction, isPending] = useActionState(
    boundAction,
    initialState,
  );

  function toggleDept(id: string, isChecked: boolean): void {
    setChecked((prev) => {
      const next = new Set(prev);
      if (isChecked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
    if (!isChecked && primary === id) {
      setPrimary(null);
    }
  }

  return (
    <form action={formAction}>
      <h3>Assign departments</h3>

      {state.error && <p role="alert">{state.error}</p>}

      {departments.length === 0 ? (
        <p>Create a department first before assigning users.</p>
      ) : (
        <div className={styles.assignmentList}>
          {departments.map((dept) => (
            <div key={dept.id} className={styles.assignmentRow}>
              <label className={styles.assignmentPrimary}>
                <input
                  type="checkbox"
                  name="departmentIds"
                  value={dept.id}
                  checked={checked.has(dept.id)}
                  onChange={(e) => toggleDept(dept.id, e.target.checked)}
                  disabled={isPending}
                />
                {dept.name}
              </label>
              <label>
                <input
                  type="radio"
                  name="primaryDepartmentId"
                  value={dept.id}
                  checked={primary === dept.id}
                  disabled={!checked.has(dept.id) || isPending}
                  onChange={() => setPrimary(dept.id)}
                />
                Primary
              </label>
            </div>
          ))}
        </div>
      )}

      <button type="submit" disabled={isPending || departments.length === 0}>
        {isPending ? "Saving…" : "Save assignment"}
      </button>
    </form>
  );
}
