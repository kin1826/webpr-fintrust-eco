import { useId, type ReactNode } from 'react';

interface FormFieldProps {
  label: string;
  required?: boolean;
  helpText?: string;
  error?: string;
  children: (props: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby': string | undefined;
  }) => ReactNode;
}

export function FormField({
  label,
  required = false,
  helpText,
  error,
  children,
}: FormFieldProps) {
  const id = useId();
  const helpId = helpText ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy =
    [helpId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="ft-field">
      <label className="ft-label" htmlFor={id}>
        {label}
        {required && (
          <span className="ft-label-required" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': describedBy,
      })}
      {helpText && (
        <span id={helpId} className="ft-help">
          {helpText}
        </span>
      )}
      {error && (
        <span id={errorId} className="ft-field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
