import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { logoutUser } from "../services/authService";

import {
  createStudentSubmission,
  createStudentResubmission,
  downloadStudentProof,
  getStudentDashboard,
  getStudentHistory,
  getStudentProfile,
  updateStudentProfile,
} from "../services/studentApi";

import {
  CalendarDays,
  ChevronDown,
  FileText,
  History,
  ListChecks,
  LogOut,
  Paperclip,
  Plus,
  User,
} from "lucide-react";

// shadcn/ui components
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

// ==================================================
// CONSTANTS
// ==================================================

const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
];

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const TASKS_PER_PAGE = 1;

// Fixed sizes keep the schedule card the same height
const TASK_ROW_HEIGHT = 72;
const TASK_GAP = 12;

const TASK_LIST_HEIGHT = TASK_ROW_HEIGHT;

const INITIAL_TASKS = {
  Monday: [],
  Tuesday: [],
  Wednesday: [],
  Thursday: [],
  Friday: [],
};

const ALLOWED_EXTENSIONS = [".pdf"];

const CLOSED_CONFIRM = {
  isOpen: false,
  taskId: null,
  actionType: null,
  pendingFile: null,
};

// ==================================================
// HELPERS
// ==================================================

const getCurrentWeekday = () => {
  const today = DAY_NAMES[new Date().getDay()];
  return WEEKDAYS.includes(today) ? today : "Monday";
};

const getDefaultAvatar = (name, email) => {
  const displayName =
    name?.trim() || email?.split("@")[0] || "Student";

  return `https://ui-avatars.com/api/?name=${encodeURIComponent(
    displayName
  )}&background=eadfff&color=6534a2&size=128&bold=true`;
};

const getInitials = (name) =>
  (name || "S")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

const getHistoryWeekKey = (week) =>
  `${week?.week_start || ""}_${week?.week_end || ""}_${week?.week ?? ""}`;

const getLocalDateInputValue = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const normalizeHistoryDate = (value) => String(value || "").slice(0, 10);

const getHistorySemester = (weekStart) => {
  const month = Number(normalizeHistoryDate(weekStart).slice(5, 7));
  return month >= 1 && month <= 6 ? 1 : 2;
};

const getReviewPresentation = (task) => {
  const submissionStatus = String(task?.submissionStatus || task?.status || "").toUpperCase();

  if (submissionStatus === "APPROVED") {
    return {
      label: "Approved",
      detail: task.reviewFeedback || "The mentor approved this submission.",
      className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    };
  }

  if (
    submissionStatus === "REVISION_REQUIRED" ||
    submissionStatus === "REVISION_OVERDUE" ||
    submissionStatus === "RESUBMISSION_OPEN"
  ) {
    return {
      label:
        submissionStatus === "REVISION_OVERDUE"
          ? "Resubmission overdue"
          : "Mentor requested an update",
      detail: task.reviewFeedback || "The mentor requested changes to this submission.",
      className: "border-orange-200 bg-orange-50 text-orange-800",
    };
  }

  if (submissionStatus === "RESUBMITTED") {
    return {
      label: "Resubmitted",
      detail: "Your updated submission is waiting for mentor review.",
      className: "border-blue-200 bg-blue-50 text-blue-800",
    };
  }

  if (submissionStatus === "SUBMITTED") {
    return {
      label: "Review pending",
      detail: "Submitted successfully. Waiting for mentor review.",
      className: "border-blue-200 bg-blue-50 text-blue-800",
    };
  }

  if (task?.reviewFeedback) {
    return {
      label: "Mentor feedback",
      detail: task.reviewFeedback,
      className: "border-orange-200 bg-orange-50 text-orange-800",
    };
  }

  return null;
};

// ==================================================
// REUSABLE UI COMPONENTS
// ==================================================

