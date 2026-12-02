/**
 * Mentor Portal API Client
 *
 * Connects the Mentor Dashboard frontend to the FastAPI backend (/api/v1).
 * Uses HTTP-only cookie authentication via `credentials: "include"`.
 */

export const API_BASE_URL =
  ((typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) ||
    "https://scholar-portal-poul.onrender.com/api/v1").replace(/\/$/, "");

/**
 * Custom error carrying HTTP status code and parsed FastAPI detail message.
 */
export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

/**
 * Extracts a human-readable error message from FastAPI error payloads.
 */
function extractErrorMessage(payload, status) {
  if (!payload) return `Request failed with status ${status}`;

  if (typeof payload.detail === "string") {
    return payload.detail;
  }

  if (Array.isArray(payload.detail) && payload.detail.length > 0) {
    return payload.detail
      .map((item) => {
        const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null;
        return field ? `${field}: ${item.msg}` : item.msg;
      })
      .join("; ");
  }

  if (typeof payload.message === "string") {
    return payload.message;
  }

  return `Request failed with status ${status}`;
}

/**
 * Builds a query string from an object, omitting null, undefined, and empty strings.
 */
function buildQuery(params = {}) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  });
  const qs = searchParams.toString();
  return qs ? `?${qs}` : "";
}

/**
 * Core JSON fetch wrapper with cookie credentials and uniform error parsing.
 */
async function requestJson(path, options = {}) {
  const { headers: customHeaders, ...restOptions } = options;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(customHeaders || {}),
    },
    ...restOptions,
  });

  let payload = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    payload = await response.json().catch(() => null);
  }

  if (!response.ok) {
    throw new ApiError(extractErrorMessage(payload, response.status), response.status, payload);
  }

  return payload;
}

/**
 * Resolves a backend proof_url (e.g., "/api/v1/mentor/submissions/104/proof")
 * or submission ID into a full request URL without duplicating "/api/v1".
 */
export function resolveProofUrl({ proofUrl, submissionId, attemptNumber } = {}) {
  let base;

  if (proofUrl) {
    if (/^https?:\/\//i.test(proofUrl)) {
      base = proofUrl;
    } else if (proofUrl.startsWith("/api/v1/")) {
      const normalizedBase = API_BASE_URL.replace(/\/api\/v1\/?$/, "");
      base = `${normalizedBase}${proofUrl}`;
    } else if (proofUrl.startsWith("/")) {
      base = `${API_BASE_URL}${proofUrl}`;
    } else {
      base = `${API_BASE_URL}/${proofUrl}`;
    }
  } else if (submissionId !== undefined && submissionId !== null) {
    base = `${API_BASE_URL}/mentor/submissions/${encodeURIComponent(submissionId)}/proof`;
  } else {
    throw new Error("Either proofUrl or submissionId is required to resolve proof URL.");
  }

  if (attemptNumber !== undefined && attemptNumber !== null && attemptNumber !== "") {
    const urlObj = new URL(base, window.location.origin);
    urlObj.searchParams.set("attempt_number", String(attemptNumber));
    return urlObj.toString();
  }

  return base;
}

