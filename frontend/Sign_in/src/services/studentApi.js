// src/services/studentApi.js

export const STUDENT_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

async function studentApiRequest(path, options = {}) {
  const headers = { ...(options.headers || {}) };

  // The browser must set the multipart boundary for FormData requests.
  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = headers["Content-Type"] || "application/json";
  }

  const response = await fetch(`${STUDENT_API_BASE_URL}${path}`, {
    ...options,
    credentials: "include",
    headers,
  });

  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const detail = Array.isArray(body?.detail)
      ? body.detail[0]?.msg
      : body?.detail;
    const error = new Error(
      body?.error || detail || `Student API request failed (${response.status}).`
    );
    error.status = response.status;
    throw error;
  }

  return body;
}

export const getStudentDashboard = () =>
  studentApiRequest("/student/dashboard");

export const getStudentProfile = () =>
  studentApiRequest("/student/profile");

export const updateStudentProfile = (updates) =>
  studentApiRequest("/student/profile", {
    method: "PATCH",
    body: JSON.stringify(updates),
  });

export const createStudentSubmission = ({ title, description, file }) => {
  const formData = new FormData();
  formData.append("title", title);
  formData.append("description", description);
  formData.append("file", file);

  return studentApiRequest("/student/submissions", {
    method: "POST",
    body: formData,
  });
};

export const getStudentHistory = ({ page = 1, limit = 50 } = {}) => {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  return studentApiRequest(`/student/history?${params.toString()}`);
};

export const downloadStudentProof = async (proofUrl) => {
  const apiOrigin = new URL(STUDENT_API_BASE_URL, window.location.origin).origin;
  const url = new URL(proofUrl, apiOrigin);
  if (url.origin !== apiOrigin) {
    throw new Error("Proof links must use the configured API origin.");
  }

  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) {
    const error = new Error(`Could not download proof (${response.status}).`);
    error.status = response.status;
    throw error;
  }

  return response.blob();
};
