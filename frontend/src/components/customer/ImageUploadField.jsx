import { useEffect, useState } from "react";
import { Icon } from "../Icons";
import { CUSTOMER_PHOTO_ACCEPT, CUSTOMER_PHOTO_RULES, formatFileSize, validateCustomerPhotos } from "../../utils/customerUpload";

/**
 * Field unggah foto khusus customer.
 * - Hanya JPG, JPEG, PNG (dicek dari ekstensi, MIME, dan isi file).
 * - Maksimal `maxFiles` foto, masing-masing maksimal 5 MB.
 */
export default function ImageUploadField({
  id,
  label,
  files,
  onChange,
  maxFiles = CUSTOMER_PHOTO_RULES.maxFiles,
  required = false,
  optional = false,
  disabled = false,
  hint,
  error
}) {
  const [previews, setPreviews] = useState([]);
  const [messages, setMessages] = useState([]);
  const [checking, setChecking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const rules = { ...CUSTOMER_PHOTO_RULES, maxFiles };
  const single = maxFiles === 1;
  const full = files.length >= maxFiles;

  useEffect(() => {
    const next = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
    setPreviews(next);
    return () => next.forEach(({ url }) => URL.revokeObjectURL(url));
  }, [files]);

  const addFiles = async (selected) => {
    if (!selected.length || disabled) return;
    setChecking(true);
    // Mode satu foto: foto baru menggantikan foto lama.
    const base = single ? [] : files;
    const { accepted, errors } = await validateCustomerPhotos(selected, base, rules);
    setChecking(false);
    setMessages(errors);
    if (accepted.length) onChange(single ? accepted.slice(0, 1) : [...base, ...accepted]);
  };

  const onInputChange = (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    addFiles(selected);
  };

  const onDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    addFiles(Array.from(event.dataTransfer?.files || []));
  };

  const remove = (index) => {
    setMessages([]);
    onChange(files.filter((_, fileIndex) => fileIndex !== index));
  };

  const describedBy = `${id}-hint${messages.length || error ? ` ${id}-error` : ""}`;
  const canPick = !disabled && (single || !full);

  return (
    <div className={`customer-upload ${error || messages.length ? "has-error" : ""}`}>
      <div className="customer-upload-label">
        <span>{label} {required && <span className="required-indicator">*</span>}{optional && <span className="field-optional">(opsional)</span>}</span>
        {!single && <span className="customer-upload-count" aria-live="polite">{files.length}/{maxFiles} foto</span>}
      </div>
      <label
        htmlFor={id}
        className={`customer-upload-drop ${dragging ? "dragging" : ""} ${canPick ? "" : "disabled"}`}
        onDragOver={(event) => { event.preventDefault(); if (canPick) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={canPick ? onDrop : (event) => event.preventDefault()}
      >
        <span className="customer-upload-icon" aria-hidden="true"><Icon name="file" size={20} /></span>
        <span className="customer-upload-copy">
          <strong>{checking ? "Memeriksa foto..." : full && !single ? "Batas foto tercapai" : single && files.length ? "Ganti foto" : "Pilih foto"}</strong>
          <small>{full && !single ? "Hapus salah satu foto untuk menambah yang lain." : "Ketuk untuk memilih dari galeri atau kamera."}</small>
        </span>
        <input
          id={id}
          className="visually-hidden-file-input"
          type="file"
          accept={CUSTOMER_PHOTO_ACCEPT}
          multiple={!single}
          onChange={onInputChange}
          disabled={!canPick || checking}
          aria-describedby={describedBy}
          aria-invalid={Boolean(error || messages.length) || undefined}
          aria-required={required || undefined}
        />
      </label>
      <small className="customer-upload-hint" id={`${id}-hint`}>
        {hint || `Format JPG, JPEG, atau PNG · Maks. ${rules.maxSizeMb} MB per foto${single ? "" : ` · Maks. ${maxFiles} foto`}`}
      </small>
      {(messages.length > 0 || error) && <div className="customer-upload-errors" id={`${id}-error`} role="alert">
        {error && <p>{error}</p>}
        {messages.map((message) => <p key={message}>{message}</p>)}
      </div>}
      {previews.length > 0 && <ul className="customer-upload-previews">
        {previews.map(({ file, url }, index) => <li key={`${file.name}-${file.size}-${file.lastModified}-${index}`}>
          <img src={url} alt={`Pratinjau ${file.name}`} />
          <span className="customer-upload-meta" title={file.name}><strong>{file.name}</strong><small>{formatFileSize(file.size)}</small></span>
          <button type="button" className="customer-upload-remove" onClick={() => remove(index)} disabled={disabled} aria-label={`Hapus foto ${file.name}`}>×</button>
        </li>)}
      </ul>}
    </div>
  );
}
