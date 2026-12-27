import { useEffect, useRef, useState } from 'react';
import { getReceiptPDF, getReceiptForPrint } from '../api/receiptApi';
import { receiptError, saveReceipt } from '../utils/receipt';

export default function useReceipt(bookingId, counter = false) {
  const [state, setState] = useState(null);
  const request = useRef(null);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, [bookingId]);

  const run = async (onPrint) => {
    if (!bookingId || request.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setState({ bookingId, busy: onPrint ? 'print' : 'download' });
    let message = '';
    try {
      if (counter && onPrint) {
        const receipt = await getReceiptForPrint(bookingId, signal);
        if (!signal.aborted) onPrint(receipt);
      } else {
        const blob = await getReceiptPDF(bookingId, { counter, signal });
        if (signal.aborted) return;
        saveReceipt(blob);
        message = 'Đã tải biên nhận PDF.';
      }
    } catch (error) {
      if (!signal.aborted) message = receiptError(error);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setState({ bookingId, message });
      }
    }
  };

  const current = state?.bookingId === bookingId ? state : null;
  return { busy: current?.busy, message: current?.message, download: () => run(), print: run };
}
