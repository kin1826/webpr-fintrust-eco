import { forwardRef, useState, type ChangeEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export interface PasswordInputProps {
  id: string;
  value: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  hasError?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  /** Controlled visibility state (optional; uncontrolled independent state if omitted). */
  visible?: boolean;
  onVisibleChange?: (visible: boolean) => void;
  showLabel?: string;
  hideLabel?: string;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput(
    {
      id,
      value,
      onChange,
      placeholder,
      autoComplete,
      disabled = false,
      hasError = false,
      'aria-invalid': ariaInvalid,
      'aria-describedby': ariaDescribedBy,
      visible,
      onVisibleChange,
      showLabel = 'Hiện mật khẩu',
      hideLabel = 'Ẩn mật khẩu',
    },
    ref,
  ) {
    const [internalVisible, setInternalVisible] = useState(false);
    const isControlled = visible !== undefined;
    const isVisible = isControlled ? visible : internalVisible;

    const handleToggle = () => {
      const next = !isVisible;
      if (!isControlled) {
        setInternalVisible(next);
      }
      onVisibleChange?.(next);
    };

    return (
      <div
        style={{
          display: 'flex',
          gap: 8,
          alignItems: 'center',
        }}
      >
        <input
          ref={ref}
          id={id}
          type={isVisible ? 'text' : 'password'}
          autoComplete={autoComplete}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          className={`ft-input ${hasError ? 'error' : ''}`}
          style={{ flex: 1 }}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onChange={onChange}
        />
        <button
          type="button"
          className="ft-btn ft-btn-outline"
          style={{ minWidth: 44, minHeight: 44, paddingInline: 12 }}
          aria-label={isVisible ? hideLabel : showLabel}
          aria-pressed={isVisible}
          aria-controls={id}
          disabled={disabled}
          onClick={handleToggle}
        >
          {isVisible ? (
            <EyeOff size={18} aria-hidden="true" />
          ) : (
            <Eye size={18} aria-hidden="true" />
          )}
          <span style={{ fontSize: '0.8125rem' }}>
            {isVisible ? 'Ẩn' : 'Hiện'}
          </span>
        </button>
      </div>
    );
  },
);
