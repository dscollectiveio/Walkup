import { startTransition, type FormEvent } from "react";

/**
 * For `<form onSubmit={keepForm(action)}>` with a `useActionState` action. React empties a form after `<form action>` runs,
 * even when it came back with an error; this way what was typed stays put to be corrected.
 */
export function keepForm(action: (data: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
}
