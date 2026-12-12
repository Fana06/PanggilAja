import { useState } from "react";
import { Icon } from "./Icons";

export default function PasswordField({ value, onChange, autoComplete, placeholder, required = false, minLength = 8, maxLength = 128, ...inputProps }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-field">
      <input
        {...inputProps}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        required={required}
        minLength={minLength}
        maxLength={maxLength}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Sembunyikan password" : "Tampilkan password"}
        aria-pressed={visible}
        title={visible ? "Sembunyikan password" : "Tampilkan password"}
      >
        <Icon name={visible ? "eyeOff" : "eye"} size={19} />
      </button>
    </div>
  );
}
