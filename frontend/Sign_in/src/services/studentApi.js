// src/services/studentApi.js

export const STUDENT_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

async function studentApiRequest(path, options = {}) {
  const headers = { ...(options.headers || {}) };

  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = headers["Content-Type"] || "application/json";
  }

  const response = await fetch(`${STUDENT_API_BASE_URL}${path}`, {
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

    throw new Error(
      data?.error ||
      detail ||
      `Student API request failed (${response.status}).`
    );
  }

  return data;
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

export const getStudentTasks = ({ status, page = 1, limit = 100 } = {}) => {
  const params = new URLSearchParams();

  if (status) {
    params.set("status", status);
  }

  params.set("page", String(page));
  params.set("limit", String(limit));

  return studentApiRequest(`/student/tasks?${params.toString()}`);
};

export const submitStudentTask = ({ taskId, comment, file }) => {
  const formData = new FormData();
  formData.append("comment", comment);
  formData.append("file", file);

  return studentApiRequest(`/student/tasks/${taskId}/submissions`, {
    method: "POST",
    body: formData,
  });
};

export const getStudentProgress = () =>
  studentApiRequest("/student/progress");
