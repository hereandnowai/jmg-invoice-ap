import { useRef, useState, type DragEvent } from 'react';
import { CameraCapture } from './CameraCapture';

interface CaptureUploadProps {
  onFilesSelected: (files: File[]) => void;
  disabled?: boolean;
}

const ACCEPT = 'image/*,application/pdf,.heic,.heif';

const supportsGetUserMedia =
  typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

export function CaptureUpload({ onFilesSelected, disabled }: CaptureUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement>(null);

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length) onFilesSelected(files);
  }

  function handleTakePhotoClick() {
    if (supportsGetUserMedia) {
      setShowCamera(true);
    } else {
      cameraFallbackInputRef.current?.click();
    }
  }

  return (
    <div className="capture-upload">
      <div
        className={`dropzone ${isDragging ? 'dropzone--active' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <p className="dropzone__title">Drop an invoice here</p>
        <p className="dropzone__hint">PDF, scanned PDF, JPG, PNG, or HEIC</p>
        <div className="dropzone__actions">
          <button type="button" disabled={disabled} onClick={() => fileInputRef.current?.click()}>
            Choose file
          </button>
          <button type="button" disabled={disabled} onClick={handleTakePhotoClick}>
            Take photo
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFilesSelected(files);
          e.target.value = '';
        }}
      />
      {/* Fallback only used when the browser has no getUserMedia support at all. */}
      <input
        ref={cameraFallbackInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFilesSelected(files);
          e.target.value = '';
        }}
      />

      {showCamera && (
        <CameraCapture
          onClose={() => setShowCamera(false)}
          onCapture={(file) => {
            setShowCamera(false);
            onFilesSelected([file]);
          }}
        />
      )}
    </div>
  );
}
