import React, { createContext, useCallback, useContext, useState } from 'react';
import { AssetQrScannerModal } from '@/components/asset-qr-scanner-modal';

interface QrScannerContextValue {
  openScanner: () => void;
  closeScanner: () => void;
}

const QrScannerContext = createContext<QrScannerContextValue>({
  openScanner: () => {},
  closeScanner: () => {},
});

export function QrScannerProvider({ children }: { children: React.ReactNode }) {
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const openScanner = useCallback(() => {
    setIsScannerOpen(true);
  }, []);

  const closeScanner = useCallback(() => {
    setIsScannerOpen(false);
  }, []);

  return (
    <QrScannerContext.Provider value={{ openScanner, closeScanner }}>
      {children}
      <AssetQrScannerModal visible={isScannerOpen} onClose={closeScanner} />
    </QrScannerContext.Provider>
  );
}

export function useQrScanner() {
  return useContext(QrScannerContext);
}
