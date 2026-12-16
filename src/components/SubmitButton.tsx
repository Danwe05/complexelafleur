"use client";

import { useFormStatus } from "react-dom";

/** Bouton d'envoi : se désactive et affiche un indicateur pendant l'action du formulaire. */
export function SubmitButton({
  children,
  className = "btn btn-primary",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  return (
    <button
      {...rest}
      type="submit"
      className={`${className}${pending ? " is-loading" : ""}`}
      disabled={pending || rest.disabled}
      aria-busy={pending}
    >
      {children}
    </button>
  );
}
