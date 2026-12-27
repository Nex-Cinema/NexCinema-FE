import axios from "axios";

const axiosClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api/v1",
  headers: {
    "Content-Type": "application/json",
  },
});

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

axiosClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("accessToken");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

const AUTH_STORAGE_KEYS = [
  "accessToken",
  "refreshToken",
  "userRole",
  "userName",
  "userCode",
  "userInfo",
];

const clearAuthStorage = () => {
  if (typeof localStorage === "undefined") return;
  AUTH_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
};

const redirectToLoginOnce = () => {
  if (typeof window === "undefined" || !window.location) return;
  if (window.location.pathname !== "/login") {
    window.location.href = "/login";
  }
};

const isAuthBypassRequest = (config) => {
  const url = String(config?.url || "");
  return (
    url.includes("/auth/refresh-token") ||
    url.includes("/auth/login") ||
    url.includes("/auth/register")
  );
};

axiosClient.interceptors.response.use(
  (response) => {
    if (response.config?.responseType === "blob" && response.data instanceof Blob) {
      return response.data;
    }
    const { success, data, message, pagination } = response.data;
    if (success) {
      if (pagination) {
        return { data, pagination };
      }
      return data;
    }
    return Promise.reject(new Error(message || "Có lỗi xảy ra"));
  },
  async (error) => {
    const originalRequest = error.config;

    // Check if error status is 401 and it hasn't been retried yet (skip auth endpoints)
    if (
      originalRequest &&
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !isAuthBypassRequest(originalRequest)
    ) {
      if (isRefreshing) {
        originalRequest._retry = true;
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers = originalRequest.headers || {};
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return axiosClient(originalRequest);
          }, (err) => {
            return Promise.reject(originalRequest.stayOnPage ? { status: 401 } : err);
          });
      }

      const refreshToken =
        typeof localStorage !== "undefined"
          ? localStorage.getItem("refreshToken")
          : null;

      if (!refreshToken) {
        clearAuthStorage();
        processQueue(error, null);
        if (originalRequest.stayOnPage) return Promise.reject({ status: 401 });
        redirectToLoginOnce();
        const errData = error.response?.data;
        if (errData && typeof errData === "object") {
          return Promise.reject({ ...errData, status: error.response?.status });
        }
        return Promise.reject(errData || error);
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const apiBase =
          import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api/v1";
        const response = await axios.post(`${apiBase}/auth/refresh-token`, {
          refreshToken,
        }, { timeout: 12000 });

        const newAccessToken = response?.data?.data?.accessToken;
        if (!newAccessToken) {
          throw new Error("Không nhận được access token mới.");
        }
        if (typeof localStorage === "undefined" || !localStorage.getItem("refreshToken")) {
          throw new Error("Phiên đăng nhập đã kết thúc.");
        }

        localStorage.setItem("accessToken", newAccessToken);
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;

        processQueue(null, newAccessToken);
        return axiosClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        clearAuthStorage();
        if (originalRequest.stayOnPage) return Promise.reject({ status: 401 });
        redirectToLoginOnce();
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    // In-call authentication must preserve the live connection and hide raw response data.
    if (originalRequest?.stayOnPage) return Promise.reject({ status: error.response?.status });
    const errData = error.response?.data;
    if (errData && typeof errData === "object") {
      return Promise.reject({ ...errData, status: error.response?.status });
    }
    return Promise.reject(errData || error);
  },
);

export default axiosClient;
