import React, { createContext, useCallback, useContext, useState } from 'react';
import { AssetQrScannerModal } from '@/components/asset-qr-scanner-modal';

export interface OpenQrScannerOptions {
  onCodeCaptured?: (code: string) => void;
  title?: string;
  helperText?: string;
}

interface QrScannerContextValue {
  openScanner: () => void;
  openScannerWithOptions: (options: OpenQrScannerOptions) => void;
  closeScanner: () => void;
}

const QrScannerContext = createContext<QrScannerContextValue>({
  openScanner: () => {},
  openScannerWithOptions: () => {},
  closeScanner: () => {},
});

export function QrScannerProvider({ children }: { children: React.ReactNode }) {
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanOptions, setScanOptions] = useState<OpenQrScannerOptions | undefined>(undefined);

  const openScanner = useCallback(() => {
    setScanOptions(undefined);
    setIsScannerOpen(true);
  }, []);

  const openScannerWithOptions = useCallback((options: OpenQrScannerOptions) => {
    setScanOptions(options);
    setIsScannerOpen(true);
  }, []);

  const closeScanner = useCallback(() => {
    setIsScannerOpen(false);
    setScanOptions(undefined);
  }, []);

  return (
    <QrScannerContext.Provider value={{ openScanner, openScannerWithOptions, closeScanner }}>
      {children}
      <AssetQrScannerModal
        visible={isScannerOpen}
        onClose={closeScanner}
        onCodeCaptured={scanOptions?.onCodeCaptured}
        title={scanOptions?.title}
        helperText={scanOptions?.helperText}
      />
    </QrScannerContext.Provider>
  );
}

export function useQrScanner() {
  return useContext(QrScannerContext);
}
