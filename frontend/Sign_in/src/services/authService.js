// src/services/authService.js

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

async function apiRequest(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = headers["Content-Type"] || "application/json";
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    credentials: "include",
    headers,
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const detail = Array.isArray(data?.detail)
      ? data.detail[0]?.msg
      : data?.detail;
    const message =
      data?.error ||
      detail ||
      `Request failed (${response.status}).`;

    throw new Error(message);
  }

  return data;
}

export const loginUser = async ({ email, password, role }) => {
  const normalizedEmail = email?.trim().toLowerCase();

  if (!normalizedEmail) throw new Error("Email is required.");
  if (!password) throw new Error("Password is required.");
  if (!normalizedEmail.endsWith("@rajalakshmi.edu.in")) {
    throw new Error("Please use your official @rajalakshmi.edu.in email.");
  }
  if (!["student", "mentor"].includes(role)) {
    throw new Error("Please select Student or Mentor.");
  }

  return apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: normalizedEmail,
      password,
      role,
    }),
  });
};

export const getCurrentUser = () => apiRequest("/auth/me");

export const logoutUser = () =>
  apiRequest("/auth/logout", { method: "POST" });

export const requestPasswordOtp = (email) =>
  apiRequest("/auth/forgot-password/request-otp", {
    method: "POST",
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });

export const verifyPasswordOtp = (email, otp) =>
  apiRequest("/auth/forgot-password/verify-otp", {
    method: "POST",
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      otp: String(otp).trim(),
    }),
  });

export const resetPassword = (email, otp, newPassword, confirmPassword) =>
  apiRequest("/auth/forgot-password/reset-password", {
    method: "POST",
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      otp: String(otp).trim(),
      new_password: newPassword,
      confirm_password: confirmPassword,
    }),
  });

  // Student Dashboard

export const getStudentDashboard = () => apiRequest("/student/dashboard");
export const getStudentProfile = () => apiRequest("/student/profile");
export const updateStudentProfile = (updates) =>
  apiRequest("/student/profile", {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
export const getStudentTasks = ({ status, page = 1, limit = 100 } = {}) => {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  params.set("page", String(page));
  params.set("limit", String(limit));
  return apiRequest(`/student/tasks?${params.toString()}`);
};
export const submitStudentTask = ({ taskId, comment, file }) => {
  const formData = new FormData();
  formData.append("comment", comment);
  formData.append("file", file);
  return apiRequest(`/student/tasks/${taskId}/submissions`, {
    method: "POST",
    body: formData,
  });
};
export const getStudentProgress = () => apiRequest("/student/progress");