export const mentorApi = {
  // ---------------------------------------------------------------------------
  // Mentor Dashboard & Daily Submissions
  // ---------------------------------------------------------------------------

  /**
   * GET /mentor/dashboard?week_start=YYYY-MM-DD
   */
  getDashboard(weekStart) {
    const qs = buildQuery({ week_start: weekStart });
    return requestJson(`/mentor/dashboard${qs}`, { method: "GET" });
  },

  /**
   * GET /mentor/days/{date}/students?status=submitted|missing
   */
  getDayStudents(date, status = "submitted") {
    const qs = buildQuery({ status });
    return requestJson(`/mentor/days/${encodeURIComponent(date)}/students${qs}`, {
      method: "GET",
    });
  },

  // ---------------------------------------------------------------------------
  // Student Roster & Assignments
  // ---------------------------------------------------------------------------

  /**
   * GET /mentor/students?search=&page=1&limit=20
   */
  listStudents({ search = "", page = 1, limit = 20 } = {}) {
    const qs = buildQuery({ search: search.trim(), page, limit });
    return requestJson(`/mentor/students${qs}`, { method: "GET" });
  },

  /**
   * POST /mentor/students
   */
  addStudent(email) {
    return requestJson("/mentor/students", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },

  /**
   * DELETE /mentor/students/{student_id}
   */
  removeStudent(studentId) {
    return requestJson(`/mentor/students/${encodeURIComponent(studentId)}`, {
      method: "DELETE",
    });
  },

  /**
   * POST /mentor/students/{student_id}/reassign
   */
  reassignStudent(studentId, mentorEmail) {
    return requestJson(`/mentor/students/${encodeURIComponent(studentId)}/reassign`, {
      method: "POST",
      body: JSON.stringify({ mentor_email: mentorEmail }),
    });
  },

  /**
   * GET /mentor/students/{student_id}/assignment-history
   */
  getStudentAssignmentHistory(studentId) {
    return requestJson(
      `/mentor/students/${encodeURIComponent(studentId)}/assignment-history`,
      { method: "GET" }
    );
  },

  // ---------------------------------------------------------------------------
  // Student Views for Mentors (Read-Only)
  // ---------------------------------------------------------------------------

  /**
   * GET /mentor/students/{student_id}/dashboard
   */
  getStudentDashboard(studentId) {
    return requestJson(`/mentor/students/${encodeURIComponent(studentId)}/dashboard`, {
      method: "GET",
    });
  },

  /**
   * GET /mentor/students/{student_id}/profile
   */
  getStudentProfile(studentId) {
    return requestJson(`/mentor/students/${encodeURIComponent(studentId)}/profile`, {
      method: "GET",
    });
  },

  /**
   * GET /mentor/students/{student_id}/history?year=YYYY&week=WW
   */
  getStudentHistory(studentId, { year, week }) {
    const qs = buildQuery({ year, week });
    return requestJson(`/mentor/students/${encodeURIComponent(studentId)}/history${qs}`, {
      method: "GET",
    });
  },

  /**
   * GET /mentor/submissions/{submission_id}/proof?attempt_number=N
   * Returns { blob, objectUrl, contentType } for previewing or downloading PDFs.
   * Caller is responsible for calling URL.revokeObjectURL(objectUrl) when done.
   */
  async fetchProofBlob({ proofUrl, submissionId, attemptNumber } = {}) {
    const url = resolveProofUrl({ proofUrl, submissionId, attemptNumber });
    const response = await fetch(url, {
      method: "GET",
      credentials: "include",
    });

    if (!response.ok) {
      let payload = null;
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        payload = await response.json().catch(() => null);
      }
      throw new ApiError(
        extractErrorMessage(payload, response.status) || "Could not download proof.",
        response.status,
        payload
      );
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    return {
      blob,
      objectUrl,
      contentType: response.headers.get("content-type") || "application/pdf",
    };
  },

  // ---------------------------------------------------------------------------
  // Reviewing Work
  // ---------------------------------------------------------------------------

  /**
   * GET /mentor/review-feedback-options
   */
  getReviewFeedbackOptions() {
    return requestJson("/mentor/review-feedback-options", { method: "GET" });
  },

  /**
   * PATCH /mentor/submissions/{submission_id}/review
   */
  reviewSubmission(submissionId, { decision, feedback, allowResubmission = false }) {
    const body =
      decision === "ACCEPTED"
        ? { decision: "ACCEPTED" }
        : {
            decision: "REJECTED",
            feedback,
            allow_resubmission: Boolean(allowResubmission),
          };

    return requestJson(`/mentor/submissions/${encodeURIComponent(submissionId)}/review`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },

  // ---------------------------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------------------------

  /**
   * GET /notifications?unread_only=false&limit=20
   */
  listNotifications({ unreadOnly = false, limit = 20 } = {}) {
    const qs = buildQuery({ unread_only: unreadOnly, limit });
    return requestJson(`/notifications${qs}`, { method: "GET" });
  },

  /**
   * PATCH /notifications/{notification_id}/read
   */
  markNotificationRead(notificationId) {
    return requestJson(`/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: "PATCH",
    });
  },
};

export default mentorApi;
