import { useEffect, useState } from "react";
import { Button } from "./UI";

export default function PhotoPicker({ files, onChange, onError, disabled = false, maxFiles = 5, maxSizeMb = 5, label = "Foto", id }) {
  const [previews, setPreviews] = useState([]);
  useEffect(() => {
    const next = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
    setPreviews(next);
    return () => next.forEach(({ url }) => URL.revokeObjectURL(url));
  }, [files]);

  const selectFiles = (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length + selected.length > maxFiles) {
      onError(`Maksimal ${maxFiles} foto dapat dipilih.`);
      return;
    }
    if (selected.some((file) => file.size > maxSizeMb * 1024 * 1024)) {
      onError(`Ukuran setiap foto maksimal ${maxSizeMb} MB.`);
      return;
    }
    onError("");
    onChange([...files, ...selected]);
  };

  return (
    <div className="photo-picker">
      <label className="field-label" htmlFor={id}>{label}<input id={id} type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" multiple onChange={selectFiles} disabled={disabled || files.length >= maxFiles} /></label>
      <small className="photo-picker-hint">{files.length}/{maxFiles} foto · JPG, PNG, WEBP · Maks. {maxSizeMb} MB/foto</small>
      {previews.length > 0 && <ul className="photo-preview-grid">{previews.map(({ file, url }, index) => <li key={`${file.name}-${file.size}-${file.lastModified}-${index}`}>
        <img src={url} alt={`Pratinjau ${file.name}`} />
        <span title={file.name}>{file.name}</span>
        <Button type="button" variant="danger-outline" size="small" onClick={() => onChange(files.filter((_, fileIndex) => fileIndex !== index))} disabled={disabled}>Hapus</Button>
      </li>)}</ul>}
    </div>
  );
}
