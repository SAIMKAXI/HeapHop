import { startTransition, type FormEvent } from "react";

/**
 * An onSubmit that runs a form action without clearing the form. React empties a form after
 * `<form action={…}>` finishes, so a refused form would lose its passwords and its country.
 */
export function submitKeepingFields(action: (form: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => action(form));
  };
}
