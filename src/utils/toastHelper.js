import { toast } from "react-hot-toast";
import { extractApiErrorMessage } from "./paymentFlowHelper";

export const getErrorMessage = (error, fallback = "Thao tác thất bại.") => {
  return extractApiErrorMessage(error, fallback);
};

export const showSuccess = (message) => {
  toast.success(message);
};

export const showError = (message) => {
  toast.error(message);
};

export const showInfo = (message) => {
  toast(message, {
    icon: "ℹ️",
  });
};

export const showWarning = (message) => {
  toast(message, {
    icon: "⚠️",
  });
};
