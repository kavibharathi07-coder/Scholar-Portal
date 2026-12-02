// src/services/studentApi.js

export const STUDENT_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || "https://scholar-portal-poul.onrender.com/api/v1").replace(/\/$/, "");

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

const submissionFormData = ({ title, description, file }) => {
  const formData = new FormData();
  formData.append("title", title);
  formData.append("description", description || "");
  formData.append("file", file);
  return formData;
};

export const createStudentSubmission = ({
  title,
  description,
  file,
  submissionDate,
}) => {
  const formData = submissionFormData({ title, description, file });
  if (submissionDate) {
    formData.append("submission_date", submissionDate);
  }

  return studentApiRequest("/student/submissions", {
    method: "POST",
    body: formData,
  });
};

export const createStudentResubmission = ({
  submissionId,
  title,
  description,
  file,
}) =>
  studentApiRequest(
    `/student/submissions/${submissionId}/resubmissions`,
    {
      method: "POST",
      body: submissionFormData({ title, description, file }),
    }
  );

export const getStudentHistory = ({ year, month, week } = {}) => {
  const params = new URLSearchParams();
  if (year !== undefined) params.set("year", String(year));
  if (month !== undefined) params.set("month", String(month));
  if (week !== undefined) params.set("week", String(week));

  const query = params.toString();
  return studentApiRequest(`/student/history${query ? `?${query}` : ""}`);
};

export const downloadStudentProof = async (submissionId, attemptNumber) => {
  const query = attemptNumber
    ? `?attempt_number=${encodeURIComponent(attemptNumber)}`
    : "";
  const response = await fetch(
    `${STUDENT_API_BASE_URL}/student/submissions/${submissionId}/proof${query}`,
    { credentials: "include" }
  );

  if (!response.ok) {
    let message = `Could not download proof (${response.status}).`;
    try {
      const body = await response.json();
      message = body?.detail || body?.error || message;
    } catch {
      // Keep the response status message if the server is not JSON.
    }

    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return response.blob();
};
