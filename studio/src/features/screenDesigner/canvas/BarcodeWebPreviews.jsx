import { useState } from 'react';

// Browser-only previews: no Expo Camera, native bridge or mobile-only imports.
export function BarcodeScanPreview({ label = 'Scan QR / Barcode', scanType = 'both', enabled = true, onChange, onScan }) {
  const [code, setCode] = useState('');
  // Preview has no camera: typing a code and "Simulate scan" does what a scan does in the app (value + onScan).
  const live = Boolean(onChange || onScan);
  const scan = () => {
    const value = code.trim();
    if (!value) return;
    onChange?.(value);
    onScan?.({ value, type: 'qr' });
    setCode('');
  };
  return <div className="border rounded-3 bg-light p-3 text-center" role={live ? 'group' : 'img'} aria-label={`${label} scanner preview`}>
    <i className="bi bi-qr-code-scan fs-1 text-primary" aria-hidden="true" />
    <div className="fw-semibold mt-2">{label}</div>
    <div className="small text-muted">Mode: {scanType === 'qr' ? 'QR code' : scanType === 'barcode' ? 'Barcode' : 'QR + Barcode'}</div>
    {live ? (
      <div className="input-group input-group-sm mt-2">
        <input className="form-control" aria-label="Code to simulate a scan" placeholder="Type a code to simulate a scan" value={code} disabled={!enabled} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && scan()} />
        <button type="button" className="btn btn-primary" disabled={!enabled || !code.trim()} onClick={scan}>Simulate scan</button>
      </div>
    ) : (
      <button type="button" className="btn btn-outline-primary btn-sm mt-2" disabled>Open Camera</button>
    )}
    <div className="small text-muted mt-2">{enabled ? 'Camera scanning works in the installed mobile app.' : 'Component disabled.'}</div>
  </div>;
}
export function BarcodeGeneratePreview({ label = 'Code', value = 'DEMO123', format = 'qr', size = 180, showValue = true }) {
  const qr = format === 'qr';
  return <div className="border rounded-3 bg-white p-3 text-center" role="img" aria-label={`${label} code preview`}>
    <div className="fw-semibold mb-2">{label}</div>
    <div className="d-flex justify-content-center align-items-center mx-auto border rounded bg-light" style={{width: Math.min(200, Math.max(90, Number(size) || 150)),height:qr ? Math.min(200, Math.max(90, Number(size) || 150)) : 95}}>
      <i className={`bi ${qr ? 'bi-qr-code' : 'bi-upc-scan'} text-dark`} style={{fontSize:qr ? 80 : 60}} aria-hidden="true"/>
    </div>
    {showValue && <div className="small text-break mt-2">{String(value ?? '')}</div>}
    <div className="small text-muted">Design preview ({format}); actual code rendered in the mobile app.</div>
  </div>;
}
