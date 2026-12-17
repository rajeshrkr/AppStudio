import { Alert } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { addAndUpload } from '../services/upload';
import FileUploadView from './FileUploadView';
import { useVisibility } from './useVisibility';

const imagesOnly = (types) => Array.isArray(types) && types.length > 0 && types.every((t) => String(t).toLowerCase().startsWith('image/'));

/**
 * File Upload for Android (FR-CMP-019, OD-05): expo-image-picker when only images are allowed (Take photo with the
 * camera, or Choose from gallery), expo-document-picker otherwise. Files upload as soon as they are picked;
 * web builds use FileUpload.web.jsx.
 */
/** Asks where the picture comes from: 'camera', 'library' or null (cancelled). */
const askImageSource = () =>
  new Promise((resolve) => {
    Alert.alert('Add a picture', undefined, [
      { text: 'Take photo', onPress: () => resolve('camera') },
      { text: 'Choose from gallery', onPress: () => resolve('library') },
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
    ], { cancelable: true, onDismiss: () => resolve(null) });
  });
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
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const editable = enabled && !readOnly;

  const pick = async () => {
    let picked = [];
    if (imagesOnly(allowedTypes)) {
      const source = await askImageSource();
      if (!source) return;
      let result;
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          if (onError) onError({ file: null, message: 'Camera permission is needed to take a photo.' });
          return;
        }
        // Moderate quality keeps photos small enough to upload over mobile data.
        result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.5 });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: maxFiles > 1, quality: 0.7 });
      }
      if (result.canceled) return;
      picked = result.assets.map((a) => ({ name: a.fileName || a.uri.split('/').pop(), size: a.fileSize, mimeType: a.mimeType || 'image/jpeg', uri: a.uri }));
    } else {
      const result = await DocumentPicker.getDocumentAsync({
        type: allowedTypes.length ? allowedTypes : '*/*',
        multiple: maxFiles > 1,
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      picked = result.assets.map((a) => ({ name: a.name, size: a.size, mimeType: a.mimeType, uri: a.uri }));
    }
    await addAndUpload(picked, { value, maxFiles, allowedTypes, maxSizeMb, uploadTarget, setValue: onChange, onUploaded, onError });
  };

  return (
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
      onPick={pick}
      onRemove={(index) => onChange && onChange((Array.isArray(value) ? value : []).filter((_, i) => i !== index))}
    />
  );
}