const Pill = ({ className = "", children }) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${className}`}
  >
    {children}
  </span>
);

const ProgressBar = ({ value }) => (
  <div className="h-2 w-full overflow-hidden rounded-full bg-violet-100">
    <div
      className="h-2 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all duration-300"
      style={{ width: `${value}%` }}
    />
  </div>
);

const statusStyles = {
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  SUBMITTED: "border-blue-200 bg-blue-50 text-blue-700",
  RESUBMITTED: "border-blue-200 bg-blue-50 text-blue-700",
  RESUBMISSION_OPEN: "border-orange-200 bg-orange-50 text-orange-700",
  REVISION_REQUIRED: "border-orange-200 bg-orange-50 text-orange-700",
  REVISION_OVERDUE: "border-red-200 bg-red-50 text-red-700",
  OPEN: "border-amber-200 bg-amber-50 text-amber-700",
  MISSED: "border-slate-200 bg-slate-100 text-slate-600",
  PROOF_UPLOADED: "border-violet-200 bg-violet-50 text-violet-700",
  PENDING: "border-amber-200 bg-amber-50 text-amber-700",
};

const statusLabel = {
  APPROVED: "Completed",
  SUBMITTED: "Submitted · waiting for mentor review",
  RESUBMITTED: "Resubmitted · waiting for mentor review",
  RESUBMISSION_OPEN: "Resubmission open",
  REVISION_REQUIRED: "Revision required",
  REVISION_OVERDUE: "Revision deadline passed",
  OPEN: "Open",
  MISSED: "Missed",
  PROOF_UPLOADED: "Proof added",
  PENDING: "Pending",
};

// ==================================================
// STUDENT DASHBOARD
// ==================================================

export default function StudentDashboard() {
  const navigate = useNavigate();
  const objectUrlsRef = useRef([]);

  // ---------- task state ----------

  const [selectedDay, setSelectedDay] = useState(getCurrentWeekday());
  const [tasks, setTasks] = useState(INITIAL_TASKS);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskDescription, setNewTaskDescription] = useState("");
  const [newTaskFile, setNewTaskFile] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);

  // ---------- profile state ----------

  const [profile, setProfile] = useState({
    name: "Student",
    email: "",
    department: "",
    year: "",
    mentor: "",
  });

  const [profileEdit, setProfileEdit] = useState({
    isOpen: false,
    name: "",
    department: "",
    year: "",
  });

  // ---------- dashboard data ----------

  const [dashboardStats, setDashboardStats] = useState(null);
  const [daysByName, setDaysByName] = useState({});
  const [historyWeeks, setHistoryWeeks] = useState([]);
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false);
  const [historyFilterType, setHistoryFilterType] = useState("week");
  const [selectedHistoryWeekId, setSelectedHistoryWeekId] = useState("all");
  const [selectedHistorySemester, setSelectedHistorySemester] = useState("1");
  const [selectedHistoryDate, setSelectedHistoryDate] = useState(getLocalDateInputValue());
  const [selectedHistoryYear, setSelectedHistoryYear] = useState(
    String(new Date().getFullYear())
  );
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const loadedHistoryMonthsRef = useRef(new Set());
  const [progressData, setProgressData] = useState(null);
  const [recentTasks, setRecentTasks] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [isSubmittingConfirm, setIsSubmittingConfirm] = useState(false);

  // ---------- confirmation modal ----------

  const [confirmModal, setConfirmModal] = useState(CLOSED_CONFIRM);

  // ---------- derived values ----------

  const currentDayTasks = tasks[selectedDay] || [];
  const selectedDayData = daysByName[selectedDay] || null;
  const isSelectedDayToday = selectedDayData?.date === getLocalDateInputValue();
  const canSubmitSelectedDay = Boolean(
    selectedDayData?.can_resubmit ||
    (selectedDayData?.can_submit && isSelectedDayToday)
  );

  const totalPages = Math.max(
    1,
    Math.ceil(currentDayTasks.length / TASKS_PER_PAGE)
  );

  const safePage = Math.min(currentPage, totalPages);

  const startIndex = (safePage - 1) * TASKS_PER_PAGE;

  const paginatedTasks = currentDayTasks.slice(
    startIndex,
    startIndex + TASKS_PER_PAGE
  );

  const completedCount = currentDayTasks.filter(
    (task) => task.completed
  ).length;

  const progressPercent = currentDayTasks.length
    ? Math.round((completedCount / currentDayTasks.length) * 100)
    : 0;

  const avatarUrl = getDefaultAvatar(profile.name, profile.email);

  const sortedHistoryWeeks = [...historyWeeks].sort((a, b) =>
    normalizeHistoryDate(b.week_start).localeCompare(
      normalizeHistoryDate(a.week_start)
    )
  );

  const selectedHistoryWeek = sortedHistoryWeeks.find(
    (week) => getHistoryWeekKey(week) === selectedHistoryWeekId
  );

  const dateMatchedHistoryWeek = null;

  const filteredHistoryWeeks =
    historyFilterType === "semester"
      ? sortedHistoryWeeks.filter((week) => {
          const date = normalizeHistoryDate(week.week_start);
          const year = Number(date.slice(0, 4));
          return (
            year === Number(selectedHistoryYear) &&
            getHistorySemester(date) === Number(selectedHistorySemester)
          );
        })
      : selectedHistoryWeekId === "all"
        ? sortedHistoryWeeks
        : selectedHistoryWeek
          ? [selectedHistoryWeek]
          : [];

  const selectedDayTask = currentDayTasks[0] || null;
  const selectedDayReview = getReviewPresentation(selectedDayTask);

  // ==================================================
  // ACTIONS
  // ==================================================

  const handleAssignTask = async (event) => {
    event.preventDefault();

    if (!canSubmitSelectedDay) {
      alert("This day is closed. A mentor must extend the deadline to reopen it.");
      return;
    }

    const title = newTaskTitle.trim();
    const description = newTaskDescription.trim();

    if (!title) {
      alert("Please enter a submission title.");
      return;
    }

    if (!newTaskFile) {
      alert("Please select a PDF proof file.");
      return;
    }

    setIsSubmittingConfirm(true);

    try {
      if (selectedDayData.can_resubmit) {
        await createStudentResubmission({
          submissionId: selectedDayData.submission.id,
          title,
          description,
          file: newTaskFile,
        });
      } else {
        await createStudentSubmission({
          title,
          description,
          file: newTaskFile,
          submissionDate: selectedDayData.date,
        });
      }

      setNewTaskTitle("");
      setNewTaskDescription("");
      setNewTaskFile(null);
      setCurrentPage(1);
      await refreshStudentData();
    } catch (error) {
      alert(error.message || "Could not submit today's work.");
    } finally {
      setIsSubmittingConfirm(false);
    }
  };

  const triggerToggleConfirm = (task) => {
    if (task.locked || task.completed) return;

    if (!task.proofName) {
      alert("Upload proof before submitting this task.");
      return;
    }

    setConfirmModal({
      isOpen: true,
      taskId: task.id,
      actionType: "SUBMIT",
      pendingFile: null,
    });
  };

  const triggerFileUploadConfirm = (taskId, event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    const lowerName = file.name.toLowerCase();

    const extension = lowerName.includes(".")
      ? lowerName.slice(lowerName.lastIndexOf("."))
      : "";

    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      alert("Please upload a PDF.");

      event.target.value = "";
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      alert("The uploaded file must be 10 MB or smaller.");

      event.target.value = "";
      return;
    }

    setConfirmModal({
      isOpen: true,
      taskId,
      actionType: "UPLOAD",
      pendingFile: file,
    });

    event.target.value = "";
  };

  const handleConfirmAction = async () => {
    const { taskId, actionType, pendingFile } = confirmModal;

    if (!taskId || !actionType) return;

    setIsSubmittingConfirm(true);

    try {
      if (actionType === "UPLOAD" && pendingFile) {
        const task = Object.values(tasks)
          .flat()
          .find((item) => item.id === taskId);

        if (task?.canResubmit) {
          await createStudentResubmission({
            submissionId: task.submissionId,
            title: task.title,
            description: task.description,
            file: pendingFile,
          });
        } else if (task?.canSubmit) {
          await createStudentSubmission({
            title: task.title,
            description: task.description,
            file: pendingFile,
            submissionDate: task.date,
          });
        } else {
          throw new Error("This day is not currently open for submission.");
        }

        await refreshStudentData();
      } else if (actionType === "SUBMIT") {
        setTasks((previous) => {
          const updated = {};

          WEEKDAYS.forEach((day) => {
            updated[day] = (previous[day] || []).map((task) =>
              task.id === taskId
                ? {
                    ...task,
                    completed: true,
                    locked: true,
                    status: "SUBMITTED",
                  }
                : task
            );
          });

          return updated;
        });
      }

      setConfirmModal(CLOSED_CONFIRM);
    } catch (error) {
      alert(error.message || "Could not submit today's work.");
    } finally {
      setIsSubmittingConfirm(false);
    }
  };

  const handleHistoryDateChange = async (value) => {
    setSelectedHistoryDate(value);
    setHistoryError("");

    if (!value) return;

    const [yearPart, monthPart] = value.split("-");
    const year = Number(yearPart);
    const month = Number(monthPart);

    if (!year || !month) return;

    const monthKey = `${year}-${String(month).padStart(2, "0")}`;
    if (loadedHistoryMonthsRef.current.has(monthKey)) return;

    setIsLoadingHistory(true);
    try {
      const historyResult = await getStudentHistory({ year, month });
      const fetchedWeeks = historyResult.data?.weeks || [];

      setHistoryWeeks((previous) => {
        const merged = new Map(
          previous.map((week) => [getHistoryWeekKey(week), week])
        );
        fetchedWeeks.forEach((week) => {
          merged.set(getHistoryWeekKey(week), week);
        });
        return [...merged.values()];
      });

      loadedHistoryMonthsRef.current.add(monthKey);
    } catch (error) {
      if (error.status !== 404) {
        setHistoryError(error.message || "Could not load history for the selected date.");
      }
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const openHistory = () => {
    setHistoryFilterType("week");
    setHistoryDialogOpen(true);
  };

  const openProfileEditor = () => {
    setProfileEdit({
      isOpen: true,
      name: profile.name,
      department: profile.department,
      year: profile.year === "" ? "" : String(profile.year),
    });
  };

  const handleProfileUpdate = async (event) => {
    event.preventDefault();

    const parsedYear =
      profileEdit.year === ""
        ? undefined
        : Number(profileEdit.year);

    if (parsedYear !== undefined && Number.isNaN(parsedYear)) {
      alert("Please enter a valid numeric semester.");
      return;
    }

    const updates = {
      name: profileEdit.name.trim(),
      department: profileEdit.department.trim(),
      year: parsedYear,
    };

    const supportedUpdates = Object.fromEntries(
      Object.entries(updates).filter(
        ([, value]) => value !== undefined
      )
    );

    try {
      const response = await updateStudentProfile(supportedUpdates);

      const updated = response.data;

      setProfile((previous) => ({
        ...previous,
        name: updated.name,
        email: updated.email,
        department: updated.department || "",
        year: updated.year ?? "",
        mentor: updated.mentor || "",
      }));

      setProfileEdit((previous) => ({
        ...previous,
        isOpen: false,
      }));

      await refreshStudentData();
    } catch (error) {
      alert(error.message || "Could not update profile.");
    }
  };

  const handleSignOut = async () => {
    try {
      await logoutUser();
    } catch {
      // Redirect even if the cookie expired or server is unreachable.
    } finally {
      navigate("/", { replace: true });
    }
  };

  // ==================================================
  // PAGINATION HANDLING
  // ==================================================

  const handlePageChange = (page) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    }
  };

  // ==================================================
  // DATA FETCHING
  // ==================================================

  const refreshStudentData = async () => {
    const now = new Date();

    try {
      const [dashboardResult, profileResult] = await Promise.all([
        getStudentDashboard(),
        getStudentProfile(),
      ]);

      const dashboardData = dashboardResult.data || {};
      const profileData = profileResult.data || {};

      setProfile((previous) => ({
        ...previous,
        name: profileData.name || "Student",
        email: profileData.email || "",
        department: profileData.department || "",
        year: profileData.year ?? "",
        mentor: profileData.mentor || "",
      }));

      const currentWeek = dashboardData.current_week || {};
      const dailyItems = currentWeek.days || [];
      setDashboardStats(currentWeek.progress || null);

      const groupedTasks = Object.fromEntries(
        WEEKDAYS.map((day) => [day, []])
      );
      const groupedDays = {};

      dailyItems.forEach((item, index) => {
        const targetDay = item.day_of_week;

        if (!targetDay) return;

        const submission = item.submission;
        const status = String(submission?.status || item.status || "MISSED").toUpperCase();
        const submissionId = submission?.id;

        // Keep the day record even when it has no submission yet. The form
        // needs can_submit from this record to allow the first task today.
        groupedDays[targetDay] = item;

        // An open day without a submission should remain an empty task list.
        if (!submission && status === "OPEN") {
          return;
        }

        groupedTasks[targetDay].push({
          id: submissionId ?? `daily-${item.date}-${index}`,
          submissionId,
          date: item.date,
          title: submission?.title || `Work for ${item.date}`,
          description: submission?.description || item.review_feedback || "",
          assignedTo: profileData.name || "Student",
          assignedDay: targetDay,
          completed: status === "SUBMITTED" || status === "APPROVED",
          locked: !item.can_submit,
          proofName: submission?.proof_filename || null,
          proofType: submissionId ? "PDF" : null,
          proofUrl: submissionId ? String(submissionId) : null,
          status,
          canSubmit: Boolean(item.can_submit),
          canResubmit: Boolean(item.can_resubmit),
          deadline: item.deadline,
          submissionStatus: submission?.status || status,
          attemptNumber: submission?.attempt_number ?? null,
          resubmitUntil: submission?.resubmit_until || null,
          mentorName: submission?.mentor || null,
          reviewFeedback: submission?.review_feedback || item.review_feedback || null,
        });
      });

      setTasks(groupedTasks);
      setDaysByName(groupedDays);

      try {
        const historyYear = now.getFullYear();
        const historyMonth = now.getMonth() + 1;
        const historyResult = await getStudentHistory({
          year: historyYear,
          month: historyMonth,
        });
        const fetchedWeeks = historyResult.data?.weeks || [];
        setHistoryWeeks(fetchedWeeks);
        loadedHistoryMonthsRef.current.add(
          `${historyYear}-${String(historyMonth).padStart(2, "0")}`
        );
      } catch (error) {
        if (error.status !== 404) {
          setHistoryWeeks([]);
        }
      }
    } catch {
      // Keep the dashboard usable if the API is unavailable.
    }
  };

  useEffect(() => {
    refreshStudentData();

    return () => {
      objectUrlsRef.current.forEach((url) =>
        URL.revokeObjectURL(url)
      );

      objectUrlsRef.current = [];
    };
  }, []);

  // ==================================================
  // PAGINATION PAGE LIST
  // ==================================================

  const getPageList = () => {
    if (totalPages <= 5) {
      return Array.from(
        { length: totalPages },
        (_, i) => i + 1
      );
    }

    if (safePage <= 3) {
      return [1, 2, 3, 4, "ellipsis", totalPages];
    }

    if (safePage >= totalPages - 2) {
      return [
        1,
        "ellipsis",
        totalPages - 3,
        totalPages - 2,
        totalPages - 1,
        totalPages,
      ];
    }

    return [
      1,
      "ellipsis",
      safePage - 1,
      safePage,
      safePage + 1,
      "ellipsis",
      totalPages,
    ];
  };

  // ==================================================
  // UI
  // ==================================================

  const handleDownloadProof = async (submissionId) => {
    try {
      const blob = await downloadStudentProof(submissionId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `submission-${submissionId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      alert(error.message || "Could not download the proof.");
    }
  };

  return (
    <div className="student-dashboard min-h-screen bg-[#f7f6ff] p-4 text-slate-900 sm:p-6 lg:p-10">

      <div className="mx-auto max-w-7xl space-y-8">

        {/* ==================================================
            HEADER
        ================================================== */}

        <header className="flex flex-col justify-between gap-5 rounded-[2rem] bg-gradient-to-r from-violet-600 to-fuchsia-500 px-6 py-7 text-white shadow-xl shadow-violet-200/60 sm:flex-row sm:items-center sm:px-10 sm:py-8">

          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/20 px-4 py-1.5 text-sm font-semibold text-white"><span aria-hidden="true">✧</span> This week</div>
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
              Student Task Dashboard
            </h1>

            <p className="mt-1 text-sm text-white/80 sm:text-lg">
              Add one task for today, submit proof, and follow your mentor review.
            </p>
          </div>

          <div className="flex items-center gap-3">

            {/* CURRENT DAY */}

            <div className="hidden items-center gap-2 rounded-full bg-white/20 px-4 py-3 text-sm font-semibold text-white sm:flex">
              <CalendarDays className="h-4 w-4 text-violet-600" />
              {selectedDay}
            </div>

            {/* PROFILE DROPDOWN */}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className="h-auto gap-3 rounded-full border-0 bg-white py-2 pl-2 pr-4 text-violet-700 shadow-none hover:bg-white/90"
                >
                  <Avatar className="h-9 w-9 border-0 bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
                    <AvatarImage
                      src={avatarUrl}
                      alt={profile.name}
                    />

                    <AvatarFallback className="bg-gradient-to-br from-violet-500 to-fuchsia-500 font-semibold text-white">
                      {getInitials(profile.name)}
                    </AvatarFallback>
                  </Avatar>

                  <div className="hidden text-left sm:block">
                    <div className="text-sm font-semibold leading-tight text-black" style={{ color: "#000000" }}>
                      {profile.name}
                    </div>

                    <div className="max-w-[130px] truncate text-xs leading-tight text-black" style={{ color: "#000000" }}>
                      {profile.email}
                    </div>
                  </div>

                  <ChevronDown className="h-4 w-4 text-violet-600" />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent
                align="end"
                className="w-64 rounded-xl border-violet-100 shadow-xl"
                style={{ color: "#000000" }}
              >
                <DropdownMenuLabel className="font-normal">
                  <p className="truncate text-sm font-semibold text-black" style={{ color: "#000000" }}>
                    {profile.name}
                  </p>

                  <p className="truncate text-xs text-black" style={{ color: "#000000" }}>
                    {profile.email}
                  </p>
                </DropdownMenuLabel>

                <DropdownMenuSeparator />

                <DropdownMenuItem
                  onSelect={openProfileEditor}
                  className="cursor-pointer text-black focus:bg-violet-50 focus:text-black"
                  style={{ color: "#000000" }}
                >
                  <User className="mr-2 h-4 w-4 text-black" style={{ color: "#000000" }} />
                  Profile
                </DropdownMenuItem>

                <DropdownMenuItem
                  onSelect={openHistory}
                  className="cursor-pointer text-black focus:bg-violet-50 focus:text-black"
                  style={{ color: "#000000" }}
                >
                  <History className="mr-2 h-4 w-4 text-black" style={{ color: "#000000" }} />
                  History
                </DropdownMenuItem>

                <DropdownMenuItem
                  className="cursor-pointer text-black focus:bg-violet-50 focus:text-black"
                  style={{ color: "#000000" }}
                >
                  <FileText className="mr-2 h-4 w-4 text-black" style={{ color: "#000000" }} />
                  Terms &amp; Conditions
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                <DropdownMenuItem
                  onSelect={handleSignOut}
                  className="cursor-pointer text-black focus:bg-red-50 focus:text-black"
                  style={{ color: "#000000" }}
                >
                  <LogOut className="mr-2 h-4 w-4 text-black" style={{ color: "#000000" }} />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

          </div>
        </header>

        {/* ==================================================
            DASHBOARD STATS
            Moved directly below the header for quick visibility
        ================================================== */}

        {dashboardStats && (
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {Object.entries(dashboardStats).map(([key, value]) => (
              <Card
                key={key}
                className="min-h-[92px] rounded-2xl border border-violet-100 bg-white shadow-[0_3px_10px_rgba(91,53,190,0.05)]"
              >
                <CardContent className="flex h-full flex-col justify-center px-5 py-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-violet-700">
                    {key.replaceAll("_", " ")}
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {String(value)}
                  </p>
                </CardContent>
              </Card>
            ))}
          </section>
        )}

        {/* ==================================================
            MAIN GRID
        ================================================== */}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[325px_minmax(0,1fr)]">

          {/* ==================================================
              WEEKDAYS SIDEBAR
          ================================================== */}

          <Card className="self-start rounded-[2rem] border-0 bg-white shadow-xl shadow-violet-100/70 lg:col-span-1">

            <CardHeader className="px-5 pb-2 pt-5">
              <CardTitle className="text-sm font-bold uppercase tracking-wider text-slate-500">
                Weekdays
              </CardTitle>
            </CardHeader>

            <CardContent className="grid grid-cols-5 gap-2 px-4 pb-5 lg:grid-cols-1">

              {WEEKDAYS.map((day) => {
                const dayTasks = tasks[day] || [];

                const done = dayTasks.filter(
                  (task) => task.completed
                ).length;

                const isSelected = selectedDay === day;

                return (
                  <Button
                    key={day}
                    variant="ghost"
                    onClick={() => {
                      setSelectedDay(day);
                      setCurrentPage(1);
                    }}
                    className={`h-auto min-h-[60px] justify-between rounded-full border-0 px-5 py-3 text-base font-semibold transition-all duration-200 ${
                      isSelected
                        ? "bg-gradient-to-r from-violet-600 to-fuchsia-500 text-white shadow-lg shadow-violet-200 hover:brightness-105 hover:text-white"
                        : "bg-transparent text-slate-900 hover:bg-violet-50 hover:text-violet-800"
                    }`}
                  >
                    <span className="lg:hidden">
                      {day.slice(0, 3)}
                    </span>

                    <span className="hidden lg:inline">
                      {day}
                    </span>

                    <Pill
                      className={
                        isSelected
                          ? "border-white/20 bg-white/20 text-white"
                          : "border-violet-100 bg-violet-50 text-violet-800"
                      }
                    >
                      {done}/{dayTasks.length}
                    </Pill>
                  </Button>
                );
              })}

            </CardContent>
          </Card>

          {/* ==================================================
              SCHEDULE & TASK ASSIGNMENT
          ================================================== */}

          <Card className="overflow-hidden rounded-[2rem] border-0 bg-white shadow-xl shadow-violet-100/70 lg:col-span-1">

            {/* SCHEDULE HEADER */}

            <CardHeader className="flex flex-col gap-4 space-y-0 border-b border-violet-100 px-6 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">

              <div>
                <CardTitle className="text-2xl font-bold text-slate-900 sm:text-3xl">
                  Today&apos;s Task
                </CardTitle>

                <CardDescription className="mt-0.5 text-sm text-white/80 sm:text-lg">
                  {currentDayTasks.length}{" "}
                  {currentDayTasks.length === 1
                    ? "task"
                    : "tasks"}{" "}
                  assigned for {selectedDay}
                </CardDescription>
              </div>

              {/* COMPLETION PROGRESS */}

              <div className="w-full sm:w-60">

                <div className="mb-2 flex justify-between text-xs font-semibold">
                  <span className="text-slate-500">
                    Completed
                  </span>

                  <span className="font-bold text-violet-700">
                    {progressPercent}%
                  </span>
                </div>

                <ProgressBar value={progressPercent} />

              </div>
            </CardHeader>

            {/* SCHEDULE CONTENT */}

            <CardContent className="space-y-3 px-5 pb-4 pt-4 sm:px-6 sm:pb-5">

              {/* ==================================================
                  ASSIGN TASK FORM
              ================================================== */}

              {!isSelectedDayToday && !selectedDayData?.can_resubmit && (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  You can add a task only for today.
                </p>
              )}

              {canSubmitSelectedDay && (
              <form
                onSubmit={handleAssignTask}
                className="space-y-3"
              >
                {selectedDayData?.review_feedback && (
                  <p className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-medium text-orange-800">
                    Mentor feedback: {selectedDayData.review_feedback}
                  </p>
                )}
                {selectedDayData?.deadline && (
                  <p className="text-sm text-slate-600">
                    Available until{" "}
                    {new Date(selectedDayData.deadline).toLocaleString()}
                  </p>
                )}

                {/* Submission title */}
                <Input
                  placeholder="Task title..."
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  disabled={!canSubmitSelectedDay}
                  className="h-10 w-full max-w-md rounded-xl border-0 bg-[#f2f1fa] px-5 text-base shadow-none placeholder:text-slate-500 focus-visible:ring-2 focus-visible:ring-violet-200"
                />

                {/* Larger description field */}
                <textarea
                  placeholder="Description: explain what you completed, what you learned, and any important details..."
                  value={newTaskDescription}
                  onChange={(e) => setNewTaskDescription(e.target.value)}
                  disabled={!canSubmitSelectedDay}
                  rows={3}
                  className="min-h-[72px] w-full resize-y rounded-xl border-0 bg-[#f2f1fa] px-5 py-4 text-base text-slate-900 shadow-none outline-none placeholder:text-slate-500 transition focus:ring-2 focus:ring-violet-200 disabled:cursor-not-allowed disabled:opacity-60"
                />

                {/* File selection and submit actions stay below the fields */}
                <div className="flex flex-col gap-3 border-t border-violet-100 pt-4 sm:flex-row sm:items-center sm:justify-end">
                  <Label
                    className={`flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-violet-200 bg-violet-50 px-5 text-sm font-semibold text-violet-800 transition hover:bg-violet-100 sm:max-w-[260px] ${
                      !canSubmitSelectedDay ? "cursor-not-allowed opacity-60" : ""
                    }`}
                  >
                    <Paperclip className="h-4 w-4 shrink-0" />
                    <span className="max-w-[210px] truncate">
                      {newTaskFile
                        ? newTaskFile.name
                        : selectedDayData?.can_resubmit
                          ? "Choose replacement PDF"
                          : "Choose PDF"}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      className="hidden"
                      disabled={!canSubmitSelectedDay}
                      onChange={(e) => setNewTaskFile(e.target.files?.[0] || null)}
                    />
                  </Label>

                  <Button
                    type="submit"
                    disabled={isSubmittingConfirm || !canSubmitSelectedDay}
                    className="min-h-10 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-500 px-8 text-base font-semibold text-white shadow-sm transition-all hover:from-violet-700 hover:to-fuchsia-600"
                  >
                    <Plus className="mr-1.5 h-4 w-4" />
                    {isSubmittingConfirm
                      ? "Submitting..."
                      : selectedDayData?.can_resubmit
                        ? "Resubmit"
                        : "Submit"}
                  </Button>
                </div>
              </form>
              )}

              {/* Review status from the dashboard submission response */}
              {selectedDayReview && (
                <div className={`rounded-lg border px-3 py-2 text-sm ${selectedDayReview.className}`}>
                  <p className="font-semibold">{selectedDayReview.label}</p>
                  <p className="mt-0.5">{selectedDayReview.detail}</p>
                </div>
              )}

              <Separator className="bg-violet-100" />

              {/* ==================================================
                  TASK LIST
                  Fixed height - pagination remains unchanged
              ================================================== */}

              <div
                className="flex flex-col"
                style={{
                  height: TASK_LIST_HEIGHT,
                  gap: TASK_GAP,
                }}
              >

                {/* EMPTY STATE */}

                {currentDayTasks.length === 0 ? (

                  <div className="flex h-full flex-col items-center justify-center rounded-[2rem] border-2 border-dashed border-violet-200 bg-white text-center">

                    <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-violet-100">
                      <ListChecks className="h-7 w-7 text-violet-600" />
                    </div>

                    <p className="text-sm font-semibold text-slate-800">
                      No tasks yet
                    </p>

                    <p className="mt-1 text-sm text-white/80 sm:text-lg">
                      Add your one task for today above.
                    </p>

                  </div>

                ) : (

                  /* TASK ROWS */

                  paginatedTasks.map((task) => (

                    <div
                      key={task.id}
                      style={{ height: TASK_ROW_HEIGHT }}
                      className="flex shrink-0 items-center justify-between gap-4 rounded-xl border-2 border-violet-100 bg-white px-4 shadow-[0_2px_8px_rgba(91,53,190,0.04)] transition-all hover:border-violet-300 hover:shadow-[0_4px_12px_rgba(91,53,190,0.09)]"
                    >

                      {/* TASK DETAILS */}

                      <div className="flex min-w-0 items-center gap-3">

                        <Checkbox
                          checked={task.completed}
                          disabled={
                            task.completed || task.locked
                          }
                          onCheckedChange={() =>
                            triggerToggleConfirm(task)
                          }
                          className="border-violet-300 data-[state=checked]:border-violet-600 data-[state=checked]:bg-violet-600"
                        />

                        <div className="min-w-0">

                          <p
                            className={`truncate text-sm font-semibold ${
                              task.completed
                                ? "text-slate-400 line-through"
                                : "text-slate-800"
                            }`}
                            title={task.title}
                          >
                            {task.title}
                          </p>

                          <div className="mt-1 flex items-center gap-2">

                            <Pill
                              className={
                                statusStyles[task.status] ||
                                statusStyles.PENDING
                              }
                            >
                              {statusLabel[task.status] ||
                                task.status}
                            </Pill>

                            {task.description && (
                              <span
                                className="truncate text-xs text-slate-500"
                                title={task.description}
                              >
                                {task.description}
                              </span>
                            )}

                          </div>
                        </div>
                      </div>

                      {/* PROOF UPLOAD */}

                      <div className="shrink-0">

                        {task.proofName ? (

                          <div className="flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-900">

                            <Pill className="border-violet-200 bg-violet-100 uppercase text-violet-700">
                              {task.proofType}
                            </Pill>

                            <span
                              className="max-w-[110px] truncate"
                              title={task.proofName}
                            >
                              {task.proofName}
                            </span>

                            {task.submissionId && (
                              <button
                                type="button"
                                onClick={() => handleDownloadProof(task.submissionId)}
                                className="font-semibold text-violet-700 hover:underline"
                              >
                                Download
                              </button>
                            )}

                          </div>

                        ) : task.canSubmit ? (

                          <Label className="flex cursor-pointer items-center gap-1.5 rounded-lg border-2 border-violet-200 bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-800 transition hover:border-violet-300 hover:bg-violet-100">

                            <Paperclip className="h-3.5 w-3.5" />

                            Upload Proof

                            <input
                              type="file"
                              accept=".pdf,application/pdf"
                              onChange={(e) =>
                                triggerFileUploadConfirm(
                                  task.id,
                                  e
                                )
                              }
                              className="hidden"
                            />

                          </Label>

                        ) : (
                          <Pill className="border-slate-200 bg-slate-100 text-slate-600">
                            {statusLabel[task.status] || task.status}
                          </Pill>

                        )}

                      </div>
                    </div>

                  ))
                )}

              </div>

              {/* ==================================================
                  PAGINATION
                  Original pagination behavior and logic retained
              ================================================== */}

              <div className="h-10 border-t border-violet-100 pt-3">

                {totalPages > 1 && (

                  <Pagination>
                    <PaginationContent>

                      <PaginationItem>
                        <PaginationPrevious
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            handlePageChange(safePage - 1);
                          }}
                          className={`rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 ${
                            safePage === 1
                              ? "pointer-events-none opacity-40"
                              : "cursor-pointer"
                          }`}
                        />
                      </PaginationItem>

                      {getPageList().map((page, index) => (

                        <PaginationItem
                          key={`${page}-${index}`}
                        >
                          {page === "ellipsis" ? (

                            <PaginationEllipsis />

                          ) : (

                            <PaginationLink
                              href="#"
                              isActive={safePage === page}
                              className={`rounded-lg border ${
                                safePage === page
                                  ? "border-slate-300 bg-white text-slate-900 ring-1 ring-slate-300 hover:bg-white hover:text-slate-900"
                                  : "border-slate-200 bg-white text-slate-700 hover:bg-white hover:text-slate-900"
                              }`}
                              onClick={(e) => {
                                e.preventDefault();
                                handlePageChange(page);
                              }}
                            >
                              {page}
                            </PaginationLink>

                          )}
                        </PaginationItem>

                      ))}

                      <PaginationItem>
                        <PaginationNext
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            handlePageChange(safePage + 1);
                          }}
                          className={`rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 ${
                            safePage === totalPages
                              ? "pointer-events-none opacity-40"
                              : "cursor-pointer"
                          }`}
                        />
                      </PaginationItem>

                    </PaginationContent>
                  </Pagination>

                )}

              </div>

            </CardContent>
          </Card>

        </div>

        {/* ==================================================
            RECENT TASKS & RECENT ACTIVITY
        ================================================== */}

        {progressData?.progress_history?.length > 0 && (

          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">

            {/* RECENT TASKS */}

            <Card className="rounded-2xl border-2 border-violet-100 bg-white shadow-[0_3px_10px_rgba(91,53,190,0.05)]">

              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-slate-900">
                  Recent Tasks
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-2">

                {(recentTasks.length
                  ? recentTasks
                  : progressData.progress_history.slice(0, 5)
                )
                  .slice(0, 5)
                  .map((task, index) => (

                    <div
                      key={task.task_id ?? index}
                      className="flex items-center justify-between rounded-xl border border-violet-100 bg-violet-50/50 px-3 py-2 text-sm"
                    >

                      <span className="truncate pr-3 font-medium text-slate-700">
                        {task.title ||
                          `Week ${task.week_number}`}
                      </span>

                      <Pill className="border-violet-200 bg-violet-100 text-violet-700">
                        {task.status}
                      </Pill>

                    </div>

                  ))}

              </CardContent>
            </Card>

            {/* RECENT ACTIVITY */}

            <Card className="rounded-2xl border-2 border-violet-100 bg-white shadow-[0_3px_10px_rgba(91,53,190,0.05)]">

              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-slate-900">
                  Recent Activity
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-2">

                {recentActivity.length ? (

                  recentActivity
                    .slice(0, 5)
                    .map((item, index) => (

                      <div
                        key={`${item.task_id}-${item.work_id ?? index}`}
                        className="rounded-xl border border-violet-100 bg-violet-50/50 px-3 py-2"
                      >

                        <p className="text-sm font-semibold text-slate-700">
                          {item.activity}
                        </p>

                        <p className="truncate text-xs text-slate-500">
                          {item.description}
                        </p>

                      </div>

                    ))

                ) : (

                  <p className="text-sm text-white/80 sm:text-lg">
                    No recent activity.
                  </p>

                )}

              </CardContent>
            </Card>

          </section>

        )}

      </div>

      {/* ==================================================
          HISTORY DIALOG
      ================================================== */}

      <Dialog open={historyDialogOpen} onOpenChange={setHistoryDialogOpen}>
        <DialogContent className="max-h-[88vh] w-[calc(100%-1.5rem)] max-w-4xl overflow-y-auto rounded-2xl border border-violet-100 p-5 sm:p-7">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl font-bold text-slate-900 sm:text-2xl">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                <History className="h-5 w-5" />
              </span>
              Submission History
            </DialogTitle>
            <DialogDescription className="text-slate-500">
              Review your weekly submissions or find the week that contains a particular date.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-2 space-y-5">
            {/* HISTORY FILTERS */}
            <div className="rounded-2xl border border-violet-100 bg-violet-50/60 p-4 sm:p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <CalendarDays className="h-4 w-4 text-violet-700" />
                Filter history
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Filter type
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setHistoryFilterType("week")}
                      className={`rounded-xl ${
                        historyFilterType === "week"
                          ? "border-violet-600 bg-gradient-to-r from-violet-600 to-fuchsia-500 text-white hover:from-violet-700 hover:to-fuchsia-600 hover:text-white"
                          : "border-violet-200 bg-white text-slate-700 hover:bg-violet-50"
                      }`}
                    >
                      Weekly
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setHistoryFilterType("semester")}
                      className={`rounded-xl ${
                        historyFilterType === "semester"
                          ? "border-violet-600 bg-gradient-to-r from-violet-600 to-fuchsia-500 text-white hover:from-violet-700 hover:to-fuchsia-600 hover:text-white"
                          : "border-violet-200 bg-white text-slate-700 hover:bg-violet-50"
                      }`}
                    >
                      Semester
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  {historyFilterType === "week" ? (
                    <>
                      <Label htmlFor="history-week-filter" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Select week
                      </Label>
                      <select
                        id="history-week-filter"
                        value={selectedHistoryWeekId}
                        onChange={(event) => setSelectedHistoryWeekId(event.target.value)}
                        disabled={!sortedHistoryWeeks.length}
                        className="h-10 w-full rounded-xl border border-violet-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-100 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {sortedHistoryWeeks.length ? (
                          <>
                            <option value="all">All available weeks</option>
                            {sortedHistoryWeeks.map((week) => (
                              <option key={getHistoryWeekKey(week)} value={getHistoryWeekKey(week)}>
                                Week {week.week} ({week.week_start} to {week.week_end})
                              </option>
                            ))}
                          </>
                        ) : (
                          <option value="all">No weekly history available</option>
                        )}
                      </select>
                    </>
                  ) : (
                    <>
                      <Label htmlFor="history-year-filter" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Select year
                      </Label>
                      <div className="grid grid-cols-[120px_1fr] gap-2">
                        <select
                          id="history-year-filter"
                          value={selectedHistoryYear}
                          onChange={(event) =>
                            setSelectedHistoryYear(event.target.value)
                          }
                          className="h-10 rounded-xl border border-violet-200 bg-white px-3 text-sm text-slate-800 outline-none"
                        >
                          {Array.from({ length: 5 }, (_, index) => new Date().getFullYear() - index).map((year) => (
                            <option key={year} value={year}>{year}</option>
                          ))}
                        </select>
                        <select
                          value={selectedHistorySemester}
                          onChange={(event) =>
                            setSelectedHistorySemester(event.target.value)
                          }
                          className="h-10 rounded-xl border border-violet-200 bg-white px-3 text-sm text-slate-800 outline-none"
                        >
                          <option value="1">Semester 1 (Jan–Jun)</option>
                          <option value="2">Semester 2 (Jul–Dec)</option>
                        </select>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {historyFilterType === "semester" && (
                <p className="mt-3 text-xs text-slate-500">
                  Showing weekly history for {selectedHistoryYear}, Semester {selectedHistorySemester}.
                </p>
              )}
            </div>

            {isLoadingHistory && (
              <div className="flex items-center justify-center gap-2 py-8 text-sm font-medium text-violet-700">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-200 border-t-violet-700" />
                Loading history...
              </div>
            )}

            {historyError && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {historyError}
              </p>
            )}

            {!isLoadingHistory && filteredHistoryWeeks.length > 0 ? (
              <div className="space-y-4">
                {filteredHistoryWeeks.map((week) => {
                  const assigned = Number(week.assigned_days || 0);
                  const completed = Number(week.completed_days || 0);
                  const missed = Number(week.missed_days || 0);
                  const completionRate = assigned
                    ? Math.round((completed / assigned) * 100)
                    : 0;

                  return (
                    <Card
                      key={getHistoryWeekKey(week)}
                      className="rounded-2xl border border-slate-200 bg-white shadow-sm"
                    >
                      <CardHeader className="pb-3">
                        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                          <div>
                            <CardTitle className="text-base font-bold text-slate-900">
                              Week {week.week}
                            </CardTitle>
                            <CardDescription className="mt-1">
                              {week.week_start} to {week.week_end}
                            </CardDescription>
                          </div>
                          <span className="text-sm font-semibold text-violet-700">
                            {completionRate}% completion
                          </span>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <p className="text-xs text-slate-500">Assigned</p>
                            <p className="mt-1 text-2xl font-bold text-slate-900">
                              {assigned}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500">Completed</p>
                            <p className="mt-1 text-2xl font-bold text-violet-700">
                              {completed}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500">Missed</p>
                            <p className="mt-1 text-2xl font-bold text-slate-900">
                              {missed}
                            </p>
                          </div>
                        </div>

                        <div>
                          <div className="mb-2 flex items-center justify-between gap-3 text-xs">
                            <span className="font-semibold text-slate-600">Weekly completion</span>
                            <span className="font-bold text-violet-700">{completed} / {assigned}</span>
                          </div>
                          <div className="h-2.5 overflow-hidden rounded-full bg-violet-100">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all"
                              style={{ width: `${completionRate}%` }}
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}

                <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500">
                  This history response contains weekly totals. To display individual task titles, submission dates, proof files, and mentor feedback for the selected date, the history API must also return daily submission records.
                </p>
              </div>
            ) : (
              !isLoadingHistory && (
                <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-violet-200 bg-white px-5 py-12 text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-violet-100 text-violet-700">
                    <CalendarDays className="h-6 w-6" />
                  </div>
                  <p className="font-semibold text-slate-800">
                    {historyFilterType === "date"
                      ? "No weekly history found for this date"
                      : "No weekly history available"}
                  </p>
                  <p className="mt-1 max-w-md text-sm text-slate-500">
                    {historyFilterType === "date"
                      ? "Choose another date to find its weekly submission summary."
                      : "Your weekly submission summaries will appear here when they are available."}
                  </p>
                </div>
              )
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ==================================================
          PROFILE DIALOG
      ================================================== */}

      <Dialog
        open={profileEdit.isOpen}
        onOpenChange={(open) =>
          setProfileEdit((previous) => ({
            ...previous,
            isOpen: open,
          }))
        }
      >

        <DialogContent className="rounded-2xl border-2 border-violet-100 sm:max-w-md">

          <form
            onSubmit={handleProfileUpdate}
            className="space-y-4"
          >

            <DialogHeader>

              <DialogTitle className="text-slate-900">
                Edit Profile
              </DialogTitle>

              <DialogDescription>
                Only name, department, and semester can be updated.
              </DialogDescription>

            </DialogHeader>

            <div className="space-y-2">

              <Label htmlFor="profile-name">
                Name
              </Label>

              <Input
                id="profile-name"
                required
                value={profileEdit.name}
                onChange={(e) =>
                  setProfileEdit((p) => ({
                    ...p,
                    name: e.target.value,
                  }))
                }
                className="rounded-lg border-violet-200 focus-visible:ring-violet-200"
              />

            </div>

            <div className="space-y-2">

              <Label htmlFor="profile-dept">
                Department
              </Label>

              <Input
                id="profile-dept"
                required
                value={profileEdit.department}
                onChange={(e) =>
                  setProfileEdit((p) => ({
                    ...p,
                    department: e.target.value,
                  }))
                }
                className="rounded-lg border-violet-200 focus-visible:ring-violet-200"
              />

            </div>

            <div className="space-y-2">

              <Label htmlFor="profile-year">
                Semester
              </Label>

              <Input
                id="profile-year"
                type="number"
                min={1}
                max={8}
                value={profileEdit.year}
                onChange={(e) =>
                  setProfileEdit((p) => ({
                    ...p,
                    year: e.target.value,
                  }))
                }
                className="rounded-lg border-violet-200 focus-visible:ring-violet-200"
              />

            </div>

            <DialogFooter>

              <Button
                type="button"
                variant="outline"
                className="rounded-lg border-violet-200"
                onClick={() =>
                  setProfileEdit((previous) => ({
                    ...previous,
                    isOpen: false,
                  }))
                }
              >
                Cancel
              </Button>

              <Button
                type="submit"
                className="rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-500 text-white hover:from-violet-700 hover:to-fuchsia-600"
              >
                Save Changes
              </Button>

            </DialogFooter>

          </form>

        </DialogContent>
      </Dialog>

      {/* ==================================================
          CONFIRMATION DIALOG
      ================================================== */}

      <Dialog
        open={confirmModal.isOpen}
        onOpenChange={(open) => {
          if (!open && !isSubmittingConfirm) {
            setConfirmModal(CLOSED_CONFIRM);
          }
        }}
      >

        <DialogContent className="rounded-2xl border-2 border-violet-100 sm:max-w-md">

          <DialogHeader>

            <DialogTitle className="text-slate-900">
              {confirmModal.actionType === "UPLOAD"
                ? "Confirm Proof Upload"
                : "Confirm Task Submission"}
            </DialogTitle>

            <DialogDescription>
              {confirmModal.actionType === "UPLOAD"
                ? `Upload "${
                    confirmModal.pendingFile?.name ||
                    "selected file"
                  }" as proof for this task?`
                : "Once submitted, this task will be marked completed and locked."}
            </DialogDescription>

          </DialogHeader>

          <DialogFooter>

            <Button
              type="button"
              variant="outline"
              disabled={isSubmittingConfirm}
              className="rounded-lg border-violet-200"
              onClick={() =>
                setConfirmModal(CLOSED_CONFIRM)
              }
            >
              Cancel
            </Button>

            <Button
              type="button"
              disabled={isSubmittingConfirm}
              onClick={handleConfirmAction}
              className="rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-500 text-white hover:from-violet-700 hover:to-fuchsia-600"
            >
              {isSubmittingConfirm
                ? "Saving..."
                : confirmModal.actionType === "UPLOAD"
                  ? "Upload Proof"
                  : "Confirm Submit"}
            </Button>

          </DialogFooter>

        </DialogContent>
      </Dialog>

    </div>
  );
}
