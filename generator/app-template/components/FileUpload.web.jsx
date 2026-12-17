import { createElement, useRef } from 'react';
import { View } from 'react-native';
import { addAndUpload } from '../services/upload';
import FileUploadView from './FileUploadView';
import { useVisibility } from './useVisibility';

/**
 * File Upload for web builds and the Studio browser preview: the browser's file chooser.
 * Same props, value and upload rules as FileUpload.jsx (Android).
 */
export default function FileUpload({
  testID,
  label,
  value,
  allowedTypes = [],
  maxSizeMb = 10,
  maxFiles = 1,
  uploadTarget,
  required = false,
  readOnly = false,
  helpText,
  error = null,
  visible = true,
  enabled = true,
  responsive = 'all',
  layoutWidth,
  style,
  onChange,
  onUploaded,
  onError,
}) {
  const inputRef = useRef(null);
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const editable = enabled && !readOnly;

  const onFiles = async (event) => {
    const picked = Array.from(event.target.files || []).map((file) => ({ name: file.name, size: file.size, mimeType: file.type || null, file }));
    event.target.value = '';
    if (picked.length) await addAndUpload(picked, { value, maxFiles, allowedTypes, maxSizeMb, uploadTarget, setValue: onChange, onUploaded, onError });
  };

  return (
    <View>
      {createElement('input', {
        ref: inputRef,
        type: 'file',
        'data-testid': testID ? `${testID}-input` : undefined,
        'aria-hidden': 'true',
        tabIndex: -1,
        accept: Array.isArray(allowedTypes) && allowedTypes.length ? allowedTypes.join(',') : undefined,
        multiple: maxFiles > 1,
        onChange: onFiles,
        style: { display: 'none' },
      })}
      <FileUploadView
        testID={testID}
        label={label}
        value={value}
        maxFiles={maxFiles}
        required={required}
        helpText={helpText}
        error={error}
        editable={editable}
        style={style}
        onPick={() => inputRef.current && inputRef.current.click()}
        onRemove={(index) => onChange && onChange((Array.isArray(value) ? value : []).filter((_, i) => i !== index))}
      />
    </View>
  );
}
